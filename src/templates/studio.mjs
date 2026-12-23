// The Design Studio page: the real-time 3D designer (assets/js/designer.js)
// wrapped in the storefront, plus a custom-request form it can fill in.
import fs from "node:fs";
import path from "node:path";
import { h, ROOT } from "../lib/util.mjs";
import { icon, breadcrumbs } from "./components.mjs";
import { bespokeHero, ringAdHead, commissionOpening, braceletStudy, commissionQuestions } from "./bespoke.mjs";

const MARKUP = path.join(ROOT, "src", "studio", "studio-markup.html");

function requestForm(ctx) {
  const editor = ctx.site.studio.editorEnabled !== false;
  const budgets = [["500 to 1000", "$500 – $1,000"], ["1000 to 5000", "$1,000 – $5,000"], ["5000 to 10000", "$5,000 – $10,000"], ["10000 plus", "$10,000+"]];
  return `<section class="section request" id="request-form" aria-labelledby="request-title">
  <div class="wrap request__grid">
    <div class="request__intro">
      <p class="${editor ? "eyebrow" : "commission-kicker"}">Your design brief</p>
      <h2 class="section-title" id="request-title">Tell us about<br><em>your piece.</em></h2>
      <p>${editor ? "Send your studio design, or start with a photo and a few words." : "A photo, a favourite detail, or a few words about the person who will wear it. Start wherever you are."}</p>
      <div class="request__reply">
        <strong>What happens next</strong>
        <p>The atelier reviews your brief and usually replies within one business day. We’ll work through materials, price and timing with you before you commit.</p>
      </div>
      ${editor ? `<a class="btn btn--ghost" href="#design-studio">${icon("cube", { size: 18 })} Back to the 3D studio</a>` : ""}
    </div>

    <form class="request__form" name="custom-request" method="POST" action="${h(ctx.site.studio.path)}" data-netlify="true" netlify-honeypot="bot-field" enctype="multipart/form-data" data-custom-request>
      <input type="hidden" name="request-reference">
      <input type="hidden" name="form-name" value="custom-request">
      <input type="hidden" name="design-summary" data-design-summary-field>
      <p class="visually-hidden"><label>Leave empty <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>

      <div class="design-brief" data-design-brief-card hidden>
        <div class="design-brief__media">
          <img data-design-brief-image alt="Your custom jewellery design" hidden>
          <div class="design-brief__placeholder" data-design-brief-placeholder>${icon("cube", { size: 28 })}</div>
        </div>
        <div class="design-brief__body">
          <p class="eyebrow">Your studio design</p>
          <h3 data-design-brief-title>Custom design</h3>
          <p data-design-brief-copy></p>
          <dl data-design-brief-specs></dl>
          <ol class="visually-hidden" data-design-brief-steps></ol>
        </div>
      </div>

      <p class="brief-required" id="brief-required">Only your first name and email are required.</p>
      <fieldset class="brief-group"><legend>Your idea</legend><div class="form-grid">
        <div class="field field--wide"><label for="piece-type">Piece <span class="optional">(optional)</span></label><input id="piece-type" name="piece-type" list="piece-types" placeholder="Choose or describe a piece"><datalist id="piece-types"><option value="Ring"><option value="Engagement ring"><option value="Necklace"><option value="Bracelet"><option value="Earrings"></datalist></div>
        <div class="field field--wide"><label for="description">Tell us about it</label><textarea id="description" name="description" rows="5" placeholder="What you love, what you'd change, who it's for…"></textarea></div>
        <div class="field field--wide">
          <span class="field__label" id="inspiration-label">Inspiration</span>
          <div class="file-drop" data-file-picker>
            <input id="inspiration-upload" name="inspiration-upload" type="file" accept="image/*" aria-labelledby="inspiration-label photo-action" data-file-input>
            <label for="inspiration-upload">
              ${icon("sparkle", { size: 22 })}
              <strong id="photo-action">Add a reference photo</strong>
              <span data-file-name>${editor ? "Your 3D design is attached here automatically when you send it from the studio." : "Choose a photo or drop it here."}</span>
              <span class="file-drop__preview" data-design-preview hidden></span>
            </label>
          </div>
          ${editor ? "" : `<p class="file-feedback" data-file-feedback role="status"></p><div class="brief-attachment" data-brief-attachment hidden><img alt="Selected reference" hidden><button type="button" data-remove-reference>Remove photo</button></div>`}
        </div>
      </div></fieldset>
      <details class="brief-details"${editor ? " open" : ""}><summary>Materials, budget &amp; other details <span>Optional</span>${icon("chevronDown",{size:16})}</summary>
        <div class="form-grid">
        <div class="field"><label for="metal-preference">Metal</label><input id="metal-preference" name="metal-preference" placeholder="e.g. 18K yellow gold"></div>
        <div class="field"><label for="stone-preference">Stone</label><input id="stone-preference" name="stone-preference" placeholder="e.g. 1.5 ct oval lab-grown diamond"></div>
        <div class="field"><label for="finish-preference">Setting &amp; details</label><input id="finish-preference" name="finish-preference" placeholder="e.g. hidden halo, pavé band"></div>
        <div class="field"><label for="dimensions">Size &amp; measurements</label><input id="dimensions" name="dimensions" placeholder="Ring size, chain length…"></div>
        <div class="field"><label for="occasion">Occasion</label><input id="occasion" name="occasion" placeholder="Engagement, anniversary, just because…"></div>
        <div class="field"><label for="needed-by">Needed by <span class="optional">(optional)</span></label><input id="needed-by" name="needed-by" type="date"></div>
        <fieldset class="field field--wide">
          <legend>Budget</legend>
          <div class="pills">${budgets.map(([v, l]) => `<label class="pill"><input type="radio" name="budget" value="${v}"><span>${l}</span></label>`).join("")}</div>
        </fieldset>
        <div class="field field--wide"><label for="inspiration-link">Inspiration link <span class="optional">(optional)</span></label><input id="inspiration-link" name="inspiration-link" type="url" placeholder="https://"></div>
        </div>
      </details>
      <fieldset class="brief-group"><legend>Your contact details</legend><div class="form-grid">
        <div class="field"><label for="first-name">First name</label><input id="first-name" name="first-name" autocomplete="given-name" aria-describedby="brief-required" required></div>
        <div class="field"><label for="email-address">Email</label><input id="email-address" name="email-address" type="email" autocomplete="email" aria-describedby="brief-required" required></div>
        <div class="field"><label for="phone-number">Phone <span class="optional">(optional)</span></label><input id="phone-number" name="phone-number" type="tel" autocomplete="tel"></div>
        <fieldset class="field field--wide">
          <legend>Preferred contact</legend>
          <div class="pills">${["Email", "Phone", "WhatsApp"].map((v, i) => `<label class="pill"><input type="radio" name="preferred-contact" value="${v}"${i === 0 ? " checked" : ""}><span>${v}</span></label>`).join("")}</div>
        </fieldset>
      </div></fieldset>
      <button class="btn btn--solid btn--block brief-submit" type="submit">Send my design brief ${icon("arrowRight",{size:18})}</button>
      <p class="form-fine">We confirm availability, specifications, price and timing in writing before any payment.</p>
      <p class="form-status" data-form-status role="status"></p>
    </form>
  </div>
</section>`;
}

