import assert from "node:assert/strict";
import { openTab } from "./storefront_browser.mjs";

const tab = await openTab();
const baseline = [];
const variations = [
  { piece: "Ring", shape: "Heart", setting: "Bezel", stoneTilt: "12", setRotation: "30" },
  { piece: "Necklace", silhouette: "Pendant", shape: "Trillion", metal: "Rose Gold" },
  { piece: "Bracelet", silhouette: "Cuff", braceletWidthMm: "8", finish: "Hammered" },
  { piece: "Earrings", silhouette: "Drop", shape: "Pear", setting: "Bezel" }
];

async function inspect(design, exportGlb) {
  // Run against the same buildPiece entry point used by camera AR and download.
  return tab.evaluate(`(async () => {
    const design = ${JSON.stringify(design)}, api = window.__tjcDesigner;
    const THREE = await import('/assets/js/three.module.js');
    const piece = api.buildPiece(design);
    const spec = piece.userData.jewellerySpec;
    const size = object => new THREE.Box3().setFromObject(object, true).getSize(new THREE.Vector3()).toArray();
    const extent = size(piece);
    let hash = 2166136261, parts = 0, bezels = 0;
    const update = values => {
      for (const value of values) {
        if (!Number.isFinite(value)) throw Error("Non-finite geometry");
        hash = Math.imul(hash ^ Math.round(value * 100000), 16777619);
      }
    };
    piece.traverse(mesh => {
      if (!mesh.isMesh) return;
      if (!mesh.userData.partRole) throw Error("Missing part role");
      parts++;
      if (mesh.geometry.userData.bezel) bezels++;
      update(mesh.matrixWorld.elements);
      update(mesh.geometry.attributes.position.array);
      if (mesh.geometry.index) update(mesh.geometry.index.array);
    });
    const state = { family: spec.piece, parts, hash, extent, bezels,
      mount: piece.userData.focalMount, physical: piece.userData.physical };
    if (${exportGlb}) {
      const { exportPieceGlb } = await import('/assets/js/design-export.js');
      const glb = new DataView(await (await exportPieceGlb(piece, spec)).arrayBuffer());
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb.buffer, 20, glb.getUint32(12, true))));
      const root = json.nodes[json.scenes[0].nodes[0]];
      if (glb.getUint32(0, true) !== 0x46546c67 || root.extras.outputUnits !== 'metres') throw Error('Invalid metre-scale GLB');
      const exported = size(piece);
      if (extent.some((v, i) => Math.abs(v * 0.001 / spec.world.unitsPerMm - exported[i]) > 1e-6)) throw Error('GLB dimensions changed');
      if (JSON.stringify(root.extras.focalMount) !== JSON.stringify(state.mount)) throw Error('GLB seat frame changed');
    }
    const ar = api.buildPiece(design, { wearable: true, neckCircumferenceMm: 320, wristWidthMm: 55 });
    if (JSON.stringify(ar.userData.physical) !== JSON.stringify(state.physical) || !size(ar).every(v=>v>0 && Number.isFinite(v))) throw Error('Wearable geometry lost physical specification');
    for (const group of [ar, piece]) group.traverse(part => {
      part.geometry?.dispose();
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      materials.forEach(material => material?.dispose());
    });
    return state;
  })()`);
}

try {
  for (const emptyStore of [false, true]) {
    if (emptyStore) {
      await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `{
        let store;
        Object.defineProperty(window, 'STORE', { configurable:true,
          get:()=>store, set:value=>{store={...value,brand:'Atelier Two',monogram:'AT',studioStyle:undefined,catalog:'data:application/json,%5B%5D'}} });
      }` });
    }
    await tab.go("/design-studio/");
    await tab.until("!!window.__tjcDesigner && one('[data-design-studio]').dataset.designerPreview === 'ready'", 500);
    const designs = await tab.evaluate("Array.from(document.querySelectorAll('#studio-comparison article > a'), a => Object.fromEntries(new URL(a.href).searchParams))");
    assert.equal(designs.length, 4);
    if (emptyStore) {
      assert.equal(await tab.evaluate("STORE.brand"), "Atelier Two");
      assert.deepEqual(await tab.evaluate("fetch(STORE.catalog).then(r=>r.json())"), []);
    }
    const original = await tab.evaluate("window.__tjcDesigner.getState()");
    for (const [i, design] of [...designs, ...variations].entries()) {
      const state = await inspect(design, !emptyStore && i < designs.length);
      assert.equal(state.family, design.piece);
      assert.ok(state.parts && state.extent.every(v=>v>0));
      if (design.setting === "Bezel") assert.ok(state.bezels > 0);
      if (emptyStore) assert.deepEqual(state, baseline[i]);
      else baseline.push(state);
    }
    assert.deepEqual(await tab.evaluate("window.__tjcDesigner.getState()"), original);
  }
  console.log("PASS: eight custom designs across two brands, empty catalogue, stable geometry and mounting frames, four GLBs and wearable builds.");
} finally { tab.close(); }
