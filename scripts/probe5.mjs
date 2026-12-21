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
  await sleep(5000);
  const out = await ev(`(() => {
    try {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      const gl = cv.getContext('webgl2');
      if (!gl) return { gl: false };
      gl.clearColor(1, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const d = cv.toDataURL();
      return { gl: true, len: d.length };
    } catch (e) { return { err: String(e) }; }
  })()`);
  console.log(JSON.stringify(out));
  ws.close();
  process.exit(0);
})();
