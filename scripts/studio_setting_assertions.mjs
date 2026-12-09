import assert from "node:assert/strict";
import { openTab } from "./storefront_browser.mjs";

const tab = await openTab();
try {
  await tab.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await tab.go("/design-studio/#setting-reflections");
  const urls = await tab.evaluate("Array.from(one('#setting-reflections').querySelectorAll('article > a'), a => a.pathname + a.search)");
  assert.equal(urls.length, 4);
  for (const [index, url] of urls.entries()) {
    await tab.go(url + "&gemBounces=8");
    await tab.until("Number(one('[data-design-studio]')?.dataset.settingReflectionStones) > 0", 500);
    const wearable = await tab.evaluate(`(async () => {
      const { createWearableAsset } = await import('/assets/js/ar/wearable-asset.js?v=20260912-ar-render');
      const { configureWearableGemOptics } = await import('/assets/js/ar/gem-optics.js?v=20261209-local-metal');
      const { disposeGemRayMaterial } = await import('/assets/js/gem-ray-material.js?v=20261209-local-metal');
      const api=window.__tjcDesigner, state=api.getState(), piece=api.buildPiece(state,{wearable:true,wristWidthMm:55,neckCircumferenceMm:320});
      const asset=createWearableAsset(piece,state);
      const report=configureWearableGemOptics(asset,state);
      asset.renderBatches.dispose();
      piece.traverse(mesh => {
        disposeGemRayMaterial(mesh);
        mesh.geometry?.dispose();
        for(const material of [mesh.material].flat()) material?.dispose();
      });
      return report;
    })()`);
    assert.ok(wearable.mounted > 0 && wearable.traced >= wearable.mounted);
    if (index !== 0) continue;
    await tab.evaluate("one('[data-designer-canvas]').scrollIntoView({block:'center',behavior:'instant'})");
    // Compare the user's live switch on the same settled face-up diamond.
    // Sample inside the crown, away from the gold prongs and the background.
    await tab.evaluate(`window.framesForTest = n => new Promise(resolve => {
      const next=()=>--n ? requestAnimationFrame(next) : resolve(); requestAnimationFrame(next);
    }); window.stonePatch = async enabled => {
      const control=one('[data-compare-setting]'); control.checked=enabled; control.dispatchEvent(new Event('change',{bubbles:true}));
      await framesForTest(4);
      const canvas=one('[data-designer-canvas]'), patch=document.createElement('canvas'); patch.width=patch.height=30;
      const ctx=patch.getContext('2d'); ctx.drawImage(canvas,canvas.width*.46,canvas.height*.44,canvas.width*.08,canvas.height*.09,0,0,30,30);
      return Array.from(ctx.getImageData(0,0,30,30).data);
    }`);
    await tab.evaluate("framesForTest(95)");
    const on = await tab.evaluate("stonePatch(true)");
    const off = await tab.evaluate("stonePatch(false)");
    const restored = await tab.evaluate("stonePatch(true)");
    const difference = (a, b) => a.reduce((total, v, i) => total + Math.abs(v-b[i]), 0) / a.length;
    assert.ok(difference(on, off) > 0.8, "mount must change light inside the actual rendered stone");
    assert.ok(difference(on, restored) < difference(on, off) * 0.45, "restoring local reflections must recover the same facet pattern");
  }
  await tab.go(urls[0] + "&opticsMode=Fast");
  await tab.until("one('[data-design-studio]')?.dataset.designerPreview === 'ready'", 500);
  assert.equal(await tab.evaluate("one('[data-design-studio]').dataset.settingReflectionStones"), "0");
  console.log("PASS: live local metal reflections across four families, reversible diamond facet response and Fast raster mode.");
} finally { tab.close(); }
