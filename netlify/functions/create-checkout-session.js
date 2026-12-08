// Creates a Stripe Checkout Session from the bag.
//
// Prices are NEVER taken from the browser: every line is re-priced from
// netlify/functions/lib/catalog.json, which `npm run build` generates from
// /store/products. Only runs when store/site.json → checkout.mode is "stripe"
// and STRIPE_SECRET_KEY is set in Netlify's environment variables.

const catalog = require("./lib/catalog.json");

function json(statusCode, body) {
  return { statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) };
}

function priceLine(item) {
  const product = catalog.products[item?.slug];
  if (!product) return { error: `Unknown product: ${item?.slug}` };
  if (!product.purchasable || product.price === null) return { error: `${product.name} is available by enquiry only.` };
  const quantity = Math.max(1, Math.min(product.maxQuantity || 1, Number.parseInt(item.quantity, 10) || 1));
  const chosen = item.options && typeof item.options === "object" ? item.options : {};
  let unit = product.price;
  const described = [];
  for (const option of product.options) {
    const value = typeof chosen[option.name] === "string" ? chosen[option.name].trim() : "";
    if (!value) {
      if (option.required) return { error: `Please choose ${option.name} for ${product.name}.` };
      continue;
    }
    if (option.type === "text") {
      if (option.maxLength && value.length > option.maxLength) return { error: `${option.name} is too long.` };
      described.push(`${option.name}: ${value}`);
      continue;
    }
    const match = option.values.find((v) => v.value === value);
    if (!match) return { error: `${value} is not a valid ${option.name} for ${product.name}.` };
    if (match.inquire) return { error: `${product.name} (${value}) is quoted personally — please send an enquiry.` };
    unit += match.add || 0;
    described.push(`${option.name}: ${value}`);
  }
  return { product, quantity, unit, described };
}

// ---- Sales tax (by shipping address) and the PRIVATE10 private-list code ----
// Tax follows the destination the buyer picks in the bag ("Shipping to"),
// and Stripe then only accepts a shipping address in that country:
// Ontario 13% HST, other HST provinces their rate, the rest 5% GST.
// US orders are exports: no Canadian tax rate matches, so none is added.
// The Tax Rate objects and the PRIVATE10 code are created once in Stripe
// with the secret key, then reused.
const TAX_RATES = [
  { state: "ON", pct: 13, name: "HST", type: "hst" },
  { state: "NS", pct: 14, name: "HST", type: "hst" },
  { state: "NB", pct: 15, name: "HST", type: "hst" },
  { state: "NL", pct: 15, name: "HST", type: "hst" },
  { state: "PE", pct: 15, name: "HST", type: "hst" },
  ...["AB", "BC", "MB", "QC", "SK", "NT", "NU", "YT"].map((state) => ({ state, pct: 5, name: "GST", type: "gst" }))
];
const PROVINCE_NAMES = { ON: "Ontario", NS: "Nova Scotia", NB: "New Brunswick", NL: "Newfoundland and Labrador", PE: "Prince Edward Island", AB: "Alberta", BC: "British Columbia", MB: "Manitoba", QC: "Quebec", SK: "Saskatchewan", NT: "Northwest Territories", NU: "Nunavut", YT: "Yukon" };
const STRIPE_VERSION = "2024-06-20";
let cachedTaxRateIds = null;
let promoId = null;

async function stripe(secretKey, method, path, params) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": STRIPE_VERSION },
    body: params ? new URLSearchParams(params) : undefined
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function taxRateIds(secretKey) {
  if (cachedTaxRateIds) return cachedTaxRateIds;
  const existing = {};
  const list = await stripe(secretKey, "GET", "tax_rates?active=true&limit=100");
  if (!list.ok) throw new Error(`tax_rates list: ${list.data?.error?.message || list.status}`);
  for (const rate of list.data.data || []) if (rate.metadata?.tjc_key) existing[rate.metadata.tjc_key] = rate.id;
  const ids = {};
  for (const r of TAX_RATES) {
    const key = `CA-${r.state}-${r.pct}`;
    if (existing[key]) { ids[r.state] = existing[key]; continue; }
    const created = await stripe(secretKey, "POST", "tax_rates", {
      display_name: r.name,
      percentage: String(r.pct),
      inclusive: "false",
      country: "CA",
      state: r.state,
      jurisdiction: PROVINCE_NAMES[r.state],
      tax_type: r.type,
      description: `${r.name} ${r.pct}% ${PROVINCE_NAMES[r.state]}`,
      "metadata[tjc_key]": key
    });
    if (!created.ok) throw new Error(`tax_rate ${key}: ${created.data?.error?.message || created.status}`);
    ids[r.state] = created.data.id;
  }
  cachedTaxRateIds = ids;
  return ids;
}

