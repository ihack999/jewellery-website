import assert from "node:assert/strict";
import * as THREE from "../assets/js/three.module.js";
import { buildSettingAtlas, registerSettingSurfaces } from "../assets/js/setting-reflections.js";
import { installGemRayMaterial, disposeGemRayMaterial, enableSettingReflections, supportsSettingAlloy, setSettingAlloy } from "../assets/js/gem-ray-material.js";

const vector = (x, y, z) => new THREE.Vector3(x, y, z);
const root = new THREE.Group();
root.rotation.set(0.21, -0.56, 0.1);
root.scale.set(0.25, 0.12, 0.16);
const gold = new THREE.MeshStandardMaterial({ color: 0xd6a34b, metalness: 1, roughness: 0.14 });
const platinum = new THREE.MeshStandardMaterial({ color: 0xe9eef0, metalness: 1, roughness: 0.22 });
const stones = [];
for (let index = 0; index < 10; index++) {
  const basket = new THREE.Group();
  basket.position.x = index * 8;
  basket.rotation.z = index * 0.17;
  basket.userData.stoneWidthMm = 2;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshPhysicalMaterial({ transmission: 1, ior: 2.417 }));
  gem.userData.isGem = true;
  basket.add(gem);
  for (const [x, metal] of [[1.08, index === 9 ? platinum : gold], [1.42, platinum]]) {
    const claw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.64), metal);
    claw.position.set(x, 0.48, -0.13);
    basket.add(claw);
  }
  root.add(basket);
  stones.push(gem);
}
root.updateMatrixWorld(true);
registerSettingSurfaces(THREE, root);
const atlas = buildSettingAtlas(THREE, stones[0]);

function sample(origin, direction) {
  const ray = new THREE.Ray(origin, direction), point = vector(0, 0, 0);
  const stack = [0];
  let distance = Infinity, color, roughness;
  while (stack.length) {
    const node = stack.pop() * 8;
    const a = atlas.data;
    const bounds = new THREE.Box3(new THREE.Vector3().fromArray(a, node), new THREE.Vector3().fromArray(a, node+4));
    if (!ray.intersectsBox(bounds)) continue;
    if (a[node+3] >= 0) {
      stack.push(a[node+3], a[node+7]); continue;
    }
    const start = -a[node+3] - 1;
    for (let i = 0; i < a[node+7]; i++) {
      const t = (atlas.triangleOffset + (start+i)*4)*4;
      const v = new THREE.Vector3().fromArray(a, t);
      const b = new THREE.Vector3().fromArray(a, t+4).add(v), c = new THREE.Vector3().fromArray(a, t+8).add(v);
      if (ray.intersectTriangle(v, b, c, false, point) && point.distanceTo(origin) < distance) {
        distance = point.distanceTo(origin);
        color = [...a.slice(t+12, t+15)]; roughness = a[t+15];
      }
    }
  }
  return { distance, color, roughness };
}

assert.equal(atlas.triangleCount, 24);
const hit = sample(vector(0.3, 0.48, -0.13), vector(1, 0, 0));
assert.ok(Math.abs(hit.distance - 0.7) < 1e-6);
assert.ok(hit.color.every((value, i) => Math.abs(value-gold.color.toArray()[i]) < 1e-6));
assert.ok(Math.abs(hit.roughness - gold.roughness) < 1e-6);
assert.equal(sample(vector(0.3, 0, -0.13), vector(1, 0, 0)).distance, Infinity);
assert.equal(buildSettingAtlas(THREE, stones[1]), atlas);
assert.notEqual(buildSettingAtlas(THREE, stones[9]), atlas);
root.position.set(40, 60, 10);
root.scale.multiplyScalar(2);
root.updateMatrixWorld(true);
assert.equal(buildSettingAtlas(THREE, stones[1]), atlas);
const uniforms = stones.slice(0, 2).map(stone => {
  assert.ok(installGemRayMaterial(THREE, stone));
  const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
  stone.material.onBeforeCompile(shader);
  return shader.uniforms;
});
assert.equal(uniforms[0].settingAtlas.value, uniforms[1].settingAtlas.value);
enableSettingReflections(stones[0], false);
assert.equal(uniforms[0].settingEnabled.value, false);
assert.equal(uniforms[1].settingEnabled.value, true);
let released = 0;
uniforms[0].settingAtlas.value.addEventListener("dispose", () => released++);
disposeGemRayMaterial(stones[0]);
assert.equal(released, 0);
disposeGemRayMaterial(stones[1]);
assert.equal(released, 1);
console.log("PASS: actual claw intersections and misses, nearest alloy and finish, pose invariance, repeated-seat sharing and GPU texture disposal.");

// Compare an alloy edit with a new single-alloy mount around the same stone.
// A surrounding shell makes every sampled direction cross metal.
function enclosedStone(material) {
  const group = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshPhysicalMaterial({ transmission: 1, ior: 2.417 }));
  stone.userData.isGem = true;
  group.add(stone, new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), material));
  group.updateMatrixWorld(true);
  registerSettingSurfaces(THREE, group);
  return stone;
}
const light = vector(0.8, 1.1, 1.5);
function tailUniforms(stone, studioMean) {
  assert.ok(installGemRayMaterial(THREE, stone, { studioMean }));
  const shader = { vertexShader: "", fragmentShader: "", uniforms: {} };
  stone.material.onBeforeCompile(shader);
  return shader.uniforms;
}
const silver = platinum.clone();
silver.roughness = gold.roughness;
const edited = enclosedStone(gold), fresh = enclosedStone(silver);
const changed = tailUniforms(edited, light), expected = tailUniforms(fresh, light);
assert.ok(supportsSettingAlloy(edited, gold.color));
assert.ok(changed.gemTailLight.value.z < light.z);
const originalTail = changed.gemTailLight.value.clone();
setSettingAlloy(edited, silver.color);
assert.ok(supportsSettingAlloy(edited, silver.color));
assert.ok(changed.gemTailLight.value.distanceTo(expected.gemTailLight.value) < 1e-6);
enableSettingReflections(edited, false);
assert.ok(changed.gemTailLight.value.equals(light));
enableSettingReflections(edited, true);
setSettingAlloy(edited, gold.color);
assert.ok(changed.gemTailLight.value.distanceTo(originalTail) < 1e-6);
const arStone = enclosedStone(gold);
assert.equal(tailUniforms(arStone, null).gemTailLight, undefined);
assert.equal(buildSettingAtlas(THREE, arStone).meanReturn, undefined);
for (const stone of [edited, fresh, arStone]) disposeGemRayMaterial(stone);
console.log("PASS: capped-path lighting, reversible alloy response, reference rebuild and lazy studio-only integration.");