const FAQ = [
  ["Is the 3D design the final piece?", "The studio is a realistic starting point — it captures silhouette, metal, stone and setting. Our atelier reviews every design for wearability and craftsmanship, then confirms final measurements and specifications with you before anything is made."],
  ["What does a custom piece cost?", "Price depends on the stone, metal, size and complexity. Share a budget range with your request and we'll recommend the strongest design within it. Everything is confirmed in writing before payment."],
  ["Can I choose natural or lab-grown diamonds?", "Yes. Both are real diamonds; the difference is origin. We'll compare specific stones with you — see our natural vs lab-grown guide for the key questions."],
  ["How long does it take?", "Timing depends on sourcing and the complexity of the design. If you have an important date, include it in your request and we'll confirm whether it's achievable before you commit."],
  ["Can I try it on?", "On supported devices, the studio's AR try-on gives an approximate preview on your hand, neck or wrist. It's a visual guide, not a sizing tool — we confirm sizing with you directly."]
];

function renderComparison(ctx, settings = false) {
  const designs = settings ? ctx.settingComparison : ctx.studioComparison;
  if (!designs) return "";
  const sectionId = settings ? "setting-reflections" : "studio-comparison";
  const directory = settings ? "setting-comparison" : "realism-comparison";
  const title = settings ? "Reflections from the setting" : "Generator comparison";
  const intro = settings
    ? "Both renders keep the same stone, mount, camera and softboxes. In the after view, light can strike the surrounding metal. Select a detail to see the full piece."
    : "Each pair shows the same custom design, seed and camera preset in the Softbox studio. Open an image to inspect it at full size.";
  const cards = designs.map(({ id, label, description, design }) => {
    const href = ctx.site.studio.path + "?" + new URLSearchParams(design) + "#design-studio";
    const pair = ["Before", "After"].map((pass) => {
      const base = `/static/${directory}/${id}-${pass.toLowerCase()}`;
      return `<figure><figcaption>${pass}</figcaption><a href="${base}${settings ? "-full" : ""}.webp" aria-label="View full-size ${h(label.toLowerCase())} render, ${pass.toLowerCase()}"><img src="${base}.webp" alt="${h(description)}, ${pass.toLowerCase()} ${settings ? "local metal reflections" : "the generator update"}" loading="lazy" width="${settings ? 640 : 716}" height="${settings ? 512 : 647}"></a></figure>`;
    }).join("");
    return `<article><h3>${h(label)}</h3><p>${h(description)}</p><div class="studio-comparison__pair">${pair}</div>
      <a class="text-link" href="${h(href)}">Edit this ${label === "Earrings" ? "pair" : h(label.toLowerCase())} in 3D</a></article>`;
  }).join("");
  return `<section class="section studio-comparison" id="${sectionId}" aria-labelledby="${sectionId}-title"><div class="wrap">
    <h2 class="section-title" id="${sectionId}-title">${title}</h2><p>${intro}</p>
    <div class="studio-comparison__grid">${cards}</div>
    ${settings ? '<details class="studio-comparison__reference"><summary>Compare the same diamond in gold and platinum</summary><p>The two browser columns use the same camera and lighting. The Cycles column shows an independent path trace of the same geometry under its own studio lights.</p><img src="/static/setting-comparison/alloy-check.webp" width="993" height="520" alt="Face-up renders of one diamond in gold and platinum, with environment lighting, local reflections and a Cycles reference" loading="lazy"></details>' : ""}
    ${settings ? '<p><a class="text-link" href="#studio-comparison">See the earlier shape and lighting comparison</a></p>' : ""}
    </div></section>`;
}

