const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const t = await (await fetch("http://127.0.0.1:9223/json/new?" + encodeURIComponent("about:blank"), { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  const ev = async (expression) => { const o = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); return o.result?.result?.value; };
  await send("Runtime.enable");
  const url = process.argv[2] || "http://127.0.0.1:4173/?bgtest=1";
  await ev(`window.location.href=${JSON.stringify(url)}; 'nav'`);
  await sleep(8000);
  await ev(`window.__cfRequestSky && window.__cfRequestSky(); 'req'`);
  await sleep(600);
  console.log(JSON.stringify(await ev("window.__cfDebug().skySamples")));
  ws.close(); process.exit(0);
})();