async function ensurePrivateCode(secretKey) {
  if (promoId) return promoId;
  const coupon = await stripe(secretKey, "GET", "coupons/PRIVATE10");
  if (!coupon.ok) {
    const made = await stripe(secretKey, "POST", "coupons", { id: "PRIVATE10", percent_off: "10", duration: "once", name: "Private list 10%" });
    if (!made.ok) throw new Error(`coupon: ${made.data?.error?.message || made.status}`);
  }
  const promo = await stripe(secretKey, "GET", "promotion_codes?code=PRIVATE10&active=true&limit=1");
  if (!promo.ok) throw new Error(`promotion_codes list: ${promo.data?.error?.message || promo.status}`);
  // A first version of the code carried Stripe's "first-time customer" restriction,
  // which guest checkout cannot satisfy; retire it and use an unrestricted one.
  let usable = (promo.data.data || []).filter((pc) => !pc.restrictions?.first_time_transaction);
  for (const pc of (promo.data.data || []).filter((x) => x.restrictions?.first_time_transaction)) {
    await stripe(secretKey, "POST", `promotion_codes/${pc.id}`, { active: "false" });
  }
  if (!usable.length) {
    const made = await stripe(secretKey, "POST", "promotion_codes", { coupon: "PRIVATE10", code: "PRIVATE10" });
    if (!made.ok) throw new Error(`promotion_code: ${made.data?.error?.message || made.status}`);
    usable = [made.data];
  }
  promoId = usable[0].id;
  return promoId;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method not allowed." });

  if (catalog.checkoutMode !== "stripe") {
    return json(409, {
      code: "ORDER_CONFIRMATION_REQUIRED",
      message: "Orders are confirmed in writing before payment. Please send your bag as an order request — it has been kept for you."
    });
  }
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return json(503, { message: "Card checkout is not configured yet. Please send an order request instead." });

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { message: "Invalid request." }); }
  const items = Array.isArray(body.items) ? body.items.slice(0, 25) : [];
  if (!items.length) return json(400, { message: "Your bag is empty." });

  const lines = [];
  for (const item of items) {
    const line = priceLine(item);
    if (line.error) return json(400, { message: line.error });
    lines.push(line);
  }
  const currencies = new Set(lines.map((l) => l.product.currency));
  if (currencies.size > 1) return json(400, { message: "Your bag mixes currencies — please send an order request so we can confirm it with you." });
  const currency = [...currencies][0].toLowerCase();

  const shipTo = typeof body.shipTo === "string" ? body.shipTo.toUpperCase() : "";
  if (shipTo !== "US" && !PROVINCE_NAMES[shipTo]) return json(400, { message: "Please choose where your order ships to." });

  let rateIds;
  try {
    rateIds = await taxRateIds(secretKey);
    var privateCodeId = await ensurePrivateCode(secretKey);
  } catch (error) {
    console.error("Stripe setup failed:", error.message);
    return json(502, { message: "Stripe could not start checkout. Please try again or send an order request.", detail: String(error.message).slice(0, 200) });
  }

  const origin = process.env.URL || `https://${event.headers.host}`;
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("success_url", `${origin}/order/success/?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${origin}/shop/`);
  form.set("billing_address_collection", "required");
  form.set("shipping_address_collection[allowed_countries][0]", shipTo === "US" ? "US" : "CA");
  form.set("metadata[ship_to]", shipTo === "US" ? "United States" : PROVINCE_NAMES[shipTo]);
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (code && code !== "PRIVATE10") return json(400, { code: "BAD_CODE", message: "That code isn't valid. Please check it, or leave the box empty." });
  if (code) form.set("discounts[0][promotion_code]", privateCodeId);

  form.set("customer_creation", "always");
  lines.forEach((l, i) => {
    if (shipTo !== "US") form.set(`line_items[${i}][tax_rates][0]`, rateIds[shipTo]);
    form.set(`line_items[${i}][quantity]`, String(l.quantity));
    form.set(`line_items[${i}][price_data][currency]`, currency);
    form.set(`line_items[${i}][price_data][unit_amount]`, String(Math.round(l.unit * 100)));
    form.set(`line_items[${i}][price_data][product_data][name]`, l.product.name);
    if (l.described.length) form.set(`line_items[${i}][price_data][product_data][description]`, l.described.join(" · ").slice(0, 500));
    if (l.product.image) form.set(`line_items[${i}][price_data][product_data][images][0]`, l.product.image);
    form.set(`metadata[item_${i}]`, `${l.quantity} x ${l.product.name}${l.described.length ? ` (${l.described.join(", ")})` : ""}`.slice(0, 480));
  });

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": STRIPE_VERSION },
    body: form
  });
  const session = await response.json().catch(() => ({}));
  if (!response.ok || !session.url) console.error("Stripe session failed:", session?.error?.message || response.status);
  if (!response.ok || !session.url) return json(502, { message: "Stripe could not start checkout. Please try again or send an order request.", detail: String(session?.error?.message || response.status).slice(0, 200) });
  return json(200, { url: session.url, id: session.id });
};