function renderPhotoCalibration(ctx) {
  if (!ctx.photoCalibration) return "";
  const rows = ctx.photoCalibration.map(({ id, label, title, url, original, credit, description, design }) => {
    const edit = ctx.site.studio.path + "?" + new URLSearchParams(design) + "#design-studio";
    const figures = [["reference", "Real photograph"], ["before", "Before"], ["after", "After"]].map(([pass, caption]) => {
      const crop = `/static/photo-calibration/${id}-${pass}.webp`;
      const target = pass === "reference" ? original : crop;
      const alt = pass === "reference" ? `Detail of ${title}` : `${label} rendered ${pass} photo calibration`;
      return `<figure><figcaption>${caption}</figcaption>
        <a href="${h(target)}" aria-label="${h(pass === "reference" ? "Open the original photograph of " + title : "Enlarge the " + label.toLowerCase() + " " + pass + " render")}">
          <img src="${crop}" width="640" height="480" loading="lazy" alt="${h(alt)}"></a></figure>`;
    }).join("");
    return `<article><h3>${h(label)}</h3><div class="photo-calibration__plates">${figures}</div>
      <p>${h(description)}</p><p class="photo-calibration__credit"><a href="${h(url)}">${h(title)}</a> · ${h(credit)}</p>
      <a class="text-link" href="${h(edit)}">Edit this ${label === "Earrings" ? "pair" : h(label.toLowerCase())} in 3D</a></article>`;
  }).join("");
  const metrics = ctx.photoCalibration.map(({ id, label }) => {
    const { reference, before, after } = ctx.photoMeasurements[id];
    const colourError = pass => Math.hypot(pass.metalA - reference.metalA, pass.metalB - reference.metalB).toFixed(1);
    return `<tr><th scope="row">${h(label)}</th><td>${reference.stoneL50.toFixed(1)}</td>
      <td>${before.stoneL50.toFixed(1)} → ${after.stoneL50.toFixed(1)}</td><td>${colourError(before)} → ${colourError(after)}</td></tr>`;
  }).join("");
  return `<section class="section studio-comparison photo-calibration" id="photo-calibration" aria-labelledby="photo-calibration-title"><div class="wrap">
    <h2 class="section-title" id="photo-calibration-title">Studio renders beside real jewellery</h2>
    <p>Compare the metal colour and the light across the diamond facets. Each render pair shares the same design, camera and crop. Select a photograph to see the original.</p>
    <div class="photo-calibration__rows">${rows}</div>
    <details class="photo-calibration__measurements"><summary>See the colour and brightness measurements</summary>
      <p>The ring, necklace and bracelet set the initial targets. The museum earrings helped select the final settings across all four pieces. Each photo has its own lighting and exposure.</p>
      <p>Diamond lightness is the median L* inside the stone, from 0 to 100. Metal colour error is the distance between the sampled midtones in the CIELAB a* and b* colour plane. A smaller error is a closer colour match.</p>
      <table><thead><tr><th scope="col">Piece</th><th scope="col">Photo L*</th><th scope="col">Render L*<br>Before → after</th><th scope="col">Metal error<br>Before → after</th></tr></thead><tbody>${metrics}</tbody></table>
    </details><a class="text-link" href="#setting-reflections">Compare reflections from the setting</a>
    </div></section>`;
}

