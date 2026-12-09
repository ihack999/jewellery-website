const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const site = JSON.parse(read("store/site.json"));

test("product pages, discovery, and checkout agree about every product and option", () => {
  const browser = JSON.parse(read("dist/products.json"));
  const server = JSON.parse(read("netlify/functions/lib/catalog.json")).products;
  assert.deepEqual(browser.map((p) => p.slug).sort(), Object.keys(server).sort());
  for (const p of browser) {
    const html = read("dist" + p.url + "index.html");
    const embedded = JSON.parse(html.match(/<script type="application\/json" data-product-config>(.*?)<\/script>/s)[1]);
    assert.deepEqual(embedded, p, p.slug);
    for (const key of ["slug", "name", "price", "currency", "purchasable", "inventoryId", "maxQuantity"]) {
      assert.equal(p[key], server[p.slug][key], p.slug + " " + key);
    }
    for (const [i, opt] of p.options.entries()) {
      const other = server[p.slug].options[i];
      for (const key of ["id", "name", "required", "type", "maxLength"]) assert.equal(opt[key], other[key]);
      assert.deepEqual(opt.values?.map(({ label, value, add, inquire }) => ({ label, value, add, inquire })), other.values);
    }
    if (p.inventoryId && p.price !== null) assert.match(html, /schema.org\/LimitedAvailability/);
  }
});

test("request-only build keeps consultation routes, receipt fields and policy in sync", () => {
  const html = read("dist/customs/index.html");
  assert.ok(html.includes('rel="canonical" href="' + site.brand.url + site.studio.path + '"'));
  assert.match(html, /id="request-form"/);
  assert.ok(!read("dist/sitemap.xml").includes(site.brand.url + "/customs<"));
  for (const directory of ["ar-motion", "realism-comparison", "setting-comparison", "photo-calibration", "optical-comparison"]) {
    assert.equal(fs.existsSync(path.join(root, "dist/static", directory)), false, directory);
  }
  assert.doesNotMatch(read("dist/design-studio/index.html"), /id="ar-motion"|id="ar-ring-fit"|id="ar-hair-mask"/);
  if (site.studio.editorEnabled === false) {
    for (const file of ["assets/models", "assets/vendor", "static/studio.css", "static/studio-page.js"]) {
      assert.equal(fs.existsSync(path.join(root, "dist", file)), false, file);
    }
  }
  assert.ok(read("dist/pages/shipping-returns/index.html").includes(site.returnsPolicy.text.replaceAll("'", "&#39;")));
  for (const route of ["", "pages/contact/", "design-studio/"]) {
    for (const form of read("dist/" + route + "index.html").matchAll(/<form\b[^>]*data-netlify="true"[^>]*>[\s\S]*?<\/form>/g)) {
      assert.match(form[0], /name="request-reference"/);
    }
  }
});

test("staff can match even a truncated SMS to a stored request after a notification failure", async (t) => {
  const { handler } = require("../netlify/functions/submission-created.js");
  const config = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_PHONE", "TWILIO_TO_PHONE"];
  for (const key of config) {
    const prior = process.env[key];
    process.env[key] = "fixture";
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  let attempt = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("", { status: ++attempt === 1 ? 503 : 201 }));
  const event = { body: JSON.stringify({ payload: { id: "submission-fixture", form_name: "order-request", data: {
    "request-reference": "ref-fixture", order: "Long order ".repeat(100), notes: "Notes ".repeat(200)
  } } }) };
  assert.equal((await handler(event)).statusCode, 502);
  assert.equal((await handler(event)).statusCode, 200);
  for (const call of fetch.mock.calls) {
    const body = call.arguments[1].body.get("Body");
    assert.match(body, /submission-fixture/);
    assert.match(body, /ref-fixture/);
  }
});
