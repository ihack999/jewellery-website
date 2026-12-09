import assert from "node:assert/strict";
import { openTab, errors } from "./storefront_browser.mjs";

const a = await openTab();
const b = await openTab();
const bracelet = "fancy-shape-diamond-tennis-bracelet";
const estate = "classic-tennis-necklace-estate-collection";
const nextRelease = { headers: { "x-storefront-fixture": "next" } };
try {
  await a.go("/shop/");
  await a.evaluate("localStorage.clear()");
  await Promise.all([a.go("/shop/"), b.go("/shop/")]);
  await Promise.all([a.click(`[data-wish="${bracelet}"]`), b.click(`[data-wish="${estate}"]`)]);
  await a.until("JSON.parse(localStorage.getItem('store.wishlist') || '[]').length === 2 && one('[data-wish-count]').textContent === '2'");
  await b.until("one('[data-wish-count]').textContent === '2'");

  await a.go("/products/" + bracelet + "/");
  await a.click('[data-pdp] input[value="14K Rose Gold"]');
  await a.click('[data-pdp] [data-add-to-bag]');
  await a.until("!one('[data-drawer=cart]').hidden");
  const savedBracelet = await a.evaluate("bag()[0]");
  await a.click("[data-cart-checkout]");
  await a.until("!one('[data-cart-request]').hidden");
  await a.evaluate("one('#cr-name').value='Fixture';one('#cr-email').value='fixture@example.invalid';one('#cr-notes').value='Size and timing matter'");
  // Keep the original tab open while the server starts returning the next build.
  await a.send("Network.setExtraHTTPHeaders", nextRelease);
  await a.click("[data-cart-submit]");
  await a.until("bag()[0]?.unit === 3300 && !one('[data-cart-accept]').hidden && one('[data-cart-request]').hidden");
  assert.equal(await a.evaluate("test.posts.length"), 0);
  assert.match(await a.evaluate("one('[data-cart-lines]').textContent"), /from \$3,200 to \$3,300/);
  await a.click("[data-cart-accept]");
  await a.until("one('[data-cart-accept]').hidden");
  await a.click("[data-cart-checkout]");
  await a.until("!one('[data-cart-request]').hidden");
  assert.equal(await a.evaluate("one('#cr-notes').value"), "Size and timing matter");
  await a.click("[data-cart-submit]");
  await a.until("!one('[data-cart-done]').hidden");
  const order = await a.evaluate("test.posts.at(-1)");
  assert.equal(order["order-total"], "$3,300");
  assert.match(order.order, /Finish: Rose gold \(14K\)/);
  assert.deepEqual(JSON.parse(order["order-items"])[0].options, { metal: "14K Rose Gold" });
  assert.match(await a.evaluate("one('[data-cart-reference]').textContent"), new RegExp(order["request-reference"]));

  // An old saved line can lack stable ids and a usable price snapshot.
  delete savedBracelet.choices;
  delete savedBracelet.id;
  savedBracelet.currency = "unknown";
  await a.go("/shop/");
  await a.evaluate(`localStorage.setItem("store.bag", ${JSON.stringify(JSON.stringify([savedBracelet]))});window.openCart()`);
  await a.until("bag()[0]?.options.Finish === '14K Rose Gold' && !one('[data-cart-accept]').hidden");
  assert.match(await a.evaluate("one('[data-cart-lines]').textContent"), /review the current unit estimate of \$3,300/);
  await a.click("[data-remove]");
  await a.until("bag().length === 0");

  // Old saved bags used the option key and had no inventory or selection ids.
  await b.go("/products/" + estate + "/");
  await b.click("[data-pdp] [data-add-to-bag]");
  await b.until("bag().length === 1");
  await b.evaluate("const l=bag()[0];delete l.id;delete l.choices;delete l.inventoryId;localStorage.setItem('store.bag',JSON.stringify([l]))");
  await b.send("Network.setExtraHTTPHeaders", nextRelease);
  await b.go("/shop/");
  await b.evaluate("test.catalogFails=true;window.openCart()");
  await b.until("one('[data-cart-notice]').textContent.includes('Try again')");
  assert.equal(await b.evaluate("bag().length"), 1);
  await b.evaluate("test.catalogFails=false");
  await b.click("[data-cart-checkout]");
  await b.until("!!one('[data-line-enquiry]')");
  await b.click("[data-line-enquiry]");
  assert.equal(await b.evaluate("one('form[name=product-inquiry] [name=product-slug]').value"), estate);
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  await b.until("one('[data-enquire-modal]').hidden && !one('[data-drawer=cart]').hidden");

  await a.go("/design-studio/");
  await a.click('[data-study-view]:last-child');
  assert.equal(await a.evaluate("one('[data-study-view][aria-current]').textContent"), "On the wrist");
  assert.match(await a.evaluate("one('#study-image').alt"), /layered/);
  assert.match(await a.evaluate("one('#study-caption').textContent"), /pointed marquise/);
  await a.evaluate(`one('#full-name').value='Review Fixture';one('#email-address').value='review@example.invalid';one('#piece-type').value='Ring';
    one('#inspiration-link').value='incomplete';one('[data-custom-request]').requestSubmit()`);
  assert.ok(await a.evaluate("one('.brief-details').open && document.activeElement.id === 'inspiration-link'"));
  await a.evaluate(`one('#inspiration-link').value='https://example.invalid/inspiration';
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAjcAAAAASUVORK5CYII='), c=>c.charCodeAt(0));
    window.reference = new File([png],'reference.png',{type:'image/png'});
    const dt = new DataTransfer();dt.items.add(reference);
    one('#inspiration-upload').files=dt.files;one('#inspiration-upload').dispatchEvent(new Event('change'))`);
  await a.until("one('[data-brief-attachment] img').naturalWidth === 1");
  await a.click('[data-remove-reference]');
  assert.ok(await a.evaluate("one('[data-brief-attachment]').hidden && one('#inspiration-upload').files.length === 0 && document.activeElement.id === 'inspiration-upload'"));
  await a.evaluate(`const dropped=new DataTransfer();dropped.items.add(reference);
    one('[data-file-picker]').dispatchEvent(new DragEvent('drop',{dataTransfer:dropped}));
    test.formStatus=503;one('[data-custom-request]').requestSubmit()`);
  await a.until("!!one('[data-custom-request] .is-error')");
  await a.evaluate("test.formStatus=200;one('[data-custom-request]').requestSubmit()");
  await a.until("one('[data-custom-request]').hidden");
  const posts = await a.evaluate("test.posts");
  assert.equal(posts[0]["request-reference"], posts[1]["request-reference"]);
  assert.deepEqual(posts[1]["inspiration-upload"], { name: "reference.png", size: await a.evaluate("reference.size") });
  assert.equal(posts[1]["inspiration-link"], "https://example.invalid/inspiration");
  assert.ok(await a.evaluate("document.activeElement.matches('.form-done')"));

  await a.go("/");
  await a.evaluate("test.preview=true;one('#news-email').value='offer@example.invalid';one('.footer-news form').requestSubmit()");
  await a.until("one('.footer-news [data-form-status]').textContent.includes('Local preview')");
  assert.equal(await a.evaluate("one('#news-email').value"), "offer@example.invalid");
  await a.evaluate("test.preview=false;one('.footer-news form').requestSubmit()");
  await a.until("!!one('.footer-news [data-form-status] a')");
  const offer = await a.evaluate("one('.footer-news [data-form-status] a').getAttribute('href')");
  await a.go(offer);
  assert.equal(await a.evaluate("one('#c-topic').value"), "first-piece");
  await a.evaluate("one('#c-name').value='Fixture';one('#c-email').value='offer@example.invalid';one('#c-msg').value='Please check my signup';one('[data-contact-form]').requestSubmit()");
  await a.until("one('[data-contact-form]').hidden");
  assert.equal(await a.evaluate("test.posts[0].topic"), "first-piece");
  assert.deepEqual(errors, []);
  console.log("PASS: two releases, price acknowledgement, legacy bag, sold enquiry, two-tab wishlist, upload retry, signup and atelier contact.");
} finally {
  a.close();
  b.close();
}
