#!/usr/bin/env node
// Builds the storefront into /dist from the data in /store.
//
//   npm run build        → full build
//   npm run dev          → build, serve on http://localhost:8000 and rebuild on changes
//
// You normally never edit this file. Products, collections, pages and brand
// settings all live in /store.

import fs from "node:fs";
import path from "node:path";
import { ROOT, BuildError, buildDirectory, writeFile, linkTree, hash, createMoney, absoluteUrl, ensureDir, h } from "./lib/util.mjs";
import { loadStore } from "./lib/load.mjs";
import { createImagePipeline } from "./lib/images.mjs";
import { buildStudioCss } from "./lib/legacy-css.mjs";
import { layout } from "./templates/layout.mjs";
import { renderHome } from "./templates/home.mjs";
import { renderCollection } from "./templates/collection.mjs";
import { browserProduct, renderProduct } from "./templates/product.mjs";
import { renderStudio } from "./templates/studio.mjs";
import { renderPage, renderWishlist, renderNotFound, renderOrderSuccess } from "./templates/pages.mjs";

const STATIC_SRC = path.join(ROOT, "src", "static");

function pageFile(directory, route) {
  if (!/^\/(?!\/)/.test(route) || /[?#\\]/.test(route) || route.split("/").some((s) => s === ".." || s === ".")) {
    throw new BuildError(`Invalid public route: ${route}`);
  }
  return path.join(directory, route, route.endsWith(".html") ? "" : "index.html");
}

export async function build({ quiet = false, studioPreview = false } = {}) {
  const DIST = buildDirectory(studioPreview);
  const started = Date.now();
  const log = quiet ? () => {} : (...a) => console.log(...a);
  const warnings = [];

  const store = loadStore();
  if (studioPreview) {
    Object.assign(store.site.studio, {
      enabled: true, editorEnabled: true,
      title: "3D Design Studio", seoTitle: "3D Design Studio and AR Try-On",
      intro: "Choose a piece, change the metal and stone, and try your design on with your camera or a photo."
    });
  }
  warnings.push(...store.warnings);

  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);

  // 1. Static files: legacy assets (fonts, videos, studio JS), product-folder photos, storefront CSS/JS.
  const editor = store.site.studio?.enabled && store.site.studio.editorEnabled !== false;
  const assetDirs = ["fonts", "images", "videos"];
  if (editor) assetDirs.push("js", "models", "textures", "vendor");
  let assetCount = 0;
  for (const dir of assetDirs) {
    assetCount += linkTree(path.join(ROOT, "assets", dir), path.join(DIST, "assets", dir), {
      skip: (file) => file.includes(`${path.sep}images${path.sep}responsive`)
    });
  }
  linkTree(path.join(ROOT, "store", "products"), path.join(DIST, "store", "products"), {
    skip: (file, entry) => entry.isFile() && !/\.(jpe?g|png|webp|avif|gif|mp4|webm)$/i.test(file)
  });
  linkTree(STATIC_SRC, path.join(DIST, "static"), { skip: (file) => file.endsWith("studio-overrides.css") || (!editor && file.endsWith("studio-page.js")) });
  for (const file of ["robots.txt"]) if (fs.existsSync(path.join(ROOT, "store", file))) fs.copyFileSync(path.join(ROOT, "store", file), path.join(DIST, file));

  const comparisons = {};
  if (studioPreview) {
    const motion = path.join(ROOT, "src", "studio", "ar-motion");
    comparisons.motion = JSON.parse(fs.readFileSync(path.join(motion, "comparison.json"), "utf8"));
    linkTree(motion, path.join(DIST, "static", "ar-motion"), { skip: file => !/\.(mp4|webp)$/.test(file) });
    const optics = path.join(ROOT, "src", "studio", "optical-comparison");
    comparisons.optics = JSON.parse(fs.readFileSync(path.join(optics, "measurements.json"), "utf8"));
    linkTree(optics, path.join(DIST, "static", "optical-comparison"), { skip: file => !file.endsWith(".webp") });
    for (const directory of ["realism-comparison", "setting-comparison", "photo-calibration"]) {
      const source = path.join(ROOT, "src", "studio", directory);
      comparisons[directory] = JSON.parse(fs.readFileSync(path.join(source, "designs.json"), "utf8"));
      linkTree(source, path.join(DIST, "static", directory), { skip: (file) => !file.endsWith(".webp") });
    }
  }

  // 2. Studio stylesheet (generated from the original CSS).
  if (editor) {
    const legacy = (name) => path.join(ROOT, "assets", "css", name);
    const studioCss = buildStudioCss({
      markupFile: path.join(ROOT, "src", "studio", "studio-markup.html"),
      scriptFiles: ["designer.js", "ar-tryon.js", "material-study.js"].map((f) => path.join(ROOT, "assets", "js", f)).filter((f) => fs.existsSync(f)),
      cssFiles: ["styles.css", "generator-v2.css", "experience.css", "photography.css"].map(legacy).filter((f) => fs.existsSync(f)),
      varsSelector: "body[data-page=\"customs\"]",
      scope: ".legacy-studio",
      overrides: fs.readFileSync(path.join(STATIC_SRC, "studio-overrides.css"), "utf8")
    });
    writeFile(path.join(DIST, "static", "studio.css"), studioCss);
  }

  // 3. Render context shared by every template.
  const versions = new Map();
  const images = createImagePipeline({ distDir: DIST, log });
  const ctx = {
    ...store,
    images,
    studioPreview,
    studioComparison: comparisons["realism-comparison"],
    settingComparison: comparisons["setting-comparison"],
    photoCalibration: comparisons["photo-calibration"],
    opticalMeasurements: comparisons.optics,
    arMotion: comparisons.motion,
    photoMeasurements: studioPreview
      ? JSON.parse(fs.readFileSync(path.join(ROOT, "src", "studio", "photo-calibration", "measurements.json"), "utf8"))
      : null,
    studioAssets: editor ? Object.fromEntries(["designer", "ar-tryon"].map((name) => {
      const file = `assets/js/${name}.js`;
      return [name, `/${file}?v=${hash(fs.readFileSync(path.join(DIST, file)))}`];
    })) : undefined,
    money: createMoney(store.site.brand.locale, store.site.brand.currency),
    warn: (msg) => warnings.push(msg),
    assetVersion(file) {
      if (!versions.has(file)) {
        const full = path.join(DIST, "static", file);
        versions.set(file, fs.existsSync(full) ? hash(fs.readFileSync(full)) : "0");
      }
      return versions.get(file);
    }
  };
  // Auto-detect video posters generated into assets/images/store/posters.
  for (const p of store.products) {
    for (const v of p.videos) {
      if (!v.poster) {
        const guess = `/assets/images/store/posters/${path.basename(v.src, path.extname(v.src))}.jpg`;
        if (fs.existsSync(path.join(ROOT, guess.slice(1)))) v.poster = guess;
      }
    }
  }

  const pages = [];
  const routes = new Set();
  const emit = (page) => {
    const file = pageFile(DIST, page.path);
    if (routes.has(file) || fs.existsSync(file)) throw new BuildError(`Duplicate public route: ${page.path}`);
    routes.add(file);
    const html = layout(ctx, page);
    writeFile(file, html);
    pages.push(page);
  };

  // 4. Pages.
  emit(renderHome(ctx));
  for (const c of store.collections) emit(renderCollection(c, ctx));
  emit(renderCollection({
    handle: "search", path: "/search/", title: "Search jewellery",
    tiles: [], products: store.products
  }, ctx, { search: true }));
  for (const p of store.products) emit(renderProduct(p, ctx));
  if (store.site.studio?.enabled) {
    const studioPage = renderStudio(ctx);
    if (studioPreview) studioPage.noindex = true;
    emit(studioPage);
    emit({
      ...studioPage,
      path: "/customs",
      canonical: absoluteUrl(store.site.brand.url, studioPage.path),
      noindex: true
    });
  }
  for (const page of store.pages) emit(renderPage(page, ctx));
  emit(renderWishlist(ctx));
  emit(renderOrderSuccess(ctx));
  emit(renderNotFound(ctx));

  // 5. Data for the browser (search, wishlist, quick view, bag).
  const catalog = store.products.map((p) => browserProduct(p, ctx));
  writeFile(path.join(DIST, "products.json"), JSON.stringify(catalog));

  // 6. Server-side price list for the checkout function (never trust prices from the browser).
  const serverCatalog = {
    generatedAt: new Date().toISOString(),
    currency: store.site.brand.currency,
    checkoutMode: store.site.checkout?.mode || "request",
    shippingCountries: store.site.checkout?.shippingCountries || ["CA", "US"],
    products: Object.fromEntries(catalog.map((p) => [p.slug, {
      slug: p.slug,
      inventoryId: p.inventoryId,
      name: p.name,
      price: p.price,
      currency: p.currency,
      purchasable: p.purchasable,
      maxQuantity: p.maxQuantity,
      image: absoluteUrl(store.site.brand.url, p.image),
      options: p.options.map((o) => ({ id: o.id, name: o.name, type: o.type, required: o.required, maxLength: o.maxLength, values: o.type === "text" ? undefined : o.values.map((v) => ({ value: v.value, label: v.label, add: v.add || 0, inquire: Boolean(v.inquire) })) }))
    }]))
  };
  // Only rewrite when prices/options actually changed, so a rebuild doesn't
  // leave a timestamp-only diff in git.
  const serverCatalogPath = path.join(ROOT, "netlify", "functions", "lib", "catalog.json");
  const withoutStamp = (catalog) => JSON.stringify({ ...catalog, generatedAt: undefined });
  let previousCatalog = null;
  try { previousCatalog = JSON.parse(fs.readFileSync(serverCatalogPath, "utf8")); } catch { /* first build */ }
  if (!studioPreview && (!previousCatalog || withoutStamp(previousCatalog) !== withoutStamp(serverCatalog))) {
    writeFile(serverCatalogPath, JSON.stringify(serverCatalog, null, 2) + "\n");
  }

  // 7. SEO + platform files.
  const b = store.site.brand;
  const soldPaths = new Set(store.products.filter((x) => x.availability === "sold").map((x) => x.url));
  const indexable = pages.filter((p) => !p.noindex && !p.path.endsWith(".html") && !soldPaths.has(p.path) && p.path !== "/collections/sold/");
  writeFile(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.w3.org/2000/sitemaps/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${indexable.map((p) => {
    const product = store.products.find((x) => x.url === p.path);
    const imgs = product ? product.images.slice(0, 5).map((img) => `<image:image><image:loc>${h(absoluteUrl(b.url, images.url(img.src, 1280)))}</image:loc></image:image>`).join("") : "";
    return `<url><loc>${h(absoluteUrl(b.url, p.path))}</loc>${imgs}</url>`;
  }).join("\n")}
</urlset>
`);
  if (!fs.existsSync(path.join(DIST, "robots.txt"))) {
    writeFile(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /.netlify/\nDisallow: /wishlist/\n\nSitemap: ${absoluteUrl(b.url, "/sitemap.xml")}\n`);
  }
  writeFile(path.join(DIST, "site.webmanifest"), JSON.stringify({
    name: b.name, short_name: b.shortName || b.name, description: b.description, start_url: "/", display: "standalone",
    background_color: store.site.theme.colors.background, theme_color: store.site.theme.colors.ink,
    icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }]
  }, null, 2));
  const mono = (b.monogram || b.shortName || b.name.slice(0, 1)).slice(0, 3);
  writeFile(path.join(DIST, "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${store.site.theme.colors.ink}"/><text x="32" y="${mono.length > 2 ? 39 : 41}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${mono.length > 2 ? 20 : 26}" letter-spacing="1" fill="${store.site.theme.colors.background}">${h(mono)}</text></svg>\n`);
  const redirects = (store.site.redirects || []).map((r) => `${r.from}  ${r.to}  ${r.status || 301}${r.force ? "!" : ""}`);
  writeFile(path.join(DIST, "_redirects"), `# Generated from store/site.json → "redirects"\n${redirects.join("\n")}\n`);

  // 8. Images.
  const imageStats = await images.flush();
  warnings.push(...images.warnings);
  const rules = store.site.redirects || [];
  for (const rule of rules) {
    const local = rule.to.split(/[?#]/)[0];
    if (!/^\/(?!\/)/.test(local) || local.startsWith("/.netlify/") || /[:*]/.test(local)) continue;
    if (routes.has(pageFile(DIST, local)) || rules.some((r) => r.from === local)) continue;
    if (!fs.statSync(path.join(DIST, local), { throwIfNoEntry: false })?.isFile()) {
      throw new BuildError(`Redirect ${rule.from} has an unknown destination ${rule.to}.`);
    }
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  log(`\n  ✓ Built ${pages.length} pages · ${store.products.length} products · ${store.collections.length} collections in ${seconds}s`);
  log(`    images: ${imageStats.generated} generated, ${imageStats.cached} from cache · ${assetCount} asset files linked`);
  if (warnings.length) log(`\n  Notes:\n    - ${warnings.join("\n    - ")}`);
  log(`\n  Output: ${path.relative(ROOT, DIST)}/\n`);
  return { pages, warnings };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("build.mjs")) {
  build({ studioPreview: process.argv.includes("--studio-preview") }).catch((error) => {
    if (error instanceof BuildError) {
      console.error(`\n  ✗ ${error.message}\n`);
    } else {
      console.error(error);
    }
    process.exit(1);
  });
}
