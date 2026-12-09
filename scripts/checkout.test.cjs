const assert = require("node:assert/strict");
const { test } = require("node:test");
const catalog = require("../netlify/functions/lib/catalog.json");
const { handler } = require("../netlify/functions/create-checkout-session.js");

test("card checkout accepts the full bag or rejects it before contacting Stripe", async (t) => {
  const originalMode = catalog.checkoutMode;
  const originalKey = process.env.STRIPE_SECRET_KEY;
  t.after(() => {
    catalog.checkoutMode = originalMode;
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
  });
  process.env.STRIPE_SECRET_KEY = "local-test";
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    const route = new URL(url).pathname;
    if (route === "/v1/tax_rates") return Response.json(options.method === "GET" ? { data: [] } : { id: "txr_test" });
    if (route === "/v1/coupons/PRIVATE10") return Response.json({ id: "PRIVATE10" });
    if (route === "/v1/promotion_codes") return Response.json({ data: [{ id: "promo_test" }] });
    assert.equal(route, "/v1/checkout/sessions");
    return Response.json({ id: "cs_test_sample", url: "https://example.invalid/checkout" });
  });
  const submit = (items) => handler({
    httpMethod: "POST", headers: { host: "localhost" }, body: JSON.stringify({ items, shipTo: "ON", code: "PRIVATE10" })
  });
  // Use separate engravings to model distinct lines of the same product.
  const lines = Array.from({ length: 26 }, (_, i) => ({
    slug: "signature-monogram-ring",
    quantity: 1,
    options: { Initials: String.fromCharCode(65 + i), "Ring size": "7" }
  }));
  catalog.checkoutMode = "request";
  assert.equal((await submit(lines.slice(0, 1))).statusCode, 409);
  catalog.checkoutMode = "stripe";
  assert.equal((await submit(lines)).statusCode, 400);
  assert.equal(fetch.mock.callCount(), 0);

  const estate = (finish) => ({ slug: "classic-tennis-necklace-estate-collection", quantity: 1, options: { Metal: finish } });
  assert.equal((await submit([estate("14K White Gold"), estate("14K Yellow Gold")])).statusCode, 400);
  assert.equal(fetch.mock.callCount(), 0);

  const accepted = lines.slice(0, 25);
  assert.equal((await submit(accepted)).statusCode, 200);
  const sessions = fetch.mock.calls.filter(call => call.arguments[0].endsWith("/checkout/sessions"));
  assert.equal(sessions.length, 1);
  const form = sessions[0].arguments[1].body;
  assert.equal(form.get("shipping_address_collection[allowed_countries][0]"), "CA");
  assert.equal(form.get("line_items[0][tax_rates][0]"), "txr_test");
  assert.equal(form.get("discounts[0][promotion_code]"), "promo_test");
  const quantities = [...form.keys()].filter((key) => key.endsWith("[quantity]"));
  assert.equal(quantities.length, accepted.length);
  for (const [i, line] of accepted.entries()) {
    assert.equal(form.get(`line_items[${i}][quantity]`), String(line.quantity));
    assert.ok(form.get(`line_items[${i}][price_data][product_data][description]`).includes(`Initials: ${line.options.Initials}`));
  }
});
