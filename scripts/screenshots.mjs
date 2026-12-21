// Headless Chromium (CDP) screenshot capture for QA.
// Requires a running browser at --remote-debugging-port=9223.
// Usage: node scripts/screenshots.mjs <baseUrl>
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const base = process.argv[2] || "http://127.0.0.1:4173/";
const PORT = 9223;
const OUT = path.resolve("docs/screenshots");
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newTarget(url) {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, {
    method: "PUT",
  });
  return res.json();
}

async function capture(wsUrl, file) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await sleep(300);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(file, Buffer.from(shot.result.data, "base64"));
  ws.close();
  console.log("shot", file);
}

async function evaljs(wsUrl, expression) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const run = (expression) =>
    new Promise((res) => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  const out = await run(expression);
  ws.close();
  return out.result?.result?.value;
}

// blank initial page, then navigate
const blank = await newTarget("about:blank");
await sleep(500);
const ws = blank.webSocketDebuggerUrl;
await evaljs(ws, `window.location.href = ${JSON.stringify(base)}; "nav"`);
await sleep(4000);

// wait for scene ready
for (let i = 0; i < 30; i++) {
  const ready = await evaljs(ws, `document.querySelector('.loader')?.classList.contains('hidden') ? true : false`);
  if (ready) break;
  await sleep(1000);
}

await sleep(2500);
await capture(ws, path.join(OUT, "01-default-idle.png"));

// storm: raise dials
await evaljs(ws, `window.__cf && (window.__cf.setHeat(0.9), window.__cf.setMoisture(0.85), window.__cf.setShear(0.8)); "set"`);
await sleep(14000);
await capture(ws, path.join(OUT, "02-supercell.png"));

// harvest
await evaljs(ws, `window.__cf && window.__cf.setHarvest(true); "harvest"`);
await sleep(6000);
await capture(ws, path.join(OUT, "03-harvest.png"));

// camera presets
for (let i = 0; i < 5; i++) {
  await evaljs(ws, `window.__cf && window.__cf.cam(${i}); "cam"`);
  await sleep(2600);
  await capture(ws, path.join(OUT, `04-cam${i}.png`));
}

console.log("[done] screenshots complete");
process.exit(0);
