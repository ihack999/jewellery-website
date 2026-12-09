const origin = process.env.TJC_TEST_ORIGIN;
const cdp = process.env.TJC_TEST_CDP;
if (!origin || !cdp) throw new Error("Run node scripts/check_journeys.mjs");
export const errors = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openTab() {
  const target = await (await fetch(cdp + "/json/new?about:blank", { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    clearTimeout(task.timer);
    if (error) task.reject(new Error(error.message)); else task.resolve(result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => reject(new Error("Chrome timed out on " + method)), 12000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  async function until(expression, attempts = 100) {
    for (let i = 0; i < attempts; i++) {
      if (await evaluate(expression)) return;
      await sleep(50);
    }
    const state = await evaluate("({path:location.pathname, status:one('[data-cart-request] [data-form-status]')?.textContent, bag:bag().map(l=>l.slug), requests:test.posts.length, visibleToast:one('.toast')?.textContent})");
    throw new Error(`Timed out waiting for ${expression}: ${JSON.stringify(state)}. Browser errors: ${errors.join(", ")}`);
  }
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["https://*"] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `{
    window.one = (selector) => document.querySelector(selector);
    window.bag = () => JSON.parse(localStorage.getItem("store.bag") || "[]");
    window.test = { catalogFails: false, formStatus: 200, checkoutStatus: 503, paid: false, posts: [] };
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, options = {}) => {
      const path = new URL(input, location.href).pathname;
      if (path === "/products.json" && test.catalogFails) return new Response("{}", { status: 503 });
      if (path.endsWith("/create-checkout-session")) {
        return Response.json({ id: "cs_test_sample", url: location.origin + "/order/success/?session_id=cs_test_sample" }, { status: test.checkoutStatus });
      }
      if (path.endsWith("/checkout-session")) {
        return Response.json({ id: "cs_test_sample", status: "complete", paymentStatus: "paid", amountLabel: "$3,200 CAD" }, { status: test.paid ? 200 : 503 });
      }
      if (options.method === "POST") {
        const fields = options.body instanceof FormData ? [...options.body].map(([key, value]) =>
          [key, value instanceof File ? { name: value.name, size: value.size } : value]) : new URLSearchParams(options.body);
        test.posts.push(Object.fromEntries(fields));
        return new Response("{}", { status: test.formStatus, headers: test.preview ? { "X-Store-Preview": "1" } : {} });
      }
      return realFetch(input, options);
    };
  }` });
  async function go(route) {
    const previous = await evaluate("performance.timeOrigin");
    await send("Page.navigate", { url: origin + route });
    await until(`performance.timeOrigin !== ${previous} && document.readyState === 'complete' && typeof window.openCart === 'function'`);
  }
  return { go, evaluate, until, send, close: () => socket.close(),
    click: (selector) => evaluate(`one(${JSON.stringify(selector)}).click()`) };
}
