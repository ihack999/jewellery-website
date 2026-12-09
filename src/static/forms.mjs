export function validate(form) {
  if (sendingForms.has(form)) return false;
  let ok = true;
  form.querySelectorAll("[required]").forEach((el) => {
    const bad = el.type === "radio" ? !form.querySelector(`[name="${CSS.escape(el.name)}"]:checked`) : !el.value.trim() || (el.type === "email" && !/^\S+@\S+\.\S+$/.test(el.value));
    el.classList.toggle("is-invalid", bad);
    el.setAttribute("aria-invalid", String(bad));
    if (bad && ok) { el.focus(); ok = false; }
  });
  const status = form.querySelector("[data-form-status]");
  if (status) { status.textContent = ok ? "" : "Please complete the highlighted fields."; status.className = `form-status${ok ? "" : " is-error"}`; }
  return ok;
}

export const sendingForms = new WeakSet();
const formAttempts = new WeakMap();
export async function submitForm(form, generatedDesign) {
  if (sendingForms.has(form)) return null;
  sendingForms.add(form);
  const status = form.querySelector("[data-form-status]");
  const btn = form.querySelector('[type="submit"]');
  btn?.classList.add("is-busy");
  if (status) { status.textContent = "Sending…"; status.className = "form-status"; }
  try {
    const data = new FormData(form);
    if (generatedDesign) data.set("inspiration-upload", generatedDesign);
    for (const [key, value] of data) if (value instanceof File && !value.name && !value.size) data.delete(key);
    const reference = form.elements.namedItem("request-reference");
    if (reference) {
      data.delete("request-reference");
      const signature = JSON.stringify([...data].map(([k, v]) => [k, v instanceof File ? [v.name, v.size, v.lastModified] : v]));
      let attempt = formAttempts.get(form);
      if (attempt?.signature !== signature) {
        const id = globalThis.crypto?.randomUUID?.() || `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        attempt = { signature, id };
        formAttempts.set(form, attempt);
      }
      reference.value = attempt.id;
      data.set("request-reference", attempt.id);
    }
    const hasFile = [...data.values()].some((v) => v instanceof File && v.size);
    const res = await fetch(form.getAttribute("action") || "/", hasFile
      ? { method: "POST", body: data }
      : { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data).toString() });
    if (!res.ok) throw new Error(String(res.status));
    if (res.headers.get("X-Store-Preview") === "1") {
      if (status) status.textContent = "Local preview complete. Your details are still here. To reach the atelier, submit on the published store.";
      return false;
    }
    formAttempts.delete(form);
    if (status) { status.textContent = form.dataset.success || "Thank you — we'll be in touch shortly."; status.className = "form-status is-success"; }
    return true;
  } catch {
    if (status) {
      status.textContent = "Your submission could not be sent. Please try again.";
      if (window.STORE?.email) {
        const email = document.createElement("a");
        email.href = `mailto:${window.STORE?.email}`;
        email.textContent = "email the atelier";
        status.append(" You can also ", email, ".");
      }
      status.className = "form-status is-error";
    }
    return false;
  } finally {
    sendingForms.delete(form);
    btn?.classList.remove("is-busy");
  }
}