function renderArMotion(ctx) {
  if (!ctx.arMotion) return "";
  const { pieces, source, author, url, license, fps, frames, physicalRing, hair } = ctx.arMotion;
  const base = "/static/ar-motion";
  const views = [["all", "All four"], ...Object.entries(pieces).map(([id, piece]) => [id, piece.label])];
  const choices = views.map(([id, label]) => `<a href="${base}/${id}.mp4" data-motion-view="${id}"
    ${id === "all" ? 'aria-current="true"' : ""} aria-controls="ar-motion-player">${h(label)}</a>`).join("");
  const results = Object.values(pieces).map(({ label, before, after, scored }) =>
    `<tr><th scope="row">${h(label)}</th><td>${before.median.toFixed(1)} → ${after.median.toFixed(1)} px</td>
      <td>${before.p95.toFixed(1)} → ${after.p95.toFixed(1)} px</td><td>${scored}</td></tr>`).join("");
  return `<section id="ar-motion" class="section studio-comparison ar-motion" aria-labelledby="ar-motion-title"><div class="wrap">
    <h2 class="section-title" id="ar-motion-title">AR attachment in motion</h2>
    <p>Watch the hand reverse direction and pass the face. The left view uses the previous tracker. On the right, the jewellery follows movement measured in the camera image between landmark updates. Each pair shares the same footage, crop and design.</p>
    <nav class="ar-motion__choices" aria-label="Choose a replay">${choices}</nav>
    <video id="ar-motion-player" aria-label="All four jewellery types, before and after" aria-describedby="ar-motion-caption"
      controls playsinline muted loop preload="none" width="1296" height="552" poster="${base}/all.webp" src="${base}/all.mp4">
      <a href="${base}/all.mp4">Open the four-piece replay</a></video>
    <div class="ar-motion__controls">
      <label>Replay speed <select data-motion-speed aria-controls="ar-motion-player"><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select></label>
      <button type="button" data-motion-dropout aria-controls="ar-motion-player">Pause at the tracking loss</button>
    </div>
    <p id="ar-motion-caption">The silent replay contains ${frames} frames at ${fps} fps. At 0.42 seconds the hand detector has missed two samples. Watch the ring fade and reacquire as the hand drops.</p>
    <details class="photo-calibration__measurements"><summary>Attachment measurements and test conditions</summary>
      <p>Each renderer received the same recorded landmarks and hair masks one video frame after sampling (about 42 ms). The 640 × 576 replay used the Fast optics preset in both versions. The close-ups follow the same landmark-derived point in each pair.</p>
      <table><thead><tr><th scope="col">Piece</th><th scope="col">Median error</th><th scope="col">95th percentile</th><th scope="col">Frames scored</th></tr></thead><tbody>${results}</tbody></table>
      <p>Error is the screen distance between the rendered mounting-frame origin and its unsmoothed same-frame detector reference, before → after. For earrings the origin follows the midpoint between the ears. Frames lacking an accepted anchor are excluded from scoring. A wearer’s actual fit needs a separate physical reference.</p>
      <p>Each implementation uses the same frame-age and hair-mask expiry checks. Camera-image matching runs on thumbnails up to 240 pixels wide or tall. The comparison uses the default band position for the ring.</p>
    </details>
    <p class="photo-calibration__credit">Footage adapted from <a href="${h(url)}">${h(source)}</a> by ${h(author)}, <a href="${h(license)}">CC BY 3.0</a>. Cropped, muted and overlaid with virtual jewellery.</p>
    ${physicalRing ? `<section id="ar-ring-fit" class="ar-motion__study" aria-labelledby="ar-ring-fit-title">
      <h3 id="ar-ring-fit-title">Where the real ring sits</h3>
      <p>The diamond is the wearer’s real ring. The blue sapphire is virtual. Compare the automatic placement with one adjustment made on the first displayed frame.</p>
      <video controls muted playsinline loop preload="none" width="992" height="588" src="${base}/ring-fit.mp4" poster="${base}/ring-fit.webp" aria-label="Real diamond, previous and updated automatic tracking, and adjusted band position"></video>
      <p>Across seven later frames, the median distance between the blue stone and the marked diamond centre was ${physicalRing.scores.before.median} px with the previous tracker, ${physicalRing.scores.after.median} px with the updated tracker, and <strong>${physicalRing.scores.placed.median} px after adjusting the band position</strong>. All measurements use the 640 × 576 source view.</p>
      <p>To set your own ring, open Adjust → Placement, sizing &amp; privacy → Band position along finger. Each finger has its own setting.</p>
      <a class="text-link" href="${h(physicalRing.source)}">View the original ring footage</a>
    </section>` : ""}
    ${hair ? `<section id="ar-hair-mask" class="ar-motion__study" aria-labelledby="ar-hair-title">
      <h3 id="ar-hair-title">Hair crossing an earring</h3>
      <p>The green outline shows where each mask places the hair on the same camera frame. Compare the outline against the locks beside the wearer’s ear.</p>
      <a href="${base}/hair-mask.webp"><img loading="lazy" width="1100" height="370" src="${base}/hair-mask.webp" alt="The earlier mask trails the hair. The motion-aligned outline moves toward the same-frame segmentation beside the ear."></a>
      <p>Across ${hair.frames} frames with a fresh segmentation available for comparison, average hair-mask overlap rose from <strong>${hair.before}% to ${hair.after}%</strong>. Overlap is the intersection divided by the union of the two masks. The reference comes from the segmenter on the displayed frame.</p>
      <a class="text-link" href="${h(hair.source)}">View the original earring footage</a>
    </section>` : ""}
    </div></section>`;
}

