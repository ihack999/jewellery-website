// A fixed tabletop light tent. Each modifier is projected onto the sphere seen
// from the piece. The prefiltered HDR map lights both metals and exiting gem rays.
export function createSoftboxEnvironment(THREE, renderer, source) {
  const width = 512, height = 256;
  const data = new Uint16Array(width * height * 4);
  const half = THREE.DataUtils.toHalfFloat, linear = THREE.DataUtils.fromHalfFloat;
  const cards = [
    // azimuth, elevation, half-width, half-height, central radiance
    [2.45, 0.32, 0.42, 1.18, 3.6],
    [-0.22, 0.16, 0.15, 1.30, 2.6],
    [-1.32, 0.98, 0.64, 0.39, 2.6],
    [0.90, -0.23, 0.33, 0.56, 1.15],
    [1.36, 0.20, 0.25, 1.45, 0.022],
    [-2.02, -0.24, 0.43, 0.85, 0.038]
  ].map(([az, el, w, h, radiance]) => ({
    ca: Math.cos(az), sa: Math.sin(az), ce: Math.cos(el), se: Math.sin(el), w, h, radiance
  }));
  const image = source?.image;
  const mean = new THREE.Vector3();
  let solidAngleWeight = 0;
  for (let row = 0; row < height; row++) {
    const latitude = ((row + 0.5) / height - 0.5) * Math.PI;
    const y = Math.sin(latitude), horizontal = Math.cos(latitude);
    solidAngleWeight += horizontal * width;
    for (let col = 0; col < width; col++) {
      const longitude = ((col + 0.5) / width - 0.5) * Math.PI * 2;
      const x = horizontal * Math.cos(longitude), z = horizontal * Math.sin(longitude);
      // Diffuse tent walls provide a broad return through the pavilion.
      // The black flags below still create distinct dark facet reflections.
      let light = 0.48 + 0.60 * ((y + 1) / 2);
      for (const card of cards) {
        const along = card.ca * x + card.sa * z;
        const forward = card.ce * along + card.se * y;
        if (forward <= 0) continue;
        const u = Math.abs(-card.sa * x + card.ca * z) / (forward * card.w);
        const v = Math.abs(card.ce * y - card.se * along) / (forward * card.h);
        const edge = Math.max(u, v);
        if (edge >= 1) continue;
        const t = Math.min(1, (1 - edge) / 0.16);
        light += (card.radiance * (1 - 0.22 * u) - light) * t * t * (3 - 2 * t);
      }
      const i = (row * width + col) * 4;
      const j = image ? (Math.floor((height - row - 0.5) * image.height / height) * image.width
        + Math.floor((col + 0.5) * image.width / width)) * 4 : 0;
      for (let channel = 0; channel < 3; channel++) {
        const room = image ? linear(image.data[j + channel]) : 0;
        const value = light + 0.64 * Math.min(24, room);
        data[i + channel] = half(value);
        mean.setComponent(channel, mean.getComponent(channel) + horizontal * value);
      }
      data[i + 3] = half(1);
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const target = pmrem.fromEquirectangular(map);
    target.texture.userData.studioMeanRadiance = mean.divideScalar(solidAngleWeight);
    return target;
  }
  finally { pmrem.dispose(); map.dispose(); }
}

// Sample the built surfaces in display-local coordinates once. Posing the piece
// only changes the world transform used to find its supporting points.
export function sampleSupportSurface(THREE, piece) {
  piece.updateMatrixWorld(true);
  const meshes = [];
  let count = 0;
  piece.traverse(mesh => {
    if (mesh.isMesh && mesh.geometry.attributes.position) {
      meshes.push(mesh);
      count += mesh.geometry.attributes.position.count;
    }
  });
  const stride = Math.max(1, Math.ceil(count / 4800));
  const samples = [], point = new THREE.Vector3();
  for (const mesh of meshes) {
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i += Math.min(stride, Math.max(1, Math.floor(positions.count / 12)))) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      samples.push(point.x, point.y, point.z);
    }
  }
  return new Float32Array(samples);
}

export function locateSupport(samples, matrix, position) {
  const e = matrix.elements;
  let minY = Infinity, nearest = 0;
  for (let i = 0; i < samples.length; i += 3) {
    const y = e[1] * samples[i] + e[5] * samples[i + 1] + e[9] * samples[i + 2];
    if (y < minY) { minY = y; nearest = i; }
  }
  return position.fromArray(samples, nearest).applyMatrix4(matrix);
}
