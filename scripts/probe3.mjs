const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const t = await (await fetch("http://127.0.0.1:9223/json/new?" + encodeURIComponent("about:blank"), { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  const ev = async (expression) => {
    const o = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    return o.result?.result?.value;
  };
  await send("Runtime.enable");
  const url = process.argv[2] || "http://127.0.0.1:4173/?nopost=1";
  await ev(`window.location.href=${JSON.stringify(url)}; 'nav'`);
  await sleep(7000);
  const dbg = await ev("window.__cfDebug ? window.__cfDebug() : null");
  const ready = await ev(`!!document.querySelector('.loader')?.classList.contains('hidden')`);
  const shots = await ev(`(()=>{const c=document.querySelector('canvas'); try{const d=c.toDataURL('image/png'); return {len:d.length};}catch(e){return {err:String(e)};}})()`);
  console.log(JSON.stringify({ dbg, ready, shots }));
  ws.close();
  process.exit(0);
})();
