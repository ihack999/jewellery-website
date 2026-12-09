// All coordinates are millimetres in the stone's girdle frame, with the table towards +Z.
export function offsetOutline(outline, distance) {
  const area = outline.reduce((sum, p, i) => {
    const q = outline[(i + 1) % outline.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const edges = outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / length * Math.sign(area), (p[0] - q[0]) / length * Math.sign(area)];
  });
  const result = outline.map((p, i) => {
    const a = edges[(i + edges.length - 1) % edges.length], b = edges[i];
    // Bound the mitre at a pear tip or the re-entrant cleft of a heart.
    const scale = distance / Math.max(0.25, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + scale * (a[0] + b[0]), p[1] + scale * (a[1] + b[1])];
  });
  const concave = edges.some((a, i) => {
    const b = edges[(i + 1) % edges.length];
    return Math.sign(area) * (a[0] * b[1] - a[1] * b[0]) < -1e-8;
  });
  return concave ? trimLoops(result) : result;
}

// Offsetting a narrow internal corner can fold neighbouring edges across
// one another. Retain the exterior contour around that fold.
function trimLoops(points) {
  const area = polygon => Math.abs(polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0));
  for (let i = 0; i < points.length - 2; i++) {
    const a = points[i], b = points[i + 1];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
      const cross = rx * sy - ry * sx;
      if (Math.abs(cross) < 1e-12) continue;
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const t = (dx * sy - dy * sx) / cross, u = (dx * ry - dy * rx) / cross;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      const join = [a[0] + t * rx, a[1] + t * ry];
      const inside = [join, ...points.slice(i + 1, j + 1)];
      const outside = [...points.slice(0, i + 1), join, ...points.slice(j + 1)];
      return trimLoops(area(outside) > area(inside) ? outside : inside);
    }
  }
  return points;
}

export function createBezelWallGeometry(THREE, outline, { bottom, top, thickness, clearance = 0.025 }) {
  const bevel = Math.min(0.10, thickness * 0.22, (top - bottom) * 0.17);
  const path = (points) => points.map(([x, y]) => new THREE.Vector2(x, y));
  const outer = offsetOutline(outline, clearance + thickness - bevel);
  const inner = offsetOutline(outline, clearance + bevel);
  const shape = new THREE.Shape(path(outer));
  shape.holes.push(new THREE.Path(path(inner.reverse())));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: top - bottom - 2 * bevel, steps: 1, bevelEnabled: true,
    bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3
  });
  geometry.translate(0, 0, bottom + bevel);
  geometry.userData.bezel = { thicknessMm: thickness, clearanceMm: clearance, edgeRadiusMm: bevel, openBack: true };
  return geometry;
}
