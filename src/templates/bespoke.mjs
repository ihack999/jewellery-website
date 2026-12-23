import { h } from "../lib/util.mjs";
import { icon } from "./components.mjs";

export const bespokeHero = "/assets/images/optimized/bespoke-cushion-ring-drawing.jpg";

// Ring ad arrivals get their own first screen; everyone else (and no-JS) gets the page as written.
// The ad link carries start=ring (any campaign name); utm_campaign=ugly_ring… also counts.
// Runs in <head>: the old words are hidden before they can paint, and an old ad link's
// #request-form is dropped so the visit opens at the top.
export const ringAdHead = `<script>(function(){
var q=new URLSearchParams(location.search);
if(q.get("start")!=="ring"&&!/^ugly_ring/.test(q.get("utm_campaign")||""))return;
document.documentElement.classList.add("is-ring-ad");
if(location.hash==="#request-form")history.replaceState(history.state,"",location.pathname+location.search);
})()</script>`;

// Runs straight after the hero, before first paint.
const ringAdSwap = `<script>(function(){
var root=document.documentElement,hero=document.querySelector(".commission-hero");
if(!root.classList.contains("is-ring-ad")||!hero)return;
var find=function(s){return hero.querySelector(s)};
find(".commission-kicker").textContent="Custom engagement rings";
find("h1").innerHTML="Design the ring<br><em>she’ll actually love.</em>";
find(".commission-hero__intro").textContent="A few words or a photo is enough.";
find(".commission-button").firstChild.textContent="Start my ring design ";
hero.classList.add("commission-hero--ring");
})()</script>`;

export function commissionOpening(ctx) {
  return `<section class="commission-hero" aria-labelledby="commission-title">
    ${ctx.images.tag(bespokeHero, {alt: "A cushion-cut stone in sculpted yellow gold resting on a pencil drawing of the setting.", className: "commission-hero__image", priority: true, sizes: "100vw"})}
    <div class="commission-hero__inner">
      <p class="commission-kicker">Bespoke jewellery</p>
      <h1 id="commission-title">A piece of<br><em>your own.</em></h1>
      <p class="commission-hero__intro">A stone you love. A shape you keep sketching. Bring it to our Toronto atelier and design a piece around it.</p>
      <a class="commission-button" href="#request-form">Start my design ${icon("arrowRight", { size: 19 })}</a>
    </div>
  </section>
  ${ringAdSwap}`;
}

export function braceletStudy(ctx) {
  const piece = ctx.products.find(p => p.slug === "fancy-shape-diamond-tennis-bracelet");
  if (!piece) return "";
  const views = [
    ["design-sketch.jpeg", "The sketch", "Alternating round and marquise diamonds set the rhythm of the bracelet."],
    ["yellow-gold-studio.jpeg", "In gold", "Yellow gold traces the edges of the stones and gives each link a warmer outline."],
    ["stacked-on-wrist.jpeg", "On the wrist", "Worn beside a round-diamond tennis bracelet, the pointed marquise cuts stand out."]
  ].map(([file, label, description]) => ({asset: piece.images.find(img => img.src.endsWith("/" + file)), label, description}));
  if (views.some(view => !view.asset)) return "";
  // Links open the original photo in a browser without the gallery enhancement.
  return `<section class="design-study" aria-labelledby="study-title" data-bracelet-study>
    <div class="commission-wrap design-study__layout">
      <div class="design-study__intro">
        <p class="commission-kicker">From the design book</p>
        <h2 id="study-title">Round meets <br><em>marquise.</em></h2>
        <p>Follow the Fancy Shape bracelet from its first lines to the way it sits on a wrist.</p>
        <div class="design-study__views" aria-label="Bracelet views" role="group">
          ${views.map(({asset, label, description}, i) => {
            const photo = ctx.images.variants(asset.src, [360, 540, 720, 960, 1280]);
            return `<a href="${h(asset.src)}" data-study-view data-src="${h(photo.src)}" data-srcset="${h(photo.srcset)}" data-alt="${h(asset.alt)}" data-caption="${h(description)}" aria-controls="study-image study-caption"${i === 0 ? ' aria-current="true"' : ""}>${h(label)}</a>`;
          }).join("")}
        </div>
      </div>
      <figure class="design-study__plate">
        <div class="design-study__mat">${ctx.images.tag(views[0].asset.src, {alt: views[0].asset.alt, sizes: "(min-width: 860px) 50vw, 92vw", widths: [360,540,720,960,1280], attrs: 'id="study-image"'})}</div>
        <figcaption><p id="study-caption" aria-live="polite">${h(views[0].description)}</p>
        <a class="design-study__product" href="${h(piece.url)}">View the bracelet ${icon("arrowRight", {size: 16})}</a>
        </figcaption>
      </figure>
    </div>
  </section>`;
}

export function commissionQuestions() {
  const items = [
    ["What if I only have a rough idea?", "A few words or a single photo is enough to begin. Tell us what caught your eye and we can explore the stone, shape and setting together."],
    ["Can we design together virtually?", "Yes. You can meet with the atelier virtually or in person in Toronto. Share your preference in your brief."],
    ["How are price and timing decided?", "The stone, metal and construction shape the estimate. If you have a budget or a date in mind, include it in your brief. We confirm the specifications, price and timing in writing before payment."]
  ];
  return `<section class="commission-questions" aria-labelledby="commission-questions-title"><div class="commission-wrap commission-questions__layout">
    <h2 id="commission-questions-title">Before you <em>begin.</em></h2>
    <div>${items.map(([q,a]) => `<details class="commission-question"><summary>${h(q)}${icon("plus", {size:18})}</summary><p>${h(a)}</p></details>`).join("")}</div>
  </div></section>`;
}
