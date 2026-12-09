// Capture the fitted assembly before display normalisation, AR articulation or
// export scaling. Keep render-only data outside the serialised design and GLB.
const mounts = new WeakMap();
const MAX_TRIANGLES = 32000;
const LEAF_SIZE = 6;
const ATLAS_WIDTH = 256;
const MAX_ATLAS_BYTES = 32 * 1024 * 1024;

export function registerSettingSurfaces(THREE, piece) {
  const metals = [], stones = [];
  piece.traverseVisible(part => {
    if (!part.isMesh) return;
    if (part.userData.isGem) { stones.push(part); return; }
    const material = part.material;
    if (part.userData.isHallmark || !material?.isMeshStandardMaterial || !material.visible
      || material.metalness < 0.5 || material.transparent || material.colorWrite === false) return;
    metals.push({ part, matrix: part.matrixWorld.clone(), material });
  });
  const assembly = { metals, surfaces: null, repeated: new Map(), geometryIds: new WeakMap(), geometryGroups: new Map(), nextId: 0, bytes: 0 };
  // Repeated baskets move as rigid units when a wearable bracelet bends.
  // Their own hardware is a stable optical neighbourhood in every wrist pose.
  for (const stone of stones) {
    const basket = stone.parent?.userData.stoneWidthMm && stones.length > 8 ? stone.parent : null;
    mounts.set(stone, { assembly, basket, matrix: stone.matrixWorld.clone() });
  }
}

function insidePart(part, ancestor) {
  for (; part; part = part.parent) if (part === ancestor) return true;
  return false;
}

function surfacesFor(THREE, mount) {
  const assembly = mount.assembly;
  if (!assembly.surfaces) {
    assembly.surfaces = [];
    for (const { part, matrix, material } of assembly.metals) {
      const geom = part.geometry;
      if (!geom.boundingBox) geom.computeBoundingBox();
      const count = part.isInstancedMesh ? part.count : 1;
      for (let i = 0; i < count; i++) {
        const placement = part.isInstancedMesh
          ? matrix.clone().multiply(new THREE.Matrix4().fromArray(part.instanceMatrix.array, i * 16)) : matrix;
        assembly.surfaces.push({ part, geom, matrix: placement, material, bounds: geom.boundingBox.clone().applyMatrix4(placement) });
      }
    }
  }
  return mount.basket ? assembly.surfaces.filter(({ part }) => insidePart(part, mount.basket)) : assembly.surfaces;
}

function sameBuffer(a, b) {
  return a === b || (a && b && a.length === b.length && a.every((value, i) => value === b[i]));
}

// Compare original geometry buffers before sharing. Matching a setting name
// alone would lose fitted claws, mixed metals or a custom-cut basket.
function geometryId(assembly, geometry) {
  if (assembly.geometryIds.has(geometry)) return assembly.geometryIds.get(geometry);
  const positions = geometry.attributes.position.array, normals = geometry.attributes.normal?.array, indices = geometry.index?.array;
  const key = [positions.length, indices?.length, geometry.drawRange.start, geometry.drawRange.count].join(",");
  const group = assembly.geometryGroups.get(key) || [];
  let entry = group.find(g => sameBuffer(g.positions, positions) && sameBuffer(g.normals, normals) && sameBuffer(g.indices, indices));
  if (!entry) {
    entry = { id: assembly.nextId++, positions, normals, indices };
    group.push(entry);
    assembly.geometryGroups.set(key, group);
  }
  assembly.geometryIds.set(geometry, entry.id);
  return entry.id;
}

function basketKey(THREE, mount, surfaces, box) {
  const inverse = mount.matrix.clone().invert(), relative = new THREE.Matrix4();
  const components = surfaces.map(({ geom, matrix, material }) => {
    relative.multiplyMatrices(inverse, matrix);
    return [geometryId(mount.assembly, geom), ...relative.elements.map(v => Math.round(v * 1e7)),
      ...material.color.toArray(), material.roughness].join(",");
  });
  return [...box.min.toArray(), ...box.max.toArray(), ...components].join("|");
}

function packNormal(x, y, z) {
  const length = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  x /= length;
  y /= length;
  if (z < 0) {
    const oldX = x;
    x = (1 - Math.abs(y)) * (oldX < 0 ? -1 : 1);
    y = (1 - Math.abs(oldX)) * (y < 0 ? -1 : 1);
  }
  return Math.round((x * 0.5 + 0.5) * 4095) + Math.round((y * 0.5 + 0.5) * 4095) * 4096;
}