function renderOpticalComparison(ctx) {
  if (!ctx.opticalMeasurements) return "";
  const rows = ctx.photoCalibration.map(({ id, label, title, url, original, credit, description, design }) => {
    const { reference, before, after, tiles } = ctx.opticalMeasurements[id];
    const plates = [["before", "Before"], ["after", "After"], ["reference", "Real photograph"], ["catalogue", "After on grey"]].map(([pass, caption]) => {
      const photo = pass === "reference";
      const src = `/static/${photo ? "photo-calibration" : "optical-comparison"}/${id}-${pass}.webp`;
      return `<figure><figcaption>${caption}</figcaption><a href="${h(photo ? original : src)}"><img
        src="${src}" width="640" height="480" loading="lazy" alt="${h(label + " · " + caption)}"></a></figure>`;
    }).join("");
    const edit = ctx.site.studio.path + "?" + new URLSearchParams({ ...design, backdrop: "Catalogue Grey" }) + "#design-studio";
    const coverage = (100 * tiles.count / (tiles.columns * tiles.rows)).toFixed(1);
    return `<article><h3>${h(label)}</h3><div class="photo-calibration__plates optical-plates">${plates}</div>
      <p>Median stone lightness (L*) moved from <strong>${before.stoneL50.toFixed(1)}</strong> to <strong>${after.stoneL50.toFixed(1)}</strong>. The photograph measures ${reference.stoneL50.toFixed(1)}.</p>
      <details class="optical-delta"><summary>See where the render changed (${coverage}% of tiles)</summary>
        <p>The overlay marks each 8 × 8 tile containing a pixel with a before-to-after CIELAB colour difference (ΔE76) above 1 in the 640 × 480 velvet crop.</p>
        <div><img src="/static/optical-comparison/${id}-after.webp" width="640" height="480" loading="lazy" alt="Changed areas of the ${h(label.toLowerCase())} render highlighted in teal">
        <svg viewBox="0 0 ${tiles.columns} ${tiles.rows}" aria-hidden="true"><path d="${tiles.path}" fill="#00c5bd" fill-opacity=".58"/></svg></div></details>
      <p>${h(description)}</p><p class="photo-calibration__credit"><a href="${h(url)}">${h(title)}</a> · ${h(credit)}</p>
      <a class="text-link" href="${h(edit)}">Open this design on grey</a></article>`;
  }).join("");
  return `<section class="section studio-comparison photo-calibration" id="optical-comparison" aria-labelledby="optical-comparison-title"><div class="wrap">
    <h2 class="section-title" id="optical-comparison-title">Light returning through the stone</h2>
    <p>The first two views use identical designs, cameras, lighting and ray budgets. The ring, necklace and earrings trace up to eight internal bounces. The bracelet uses six. At that limit the updated renderer estimates the remaining light from the softboxes and surrounding metal.</p>
    <p>Compare the two velvet renders first. Use the grey view beside the real photograph to judge the facets against a lighter background. Each reference has its own cut, setting and exposure.</p>
    <div class="photo-calibration__rows">${rows}</div>
    <a class="text-link" href="#photo-calibration">See the earlier metal and stone calibration</a></div></section>`;
}

