import assert from "node:assert/strict";
import { openTab, errors } from "./storefront_browser.mjs";

const tab = await openTab();
try {
  await tab.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const routes = ["/", "/shop/", "/products/fancy-shape-diamond-tennis-bracelet/", "/design-studio/"];
  for (const width of [390, 1280]) {
    await tab.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width === 390 });
    for (const route of routes) {
      await tab.go(route);
      const bytes = await tab.evaluate(`(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => setTimeout(resolve, 350));
        const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
        return entries.filter(e => e.name.startsWith(location.origin)).reduce((n,e) => n+e.transferSize,0);
      })()`);
      assert.ok(bytes > 0);
      console.log(`Local initial transfer • ${width}px • ${route} • ${bytes} bytes`);
      assert.equal(await tab.evaluate("performance.getEntriesByType('resource').some(e=>/\\/(?:models|vendor)\\/|designer\\.js|ar-tryon\\.js/.test(e.name))"), false);
      if (route === "/") {
        const images = await tab.evaluate(`(() => {
          const img=one('.hero__media img');
          const urls=new Set(img.srcset.split(',').map(s=>new URL(s.trim().split(' ')[0],location.href).href));
          return performance.getEntriesByType('resource').filter(e=>urls.has(e.name)).map(e=>e.name);
        })()`);
        assert.equal(images.length, 1, JSON.stringify(images));
        assert.match(await tab.evaluate("getComputedStyle(one('.hero')).transitionDuration"), /^(0s|1e-05s|0\.00001s)$/);
      }
      assert.ok(await tab.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
    }
  }

  await tab.go("/search/?q=Solara");
  const quick = '[data-quick-view="the-solara-serpentine-ring"]';
  assert.ok(await tab.evaluate(`one(\'${quick}\').getClientRects().length > 0`));
  await tab.click(quick);
  await tab.until("!one('[data-quick-modal]').hidden");
  await tab.click('[data-quick-body] input[value="Platinum"]');
  await tab.click('[data-quick-body] [data-enquire]');
  const tree = await tab.send("Accessibility.getFullAXTree");
  assert.ok(tree.nodes.some(n => !n.ignored && n.role.value==="dialog" && n.name?.value.includes("Solara")), "enquiry has an accessible dialog name");
  await tab.send("Input.dispatchKeyEvent", { type:"keyDown", key:"Tab", modifiers:8, windowsVirtualKeyCode:9 });
  assert.ok(await tab.evaluate("one('[data-enquire-modal]').contains(document.activeElement)"));
  const escape = () => tab.send("Input.dispatchKeyEvent", { type:"keyDown", key:"Escape", windowsVirtualKeyCode:27 });
  await escape();
  assert.ok(await tab.evaluate("document.activeElement.matches('[data-quick-body] [data-enquire]')"));
  await escape();
  assert.equal(await tab.evaluate("document.activeElement.getAttribute('data-quick-view')"), "the-solara-serpentine-ring");

  await tab.go("/products/oval-split-shank-diamond-ring/");
  assert.match(await tab.evaluate("one('[data-pdp] input[value=\u00226.00 ct\u0022]').closest('label').textContent"), /2,000/);
  await tab.go("/shop/");
  await tab.click('[data-quick-view="oval-split-shank-diamond-ring"]');
  await tab.until("!one('[data-quick-modal]').hidden");
  assert.match(await tab.evaluate("one('[data-quick-body]').textContent"), /\+\$2,000/);
  assert.deepEqual(errors, []);
  console.log("PASS: mobile and desktop routes, one responsive hero download, reduced motion, dialog accessibility tree and keyboard focus restoration.");
} finally { tab.close(); }
