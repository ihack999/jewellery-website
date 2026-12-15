// Content pages from store/pages/*.html plus built-in utility pages.
import { h, absoluteUrl } from "../lib/util.mjs";
import { icon, breadcrumbs, productCard } from "./components.mjs";

/** Expand simple shortcodes inside page bodies. */
function shortcodes(body, ctx) {
  return body
    .replace(/\{\{returns-policy\}\}/g, () => h(ctx.site.returnsPolicy?.text || ""))
    // {{products collection="tennis" limit="4"}}
    .replace(/\{\{\s*products\s+([^}]*)\}\}/g, (_, args) => {
      const a = Object.fromEntries([...args.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      let list = a.collection ? ctx.byHandle[a.collection]?.products || [] : ctx.products;
      if (a.slugs) list = a.slugs.split(",").map((s) => ctx.products.find((p) => p.slug === s.trim())).filter(Boolean);
      list = list.slice(0, Number(a.limit || 4));
      return `<div class="grid grid--inline">${list.map((p) => productCard(p, ctx)).join("")}</div>`;
    })
    // {{image src="/assets/..." alt="..."}}
    .replace(/\{\{\s*image\s+([^}]*)\}\}/g, (_, args) => {
      const a = Object.fromEntries([...args.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      return `<figure class="page-figure">${ctx.images.tag(a.src, { alt: a.alt || "", sizes: "(max-width: 900px) 100vw, 760px" })}${a.caption ? `<figcaption>${h(a.caption)}</figcaption>` : ""}</figure>`;
    })
    // {{contact}} — contact details block
    .replace(/\{\{\s*contact\s*\}\}/g, () => contactBlock(ctx))
    // {{contact-form}}
    .replace(/\{\{\s*contact-form\s*\}\}/g, () => contactForm(ctx))
    // {{button label="..." href="..." style="ghost"}}
    .replace(/\{\{\s*button\s+([^}]*)\}\}/g, (_, args) => {
      const a = Object.fromEntries([...args.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      return `<a class="btn btn--${h(a.style || "solid")}" href="${h(a.href)}">${h(a.label)}</a>`;
    });
}

function contactBlock(ctx) {
  const c = ctx.site.contact || {};
  const rows = [
    c.email && ["mail", "Email", `<a href="mailto:${h(c.email)}">${h(c.email)}</a>`],
    c.whatsapp && ["whatsapp", "WhatsApp", `<a href="https://wa.me/${h(c.whatsapp)}" target="_blank" rel="noopener">${h(c.whatsappLabel || c.whatsapp)}</a>`],
    c.phone && ["chat", "Phone", `<a href="tel:${h(c.phone.replace(/[^+\d]/g, ""))}">${h(c.phone)}</a>`],
    c.instagram && ["instagram", "Instagram", `<a href="${h(c.instagram)}" target="_blank" rel="noopener">@${h(c.instagram.replace(/\/$/, "").split("/").pop())}</a>`],
    c.tiktok && ["tiktok", "TikTok", `<a href="${h(c.tiktok)}" target="_blank" rel="noopener">@${h(c.tiktok.replace(/\/$/, "").split("/").pop().replace(/^@/, ""))}</a>`],
    c.city && ["location", "Studio", `${h(c.city)}${c.hours ? `<br><span class="muted">${h(c.hours)}</span>` : ""}`]
  ].filter(Boolean);
  return `<ul class="contact-list">${rows.map(([ic, label, value]) => `<li>${icon(ic, { size: 22 })}<div><span class="contact-list__label">${label}</span>${value}</div></li>`).join("")}</ul>`;
}

function contactForm() {
  const topics = [["general", "General question"], ["first-piece", "Ask about my first-piece 10% offer"], ["appointment", "Book an appointment"], ["custom", "Custom design"], ["sourcing", "Estate & private sourcing"], ["engagement", "Engagement ring"], ["wedding-band", "Wedding band"], ["sizing", "Sizing help"], ["order", "An existing order"]];
  return `<form class="contact-form" name="contact" method="POST" data-netlify="true" netlify-honeypot="company" data-ajax-form data-contact-form data-success="Thank you — we'll reply personally, usually within one business day.">
  <input type="hidden" name="request-reference">
  <input type="hidden" name="form-name" value="contact">
  <input type="hidden" name="product" data-prefill="product">
  <p class="visually-hidden"><label>Company <input name="company" tabindex="-1" autocomplete="off"></label></p>
  <div class="form-grid">
    <div class="field"><label for="c-name">Full name</label><input id="c-name" name="name" autocomplete="name" required></div>
    <div class="field"><label for="c-email">Email</label><input id="c-email" name="email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="c-phone">Phone <span class="optional">(optional)</span></label><input id="c-phone" name="phone" type="tel" autocomplete="tel"></div>
    <div class="field"><label for="c-topic">Topic</label><div class="select"><select id="c-topic" name="topic" data-prefill="topic">${topics.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>${icon("chevronDown", { size: 14 })}</div></div>
    <div class="field field--wide"><label for="c-date">Preferred appointment date <span class="optional">(optional)</span></label><input id="c-date" name="preferred-date" type="date"></div>
    <div class="field field--wide"><label for="c-msg">Message</label><textarea id="c-msg" name="message" rows="5" required></textarea></div>
  </div>
  <button class="btn btn--solid" type="submit">Send message</button>
  <p class="form-status" data-form-status role="status"></p>
</form>`;
}

const PAGE_FAQS = {
  "custom-jewellery-toronto": [
    {
      q: "What can be customized?",
      a: "Depending on the piece, decisions may include natural or lab-grown diamonds, coloured gemstones, 14K or 18K gold, metal colour, centre-stone shape, setting style, halo or side stones, band profile, engraving, length, clasp, and overall proportions."
    },
    {
      q: "What should I prepare for a custom jewellery consultation?",
      a: "A few reference images and a realistic budget range are useful, but you do not need a complete design. Explain what you like about each reference and how the piece will be worn. That gives the consultation a clearer starting point."
    },
    {
      q: "How are price and timing confirmed?",
      a: "Custom jewellery depends on the final stone, metal, size, complexity, and sourcing. Price and timing are therefore confirmed for the individual project before you commit. Use the request form to share the details needed for an informed reply."
    },
    {
      q: "From first reference to finished direction: how does the process work?",
      a: "The process begins with sharing your idea and reference images, followed by discussing stone type, metal colour, setting, dimensions, and cost choices. We confirm the agreed design direction and measurements before work proceeds, with made-to-order timing and delivery confirmed for your project."
    }
  ],
  "custom-engagement-rings-toronto": [
    {
      q: "How much does a custom engagement ring cost?",
      a: "Most custom lab-grown engagement rings fall between $4,000 and $10,000, depending on the stone and the setting. Natural diamonds are quoted on request. We quote your specific ring after reading your request, and the final price is confirmed in writing before any payment."
    },
    {
      q: "Is it cheaper to have an engagement ring custom made?",
      a: "Not always, and we would rather say so. Custom lets you decide where the money goes: a lab-grown diamond for more size, a natural stone with a simpler setting, or more spent on the band. A ring designed around a set budget often gives better value for that budget than a finished ring chosen from what happens to be in stock."
    },
    {
      q: "How long does a custom engagement ring take?",
      a: "About 3 to 4 weeks from start to finish, until the ring is at your door. If you have a proposal date, include it in your first request."
    },
    {
      q: "Will I see the design before it is made?",
      a: "Yes. Before your ring goes into production, we send you 3D images of it for approval, and the price and timing are confirmed in writing before any payment."
    },
    {
      q: "Can I choose between a lab-grown and a natural diamond?",
      a: "Yes. Both are real diamonds; origin is the difference, and it is always disclosed. Every lab-grown centre stone comes with its own IGI grading report, and you can ask us for a natural diamond at any time."
    },
    {
      q: "Do I need a consultation, or a finished design?",
      a: "Neither is required. A few reference photos, a budget range and a sense of how the ring will be worn are enough to start, and sometimes the request form alone is enough for us to create your ring. Consultations are virtual, or in person in Toronto by appointment, and take about 20 to 30 minutes."
    },
    {
      q: "Can you redesign a ring I already have?",
      a: "Yes. Redesigning and refurbishing rings, including heirloom stones, is a regular part of our custom work."
    },
    {
      q: "Can you make a matching wedding band?",
      a: "Yes. We make wedding bands to match our engagement rings, and men's bands in platinum or silver. It is best to make the band at the same time as the engagement ring so the two sit flush; if you order it later, bring the engagement ring back so we can fit the band to it exactly."
    }
  ],
  "natural-vs-lab-grown-diamonds": [
    {
      q: "What is the fundamental difference between natural and lab-grown diamonds?",
      a: "A natural diamond forms through geological processes and is recovered from the earth. A lab-grown diamond is created in a controlled environment using technology that reproduces the conditions needed for diamond crystal growth. Both are diamonds; origin is the key distinction that should be disclosed clearly."
    },
    {
      q: "How should you compare diamond specifications?",
      a: "Do not compare by carat weight alone. Review cut or proportions, colour, clarity, measurements, fluorescence where relevant, and the grading document offered with the stone. Two diamonds with the same headline grade can still present differently in person."
    },
    {
      q: "How do you decide what the budget should accomplish?",
      a: "One client may prioritize natural origin and rarity. Another may prioritize a larger visual spread, higher specifications, or allocating more of the budget to the setting. Establish the total project budget before choosing the centre stone so the ring remains balanced."
    },
    {
      q: "How does the finished setting impact the diamond?",
      a: "The setting changes how a diamond appears and wears. Shape, setting height, prong style, halo, side stones, band width, metal colour, and the wedding-band pairing should be considered alongside the centre stone rather than after it."
    }
  ]
};

export function renderPage(page, ctx) {
  const crumbs = [{ label: "Home", href: "/" }];
  if (page.parent) crumbs.push(page.parent);
  crumbs.push({ label: page.navTitle || page.title });
  const b = ctx.site.brand;
  const hero = page.image
    ? `<section class="page-hero">
        <div class="page-hero__media">${ctx.images.tag(page.image, { alt: page.imageAlt || `${page.heading || page.title} — Toronto Jewels Curation`, sizes: "100vw", priority: true })}</div>
        <div class="page-hero__content wrap">${page.eyebrow ? `<p class="eyebrow eyebrow--light">${h(page.eyebrow)}</p>` : ""}<h1 class="page-hero__title">${h(page.heading || page.title)}</h1>${page.intro ? `<p class="page-hero__intro">${h(page.intro)}</p>` : ""}</div>
      </section>`
    : `<section class="page-head wrap ${page.layout === "wide" ? "" : "wrap--narrow"}">
        ${page.eyebrow ? `<p class="eyebrow">${h(page.eyebrow)}</p>` : ""}
        <h1 class="collection-title">${h(page.heading || page.title)}</h1>
        ${page.intro ? `<p class="collection-desc">${h(page.intro)}</p>` : ""}
      </section>`;
  const body = `<div class="wrap">${breadcrumbs(crumbs)}</div>
${hero}
<div class="page-body wrap ${page.layout === "wide" ? "" : "wrap--narrow"} prose">
${shortcodes(page.body, ctx)}
</div>`;

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((cr, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: cr.label,
      item: absoluteUrl(b.url, cr.href || page.path)
    }))
  };

  const jsonLdList = [breadcrumbSchema];
  if (PAGE_FAQS[page.slug]) {
    jsonLdList.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: PAGE_FAQS[page.slug].map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a
        }
      }))
    });
  }
  if (page.jsonLd) {
    if (Array.isArray(page.jsonLd)) jsonLdList.push(...page.jsonLd);
    else jsonLdList.push(page.jsonLd);
  }

  return {
    path: page.path,
    title: page.seoTitle || page.title,
    description: page.description || page.intro,
    preloadImage: page.image,
    preloadSizes: "100vw",
    ogImage: page.image,
    bodyClass: `page--content page--${page.slug}`,
    body,
    jsonLd: jsonLdList
  };
}