export function renderStudio(ctx) {
  const studio = ctx.site.studio;
  if (studio.editorEnabled === false) {
    return {
      path: studio.path,
      title: studio.seoTitle || studio.title,
      description: studio.seoDescription || studio.intro,
      ogImage: bespokeHero,
      preloadImage: bespokeHero,
      preloadSizes: "100vw",
      bodyClass: "page--custom-request",
      head: `<link rel="stylesheet" href="/static/bespoke.css?v=${ctx.assetVersion("bespoke.css")}">
${ringAdHead}`,
      scripts: `<script type="module" src="/static/request-form.js?v=${ctx.assetVersion("request-form.js")}"></script>`,
      body: commissionOpening(ctx) + requestForm(ctx) + braceletStudy(ctx) + commissionQuestions(),
      jsonLd: {
        "@context": "https://schema.org", "@type": "Service",
        name: "Custom Jewellery Consultation",
        serviceType: "Custom jewellery design",
        provider: { "@type": "Organization", name: ctx.site.brand.name, url: ctx.site.brand.url },
        areaServed: "Toronto", url: ctx.site.brand.url + studio.path
      }
    };
  }
  let markup = fs.readFileSync(MARKUP, "utf8");
  if (ctx.studioComparison) {
    markup = markup.replace('<output class="generator-cut-report" data-optics-report', '<label><input type="checkbox" data-compare-setting checked> Reflect nearby metal in stones</label><output class="generator-cut-report" data-optics-report');
  }
  const body = `<div class="tryon-launch" data-tryon-launch aria-live="polite">
  <div class="tryon-launch__inner">
    <span class="tryon-launch__mark">${icon("sparkle", { size: 26 })}</span>
    <p class="eyebrow">Virtual try-on</p>
    <p class="tryon-launch__title" data-tryon-launch-title>Preparing your try-on…</p>
    <span class="tryon-launch__bar"><span></span></span>
  </div>
</div>
<section class="studio-head">
  <div class="wrap">
    ${breadcrumbs([{ label: "Home", href: "/" }, { label: studio.title }])}
    <div class="studio-head__row">
      <div>
        <h1 class="collection-title">${h(studio.title)}</h1>
        <p class="collection-desc">${h(studio.intro)}</p>
        <div class="studio-head__actions">
          <a class="btn btn--solid" href="#design-studio">${icon("cube", { size: 18 })} Open 3D editor</a>
          <button class="btn btn--ghost" type="button" data-ar-tryon>${icon("camera", { size: 18 })} AR try-on</button>
          ${ctx.arMotion ? '<a class="btn btn--ghost" href="#ar-motion">Compare AR tracking</a>' : ""}
          ${ctx.photoCalibration ? '<a class="btn btn--ghost" href="#optical-comparison">See before and after</a>' : ""}
        </div>
      </div>
      <ol class="studio-head__steps">
        <li><span>1</span> Design in 3D</li>
        <li><span>2</span> Send to our atelier</li>
        <li><span>3</span> Receive your quote</li>
      </ol>
    </div>
  </div>
</section>
<div class="studio-shell legacy-studio" data-studio-shell>
${markup}
</div>
${renderArMotion(ctx)}
${renderOpticalComparison(ctx)}
${renderPhotoCalibration(ctx)}
${renderComparison(ctx, true)}
${renderComparison(ctx)}
${requestForm(ctx)}
<section class="section section--surface">
  <div class="wrap wrap--narrow">
    <header class="section-head"><h2 class="section-title">Studio questions</h2></header>
    <div class="accordions accordions--faq">
      ${FAQ.map(([q, a], i) => `<details class="accordion"${i === 0 ? " open" : ""}><summary>${h(q)} ${icon("plus", { size: 16 })}</summary><div class="accordion__body prose"><p>${h(a)}</p></div></details>`).join("")}
    </div>
  </div>
</section>`;

  return {
    path: studio.path,
    title: studio.seoTitle || "Book a Custom Jewellery Consultation in Toronto",
    description: studio.seoDescription || studio.intro,
    ogImage: "/assets/images/optimized/studio-ring-pink-gemstone-1600.jpg",
    bodyClass: "page--studio",
    bodyAttrs: 'data-page="customs"',
    // ?tryon=1 (from a product page) covers the studio at first paint and goes straight to the camera.
    head: `<script>if(/[?&]tryon=1(&|$)/.test(location.search))document.documentElement.classList.add("is-tryon-launch")</script>
<link rel="stylesheet" href="/static/studio.css?v=${ctx.assetVersion("studio.css")}">`,
    scripts: `<script type="module" src="/static/request-form.js?v=${ctx.assetVersion("request-form.js")}"></script>
<script type="module" src="/static/studio-page.js?v=${ctx.assetVersion("studio-page.js")}"></script>`,
    body,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: `${ctx.site.brand.name} Design Studio`,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any (WebGL browser)",
      url: ctx.site.brand.url + studio.path,
      offers: { "@type": "Offer", price: 0, priceCurrency: ctx.site.brand.currency }
    }
  };
}
