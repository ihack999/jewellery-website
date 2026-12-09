/** Turn "Emerald Drop Earrings!" into "emerald-drop-earrings". */
export function slugify(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function createMoney(locale, defaultCurrency) {
  const formats = new Map();
  return (amount, currency = defaultCurrency) => {
    if (!formats.has(currency)) {
      formats.set(currency, new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 0, currencyDisplay: "narrowSymbol" }));
    }
    const text = formats.get(currency).format(amount);
    return currency === defaultCurrency ? text : `${text} ${currency}`;
  };
}

// Used by the browser and the checkout function against their own catalog projections.
export function resolveSelection(product, chosen = {}, quantity = 1) {
  let unit = product.price;
  let enquiry = !product.purchasable;
  let imageIndex = 0;
  const errors = [];
  const entries = [];
  for (const option of product.options) {
    const value = typeof chosen[option.name] === "string" ? chosen[option.name].trim() : "";
    if (!value) {
      if (option.required) errors.push(`Please choose ${option.name} for ${product.name}.`);
      continue;
    }
    if (option.type === "text") {
      if (option.maxLength && value.length > option.maxLength) errors.push(`${option.name} is too long.`);
      entries.push({ id: option.id, name: option.name, value, label: value });
      continue;
    }
    const match = option.values.find((candidate) => candidate.value === value);
    if (!match) {
      errors.push(`${option.name} is no longer available in this configuration.`);
      continue;
    }
    entries.push({ id: option.id, name: option.name, value, label: match.label || value });
    if (unit !== null) unit += match.add || 0;
    if (match.inquire) enquiry = true;
    if (match.image !== undefined) imageIndex = match.image;
  }
  if (Object.keys(chosen).some((name) => !product.options.some((option) => option.name === name))) {
    errors.push("The available options have changed.");
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > product.maxQuantity) {
    errors.push(`Please check the quantity for ${product.name}.`);
  }
  return { unit, currency: product.currency, enquiry, imageIndex, entries, errors };
}

// Stocked pieces share one quantity allowance across finishes. Made-to-order
// configurations keep separate allowances, including individual engravings.
export function quantityGroup(product, entries) {
  if (product.inventoryId) return JSON.stringify(["stock", product.inventoryId]);
  return JSON.stringify([product.slug, ...entries.map(({ id, value }) => [id, value])]);
}
