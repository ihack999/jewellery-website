import assert from "node:assert/strict";
import { openTab, errors } from "./storefront_browser.mjs";

const tab = await openTab();
try {
  await tab.go("/products/the-rise-ring/");
  await tab.click('[data-pdp] input[value="Satin"]');
  await tab.evaluate(`const size=one('[data-pdp] select[name="Ring size"]');size.value='6.5';size.dispatchEvent(new Event('change',{bubbles:true}))`);
  const deepLink = await tab.evaluate("one('[data-tryon]').getAttribute('href')");
  await tab.go(deepLink);
  await tab.until("!!one('[data-ar-close]') && !document.documentElement.classList.contains('is-tryon-launch')", 500);
  assert.match(await tab.evaluate("one('[data-arx-title]').textContent"), /Rise Ring/i);
  await tab.click("[data-ar-close]");
  await tab.until("location.pathname === '/products/the-rise-ring/'");
  await tab.until(`one('[data-pdp] input[value="Satin"]:checked') && one('[data-pdp] select[name="Ring size"]').value === '6.5'`);
  await tab.go("/design-studio/");
  await tab.until("one('[data-design-studio]')?.dataset.designerReady === 'true'", 500);
  await tab.click("[data-send-design]");
  await tab.until("one('[data-design-summary-field]').value && one('[data-file-name]').textContent.includes('.png')", 500);
  await tab.evaluate("one('#full-name').value='Studio Fixture';one('#email-address').value='studio@example.invalid';one('[data-custom-request]').requestSubmit()");
  await tab.until("test.posts.length === 1");
  const request = await tab.evaluate("test.posts[0]");
  assert.match(request["piece-type"], /Ring/);
  assert.ok(request["design-summary"].length);
  assert.ok(request["inspiration-upload"].size > 0);

  await tab.click("[data-ar-tryon]");
  await tab.until("!!one('[data-ar-close]')", 500);
  await tab.evaluate(`window.getTestCamera=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async()=>{ throw new DOMException('Denied for fixture','NotAllowedError') }`);
  await tab.click("[data-arx-start]");
  await tab.until("one('[data-arx-start]')?.textContent.includes('again')", 500);
  assert.ok(await tab.evaluate("!!one('[data-arx-photo]')"));
  await tab.evaluate("navigator.mediaDevices.getUserMedia=async (constraints)=>{const stream=await getTestCamera(constraints);window.testTracks=stream.getTracks();return stream}");
  await tab.click("[data-arx-start]");
  await tab.until("!!window.testTracks?.length", 500);
  await tab.click("[data-ar-close]");
  await tab.until("!one('[data-ar-close]') && testTracks.every(t=>t.readyState==='ended')", 500);
  await tab.click("[data-ar-tryon]");
  await tab.until("!!one('[data-ar-close]')", 500);
  await tab.click("[data-ar-close]");
  await tab.until("!one('[data-ar-close]')");
  assert.deepEqual(errors, []);
  console.log("PASS: enabled editor, product deep link and return, design upload, denied camera, simulated camera cleanup and reopening.");
} finally { tab.close(); }

await import("./studio_generator_assertions.mjs");
await import("./studio_setting_assertions.mjs");
