// Boots the 3D Design Studio (assets/js/designer.js) on /design-studio/ and
// wires the custom-request form. The studio is always open on this page.

const status = document.querySelector("[data-designer-preview-message]");

const designer = import(window.STORE.studioAssets.designer)
  .catch(() => {
    if (status) status.textContent = "The 3D studio could not load on this device. You can still send us a request below.";
    window.tjToast?.("The 3D studio could not load. Please refresh, or send a request below.");
  });

// Load tracking only after an explicit try-on action or a product deep link.
let opening = false;
async function openTryOn() {
  if (opening) return;
  opening = true;
  try {
    const engine = await designer;
    if (!engine) throw new Error("Studio unavailable");
    await engine.prepareDesignerForAR();
    const ar = await import(window.STORE.studioAssets["ar-tryon"]);
    await ar.openTryOn(context);
  } catch {
    endLaunch("Try-on couldn’t start. You can still send a custom request below.");
  } finally {
    opening = false;
  }
}
document.addEventListener("click", (event) => {
  if (event.target.closest?.("[data-ar-tryon]")) openTryOn();
});

// ------------------------------------------------------------------ AR try-on
// Metal/stone picked inside the try-on is mirrored onto the studio controls,
// so closing the camera leaves the studio showing what was tried on.
function syncDesigner(change) {
  if (change.metal) {
    const radio = [...document.querySelectorAll('[data-designer-field="metal"]')].find((input) => input.value === change.metal);
    if (radio && !radio.checked) radio.click();
  }
  if (change.stone) {
    const select = document.querySelector('#designer-stone, [data-designer-field="stone"]');
    if (select && select.value !== change.stone && [...select.options].some((o) => o.value === change.stone)) {
      select.value = change.stone;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
}

const params = new URLSearchParams(location.search);
const launch = params.get("tryon") === "1";
const productSlug = params.get("product");
const launchEl = document.querySelector("[data-tryon-launch]");

function endLaunch(message) {
  document.documentElement.classList.remove("is-tryon-launch");
  const url = new URL(location.href);
  url.searchParams.delete("tryon");
  history.replaceState(null, "", url);
  if (message) window.tjToast?.(message);
}

let context = { title: "Your design", subtitle: "Live 3D try-on", onVariant: syncDesigner };

if (launch) {
  (async () => {
    let product = null;
    if (productSlug) {
      const list = await fetch(window.STORE?.catalog || "/products.json").then((r) => r.json()).catch(() => []);
      product = list.find((p) => p.slug === productSlug) || null;
    }
    if (product) {
      const title = launchEl?.querySelector("[data-tryon-launch-title]");
      if (title) title.textContent = product.name;
      const returnUrl = new URL(product.url, location.origin);
      for (const option of product.options) {
        const key = "option-" + option.id;
        const value = params.get(key);
        if (option.values?.some((v) => v.value === value)) returnUrl.searchParams.set(key, value);
      }
      context = {
        title: product.name,
        shortTitle: product.name,
        subtitle: "3D preview · approximate scale",
        brand: window.STORE?.brand,
        metals: product.tryonMetals?.length ? product.tryonMetals : null,
        stones: null, // a finished piece: the stone is part of the design
        returnUrl: returnUrl.href,
        shareText: `Trying on ${product.name} — ${returnUrl.href}`,
        onVariant(change) {
          syncDesigner(change);
          if (!change.metal) return;
          for (const option of product.options) {
            const matches = option.values?.filter((v) => v.studioMetal === change.metal);
            if (matches?.length === 1) returnUrl.searchParams.set("option-" + option.id, matches[0].value);
          }
        },
        // Closing the camera takes the shopper back to the product they came from.
        onClose: () => { location.href = returnUrl.href; }
      };
    } else {
      context.onClose = () => endLaunch();
    }
    // Wait for the editor API and the actual overlay mount.
    context.onOpen = () => endLaunch();
    await openTryOn();
  })();
}

// The two takes are encoded into each frame, so native scrubbing cannot
// desynchronise them. Changing the magnification preserves the gesture.
const motionPlayer = document.getElementById("ar-motion-player");
if (motionPlayer) {
  const choices = document.querySelector(".ar-motion__choices");
  let restoreTime = 0;
  let resume = false;
  const speed = document.querySelector("[data-motion-speed]");
  speed.addEventListener("change", () => {
    motionPlayer.defaultPlaybackRate = motionPlayer.playbackRate = Number(speed.value);
  });
  document.querySelector("[data-motion-dropout]").addEventListener("click", () => {
    resume = false;
    restoreTime = 10.5 / 24;
    motionPlayer.pause();
    if (!motionPlayer.readyState) { motionPlayer.preload = "metadata"; motionPlayer.load(); }
    motionPlayer.currentTime = restoreTime;
  });
  choices.addEventListener("click", event => {
    const link = event.target.closest("a[data-motion-view]");
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.hasAttribute("aria-current")) return;
    if (motionPlayer.readyState >= 1) {
      restoreTime = motionPlayer.currentTime;
      resume = !motionPlayer.paused;
    }
    choices.querySelector("[aria-current]")?.removeAttribute("aria-current");
    link.setAttribute("aria-current", "true");
    motionPlayer.setAttribute("aria-label", link.textContent.trim() + " jewellery tracking, before and after");
    motionPlayer.poster = link.href.replace(/\.mp4$/, ".webp");
    motionPlayer.onloadedmetadata = () => {
      motionPlayer.playbackRate = Number(speed.value);
      motionPlayer.currentTime = Math.min(restoreTime, motionPlayer.duration);
      if (resume) motionPlayer.play().catch(() => {});
    };
    motionPlayer.preload = "metadata";
    motionPlayer.src = link.href;
  });
}
