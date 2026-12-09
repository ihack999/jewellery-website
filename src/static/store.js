import { validate, submitForm, sendingForms } from "./forms.mjs";
import { optionFields, renderCardSwatches } from "./option-fields.mjs";
import { resolveSelection, quantityGroup, createMoney, slugify } from "./selection.mjs";

/* Storefront behaviour: header, menus, search, wishlist, bag, product options,
   filters, carousels, forms. No dependencies. Everything is progressive — the
   HTML works without it. */
(() => {
  "use strict";
  const S = window.STORE || {};
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const money = createMoney(S.locale || "en-CA", S.currency || "CAD");

  const storage = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } }
  };

  let catalogPromise;
  function catalog() {
    catalogPromise ||= fetch(S.catalog || "/products.json")
      .then(async (response) => {
        if (!response.ok) throw new Error("Catalogue unavailable");
        const products = await response.json();
        if (!Array.isArray(products)) throw new Error("Invalid catalogue");
        return products;
      })
      .catch(() => {
        catalogPromise = null;
        return null;
      });
    return catalogPromise;
  }
  const findProduct = async (slug) => (await catalog())?.find((p) => p.slug === slug);

  const ICON = {
    heart: '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/></svg>',
    check: '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    minus: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 12h14"/></svg>',
    plus: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    chevron: '<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    camera: '<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.2L9 5.5h6L16.8 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.6"/></svg>',
    info: '<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.1"/></svg>'
  };

  // ------------------------------------------------------------------ toasts
  function toast(message, { image = "", action = null, timeout = 4200 } = {}) {
    const host = $("[data-toasts]");
    if (!host) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = `${image ? `<img src="${esc(image)}" alt="">` : ""}<span>${esc(message)}</span>`;
    if (action) {
      const a = document.createElement(action.href ? "a" : "button");
      a.textContent = action.label;
      if (action.href) a.href = action.href; else { a.type = "button"; a.addEventListener("click", action.onClick); }
      el.append(a);
    }
    host.append(el);
    setTimeout(() => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 320); }, timeout);
  }
  window.tjToast = (msg, opts) => toast(msg, opts);

  // ------------------------------------------------------- overlays / focus
  const openLayers = [];
  const inertSiblings = new Set();
  function focusables(root) {
    return $$('a[href], button:enabled, input:enabled:not([type="hidden"]), select:enabled, textarea:enabled, summary, [tabindex]', root)
      .filter((el) => el.tabIndex >= 0 && el.getClientRects().length && getComputedStyle(el).visibility === "visible");
  }
  function syncLayers() {
    for (const sibling of inertSiblings) sibling.inert = false;
    inertSiblings.clear();
    const top = openLayers.at(-1);
    document.body.classList.toggle("is-locked", Boolean(top));
    if (!top) return;
    for (let node = top.el; node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || sibling === top.scrim || sibling.inert) continue;
        sibling.inert = true;
        inertSiblings.add(sibling);
      }
    }
  }
  function openLayer(el, { onClose, initialFocus, returnFocus = document.activeElement, persistent = false, scrim } = {}) {
    if (!el || openLayers.some((layer) => layer.el === el)) return;
    const layer = { el, onClose, persistent, scrim, returnFocus, zIndex: el.style.zIndex };
    el.hidden = false;
    el.style.zIndex = String(150 + openLayers.length);
    openLayers.push(layer);
    syncLayers();
    const panel = el.querySelector('[role="dialog"]') || el;
    (initialFocus || focusables(panel)[0] || panel).focus({ preventScroll: true });
    return layer;
  }
  function closeLayer(el) {
    const i = openLayers.findIndex((l) => l.el === el);
    if (i < 0) return;
    const [layer] = openLayers.splice(i, 1);
    if (!layer.persistent) el.hidden = true;
    el.style.zIndex = layer.zIndex;
    layer.onClose?.();
    syncLayers();
    if (i === openLayers.length) {
      layer.returnFocus?.focus?.({ preventScroll: true });
    }
  }
  document.addEventListener("keydown", (e) => {
    const top = openLayers[openLayers.length - 1];
    if (!top) return;
    if (e.key === "Escape") { e.preventDefault(); closeLayer(top.el); }
    if (e.key === "Tab") {
      const items = focusables(top.el);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!items.includes(active) || (e.shiftKey ? active === first : active === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
  });

  // ------------------------------------------------------------------ header
  function setupHeader() {
    const header = $("[data-header]");
    if (!header) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--header-h", `${header.offsetHeight}px`);
    measure();
    addEventListener("resize", measure, { passive: true });

    let lastY = scrollY;
    let ticking = false;
    const toolbar = $("[data-toolbar]");
    addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = scrollY;
        const megaOpen = $(".primary-nav__link[aria-expanded='true']");
        const down = y > lastY + 4;
        const up = y < lastY - 4;
        if (y > 420 && down && !megaOpen && !openLayers.length) header.classList.add("is-hidden");
        else if (up || y < 200) header.classList.remove("is-hidden");
        header.classList.toggle("is-scrolled", y > 8);
        if (toolbar) {
          toolbar.style.top = header.classList.contains("is-hidden") ? "0px" : `${header.offsetHeight}px`;
          toolbar.classList.toggle("is-stuck", toolbar.getBoundingClientRect().top <= header.offsetHeight + 1);
        }
        lastY = y;
        ticking = false;
      });
    }, { passive: true });

    // Mega menus: hover intent on desktop, click/keyboard everywhere.
    $$("[data-mega]").forEach((item) => {
      const link = item.querySelector(".primary-nav__link");
      const panel = item.querySelector("[data-mega-panel]");
      let timer;
      const open = () => {
        clearTimeout(timer);
        $$("[data-mega]").forEach((other) => other !== item && close(other));
        panel.hidden = false;
        link.setAttribute("aria-expanded", "true");
      };
      const close = (target = item) => {
        const l = target.querySelector(".primary-nav__link");
        const p = target.querySelector("[data-mega-panel]");
        if (p) p.hidden = true;
        l?.setAttribute("aria-expanded", "false");
      };
      item.addEventListener("mouseenter", () => { clearTimeout(timer); timer = setTimeout(open, 90); });
      item.addEventListener("mouseleave", () => { clearTimeout(timer); timer = setTimeout(() => close(), 160); });
      link.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === " ") { e.preventDefault(); open(); panel.querySelector("a")?.focus(); }
      });
      item.addEventListener("focusout", (e) => { if (!item.contains(e.relatedTarget)) close(); });
      item.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); link.focus(); } });
      link.addEventListener("click", (e) => {
        if (matchMedia("(hover: none)").matches && panel.hidden) { e.preventDefault(); open(); }
      });
    });
  }

  function setupAnnouncements() {
    const bar = $("[data-announce]");
    if (!bar) return;
    const items = $$(".announce__item", bar);
    if (items.length < 2) { $$(".announce__btn", bar).forEach((b) => (b.hidden = true)); return; }
    let i = 0;
    let timer;
    const show = (n) => {
      items[i].hidden = true; items[i].classList.remove("is-active");
      i = (n + items.length) % items.length;
      items[i].hidden = false; items[i].classList.add("is-active");
    };
    const stop = () => clearInterval(timer);
    const start = () => {
      stop();
      if (!reduceMotion && !bar.matches(":hover") && !bar.contains(document.activeElement)) {
        timer = setInterval(() => show(i + 1), 5000);
      }
    };
    $("[data-announce-next]", bar).addEventListener("click", () => { show(i + 1); start(); });
    $("[data-announce-prev]", bar).addEventListener("click", () => { show(i - 1); start(); });
    bar.addEventListener("mouseenter", stop);
    bar.addEventListener("mouseleave", start);
    bar.addEventListener("focusin", stop);
    bar.addEventListener("focusout", (event) => { if (!bar.contains(event.relatedTarget)) requestAnimationFrame(start); });
    start();
  }

  function setupDrawers() {
    const menu = $('[data-drawer="menu"]');
    const cartDrawer = $('[data-drawer="cart"]');
    $$("[data-menu-open]").forEach((b) => b.addEventListener("click", () => {
      if (openLayer(menu, { returnFocus: b, onClose: () => b.setAttribute("aria-expanded", "false") })) b.setAttribute("aria-expanded", "true");
    }));
    const cartButtons = $$("[data-cart-open]");
    cartButtons.forEach((b) => b.addEventListener("click", () => openCart(b)));
    $$("[data-drawer]").forEach((d) => d.addEventListener("click", (e) => {
      if (e.target.closest("[data-drawer-close], .mobile-nav a[href]")) closeLayer(d);
    }));
    window.openCart = openCart;
    function openCart(returnFocus) {
      cart = readCart();
      renderCart();
      showCartStep("bag");
      if (cart.length) refreshEstimate();
      if (openLayer(cartDrawer, { returnFocus, onClose: () => cartButtons.forEach((button) => button.setAttribute("aria-expanded", "false")) })) {
        cartButtons.forEach((button) => button.setAttribute("aria-expanded", "true"));
      }
    }
  }

  // ------------------------------------------------------------ card markup
  function cardHtml(p) {
    return `<article class="card${p.availability === "sold" ? " card--sold" : ""}" data-product-card data-slug="${esc(p.slug)}">
      <div class="card__frame">
        <a class="card__media" href="${esc(p.url)}" tabindex="-1" aria-hidden="true">
          <img class="card__img" src="${esc(p.image)}" alt="" loading="lazy"${p.cardFit === "contain" ? ' style="object-fit:contain"' : ""}>
          ${p.hover ? `<img class="card__img card__img--hover" src="${esc(p.hover)}" alt="" loading="lazy">` : ""}
        </a>
        ${p.badge ? `<span class="badge${p.availability === "sold" ? " badge--sold" : /estate|rare/i.test(p.badge) ? " badge--estate" : ""}">${esc(p.badge)}</span>` : ""}
        <button type="button" class="card__wish" data-wish="${esc(p.slug)}" aria-pressed="${wishlist.has(p.slug)}" aria-label="Save ${esc(p.name)} to wishlist">${ICON.heart}</button>
        <button type="button" class="card__quick" data-quick-view="${esc(p.slug)}">Quick view</button>
      </div>
      <div class="card__body">
        <h3 class="card__title"><a href="${esc(p.url)}">${esc(p.name)}</a></h3>
        <p class="card__price${p.price === null || p.availability === "sold" ? " price--quiet" : ""}">${productPriceHtml(p)}</p>
        ${renderCardSwatches(p.swatches, esc)}
      </div>
    </article>`;
  }

  // --------------------------------------------------------------- wishlist
  const WISH_KEY = "store.wishlist";
  let wishlist = new Set();
  let wishInMemory = false;
  function readWishlist() {
    if (wishInMemory) return wishlist;
    const saved = storage.get(WISH_KEY, []);
    return new Set(Array.isArray(saved) ? saved.filter((slug) => typeof slug === "string") : []);
  }
  function refreshWishlist() {
    wishlist = readWishlist();
    syncWish();
    renderWishlistPage();
  }
  function syncWish() {
    $$("[data-wish]").forEach((b) => b.setAttribute("aria-pressed", String(wishlist.has(b.dataset.wish))));
    $$("[data-wish-count]").forEach((c) => { c.textContent = wishlist.size; c.hidden = wishlist.size === 0; });
  }
  function setupWishlist() {
    refreshWishlist();
    window.addEventListener("storage", (event) => { if (!event.key || event.key === WISH_KEY) refreshWishlist(); });
    window.addEventListener("pageshow", refreshWishlist);
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-wish]");
      if (!btn) return;
      e.preventDefault();
      const slug = btn.dataset.wish;
      const adding = btn.getAttribute("aria-pressed") !== "true";
      const commit = () => {
        wishlist = readWishlist();
        if (adding) wishlist.add(slug); else wishlist.delete(slug);
        try { localStorage.setItem(WISH_KEY, JSON.stringify([...wishlist])); } catch { wishInMemory = true; }
        syncWish();
      };
      if (navigator.locks) await navigator.locks.request(WISH_KEY, commit); else commit();
      btn.animate?.([{ transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 280 });
      const p = await findProduct(slug);
      toast(adding ? `Saved ${p?.name || "piece"} to your wishlist` : "Removed from wishlist", { image: adding ? p?.image : "", action: adding ? { label: "View", href: "/wishlist/" } : null, timeout: 2600 });
      if ($("[data-wishlist-grid]")) renderWishlistPage();
    });
  }
  async function renderWishlistPage() {
    const grid = $("[data-wishlist-grid]");
    if (!grid) return;
    const products = await catalog();
    if (!products) {
      grid.textContent = "Your wishlist couldn’t load. Refresh the page to try again.";
      return;
    }
    const items = products.filter((p) => wishlist.has(p.slug));
    grid.innerHTML = items.map(cardHtml).join("");
    $("[data-wishlist-empty]").hidden = items.length > 0;
    const share = $("[data-wishlist-share]");
    if (share) share.hidden = !items.length;
    const mail = $("[data-wishlist-email]");
    if (mail && items.length) {
      const body = `Hello,\n\nI'd love to hear more about these pieces:\n\n${items.map((p) => `• ${p.name} — ${location.origin}${p.url}`).join("\n")}\n\nThank you!`;
      mail.href = `mailto:${S.email}?subject=${encodeURIComponent("My wishlist")}&body=${encodeURIComponent(body)}`;
    }
  }

  // -------------------------------------------------------------------- bag
  const CART_KEY = "store.bag";
  let cart = [];
  let requestedLines;
  let requestedSignature;
  let estimateError = "";
  let estimateRefresh;
  let reviewingRequest = false;
  let persistCart = true;
  function hasSavedEstimate(line) {
    return Number.isFinite(line.unit) && line.unit >= 0 && typeof line.currency === "string" && /^[A-Z]{3}$/.test(line.currency);
  }
  function readCart() {
    if (persistCart) {
      try {
        const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
        return Array.isArray(saved) ? saved.filter((line) =>
          typeof line?.slug === "string" && typeof line.key === "string" && Number.isSafeInteger(line.qty) && line.qty > 0
        ).map((line) => ({ ...line, options: line.options && typeof line.options === "object" ? line.options : {} })) : [];
      } catch { /* storage is unavailable */ }
    }
    return cart;
  }
  cart = readCart();
  // Old saved bags used the option key as identity. New lines also distinguish
  // an item that was removed and subsequently added again during checkout.
  const lineId = (line) => line.id || line.key;
  function changeCart(change) {
    const commit = () => {
      cart = readCart();
      const before = JSON.stringify(cart);
      change(cart);
      if (persistCart && JSON.stringify(cart) !== before) {
        try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }
        catch { persistCart = false; }
      }
      renderCart();
    };
    return navigator.locks ? navigator.locks.request(CART_KEY, commit) : commit();
  }
  function snapshotCart() {
    return new Map(cart.map((line) => [lineId(line), line.qty]));
  }
  function subtractQuantities(lines, quantityFor) {
    for (let i = lines.length - 1; i >= 0; i--) {
      lines[i].qty -= quantityFor(lines[i]) || 0;
      if (lines[i].qty <= 0) lines.splice(i, 1);
    }
  }
  function syncCartCount() {
    const n = cart.reduce((a, l) => a + l.qty, 0);
    $$("[data-cart-count]").forEach((c) => { c.textContent = n; c.hidden = n === 0; });
    const inline = $("[data-cart-count-inline]");
    if (inline) inline.textContent = n ? `(${n})` : "";
  }
  function lineKey(slug, options) { return `${slug}::${JSON.stringify(options)}`; }
  function addToCart(p, options, qty = 1) {
    const decision = resolveSelection(p, options, qty);
    if (decision.enquiry || decision.errors.length) { toast(decision.errors[0] || "Please enquire about this piece."); return; }
    const unit = decision.unit;
    const key = lineKey(p.slug, options);
    return changeCart((lines) => {
      const existing = lines.find((line) => line.key === key);
      if (p.inventoryId && lines.some((line) => line.slug === p.slug || line.inventoryId === p.inventoryId)) {
        toast("This one-of-a-kind piece is already in your bag. Remove it first to change the finish.");
        return;
      }
      if (existing) {
        existing.qty = Math.min(p.maxQuantity || 5, existing.qty + qty);
        return;
      }
      const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      lines.push({ id, key, slug: p.slug, inventoryId: p.inventoryId, choices: choiceIds(decision), name: p.name, url: selectionUrl(p, options), image: p.images[decision.imageIndex]?.src || p.image, currency: p.currency, unit, options, qty: Math.min(p.maxQuantity || 5, qty), max: p.maxQuantity || 5 });
    });
  }
  function choiceIds(decision) {
    return Object.fromEntries(decision.entries.map(({ id, value }) => [id, value]));
  }
  function productPriceHtml(p, options) {
    if (p.price === null || p.availability === "sold") return esc(p.priceText);
    const selected = p.options.flatMap((o) => o.values?.filter((v) => v.value === options?.[o.name]) || []);
    const sale = selected.find((v) => v.salePercent !== undefined)?.salePercent ?? p.salePercent;
    const text = options && p.options.some((o) => o.values?.some((v) => v.add))
      ? (p.priceFrom ? "From " : "") + money(resolveSelection(p, options).unit, p.currency)
      : p.priceText;
    const compare = p.compareAtPrice ? ` <s class="price__compare">${esc(money(p.compareAtPrice, p.currency))}</s>` : "";
    return `${esc(text)}${compare}${sale ? ` <span class="price__sale">${esc(sale)}% off</span>` : ""}`;
  }
  function reconcileLine(line, product, quantities) {
    if (!product) {
      line.issue = "This piece is no longer listed.";
      return;
    }
    const chosen = { ...line.options };
    if (line.choices) {
      for (const id of Object.keys(line.choices)) {
        if (!product.options.some((o) => o.id === id)) {
          line.issue = "An option on this piece has changed.";
          return;
        }
      }
      // The stored ids survive changes to option headings.
      for (const key of Object.keys(chosen)) delete chosen[key];
      for (const o of product.options) chosen[o.name] = line.choices[o.id] || "";
    } else {
      // Early bags stored headings. A heading-derived id can still identify the option after a rename.
      for (const name of Object.keys(chosen)) {
        const option = product.options.find((o) => o.id === slugify(name));
        if (option && !Object.hasOwn(chosen, option.name) && !product.options.some((o) => o.name === name)) {
          chosen[option.name] = chosen[name];
          delete chosen[name];
        }
      }
    }
    const decision = resolveSelection(product, chosen, line.qty);
    const group = quantityGroup(product, decision.entries);
    const total = (quantities.get(group) || 0) + line.qty;
    quantities.set(group, total);
    line.max = product.maxQuantity;
    line.inventoryId = product.inventoryId;
    line.issue = decision.errors[0] || (decision.enquiry ? "This selection now needs a personal quote." : "");
    if (total > product.maxQuantity) line.issue = `Choose up to ${product.maxQuantity} for this piece or configuration.`;
    if (line.issue) return;
    if (line.unit !== decision.unit || line.currency !== product.currency) {
      const current = money(decision.unit, product.currency);
      line.change = hasSavedEstimate(line) ? `Unit estimate changed from ${money(line.unit, line.currency)} to ${current}.` : `Please review the current unit estimate of ${current}.`;
    }
    line.unit = decision.unit;
    line.currency = product.currency;
    line.name = product.name;
    line.url = selectionUrl(product, chosen);
    line.image = product.images[decision.imageIndex]?.src || product.image;
    line.choices = choiceIds(decision);
    line.optionLabels = Object.fromEntries(decision.entries.map((e) => [e.name, e.label]));
    // Preserve the original identity of bags created before line ids existed.
    line.id ||= line.key;
    line.options = chosen;
    line.key = lineKey(product.slug, chosen);
  }

  function refreshEstimate() {
    if (estimateRefresh) return estimateRefresh;
    estimateRefresh = (async () => {
      try {
        const response = await fetch("/products.json", { cache: "no-store" });
        if (!response.ok) throw new Error();
        const products = new Map((await response.json()).map((p) => [p.slug, p]));
        const quantities = new Map();
        estimateError = "";
        await changeCart((lines) => { for (const line of lines) reconcileLine(line, products.get(line.slug), quantities); });
        return true;
      } catch {
        estimateError = "Current estimates could not be checked. Your bag is saved. Try again to continue.";
        renderCart();
        return false;
      }
    })().finally(() => { estimateRefresh = null; });
    return estimateRefresh;
  }

  function requestSignature() {
    return JSON.stringify(cart.map((l) => [lineId(l), l.qty, l.unit, l.currency, l.options, l.issue || "", l.change || ""]));
  }

  function totals() {
    const byCurrency = {};
    if (cart.some((l) => l.issue || !hasSavedEstimate(l))) return "Review your selections";
    cart.forEach((l) => { byCurrency[l.currency] = (byCurrency[l.currency] || 0) + l.unit * l.qty; });
    return Object.entries(byCurrency).map(([c, amt]) => money(amt, c)).join(" + ") || money(0);
  }
  function renderCart() {
    const list = $("[data-cart-lines]");
    if (!list) return;
    const requesting = !$("[data-cart-request]").hidden;
    const done = !$("[data-cart-done]").hidden;
    if (requesting && !cart.length) showCartStep("bag");
    $("[data-cart-empty]").hidden = done || cart.length > 0;
    $("[data-cart-foot]").hidden = done || requesting || !cart.length;
    const notice = $("[data-cart-notice]");
    notice.textContent = cart.length ? estimateError : "";
    $("[data-cart-accept]").hidden = !cart.some((l) => l.change && !l.issue);
    list.innerHTML = cart.map((l, i) => `<li class="cart-line">
      <span class="cart-line__img"><img src="${esc(l.image)}" alt=""></span>
      <div>
        <div class="cart-line__top"><a class="cart-line__name" href="${esc(/^\/(?!\/)[^\\]*$/.test(l.url) ? l.url : "/products/" + encodeURIComponent(l.slug) + "/")}">${esc(l.name)}</a><span class="cart-line__price">${l.issue || !hasSavedEstimate(l) ? "Needs review" : money(l.unit * l.qty, l.currency)}</span></div>
        ${l.change ? `<p>${esc(l.change)}</p>` : ""}
        ${l.issue ? `<p>${esc(l.issue)} <button type="button" class="btn btn--link" data-line-enquiry="${i}">Ask the atelier</button></p>` : ""}
        <div class="cart-line__opts">${Object.entries(l.optionLabels || l.options).filter(([, v]) => v).map(([k, v]) => `<span>${esc(k)}: ${esc(v)}</span>`).join("")}</div>
        <div class="cart-line__bottom">
          <div class="qty" aria-label="Quantity">
            <button type="button" data-qty="${i}" data-delta="-1" aria-label="Decrease quantity"${l.qty <= 1 ? " disabled" : ""}>${ICON.minus}</button>
            <span aria-live="polite">${l.qty}</span>
            <button type="button" data-qty="${i}" data-delta="1" aria-label="Increase quantity"${l.qty >= l.max ? " disabled" : ""}>${ICON.plus}</button>
          </div>
          <button type="button" class="cart-line__remove" data-remove="${i}">Remove</button>
        </div>
      </div>
    </li>`).join("");
    $("[data-cart-total]").textContent = totals();
    syncCartCount();
  }
  function showCartStep(step, focus = false) {
    const form = $("[data-cart-request]");
    const lines = $("[data-cart-lines]");
    const foot = $("[data-cart-foot]");
    if (!form) return;
    const done = $("[data-cart-done]");
    const requesting = step === "request" && cart.length > 0;
    const confirmed = step === "done";
    form.hidden = !requesting;
    done.hidden = !confirmed;
    lines.hidden = requesting || confirmed;
    $("[data-cart-empty]").hidden = requesting || confirmed || cart.length > 0;
    foot.hidden = requesting || confirmed || !cart.length;
    if (requesting) {
      requestedLines = snapshotCart();
      requestedSignature = requestSignature();
      $("[name=order-items]", form).value = JSON.stringify(cart.map((l) => ({ slug: l.slug, inventoryId: l.inventoryId, options: l.choices, quantity: l.qty, unitEstimate: l.unit, currency: l.currency })));
      $("[data-cart-order-field]").value = cart.map((line) => {
        const options = Object.entries(line.optionLabels || line.options).filter(([, value]) => value)
          .map(([name, value]) => `${name}: ${value}`).join(", ");
        const label = options ? `${line.name} (${options})` : line.name;
        return `${line.qty} × ${label} — ${money(line.unit * line.qty, line.currency)} — ${location.origin}${line.url}`;
      }).join("\n");
      $("[data-cart-total-field]").value = totals();
      $("input[required]", form)?.focus();
    } else if (confirmed) {
      done.focus();
    } else if (focus) {
      $(cart.length ? "[data-cart-checkout]" : "[data-cart-empty] a")?.focus();
    }
  }
  function setupCart() {
    syncCartCount();
    const drawer = $('[data-drawer="cart"]');
    if (!drawer) return;
    const refresh = () => {
      cart = readCart();
      if (drawer.hidden) syncCartCount(); else renderCart();
    };
    window.addEventListener("storage", (event) => {
      if (event.key === CART_KEY || event.key === null) refresh();
    });
    window.addEventListener("pageshow", refresh);
    drawer.addEventListener("click", async (e) => {
      const q = e.target.closest("[data-qty]");
      const r = e.target.closest("[data-remove]");
      if (e.target.closest("[data-cart-accept]")) {
        const reviewed = new Map(cart.map((l) => [lineId(l), l.change]));
        if (!await refreshEstimate()) return;
        await changeCart((lines) => {
          for (const l of lines) if (!l.issue && l.change === reviewed.get(lineId(l))) delete l.change;
        });
        $("[data-cart-checkout]").focus();
      }
      const ask = e.target.closest("[data-line-enquiry]");
      if (ask) {
        const line = cart[Number(ask.dataset.lineEnquiry)];
        if (line) openEnquiry(line, line.options, ask);
      }
      if (q) {
        const line = cart[Number(q.dataset.qty)];
        if (!line) return;
        const id = lineId(line);
        const delta = q.dataset.delta;
        await changeCart((lines) => {
          const current = lines.find((item) => lineId(item) === id);
          if (current) current.qty = Math.max(1, Math.min(current.max, current.qty + Number(delta)));
        });
        const index = String(cart.findIndex((item) => lineId(item) === id));
        const controls = $$('[data-qty]', drawer).filter((button) => button.dataset.qty === index && !button.disabled);
        (controls.find((button) => button.dataset.delta === delta) || controls[0])?.focus({ preventScroll: true });
      }
      if (r) {
        const index = Number(r.dataset.remove);
        const line = cart[index];
        if (!line) return;
        const id = lineId(line);
        await changeCart((lines) => {
          const current = lines.findIndex((item) => lineId(item) === id);
          if (current >= 0) lines.splice(current, 1);
        });
        const removeButtons = $$("[data-remove]", drawer);
        (removeButtons[index] || removeButtons.at(-1) || $("[data-cart-empty] a", drawer))?.focus({ preventScroll: true });
      }
      if (e.target.closest("[data-cart-back]")) showCartStep("bag", true);
      if (e.target.closest("[data-cart-checkout]")) checkout();
    });
    const form = $("[data-cart-request]");
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!validate(form) || reviewingRequest) return;
      reviewingRequest = true;
      try {
        const verified = await refreshEstimate();
        cart = readCart();
        const submitted = requestedLines;
        if (!verified || !submitted || requestedSignature !== requestSignature() || cart.some((l) => l.issue || l.change)) {
          renderCart();
          showCartStep("bag", true);
          toast("Your bag changed. Review the pieces before sending your request.");
          return;
        }
        if (!await submitForm(form)) return;
        const requestWasOpen = !form.hidden;
        await changeCart((lines) => subtractQuantities(lines, (line) => submitted.get(lineId(line))));
        $("[data-cart-reference]").textContent = "Request reference " + form.elements["request-reference"].value;
        form.reset();
        const status = $("[data-form-status]", form);
        if (status) status.textContent = "";
        if (!drawer.hidden && requestWasOpen) showCartStep("done");
        else toast("Order request received");
      } finally { reviewingRequest = false; }
    });
  }
  async function checkout() {
    cart = readCart();
    if (!cart.length) { renderCart(); return; }
    const btn = $("[data-cart-checkout]");
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add("is-busy");
    try {
      if (!await refreshEstimate() || !cart.length) return;
      if (cart.some((l) => l.issue || l.change)) {
        toast("Review the changes in your bag before continuing.");
        return;
      }
      if ((S.checkout?.mode || "request") !== "stripe") { showCartStep("request"); return; }
      const submitted = snapshotCart();
      const res = await fetch("/.netlify/functions/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipTo: $("[data-cart-shipto]")?.value || "ON", code: ($("[data-cart-code]")?.value || "").trim(), items: cart.map((l) => ({ slug: l.slug, options: l.options, quantity: l.qty })) })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url && data.id) {
        await changeCart((lines) => {
          for (const line of lines) {
            const qty = submitted.get(lineId(line));
            if (qty) (line.checkouts ||= {})[data.id] = qty;
          }
        });
        location.assign(data.url);
        return;
      }
      toast(data.message || "Checkout is unavailable right now — please send an order request instead.");
      if (data.code === "BAD_CODE") return;
      showCartStep("request");
    } catch {
      toast("Checkout could not be reached. You can send an order request.");
      showCartStep("request");
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-busy");
    }
  }

  // --------------------------------------------------------- product forms
  function selectedOptions(form) {
    const out = {};
    $$("[data-option]", form).forEach((input) => {
      if (input.type === "radio") { if (input.checked) out[input.name] = input.value; }
      else out[input.name] = input.value.trim();
    });
    return out;
  }
  function selectionUrl(p, options) {
    const url = new URL(p.url, location.origin);
    for (const o of p.options) {
      if (o.type !== "text" && options[o.name]) url.searchParams.set("option-" + o.id, options[o.name]);
    }
    return url.pathname + url.search;
  }

  function bindProductForm(form, p, { onImage, params = new URLSearchParams() } = {}) {
    const addBtn = $("[data-add-to-bag]", form);
    const enqBtn = $("[data-enquire]", form);
    const note = $("[data-inquire-note]", form);
    const priceEls = $$("[data-price-display]", form.closest("[data-pdp], .quick") || document);
    const update = () => {
      const opts = selectedOptions(form);
      const inquire = resolveSelection(p, opts).enquiry;
      const scope = form.closest("[data-pdp], .quick");
      const more = scope?.querySelector(".quick__more");
      if (more) more.href = selectionUrl(p, opts);
      if (scope && p.tryon) {
        const url = new URL(p.tryon, location.origin);
        const selection = new URL(selectionUrl(p, opts), location.origin);
        for (const [key, value] of selection.searchParams) url.searchParams.set(key, value);
        const metal = form.querySelector("input[data-studio-metal]:checked")?.dataset.studioMetal;
        if (metal) url.searchParams.set("metal", metal);
        for (const link of $$("[data-tryon]", scope)) link.href = url.pathname + url.search + url.hash;
      }
      $$("[data-option-group]", form).forEach((fs) => {
        const checked = $("input:checked", fs);
        const label = $("[data-option-value]", fs);
        if (checked && label) label.textContent = checked.dataset.optionLabel || checked.value;
      });
      if (p.availability !== "sold") {
        if (addBtn) addBtn.hidden = inquire;
        // The enquiry stays on offer beside Add to bag (as a quieter ghost
        // button), so a priced piece can be asked about in one step.
        if (enqBtn) { enqBtn.hidden = false; enqBtn.classList.toggle("btn--solid", inquire); enqBtn.classList.toggle("btn--ghost", !inquire); }
        if (note) note.hidden = !(inquire && p.purchasable);
      }
      if (p.price !== null && p.availability !== "sold") {
        if (inquire && p.purchasable) priceEls.forEach((el) => (el.textContent = "Price on request"));
        else priceEls.forEach((el) => (el.innerHTML = productPriceHtml(p, opts)));
        const sticky = form.closest("[data-pdp]") && $("[data-sticky-atc]");
        const stickyPrice = sticky && $("[data-price-display]", sticky);
        if (stickyPrice) stickyPrice.innerHTML = inquire && p.purchasable ? "Price on request" : productPriceHtml(p, opts);
        const stickyAction = sticky && $("[data-sticky-action]", sticky);
        if (stickyAction) stickyAction.textContent = inquire ? "Enquire" : "Add to bag";
      }
      form.dataset.inquire = String(inquire);
    };
    form.addEventListener("change", (e) => {
      const input = e.target;
      if (input.matches("[data-option]")) {
        input.classList.remove("is-invalid");
        if (input.dataset.image !== undefined && input.checked) onImage?.(Number(input.dataset.image));
      }
      update();
    });
    form.addEventListener("input", (e) => {
      if (e.target.matches("[data-option-text][data-uppercase]")) e.target.value = e.target.value.toUpperCase();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (form.dataset.inquire === "true") { enqBtn?.click(); return; }
      if (!validate(form)) return;
      const opts = selectedOptions(form);
      await addToCart(p, opts, 1);
      if (form.closest("[data-quick-modal]")) closeLayer(form.closest("[data-quick-modal]"));
      window.openCart();
    });
    enqBtn?.addEventListener("click", () => openEnquiry(p, selectedOptions(form), enqBtn));
    for (const option of p.options) {
      const value = params.get("option-" + option.id);
      const input = form.elements.namedItem(option.name);
      if (!input || !option.values?.some((v) => v.value === value)) continue;
      input.value = value;
      const image = option.values.find((v) => v.value === value)?.image;
      if (image !== undefined) onImage?.(image);
    }
    update();
    return { update };
  }

  function openEnquiry(p, opts, trigger) {
    const modal = $("[data-enquire-modal]");
    const form = $("form", modal);
    if (sendingForms.has(form)) { toast("Your enquiry is being sent."); return; }
    if (form.elements.product.value !== p.name) form.reset();
    if (form.hidden) {
      $(".form-done", modal)?.remove();
      $("[data-form-status]", form).textContent = "";
      form.hidden = false;
    }
    $("#enq-title", modal).textContent = p.name;
    $("[data-enquire-image]", modal).src = p.image;
    form.elements.product.value = p.name;
    form.elements["product-slug"].value = p.slug;
    form.elements["product-url"].value = new URL(p.url, $('link[rel="canonical"]').href).href;
    const labels = Array.isArray(p.options)
      ? Object.fromEntries(resolveSelection(p, opts).entries.map((e) => [e.name, e.label]))
      : p.optionLabels || opts;
    const selection = Object.entries(labels).filter(([, value]) => value).map(([k, v]) => `${k}: ${v}`).join(", ");
    form.elements["selected-options"].value = selection;
    const summary = $("[data-enquire-summary]", modal);
    summary.textContent = selection;
    summary.hidden = !selection;
    openLayer(modal, { initialFocus: $("input[required]", form), returnFocus: trigger });
  }

  // ---------------------------------------------------------------- PDP
  async function setupProductPage() {
    const pdp = $("[data-pdp]");
    if (!pdp) return;
    const slug = pdp.dataset.slug;
    const p = JSON.parse($("[data-product-config]", pdp).textContent);
    const gallery = $("[data-gallery]", pdp);
    const track = $("[data-gallery-track]", gallery);
    const items = $$("[data-gallery-item]", track);
    const current = $("[data-gallery-current]", gallery);
    const prev = $("[data-gallery-prev]", gallery);
    const next = $("[data-gallery-next]", gallery);
    const mobileGallery = matchMedia("(max-width: 959px)");
    let activeItem = 0;
    const scrollToItem = (index) => {
      const item = items[index];
      if (item) track.scrollTo({ left: item.offsetLeft - track.offsetLeft, behavior: reduceMotion ? "auto" : "smooth" });
    };

    if (current) {
      const observer = new IntersectionObserver((entries) => {
        if (!mobileGallery.matches) return;
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < .6) continue;
          activeItem = items.indexOf(entry.target);
          current.textContent = activeItem + 1;
          prev.setAttribute("aria-disabled", String(activeItem === 0));
          next.setAttribute("aria-disabled", String(activeItem === items.length - 1));
        }
      }, { root: track, threshold: [.6] });
      items.forEach((item) => observer.observe(item));
      prev.addEventListener("click", () => scrollToItem(activeItem - 1));
      next.addEventListener("click", () => scrollToItem(activeItem + 1));
    }

    const goToImage = (index) => {
      const el = items.find((it) => Number(it.dataset.index) === index);
      if (!el) return;
      if (mobileGallery.matches) {
        scrollToItem(index);
      } else {
        const img = $("img", el);
        const lead = $("img", items[0]);
        if (img && lead && index !== 0) {
          // Swap into the lead position so the choice is visible without scrolling.
          const [src, srcset] = [img.currentSrc || img.src, img.srcset];
          lead.srcset = srcset; lead.src = src;
          lead.alt = p.images[index]?.alt || img.alt;
          lead.style.objectFit = p.images[index]?.fit || "cover";
          lead.animate?.([{ opacity: .4 }, { opacity: 1 }], { duration: 350 });
        } else if (index === 0 && lead) {
          lead.srcset = lead.dataset.origSrcset ?? lead.srcset; lead.src = lead.dataset.origSrc ?? lead.src;
          lead.alt = p.images[0].alt;
          lead.style.objectFit = p.images[0].fit || "cover";
        }
        const note = $(".gallery__note", items[0]);
        if (note) { note.textContent = p.images[index]?.note || ""; note.hidden = !note.textContent; }
        const zoom = $("[data-zoom]", items[0]);
        if (zoom) {
          zoom.dataset.zoom = index;
          zoom.setAttribute("aria-label", `Zoom image ${index + 1} of ${p.images.length}`);
        }
      }
    };
    const lead = $("img", items[0]);
    if (lead) { lead.dataset.origSrc = lead.src; lead.dataset.origSrcset = lead.srcset; }

    const form = $("[data-product-form]", pdp);
    if (form) {
      bindProductForm(form, p, { onImage: goToImage, params: new URLSearchParams(location.search) });
      try {
        const draft = JSON.parse(sessionStorage.getItem("store.quick-draft"));
        if (draft?.url === location.pathname + location.search) {
          for (const o of p.options.filter((o) => o.type === "text")) {
            if (typeof draft.text[o.id] === "string") form.elements[o.name].value = draft.text[o.id];
          }
        }
        sessionStorage.removeItem("store.quick-draft");
      } catch { /* Private browsing can disable session storage. */ }
    }
    // Quiet "Enquire about this piece" link under the price: opens the same
    // enquiry window, with whatever options are already chosen.
    $("[data-enquire-quick]", pdp)?.addEventListener("click", (e) => openEnquiry(p, form ? selectedOptions(form) : {}, e.currentTarget));

    // Lightbox
    const lb = $("[data-lightbox]");
    if (lb) {
      const sources = JSON.parse($("[data-lightbox-sources]", lb).innerHTML);
      const img = $("[data-lightbox-img]", lb);
      let at = 0;
      const show = (n) => { at = (n + sources.length) % sources.length; img.src = sources[at].src; img.alt = sources[at].alt; };
      pdp.addEventListener("click", (e) => {
        const z = e.target.closest("[data-zoom]");
        if (!z) return;
        show(Number(z.dataset.zoom));
        openLayer(lb, { initialFocus: $("[data-lightbox-close]", lb), returnFocus: z });
      });
      $("[data-lightbox-close]", lb).addEventListener("click", () => closeLayer(lb));
      $("[data-lightbox-prev]", lb).addEventListener("click", () => show(at - 1));
      $("[data-lightbox-next]", lb).addEventListener("click", () => show(at + 1));
      lb.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") show(at - 1); if (e.key === "ArrowRight") show(at + 1); });
      let sx = null;
      lb.addEventListener("pointerdown", (e) => (sx = e.clientX));
      lb.addEventListener("pointerup", (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 50) show(at + (e.clientX < sx ? 1 : -1)); sx = null; });
    }

    // Sticky add-to-bag whenever the main buttons are out of view.
    const sticky = $("[data-sticky-atc]");
    const actions = $(".pdp__actions", pdp);
    if (sticky && actions) {
      sticky.hidden = false;
      // Visible once the main buttons have scrolled up out of view and, on
      // phones (where they sit under the photos and options), also while they
      // are still below the fold. A scroll check (not only IntersectionObserver)
      // also catches jumps past the buttons, which never "cross" the viewport edge.
      let queued = false;
      const update = () => {
        queued = false;
        const r = actions.getBoundingClientRect();
        sticky.classList.toggle("is-visible", r.bottom < 0 || (mobileGallery.matches && r.top > innerHeight));
      };
      addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
      addEventListener("resize", update, { passive: true });
      update();
      $("[data-sticky-action]", sticky)?.addEventListener("click", () => {
        const visibleBtn = $$(".pdp__actions .btn", pdp).find((b) => !b.hidden);
        actions.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
        setTimeout(() => visibleBtn?.click(), reduceMotion ? 0 : 350);
      });
    }

    // Recently viewed
    const RECENT_KEY = "store.recent";
    const savedRecent = storage.get(RECENT_KEY, []);
    const recent = Array.isArray(savedRecent) ? savedRecent.filter((s) => typeof s === "string" && s !== slug) : [];
    storage.set(RECENT_KEY, [slug, ...recent].slice(0, 12));
    if (!recent.length) return;
    const all = await catalog();
    if (!all) return;
    const recentProducts = recent.map((s) => all.find((x) => x.slug === s)).filter(Boolean).slice(0, 8);
    const section = $("[data-recent]");
    if (section && recentProducts.length) {
      $("[data-recent-track]", section).innerHTML = recentProducts.map((x) => `<div class="rail__item" role="listitem">${cardHtml(x)}</div>`).join("");
      section.hidden = false;
      syncWish();
    }
  }

  // ------------------------------------------------------------ AR try-on links
  // [data-tryon] links open the Design Studio straight into the camera. The
  // chosen metal on the product form rides along, and the heavy AR files are
  // warmed up on hover/touch so the camera starts sooner.
  function setupTryOn() {
    if (!S.studioAssets) return;
    const warmed = new Set();
    const warm = (link) => {
      const url = new URL(link.href, location.href);
      const piece = url.searchParams.get("piece") || "Ring";
      const files = [S.studioAssets["ar-tryon"], S.studioAssets.designer, "/assets/vendor/mediapipe-0.10.14/vision_bundle.mjs",
        "/assets/vendor/mediapipe-0.10.14/wasm/vision_wasm_internal.js", "/assets/vendor/mediapipe-0.10.14/wasm/vision_wasm_internal.wasm",
        ...({ Ring: ["hand_landmarker.task"], Bracelet: ["hand_landmarker.task", "pose_landmarker_lite.task"], Earrings: ["face_landmarker.task", "hair_segmenter.tflite"], Necklace: ["pose_landmarker_full.task", "hair_segmenter.tflite"] }[piece] || []).map((f) => `/assets/models/${f}`)];
      for (const href of files) {
        if (warmed.has(href)) continue;
        warmed.add(href);
        const hint = document.createElement("link");
        hint.rel = "prefetch";
        hint.href = href;
        document.head.appendChild(hint);
      }
    };
    const saveData = navigator.connection?.saveData;
    ["pointerenter", "focusin", "touchstart"].forEach((type) => document.addEventListener(type, (e) => {
      const link = e.target instanceof Element && e.target.closest("[data-tryon]");
      if (link && !saveData) warm(link);
    }, { capture: true, passive: true }));
  }

  // ------------------------------------------------------------ quick view
  function setupQuickView() {
    const modal = $("[data-quick-modal]");
    if (!modal) return;
    modal.addEventListener("click", (e) => { if (e.target.closest("[data-modal-close]")) closeLayer(modal); });
    document.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-quick-view]");
      if (!btn) return;
      e.preventDefault();
      const p = await findProduct(btn.dataset.quickView);
      if (!p) { toast("Quick view couldn’t load. Try again or open the product page."); return; }
      const body = $("[data-quick-body]", modal);
      body.innerHTML = quickHtml(p);
      openLayer(modal, { returnFocus: btn });
      const form = $("[data-product-form]", body);
      const track = $(".quick__track", body);
      const link = btn.closest("[data-product-card]")?.querySelector(".card__title a");
      bindProductForm(form, p, {
        params: new URL(link?.href || p.url, location.origin).searchParams,
        onImage: (i) => { const img = track.children[i]; if (img) track.scrollTo({ left: img.offsetLeft, behavior: "smooth" }); }
      });
      const more = $(".quick__more", body);
      more.addEventListener("click", () => {
        const text = Object.fromEntries(p.options.filter((o) => o.type === "text").map((o) => [o.id, form.elements[o.name].value]));
        try { sessionStorage.setItem("store.quick-draft", JSON.stringify({ url: more.pathname + more.search, text })); } catch { /* optional */ }
      });
      syncWish();
    });
  }
  function quickHtml(p) {
    const opts = optionFields(p, { h: esc, money, chevron: ICON.chevron, prefix: "q" });
    const sold = p.availability === "sold";
    return `<div class="quick">
      <div class="quick__media"><div class="quick__track">${p.images.map((img) => `<img src="${esc(img.src)}" alt="${esc(img.alt)}"${img.fit === "contain" ? ' style="object-fit:contain"' : ""}>`).join("")}</div></div>
      <div class="quick__info">
        <p class="pdp__meta">${p.badge ? `<span class="badge">${esc(p.badge)}</span>` : ""}<span>${esc(p.categoryLabel)}</span></p>
        <h2 class="pdp__title">${esc(p.name)}</h2>
        <p class="pdp__price${p.price === null ? " price--quiet" : ""}" data-price-display aria-live="polite">${productPriceHtml(p)}</p>
        ${p.summary ? `<p class="pdp__summary">${esc(p.summary)}</p>` : ""}
        <form class="pdp__form" data-product-form novalidate>
          ${sold ? "" : opts}
          <p class="pdp__inquire-note" data-inquire-note hidden>${ICON.info} This option is quoted personally — we'll reply with pricing.</p>
          <div class="pdp__actions">
            ${sold ? `<a class="btn btn--solid btn--block" href="${esc(p.url)}">View details</a>` : `<button type="submit" class="btn btn--solid btn--block" data-add-to-bag ${p.purchasable ? "" : "hidden"}>Add to bag</button>
            <button type="button" class="btn btn--${p.purchasable ? "ghost" : "solid"} btn--block" data-enquire ${p.purchasable ? "hidden" : ""}>Enquire</button>`}
            <button type="button" class="pdp__wish" data-wish="${esc(p.slug)}" aria-pressed="${wishlist.has(p.slug)}" aria-label="Save to wishlist">${ICON.heart}</button>
          </div>
          <p class="form-status" data-form-status role="status"></p>
        </form>
        ${p.tryon ? `<a class="quick__tryon" href="${esc(p.tryon)}" data-tryon>${ICON.camera} Try it on with your camera</a>` : ""}
        <a class="quick__more" href="${esc(p.url)}">View full details</a>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------ collections
  function setupCollection() {
    const root = $("[data-collection]");
    if (!root) return;
    const grid = $("[data-grid]", root);
    const cards = $$("[data-product-card]", grid);
    const promo = $("[data-promo-tile]", grid);
    const form = $("[data-filters]", root);
    const pageSize = Number(root.dataset.pageSize) || 12;
    const loadMore = $("[data-load-more]", root);
    const chips = $("[data-active-filters]", root);
    const scrim = $(".filters-scrim");
    let shown = pageSize;
    const original = [...cards];
    const promoBefore = promo?.nextElementSibling || null;

    // Read initial state from the URL (so filtered pages are shareable).
    const params = new URLSearchParams(location.search);
    for (const [key, value] of params) {
      value.split(",").forEach((v) => {
        const input = form && $(`input[name="${CSS.escape(key)}"][value="${CSS.escape(v)}"]`, form);
        if (input) input.checked = true;
      });
    }
    const query = (params.get("q") || "").trim();
    const terms = searchTerms(query);
    const searchInput = $("[data-collection-query]");
    if (searchInput) searchInput.value = query;
    if (terms.length) {
      const title = $(".collection-title");
      if (title) title.textContent = `Results for “${query}”`;
    }

    const state = () => {
      const s = {};
      $$("input:checked", form).forEach((i) => { (s[i.name] ||= []).push(i.value); });
      return s;
    };
    const matchCard = (card, s) => {
      const d = card.dataset;
      const price = d.price === "" ? null : Number(d.price);
      if (s.category && !s.category.includes(d.category)) return false;
      if (s.metal && !s.metal.some((m) => d.metals.split(" ").includes(m))) return false;
      if (s.stone && !s.stone.some((m) => d.stones.split(" ").includes(m))) return false;
      if (s.availability && !s.availability.includes(d.availability)) return false;
      if (s.price && !s.price.some((r) => {
        if (r === "request") return price === null && d.availability !== "sold";
        const [min, max] = r.split("-");
        return price !== null && price >= Number(min) && (max === "" || price < Number(max));
      })) return false;
      if (terms.length && !matchesSearch(d.searchText, terms)) return false;
      return true;
    };
    const labelFor = (name, value) => $(`input[name="${CSS.escape(name)}"][value="${CSS.escape(value)}"]`, form)?.closest("label")?.querySelector("span:not(.swatch):not(.check__count)")?.textContent || value;

    function apply({ resetPage = true, scroll = false } = {}) {
      const s = state();
      const sort = (s.sort || ["featured"])[0];
      delete s.sort;
      if (resetPage) shown = pageSize;
      const sorted = [...original].sort((a, b) => {
        const pa = a.dataset.price === "" ? Infinity : Number(a.dataset.price);
        const pb = b.dataset.price === "" ? Infinity : Number(b.dataset.price);
        if (sort === "price-asc") return pa - pb;
        if (sort === "price-desc") return (pb === Infinity ? -1 : pb) - (pa === Infinity ? -1 : pa);
        if (sort === "name") return a.dataset.name.localeCompare(b.dataset.name);
        return Number(a.dataset.sort) - Number(b.dataset.sort);
      });
      sorted.forEach((c) => grid.append(c));
      const matching = sorted.filter((c) => matchCard(c, s));
      const filtering = Object.keys(s).length > 0 || sort !== "featured" || terms.length > 0;
      sorted.forEach((c) => { c.hidden = !matching.includes(c); });
      // The editorial tile takes two grid cells, so show two fewer products with it to keep rows even.
      const limit = shown - (promo && !filtering ? 2 : 0);
      matching.forEach((c, i) => c.classList.toggle("is-paged-out", i >= limit));
      if (promo) {
        promo.hidden = Boolean(filtering);
        if (!promo.hidden && promoBefore) grid.insertBefore(promo, promoBefore);
      }
      $$("[data-result-number]", root).forEach((n) => (n.textContent = matching.length));
      $$("[data-result-label]", root).forEach((n) => (n.textContent = matching.length === 1 ? "piece" : "pieces"));
      $("[data-grid-empty]", root).hidden = matching.length > 0;
      if (loadMore) {
        loadMore.hidden = matching.length <= limit;
        $("[data-shown]", loadMore).textContent = Math.min(limit, matching.length);
        $("[data-total]", loadMore).textContent = matching.length;
        $("[data-progress]", loadMore).style.width = `${(Math.min(limit, matching.length) / Math.max(1, matching.length)) * 100}%`;
      }
      // Filter counters + chips
      let active = 0;
      $$("[data-filter-group]", form).forEach((g) => {
        const name = g.dataset.filterGroup;
        const n = name === "sort" ? 0 : (s[name] || []).length;
        active += n;
        const c = $("[data-filter-count]", g);
        if (c) c.textContent = n ? `(${n})` : "";
      });
      const sortLabel = $("[data-sort-label]", form);
      if (sortLabel) sortLabel.textContent = sort === "featured" ? "" : `· ${labelFor("sort", sort)}`;
      $$("[data-active-count]", root).forEach((c) => (c.textContent = active || ""));
      chips.innerHTML = Object.entries(s).flatMap(([name, values]) => values.map((v) => `<button type="button" class="chip" data-remove-filter="${esc(name)}" data-value="${esc(v)}">${esc(labelFor(name, v))} ${ICON.minus.replace('width="14" height="14"', 'width="12" height="12"')}</button>`)).join("") + (active ? `<button type="button" class="chip chip--clear" data-filters-clear>Clear all</button>` : "");
      chips.hidden = !active;
      // URL
      const url = new URL(location.href);
      ["category", "price", "metal", "stone", "availability", "sort"].forEach((k) => url.searchParams.delete(k));
      Object.entries(s).forEach(([k, v]) => url.searchParams.set(k, v.join(",")));
      if (sort !== "featured") url.searchParams.set("sort", sort);
      history.replaceState(null, "", url);
      if (scroll) root.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    }

    if (form) {
      form.addEventListener("change", () => apply());
      form.addEventListener("click", (e) => {
        const t = e.target.closest("[data-filter-toggle]");
        if (!t) return;
        const panel = t.nextElementSibling;
        const open = t.getAttribute("aria-expanded") !== "true";
        if (!form.classList.contains("is-open")) {
          $$("[data-filter-toggle]", form).forEach((o) => { if (o !== t) { o.setAttribute("aria-expanded", "false"); o.nextElementSibling.hidden = true; } });
        }
        t.setAttribute("aria-expanded", String(open));
        panel.hidden = !open;
      });
      document.addEventListener("click", (e) => {
        if (form.classList.contains("is-open") || e.target.closest("[data-filter-group]")) return;
        $$("[data-filter-toggle]", form).forEach((o) => { o.setAttribute("aria-expanded", "false"); o.nextElementSibling.hidden = true; });
      });
      form.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !form.classList.contains("is-open")) {
          const openBtn = $('[data-filter-toggle][aria-expanded="true"]', form);
          if (openBtn) { openBtn.click(); openBtn.focus(); }
        }
      });
    }
    root.addEventListener("click", (e) => {
      const rm = e.target.closest("[data-remove-filter]");
      if (rm) {
        const input = $(`input[name="${CSS.escape(rm.dataset.removeFilter)}"][value="${CSS.escape(rm.dataset.value)}"]`, form);
        if (input) input.checked = false;
        apply();
      }
      if (e.target.closest("[data-filters-clear]")) {
        $$("input", form).forEach((i) => { i.checked = i.name === "sort" && i.value === "featured"; });
        apply();
      }
    });
    // Mobile sheet
    const filterTrigger = $("[data-filters-open]", root);
    const desktopFilters = matchMedia("(min-width: 1000px)");
    filterTrigger.addEventListener("click", () => {
      form.classList.add("is-open");
      form.setAttribute("role", "dialog");
      form.setAttribute("aria-modal", "true");
      filterTrigger.setAttribute("aria-expanded", "true");
      form.closest("[data-toolbar]")?.classList.add("has-open-sheet");
      scrim.hidden = false;
      $$("[data-filter-toggle]", form).forEach((t) => { t.setAttribute("aria-expanded", "false"); t.nextElementSibling.hidden = true; });
      openLayer(form, { persistent: true, scrim, returnFocus: filterTrigger, onClose: () => {
        form.classList.remove("is-open");
        form.removeAttribute("role");
        form.removeAttribute("aria-modal");
        filterTrigger.setAttribute("aria-expanded", "false");
        form.closest("[data-toolbar]")?.classList.remove("has-open-sheet");
        scrim.hidden = true;
      } });
    });
    $$("[data-filters-close]", root).forEach((b) => b.addEventListener("click", () => closeLayer(form)));
    desktopFilters.addEventListener("change", () => { if (desktopFilters.matches) closeLayer(form); });

    $("[data-load-more-btn]", root)?.addEventListener("click", () => {
      const before = cards.filter((card) => !card.hidden && !card.classList.contains("is-paged-out")).length;
      shown += pageSize;
      apply({ resetPage: false });
      const revealed = $$("[data-product-card]:not([hidden]):not(.is-paged-out)", grid).slice(before);
      revealed.forEach((c, i) => { c.classList.add("is-entering"); c.style.animationDelay = `${i * 40}ms`; });
      $(".card__title a", revealed[0] || grid)?.focus();
    });
    apply({ resetPage: true });
  }

  // ------------------------------------------------------------------ rails
  function setupRails(scope = document) {
    $$("[data-rail]", scope).forEach((rail) => {
      const track = $("[data-rail-track]", rail);
      const prev = $("[data-rail-prev]", rail);
      const next = $("[data-rail-next]", rail);
      if (!track || !prev) return;
      const update = () => {
        const max = track.scrollWidth - track.clientWidth - 2;
        prev.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= max;
        const media = $(".card__media, .moment__media", track);
        if (media) rail.style.setProperty("--rail-media-h", `${media.offsetHeight}px`);
      };
      const step = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.9, behavior: reduceMotion ? "auto" : "smooth" });
      prev.addEventListener("click", () => step(-1));
      next.addEventListener("click", () => step(1));
      track.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
      addEventListener("resize", update, { passive: true });
      update();
      $$("img", track).forEach((img) => img.addEventListener("load", update, { once: true }));
    });
  }

  function setupTabs() {
    $$("[data-tabs]").forEach((section) => {
      const tabs = $$('[role="tab"]', section);
      const select = (tab, focus = false) => {
        tabs.forEach((t) => {
          const on = t === tab;
          t.classList.toggle("is-active", on);
          t.setAttribute("aria-selected", String(on));
          t.tabIndex = on ? 0 : -1;
          const panel = document.getElementById(t.getAttribute("aria-controls"));
          if (panel) panel.hidden = !on;
        });
        if (focus) tab.focus();
        const panel = document.getElementById(tab.getAttribute("aria-controls"));
        panel && setupRailsRefresh(panel);
      };
      tabs.forEach((t, i) => {
        t.addEventListener("click", () => select(t));
        t.addEventListener("keydown", (e) => {
          if (e.key === "ArrowRight") select(tabs[(i + 1) % tabs.length], true);
          if (e.key === "ArrowLeft") select(tabs[(i - 1 + tabs.length) % tabs.length], true);
        });
      });
    });
  }
  function setupRailsRefresh(panel) {
    $$("[data-rail-track]", panel).forEach((t) => t.dispatchEvent(new Event("scroll")));
  }

  // --------------------------------------------------------- card swatches
  function setupCardSwatches() {
    document.addEventListener("click", (e) => {
      const sw = e.target.closest(".card__swatches button.swatch");
      if (!sw) return;
      e.preventDefault();
      const card = sw.closest(".card");
      $$(".swatch", card).forEach((s) => {
        s.classList.toggle("is-active", s === sw);
        if (s.dataset.choiceId) s.setAttribute("aria-pressed", String(s === sw));
      });
      if (sw.dataset.choiceId) {
        for (const link of $$(".card__title a, .card__media", card)) {
          const url = new URL(link.href);
          url.searchParams.set("option-" + sw.dataset.choiceId, sw.dataset.choiceValue);
          link.href = url.href;
        }
      }
      const img = $(".card__img:not(.card__img--hover)", card);
      if (img) {
        img.dataset.orig ||= img.src;
        img.dataset.origAlt ??= img.alt;
        img.dataset.origSrcset ??= img.srcset;
        img.srcset = sw.dataset.swatchImage ? "" : img.dataset.origSrcset;
        img.src = sw.dataset.swatchImage || img.dataset.orig;
        img.alt = sw.dataset.swatchAlt || img.dataset.origAlt;
        const hover = $(".card__img--hover", card);
        if (hover) hover.hidden = true;
      }
    });
  }

  // -------------------------------------------------------- client moments
  function setupMoments() {
    const vids = $$("[data-moment-video]");
    if (!vids.length) return;
    const load = (v) => { if (!v.src && v.dataset.src) v.src = v.dataset.src; };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        const v = en.target;
        const fig = v.closest(".moment");
        if (en.isIntersecting && !reduceMotion) {
          load(v);
          v.play().then(() => fig.classList.add("is-playing")).catch(() => {});
        } else {
          v.pause();
          fig.classList.remove("is-playing");
        }
      });
    }, { threshold: 0.75 });
    vids.forEach((v) => io.observe(v));
  }

  // ------------------------------------------------------------------ search
  function normalizeSearch(text) {
    return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }
  function searchTerms(query) {
    return normalizeSearch(query).split(" ").filter(Boolean);
  }
  function matchesSearch(text, terms) {
    const haystack = normalizeSearch(text);
    return terms.every((term) => haystack.includes(term));
  }
  function setupSearch() {
    const overlay = $("[data-search]");
    if (!overlay) return;
    const input = $("[data-search-input]", overlay);
    const results = $("[data-search-results]", overlay);
    const suggest = $("[data-search-suggest]", overlay);
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-search-open]");
      if (trigger) { e.preventDefault(); openLayer(overlay, { initialFocus: input, returnFocus: trigger }); catalog(); }
      if (e.target.closest("[data-search-close]")) closeLayer(overlay);
    });
    let timer;
    let revision = 0;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const current = ++revision;
      const query = input.value.trim();
      const terms = searchTerms(query);
      timer = setTimeout(async () => {
        if (!terms.length) { results.innerHTML = ""; suggest.hidden = false; return; }
        const products = await catalog();
        if (current !== revision) return;
        if (!products) {
          results.textContent = "Search couldn’t load. Try typing again or press Enter for the search page.";
          suggest.hidden = false;
          return;
        }
        const hits = products.filter((p) => matchesSearch(p.searchText || p.name, terms));
        suggest.hidden = hits.length > 0;
        results.innerHTML = hits.length
          ? `<p class="search__label">${hits.length} ${hits.length === 1 ? "piece" : "pieces"}</p><div class="grid">${hits.slice(0, 8).map(cardHtml).join("")}</div>${hits.length > 8 ? `<p style="text-align:center;margin-top:24px"><a class="link-arrow" href="/search/?q=${encodeURIComponent(query)}">See all results</a></p>` : ""}`
          : `<p class="search__empty">No pieces match “${esc(query)}”. Try “ring”, “tennis” or “yellow diamond” — or <a href="${esc(S.studio)}" style="text-decoration:underline">start a custom request</a>.</p>`;
        syncWish();
      }, 120);
    });
  }

  // ------------------------------------------------------------------ forms
  window.storeSubmitForm = submitForm;
  window.storeValidate = validate;
  function setupForms() {
    $$("[data-ajax-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!validate(form)) return;
        if (await submitForm(form)) {
          const reference = form.elements["request-reference"]?.value;
          form.reset();
          if (form.dataset.offerContact) {
            const link = document.createElement("a");
            link.href = form.dataset.offerContact;
            link.textContent = "Contact the atelier";
            $("[data-form-status]", form)?.append(" ", link);
          }
          if (!form.closest(".footer-news")) {
            const done = document.createElement("div");
            done.className = "form-done";
            done.tabIndex = -1;
            done.innerHTML = `${ICON.check}<p>${esc(form.dataset.success || "Thank you!")}</p>`;
            if (reference) done.append("Request reference " + reference);
            form.hidden = true;
            form.after(done);
            done.focus();
          }
        }
      });
    });
    // Prefill from URL: /pages/contact/?topic=sourcing&product=Name
    const params = new URLSearchParams(location.search);
    $$("[data-prefill]").forEach((el) => {
      const v = params.get(el.dataset.prefill);
      if (!v) return;
      if (el.tagName === "SELECT" && ![...el.options].some((option) => option.value === v)) return;
      el.value = v;
      if (el.dataset.prefill === "product") {
        const msg = $("textarea[name=message]", el.form);
        if (msg && !msg.value) msg.value = `I'm interested in ${v}. `;
      }
    });
  }

  // ---------------------------------------------------- Stripe order result
  function setupOrderResult() {
    const box = $("[data-checkout-result]");
    const id = new URLSearchParams(location.search).get("session_id");
    if (!box || !id) return;
    const title = $("[data-checkout-title]", box);
    const message = $("[data-checkout-message]", box);
    const retry = $("[data-checkout-retry]", box);
    async function verify() {
      retry.hidden = true;
      title.textContent = "Checking your payment…";
      message.textContent = "Please wait while we check your checkout status.";
      try {
        const res = await fetch(`/.netlify/functions/checkout-session?id=${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok || data.id !== id) throw new Error("Verification unavailable");
        if (data.paymentStatus === "paid" || (data.status === "complete" && data.paymentStatus === "no_payment_required")) {
          await changeCart((lines) => subtractQuantities(lines, (line) => {
            const paid = line.checkouts?.[id];
            if (paid) delete line.checkouts[id];
            return paid;
          }));
          try { if (data.email) window._314?.identify?.(data.email); } catch { /* tracking is optional */ }
          try { history.replaceState(null, "", location.pathname); } catch { /* keep the address as it is */ }
          title.textContent = "Thank you — your order is confirmed.";
          message.textContent = data.paymentStatus === "paid"
            ? `We've received your payment of ${data.amountLabel}. We'll be in touch with next steps.`
            : "Your checkout is complete. No payment was due.";
          return;
        }
        title.textContent = data.status === "expired" ? "Checkout expired." : "Payment is unconfirmed.";
        message.textContent = data.status === "expired"
          ? "Open your bag to start a new checkout or contact the atelier."
          : "If you already submitted payment, check the status again before placing another order.";
        retry.hidden = data.status === "expired";
      } catch {
        title.textContent = "We couldn’t verify your payment.";
        message.textContent = "Check again or contact the atelier before placing another order.";
        retry.hidden = false;
      }
    }
    retry.addEventListener("click", verify);
    verify();
  }

  // ------------------------------------------------------------------ reveal
  function setupReveal() {
    if (reduceMotion || !("IntersectionObserver" in window)) { $$("[data-reveal]").forEach((el) => el.classList.add("is-visible")); return; }
    const els = $$(".section .section-head, .editorial__item, .service, .price-tile, .studio-feature__content, .quote blockquote, .tiles__list > li");
    els.forEach((el, i) => { el.dataset.reveal = ""; el.style.transitionDelay = `${(i % 6) * 60}ms`; });
    els.push(...$$("[data-reveal]").filter((el) => !els.includes(el)));
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("is-visible"); io.unobserve(en.target); }
    }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((el) => io.observe(el));
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    setupHeader();
    setupAnnouncements();
    setupDrawers();
    setupCart();
    setupWishlist();
    setupSearch();
    setupQuickView();
    setupTryOn();
    setupProductPage();
    setupCollection();
    setupRails();
    setupTabs();
    setupCardSwatches();
    setupMoments();
    setupForms();
    setupOrderResult();
    setupReveal();
    const enquiry = $("[data-enquire-modal]");
    enquiry.addEventListener("click", (e) => {
      if (e.target.closest("[data-modal-close]")) closeLayer(enquiry);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
