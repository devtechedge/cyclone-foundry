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
  const out = await ev(`(() => {
    try {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      const r = new THREE.WebGLRenderer({ canvas: cv });
      const sc = new THREE.Scene();
      sc.background = new THREE.Color(0xff0000);
      const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
      cam.position.z = 1;
      r.render(sc, cam);
      const gl = r.getContext();
      const pix = new Uint8Array(4);
      gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      r.dispose();
      return Array.from(pix);
    } catch (e) { return ['err', String(e)]; }
  })()`);
  console.log(JSON.stringify(out));
  ws.close();
  process.exit(0);
})();
