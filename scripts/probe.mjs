const PORT = 9223;
const base = process.argv[2] || "http://127.0.0.1:4173/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
const problems = [];
const net = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
    net.push(`${msg.params.response.status} ${msg.params.response.url}`);
  } else if (msg.method === "Network.loadingFailed") {
    net.push(`FAILED ${msg.params.errorText} ${msg.params.requestId}`);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
    problems.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  }
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
const evaljs = async (expression) => {
  const out = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  return out.result?.result?.value;
};

await send("Runtime.enable");
await send("Network.enable");
await evaljs(`window.location.href = ${JSON.stringify(base)}; "nav"`);
await sleep(5000);
for (let i = 0; i < 30; i++) {
  if (await evaljs(`!!document.querySelector('.loader')?.classList.contains('hidden')`)) break;
  await sleep(1000);
}
await sleep(2000);

const info = await evaljs(`(() => {
  const c = document.querySelector('canvas');
  if (!c) return { canvas: false };
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  let version = null, vendor = null;
  try { if (gl) { version = gl.getParameter(gl.VERSION); vendor = gl.getParameter(gl.VENDOR); } } catch (e) {}
  const win = window.__cf;
  return { canvas: true, w: c.width, h: c.height, version, vendor, hasCf: !!win };
})()`);
console.log(JSON.stringify({ info, problems: problems.slice(0, 20), net: net.slice(0, 30) }, null, 2));
ws.close();
process.exit(0);
