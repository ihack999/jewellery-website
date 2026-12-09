// Compare a textured patch at a landmark in two actual video frames. The
// symmetric check rejects a match that cannot find its way back to the source.
const radius = 6;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function patchCost(a, b, width, p, q) {
  let cost = 0;
  for (let y = -radius; y <= radius; y += 2) {
    const row = y * width;
    for (let x = -radius; x <= radius; x += 2) {
      cost += Math.abs(a[p + row + x] - b[q + row + x]);
    }
  }
  return cost / 49;
}

function match(a, b, width, height, x, y, reach) {
  const p = y * width + x;
  const xmin = Math.max(radius + 1, x - reach), xmax = Math.min(width - radius - 2, x + reach);
  const ymin = Math.max(radius + 1, y - reach), ymax = Math.min(height - radius - 2, y + reach);
  const cost = (u, v) => patchCost(a, b, width, p, v * width + u) + 0.045 * (Math.abs(u - x) + Math.abs(v - y));
  let bx = x, by = y, best = cost(x, y);
  if (best === 0) return { x, y, error: 0 };
  for (let v = ymin; v <= ymax; v += 2) {
    for (let u = xmin; u <= xmax; u += 2) {
      const error = cost(u, v);
      if (error < best) { best = error; bx = u; by = v; }
    }
  }
  const coarseX = bx, coarseY = by;
  for (let v = Math.max(ymin, coarseY - 2); v <= Math.min(ymax, coarseY + 2); v++) {
    for (let u = Math.max(xmin, coarseX - 2); u <= Math.min(xmax, coarseX + 2); u++) {
      const error = cost(u, v);
      if (error < best) { best = error; bx = u; by = v; }
    }
  }
  const refine = (left, right) => {
    const curvature = left + right - 2 * best;
    return curvature > 0.001 ? clamp(0.5 * (left - right) / curvature, -0.5, 0.5) : 0;
  };
  return { x: bx + refine(cost(bx - 1, by), cost(bx + 1, by)),
    y: by + refine(cost(bx, by - 1), cost(bx, by + 1)), error: best };
}

export function trackPatch(from, to, width, height, cx, cy, reach) {
  const x = Math.round(cx), y = Math.round(cy);
  if (x <= radius || x >= width - radius - 1 || y <= radius || y >= height - radius - 1) return null;
  let sum = 0, squares = 0;
  for (let v = y - radius; v <= y + radius; v += 2) {
    for (let u = x - radius; u <= x + radius; u += 2) {
      const value = from[v * width + u];
      sum += value; squares += value * value;
    }
  }
  const contrast = Math.sqrt(Math.max(0, squares / 49 - (sum / 49) ** 2));
  if (contrast < 5) return null;
  const next = match(from, to, width, height, x, y, reach);
  if (next.error > Math.min(24, 0.67 * contrast + 2)) return null;
  const ex = Math.round(next.x), ey = Math.round(next.y);
  const back = match(to, from, width, height, ex, ey, reach);
  if (Math.hypot(back.x - x, back.y - y) > 1.8) return null;
  return { dx: next.x - x, dy: next.y - y };
}

export class ImageMotion {
  constructor() { this.reset(); }

  reset() {
    this.context?.clearRect?.(0, 0, this.context.canvas.width, this.context.canvas.height);
    this.frames = [];
    this.cached = new WeakMap();
    this.unavailable = false;
  }

  observe(video, mediaTime) {
    if (this.unavailable || !Number.isFinite(mediaTime) || !(video?.videoWidth > 0 && video.videoHeight > 0)) return;
    if (this.frames.at(-1)?.time > mediaTime) this.reset();
    if (!this.context) {
      const canvas = document.createElement('canvas');
      this.context = canvas.getContext('2d', { willReadFrequently: true });
      if (!this.context) { this.unavailable = true; return; }
    }
    const scale = Math.min(1, 240 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = this.context.canvas;
    if (canvas.width !== width || canvas.height !== height || this.sourceWidth !== video.videoWidth || this.sourceHeight !== video.videoHeight) {
      canvas.width = width; canvas.height = height;
      this.sourceWidth = video.videoWidth; this.sourceHeight = video.videoHeight;
      this.reset();
    }
    if (this.frames.at(-1)?.time === mediaTime) return;
    let pixels;
    try {
      this.context.drawImage(video, 0, 0, width, height);
      pixels = this.context.getImageData(0, 0, width, height).data;
    } catch { this.unavailable = true; this.frames.length = 0; return; }
    const frame = this.frames.length === 8 ? this.frames.shift() : { luma: new Uint8Array(width * height) };
    for (let i = 0, p = 0; i < frame.luma.length; i++, p += 4) {
      frame.luma[i] = (77 * pixels[p] + 150 * pixels[p + 1] + 29 * pixels[p + 2]) >> 8;
    }
    frame.time = mediaTime;
    this.frames.push(frame);
    this.cached = new WeakMap();
  }

  hasPair(sourceTime, displayTime) {
    const age = displayTime - sourceTime;
    return Number.isFinite(sourceTime) && Number.isFinite(displayTime) && age > 0 && age <= 0.13
      && this.frames.some(frame => frame.time === sourceTime) && this.frames.some(frame => frame.time === displayTime);
  }

  translation(sourceTime, displayTime, anchor, support) {
    const previous = this.cached.get(anchor);
    if (previous && previous.sourceTime === sourceTime && previous.displayTime === displayTime) return previous.value;
    if (!this.hasPair(sourceTime, displayTime)) return null;
    const from = this.frames.find(frame => frame.time === sourceTime);
    const to = this.frames.find(frame => frame.time === displayTime);
    const { width, height } = this.context.canvas;
    const age = displayTime - sourceTime;
    const reach = clamp(Math.ceil(2.4 * Math.max(width, height) * age), 5, 27);
    const at = point => point && Number.isFinite(point.x + point.y) && trackPatch(from.luma, to.luma, width, height,
      point.x * width - 0.5, point.y * height - 0.5, reach);
    let shift = at(anchor);
    if (support.length === 2) {
      // A foreground object can cover a single patch. Use the closest
      // agreeing pair for distributed regions such as a torso or hair.
      const shifts = [shift, at(support[0]), at(support[1])].filter(Boolean);
      shift = null;
      let closest = 2.5;
      for (let i = 0; i < shifts.length; i++) {
        for (let j = 0; j < i; j++) {
          const a = shifts[i], b = shifts[j], distance = Math.hypot(a.dx - b.dx, a.dy - b.dy);
          if (distance < closest) { closest = distance; shift = { dx: (a.dx + b.dx) / 2, dy: (a.dy + b.dy) / 2 }; }
        }
      }
    } else if (!shift && support.length) {
      shift = at(support[0]);
    }
    const value = shift ? { x: shift.dx / width, y: shift.dy / height } : null;
    this.cached.set(anchor, { sourceTime, displayTime, value });
    return value;
  }
}