// The draw meshes remain untouched. Gather their original triangles and vertex
// normals inside the stone's local neighbourhood, including fitted claw tips.
function gather(THREE, mount, surfaces, localBox) {
  const worldBox = localBox.clone().applyMatrix4(mount.matrix);
  const inverse = mount.matrix.clone().invert();
  const out = [];
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const triangleBox = new THREE.Box3();
  for (const { geom, matrix, material, bounds } of surfaces) {
    if (!worldBox.intersectsBox(bounds)) continue;
    const transform = new THREE.Matrix4().multiplyMatrices(inverse, matrix);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(transform);
    const positions = geom.attributes.position, normals = geom.attributes.normal;
    const vertices = new Float32Array(positions.count * 3);
    const encoded = new Float32Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(transform).toArray(vertices, i * 3);
      if (normals) {
        normal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix);
        encoded[i] = packNormal(normal.x, normal.y, normal.z);
      }
    }
    const ids = geom.index?.array;
    const first = geom.drawRange.start, end = Math.min(ids?.length ?? positions.count, first + geom.drawRange.count);
    for (let i = first; i + 2 < end; i += 3) {
      const a = ids ? ids[i] : i, b = ids ? ids[i + 1] : i + 1, c = ids ? ids[i + 2] : i + 2;
      triangleBox.makeEmpty();
      for (const vertex of [a, b, c]) triangleBox.expandByPoint(point.fromArray(vertices, vertex * 3));
      if (!triangleBox.intersectsBox(localBox)) continue;
      const x = vertices[a*3], y = vertices[a*3+1], z = vertices[a*3+2];
      const ux = vertices[b*3]-x, uy = vertices[b*3+1]-y, uz = vertices[b*3+2]-z;
      const vx = vertices[c*3]-x, vy = vertices[c*3+1]-y, vz = vertices[c*3+2]-z;
      const nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      if (nx*nx + ny*ny + nz*nz < 1e-22) continue;
      const face = normals ? 0 : packNormal(nx, ny, nz);
      out.push({ min: triangleBox.min.toArray(), max: triangleBox.max.toArray(), data: [
        x, y, z, normals ? encoded[a] : face,
        ux, uy, uz, normals ? encoded[b] : face,
        vx, vy, vz, normals ? encoded[c] : face,
        material.color.r, material.color.g, material.color.b, material.roughness
      ] });
      if (out.length > MAX_TRIANGLES) return null;
    }
  }
  return out;
}

// Sorting along a Morton curve once keeps neighbouring faces in nearby leaves.
// The tree is balanced, so a bounded GPU traversal stack covers every depth.
function spreadBits(n) {
  n = (n | (n << 16)) & 0x030000ff;
  n = (n | (n << 8)) & 0x0300f00f;
  n = (n | (n << 4)) & 0x030c30c3;
  return (n | (n << 2)) & 0x09249249;
}

function packTree(triangles) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of triangles) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], t.min[k]); max[k] = Math.max(max[k], t.max[k]);
  }
  for (const t of triangles) {
    let code = 0;
    for (let k = 0; k < 3; k++) {
      const coordinate = ((t.min[k] + t.max[k]) * 0.5 - min[k]) / (max[k] - min[k] || 1);
      code |= spreadBits(Math.round(coordinate * 1023)) << k;
    }
    t.code = code;
  }
  triangles.sort((a, b) => a.code - b.code);
  const nodes = [];
  function divide(start, end) {
    const index = nodes.length;
    const node = [Infinity, Infinity, Infinity, -start-1, -Infinity, -Infinity, -Infinity, end-start];
    nodes.push(node);
    if (end - start <= LEAF_SIZE) {
      for (let i = start; i < end; i++) for (let k = 0; k < 3; k++) {
        node[k] = Math.min(node[k], triangles[i].min[k]);
        node[4+k] = Math.max(node[4+k], triangles[i].max[k]);
      }
    } else {
      const mid = (start + end) >>> 1;
      const left = divide(start, mid), right = divide(mid, end);
      node[3] = left; node[7] = right;
      for (let k = 0; k < 3; k++) {
        node[k] = Math.min(nodes[left][k], nodes[right][k]);
        node[4+k] = Math.max(nodes[left][4+k], nodes[right][4+k]);
      }
    }
    return index;
  }
  divide(0, triangles.length);
  const triangleOffset = nodes.length * 2;
  const height = Math.ceil((triangleOffset + triangles.length * 4) / ATLAS_WIDTH);
  const data = new Float32Array(ATLAS_WIDTH * height * 4);
  nodes.forEach((node, i) => data.set(node, i * 8));
  triangles.forEach((t, i) => data.set(t.data, triangleOffset * 4 + i * 16));
  return { data, width: ATLAS_WIDTH, height, triangleOffset, triangleCount: triangles.length };
}

