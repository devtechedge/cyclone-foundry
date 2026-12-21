import { writeFileSync } from "node:fs";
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
  const url = process.argv[2] || "http://127.0.0.1:4173/";
  await ev(`window.location.href=${JSON.stringify(url)}; 'nav'`);
  await sleep(7000);
  const data = await ev(`(()=>{const c=document.querySelector('canvas'); if(!c) return null; try{return c.toDataURL('image/png');}catch(e){return null;}})()`);
  if (data) {
    writeFileSync("canvas-dump.png", Buffer.from(data.split(",")[1], "base64"));
    console.log("saved canvas-dump.png", data.length);
  } else {
    console.log("no canvas data");
  }
  ws.close();
  process.exit(0);
})();
