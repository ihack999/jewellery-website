export function renderCardSwatches(swatches = [], h) {
  if (!swatches.length) return "";
  if (swatches.length === 1) return `<p class="card__metal">${h(swatches[0].label)}</p>`;
  const items = swatches.map((s, i) => {
    const attrs = `class="swatch${s.optionId && i === 0 ? " is-active" : ""}" style="--swatch:${h(s.color)}" title="${h(s.label)}"`;
    if (!s.optionId) return `<li><span ${attrs}><span class="visually-hidden">${h(s.label)}</span></span></li>`;
    return `<li><button type="button" ${attrs} aria-label="${h(s.label)}" aria-pressed="${i === 0}" data-choice-id="${h(s.optionId)}" data-choice-value="${h(s.value)}" data-swatch-image="${h(s.image || "")}" data-swatch-alt="${h(s.alt || "")}"></button></li>`;
  });
  return `<ul class="card__swatches" aria-label="Available in">${items.join("")}</ul>`;
}

/** Options can carry a `step` title ("Choose your stone") — they are then shown as
 *  numbered steps, the simple bridal flow: stone → carat → ring size. */
export function optionFields(p, presentation) {
  let stepNo = 0;
  return p.options.map((o) => {
    const html = optionField(p, o, presentation);
    if (!o.step) return html;
    stepNo += 1;
    return `<div class="option-step"><p class="option-step__head"><span class="option-step__num">${String(stepNo).padStart(2, "0")}</span>${presentation.h(o.step)}</p>${html}</div>`;
  }).join("\n");
}

function optionField(p, o, { h, money, chevron, prefix }) {
  const id = `${prefix}-${p.slug}-${o.id}`;
  if (o.type === "text") {
    return `<div class="option">
  <label class="option__label" for="${id}">${h(o.name)}${o.required ? "" : ' <span class="optional">(optional)</span>'}</label>
  <input class="option__input" id="${id}" name="${h(o.name)}" type="text" ${o.maxLength ? `maxlength="${o.maxLength}"` : ""} placeholder="${h(o.placeholder || "")}"${o.required ? " required" : ""} data-option data-option-text${o.uppercase ? " data-uppercase" : ""} autocomplete="off">
  ${o.help ? `<p class="option__help">${h(o.help)}</p>` : ""}
</div>`;
  }
  if (o.type === "size" || o.type === "select") {
    return `<div class="option">
  <div class="option__row"><label class="option__label" for="${id}">${h(o.name)}</label>${o.type === "size" && p.category === "rings" ? `<a class="option__aside" href="/pages/contact/?topic=sizing&amp;product=${encodeURIComponent(p.name)}">Sizing help</a>` : ""}</div>
  <div class="select"><select id="${id}" name="${h(o.name)}"${o.required ? " required" : ""} data-option>
  ${o.type === "size" ? `<option value="">Select ${h(o.name.toLowerCase())}</option>` : ""}
  ${o.values.map((v) => `<option value="${h(v.value)}">${h(v.label)}${o.showPrices ? ` — ${h(money(p.price + (v.add || 0), p.currency))}` : ""}</option>`).join("")}
  </select>${chevron}</div>
  ${o.help ? `<p class="option__help">${h(o.help)}</p>` : ""}
</div>`;
  }
  const swatch = o.type === "swatch";
  return `<fieldset class="option" data-option-group>
  <legend class="option__label">${h(o.name)}: <span class="option__value" data-option-value>${h(o.values[0].label)}</span></legend>
  <div class="${swatch ? "option__swatches" : "option__buttons"}">
  ${o.values.map((v, i) => {
    const data = [
      v.add ? `data-add="${v.add}"` : "",
      v.inquire ? "data-inquire" : "",
      v.image !== undefined ? `data-image="${v.image}"` : "",
      v.studioMetal ? `data-studio-metal="${h(v.studioMetal)}"` : ""
    ].filter(Boolean).join(" ");
    return `<label class="${swatch ? "swatch-choice" : "pill"}"${swatch ? ` title="${h(v.label)}"` : ""}>
      <input type="radio" name="${h(o.name)}" value="${h(v.value)}"${i === 0 ? " checked" : ""} data-option data-option-label="${h(v.label)}" ${data}>
      ${swatch ? `<span class="swatch swatch--lg" style="--swatch:${h(v.swatch || "#ddd")}"></span><span class="visually-hidden">${h(v.label)}</span>` : `<span>${h(v.label)}${o.showPrices ? ` <small>${h(money(p.price + (v.add || 0), p.currency))}${v.salePercent ? ` · ${h(v.salePercent)}% off` : ""}</small>` : v.add ? ` <small>+${h(money(v.add, p.currency))}</small>` : ""}</span>`}
    </label>`;
  }).join("")}
  </div>
  ${o.help ? `<p class="option__help">${h(o.help)}</p>` : ""}
</fieldset>`;
}
