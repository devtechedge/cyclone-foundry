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
  await ev(`window.location.href='http://127.0.0.1:4173/'; 'nav'`);
  await sleep(6000);
  const r = await ev(`(()=>{const c=document.querySelector('canvas'); try{const d=c.toDataURL('image/png'); return {len:d.length, head:d.slice(0,40)};}catch(e){return {err:String(e)};}})()`);
  console.log(JSON.stringify(r));
  ws.close();
  process.exit(0);
})();