// Integrate the open sky and single-metal return seen from the stone. The
// equal-area directions and affine BRDF fit are shared by repeated settings.
export function settingMeanReturn(THREE, atlas, bounds) {
  if (atlas.meanReturn) return atlas.meanReturn;
  const origin = bounds.getCenter(new THREE.Vector3());
  const a = atlas.data, rays = 64;
  const ray = new THREE.Ray(origin), box = new THREE.Box3();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const hit = new THREE.Vector3(), normal = new THREE.Vector3(), colour = new THREE.Vector3();
  const factor = new THREE.Vector3();
  let slope = 0;
  for (let i = 0; i < rays; i++) {
    const z = 1 - 2 * (i + 0.5) / rays, radius = Math.sqrt(1 - z*z);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    ray.direction.set(radius * Math.cos(angle), radius * Math.sin(angle), z);
    const stack = [0];
    let nearest = Infinity, selected = -1;
    while (stack.length) {
      const n = stack.pop() * 8;
      box.min.fromArray(a, n); box.max.fromArray(a, n + 4);
      if (!ray.intersectsBox(box)) continue;
      if (a[n+3] >= 0) {
        stack.push(a[n+3], a[n+7]);
        continue;
      }
      const start = -a[n+3] - 1;
      for (let j = 0; j < a[n+7]; j++) {
        const t = (atlas.triangleOffset + 4 * (start+j)) * 4;
        v0.fromArray(a, t);
        v1.fromArray(a, t+4).add(v0);
        v2.fromArray(a, t+8).add(v0);
        if (!ray.intersectTriangle(v0, v1, v2, false, hit)) continue;
        const distance = origin.distanceToSquared(hit);
        if (distance < nearest) { nearest = distance; selected = t; }
      }
    }
    if (selected < 0) { factor.addScalar(1); continue; }
    const t = selected, roughness = a[t+15];
    normal.crossVectors(v1.fromArray(a, t+4), v2.fromArray(a, t+8)).normalize();
    // Three's split-sum EnvironmentBRDF is a * F0 + b, with F90 = 1.
    const nv = Math.min(1, Math.abs(normal.dot(ray.direction)));
    const r = 1 - roughness;
    const d = Math.min(r*r, 2 ** (-9.28 * nv)) * r + 0.0425 - 0.0275 * roughness;
    const gain = 1.04 - 0.572 * roughness - 1.04 * d;
    const bias = -0.04 + 0.022 * roughness + 1.04 * d;
    factor.add(colour.fromArray(a, t+12).multiplyScalar(gain).addScalar(bias));
    slope += gain;
  }
  atlas.meanReturn = { factor: factor.divideScalar(rays), slope: slope / rays };
  return atlas.meanReturn;
}

export function buildSettingAtlas(THREE, gem) {
  const mount = mounts.get(gem);
  if (!mount) return null;
  if ("atlas" in mount) return mount.atlas;
  if (!gem.geometry.boundingBox) gem.geometry.computeBoundingBox();
  const box = gem.geometry.boundingBox, size = box.getSize(new THREE.Vector3());
  const diameter = Math.max(size.x, size.y, size.z);
  const surfaces = surfacesFor(THREE, mount);
  const key = mount.basket ? basketKey(THREE, mount, surfaces, box) : null;
  if (key && mount.assembly.repeated.has(key)) {
    mount.atlas = mount.assembly.repeated.get(key);
    return mount.atlas;
  }
  let atlas = null;
  const available = MAX_ATLAS_BYTES - mount.assembly.bytes;
  if (available < ATLAS_WIDTH * 16) return null;
  // Dense custom heads retain the immediate seat first. Never truncate a list
  // of faces in draw order, which would make one side of a setting disappear.
  for (const reach of [0.75, 0.3, 0.08]) {
    const triangles = gather(THREE, mount, surfaces, box.clone().expandByScalar(diameter * reach));
    if (!triangles || triangles.length * 64 > available) continue;
    if (!triangles.length) break;
    const candidate = packTree(triangles);
    if (candidate.data.byteLength > available) continue;
    const first = triangles[0].data;
    candidate.baseAlloy = triangles.every(({ data }) => data[12] === first[12]
      && data[13] === first[13] && data[14] === first[14]) ? new THREE.Vector3().fromArray(first, 12) : null;
    atlas = candidate;
    mount.assembly.bytes += atlas.data.byteLength;
    break;
  }
  mount.atlas = atlas;
  if (key) mount.assembly.repeated.set(key, atlas);
  return atlas;
}
