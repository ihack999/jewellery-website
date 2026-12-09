// Measure the exact displayed plates. Ellipse centres and radii in the manifest
// use a 320 × 240 coordinate grid, shared by both render passes.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const directory = new URL("../src/studio/photo-calibration/", import.meta.url);
const optical = process.argv.includes("--optical");
const renderDirectory = optical ? new URL("../src/studio/optical-comparison/", import.meta.url) : directory;
const designs = JSON.parse(await readFile(new URL("designs.json", directory), "utf8"));
const linear = Array.from({ length: 256 }, (_, value) => {
  const encoded = value / 255;
  return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
});

function lab(r, g, b) {
  const curve = value => value > (6 / 29) ** 3 ? Math.cbrt(value) : value / (3 * (6 / 29) ** 2) + 4 / 29;
  const x = curve((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = curve(0.2126729 * r + 0.7151522 * g + 0.0721750 * b);
  const z = curve((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function percentile(values, p) {
  values.sort((a, b) => a - b);
  const index = (values.length - 1) * p;
  const lower = Math.floor(index);
  return values[lower] + (index - lower) * (values[Math.ceil(index)] - values[lower]);
}

async function measure(id, pass, masks) {
  const file = await readFile(new URL(id + "-" + pass + ".webp", pass === "reference" ? directory : renderDirectory));
  const { data, info } = await sharp(file).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const a = [], b = [], lightness = [];
  for (const [material, ellipses] of Object.entries(masks)) {
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const u = (x + 0.5) * 320 / info.width, v = (y + 0.5) * 240 / info.height;
        if (!ellipses.some(([cx, cy, rx, ry]) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1)) continue;
        const i = (y * info.width + x) * info.channels;
        const [L, A, B] = lab(linear[data[i]], linear[data[i + 1]], linear[data[i + 2]]);
        if (material === "diamond") lightness.push(L);
        else if (L > 20 && L < 90 && Math.max(data[i], data[i + 1], data[i + 2]) < 254) {
          a.push(A);
          b.push(B);
        }
      }
    }
  }
  if (!a.length || !lightness.length) throw new Error("Empty material sample in " + id + " " + pass);
  return { metalA: percentile(a, 0.5), metalB: percentile(b, 0.5), stoneL25: percentile(lightness, 0.25),
    stoneL50: percentile(lightness, 0.5), stoneL90: percentile(lightness, 0.9), metalPixels: a.length, stonePixels: lightness.length };
}

// A tile is marked when any pixel crosses the threshold on the displayed crop.
// Store the map in tile coordinates so the overlay stays aligned at every zoom.
async function changedTiles(id) {
  const load = async pass => sharp(await readFile(new URL(id + "-" + pass + ".webp", renderDirectory)))
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [before, after] = await Promise.all([load("before"), load("after")]);
  const { width, height, channels } = before.info;
  const tileSize = 8, columns = Math.ceil(width / tileSize), rows = Math.ceil(height / tileSize);
  const changed = new Uint8Array(columns * rows);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels, a = before.data, b = after.data;
      if (a[i] === b[i] && a[i+1] === b[i+1] && a[i+2] === b[i+2]) continue;
      const [L, A, B] = lab(linear[a[i]], linear[a[i+1]], linear[a[i+2]]);
      const [l, u, v] = lab(linear[b[i]], linear[b[i+1]], linear[b[i+2]]);
      if ((L-l)**2 + (A-u)**2 + (B-v)**2 > 1) changed[Math.floor(y/tileSize)*columns + Math.floor(x/tileSize)] = 1;
    }
  }
  const spans = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns;) {
      if (!changed[y * columns + x]) { x++; continue; }
      const start = x++;
      while (x < columns && changed[y * columns + x]) x++;
      spans.push(`M${start} ${y}h${x-start}v1h-${x-start}z`);
    }
  }
  return { tileSize, columns, rows, count: changed.reduce((sum, value) => sum + value, 0), path: spans.join("") };
}

const save = process.argv.includes("--save");
const requested = process.argv.slice(2).filter(arg => !["--save", "--optical"].includes(arg));
if (save && requested.length) throw new Error("Save requires all plates per design");
const results = {};
for (const design of designs) {
  results[design.id] = {};
  for (const pass of requested.length ? requested : optical ? ["reference", "before", "after", "catalogue"] : ["reference", "before", "after"]) {
    const masks = pass === "reference" ? design.samples.reference : design.samples.render;
    const values = await measure(design.id, pass, masks);
    const rounded = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, +value.toFixed(2)]));
    results[design.id][pass] = rounded;
    console.log(design.id, pass, JSON.stringify(rounded));
  }
  if (optical && save) results[design.id].tiles = await changedTiles(design.id);
}
if (save) await writeFile(new URL("measurements.json", renderDirectory), JSON.stringify(results, null, 2) + "\n");