export function renderWishlist(ctx) {
  return {
    path: "/wishlist/",
    title: "Wishlist",
    noindex: true,
    bodyClass: "page--wishlist",
    body: `<section class="collection-head wrap">
  <h1 class="collection-title">Your wishlist</h1>
  <p class="collection-desc">Pieces you've saved on this device. Share the list with us and we'll help you choose.</p>
</section>
<div class="wrap">
  <div class="grid" data-wishlist-grid></div>
  <div class="grid-empty" data-wishlist-empty hidden>
    <p class="grid-empty__title">Nothing saved yet</p>
    <p>Tap the ${icon("heart", { size: 16 })} on any piece to keep it here.</p>
    <div class="grid-empty__actions"><a class="btn btn--solid" href="/shop/">Shop jewellery</a></div>
  </div>
  ${ctx.site.contact?.email ? `<p class="wishlist-share" data-wishlist-share hidden><a class="btn btn--ghost" data-wishlist-email href="mailto:${h(ctx.site.contact.email)}">${icon("mail", { size: 18 })} Email my wishlist to the atelier</a></p>` : ""}
</div>`
  };
}

export function renderNotFound(ctx) {
  const picks = ctx.products.filter((p) => p.tags.includes("signature")).slice(0, 4);
  return {
    path: "/404.html",
    title: "Page not found",
    noindex: true,
    bodyClass: "page--404",
    body: `<section class="section wrap wrap--narrow notfound">
  <p class="eyebrow">404</p>
  <h1 class="collection-title">This page has been moved — or was one of a kind.</h1>
  <p class="collection-desc">Try searching, or start with a few favourites.</p>
  <div class="grid-empty__actions"><a class="btn btn--solid" href="/shop/">Shop jewellery</a><button type="button" class="btn btn--ghost" data-search-open>Search</button></div>
</section>
<div class="wrap"><div class="grid">${picks.map((p) => productCard(p, ctx, { headingLevel: 2 })).join("")}</div></div>`
  };
}

export function renderOrderSuccess(ctx) {
  return {
    path: "/order/success/",
    title: "Order status",
    noindex: true,
    bodyClass: "page--success",
    body: `<section class="section wrap wrap--narrow notfound" data-checkout-result>
  <p class="eyebrow">Order status</p>
  <h1 class="collection-title" data-checkout-title>Checkout status</h1>
  <p class="collection-desc" data-checkout-message aria-live="polite">Use the confirmation link from your checkout to check your payment, or contact the atelier for help.</p>
  <button type="button" class="btn btn--ghost" data-checkout-retry hidden>Check payment again</button>
  <div class="grid-empty__actions"><a class="btn btn--solid" href="/shop/">Continue shopping</a><a class="btn btn--ghost" href="/pages/contact/">Contact us</a></div>
</section>`
  };
}
