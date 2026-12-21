// Capture GL-buffer PNG with scripted sim state. Usage:
//   node scripts/dump2.mjs <mode> <outfile> [baseUrl]
import { writeFileSync } from "node:fs";
import path from "node:path";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mode = process.argv[2] || "base";
const out = process.argv[3] || "docs/screenshots/runtime-b-default.png";
const base = process.argv[4] || "http://127.0.0.1:4173/";

const t = await (await fetch(`http://127.0.0.1:9223/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" })).json();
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
await ev(`window.location.href=${JSON.stringify(base)}; 'nav'`);
await sleep(5000);
for (let i = 0; i < 40; i++) {
  if (await ev(`!!document.querySelector('.loader')?.classList.contains('hidden')`)) break;
  await sleep(1000);
}
await sleep(1500);

if (mode === "storm" || mode === "harvest") {
  await ev(`window.__cf && (window.__cf.setHeat(0.95), window.__cf.setMoisture(0.9), window.__cf.setShear(0.85)); "set"`);
  await sleep(17000);
}
if (mode === "harvest") {
  await ev(`window.__cf && window.__cf.setHarvest(true); "harvest"`);
  await sleep(6000);
}
if (mode.startsWith("cam")) {
  const i = Number(mode.slice(3));
  await ev(`window.__cf && window.__cf.cam(${i}); "cam"`);
  await sleep(3000);
}

await ev(`window.__cfRequestDump && window.__cfRequestDump(); 'req'`);
await sleep(1500);
const dbg = await ev(`window.__cfDebug ? window.__cfDebug() : null`);
if (dbg?.dumpUrl) {
  writeFileSync(path.resolve(out), Buffer.from(dbg.dumpUrl.split(",")[1], "base64"));
  console.log("saved", out, dbg.dumpUrl.length, "calls", dbg.calls, "tris", dbg.tris, "storm", dbg.lastPixel);
} else {
  console.log("no dump", JSON.stringify(dbg));
}
ws.close();
process.exit(0);
