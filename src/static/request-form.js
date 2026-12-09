import { validate, submitForm } from "./forms.mjs";

// Custom request form: Netlify multipart submission (keeps the attached design image).
const form = document.querySelector("[data-custom-request]");
if (form) {
  const picker = form.querySelector("[data-file-picker]");
  const input = picker?.querySelector("input[type=file]");
  const fileLabel = picker?.querySelector("[data-file-name]");
  const defaultFileLabel = fileLabel?.textContent;
  const attachment = form.querySelector("[data-brief-attachment]");
  const fileFeedback = form.querySelector("[data-file-feedback]");
  const thumb = attachment?.querySelector("img");
  let previewUrl;
  let studioFile;
  function clearPreview() {
    if (!thumb) return;
    thumb.hidden = true;
    thumb.removeAttribute("src");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }
  thumb?.addEventListener("error", () => { thumb.hidden = true; });
  input?.addEventListener("change", () => {
    studioFile = undefined;
    const file = input.files?.[0];
    if (fileLabel) fileLabel.textContent = file?.name || defaultFileLabel;
    if (fileFeedback) fileFeedback.textContent = "";
    if (!attachment) return;
    clearPreview();
    attachment.hidden = !file;
    if (file?.type.startsWith("image/")) {
      previewUrl = URL.createObjectURL(file);
      thumb.src = previewUrl;
      thumb.hidden = false;
    }
  });
  form.addEventListener("studio:design-attached", ({ detail }) => {
    studioFile = detail.file;
    if (fileLabel) fileLabel.textContent = studioFile.name;
  });
  attachment?.querySelector("[data-remove-reference]").addEventListener("click", () => {
    input.value = "";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.focus();
  });
  for (const type of ["dragenter", "dragover"]) {
    picker?.addEventListener(type, event => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      picker.classList.add("is-drag");
    });
  }
  picker?.addEventListener("dragleave", () => picker.classList.remove("is-drag"));
  picker?.addEventListener("drop", event => {
    event.preventDefault();
    picker.classList.remove("is-drag");
    const files = event.dataTransfer?.files;
    const status = fileFeedback || form.querySelector("[data-form-status]");
    if (files?.length !== 1 || (files[0].type && !files[0].type.startsWith("image/"))) {
      status.textContent = "Choose one reference image.";
      return;
    }
    try {
      input.files = files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      status.textContent = "";
    } catch {
      status.textContent = "Use the photo picker to attach your image.";
    }
  });
  form.addEventListener("invalid", event => {
    const details = event.target.closest("details");
    if (details) details.open = true;
  }, true);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!validate(form)) return;
    if (await submitForm(form, studioFile)) done();
  });

  function done() {
    clearPreview();
    form.hidden = true;
    const box = document.createElement("div");
    box.className = "form-done";
    box.tabIndex = -1;
    box.innerHTML = `<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
      <h3 class="section-title" style="font-size:32px">Request received.</h3>
      <p class="muted">Thank you — we review every design personally and will reply with next steps, usually within one business day.</p>
      <a class="btn btn--ghost" href="/shop/">Browse the collection</a>`;
    const reference = document.createElement("p");
    reference.textContent = "Request reference " + form.elements["request-reference"].value;
    box.append(reference);
    form.after(box);
    box.focus();
  }
}

// Each view is also a normal image link for opening or saving the reference.
const study = document.querySelector("[data-bracelet-study]");
if (study) {
  const image = study.querySelector("#study-image");
  const caption = study.querySelector("#study-caption");
  study.addEventListener("click", event => {
    const view = event.target.closest("[data-study-view]");
    if (!view || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (view.hasAttribute("aria-current")) return;
    study.querySelector("[aria-current]")?.removeAttribute("aria-current");
    view.setAttribute("aria-current", "true");
    image.srcset = view.dataset.srcset;
    image.src = view.dataset.src;
    image.alt = view.dataset.alt;
    caption.textContent = view.dataset.caption;
  });
}
