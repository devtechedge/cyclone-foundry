// CDP functional + console QA assertions.
const PORT = 9223;
const base = process.argv[2] || "http://127.0.0.1:4173/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const res = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent("about:blank")}`, { method: "PUT" });
const target = await res.json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));

let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === "Runtime.consoleAPICalled") {
    if (msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    }
  } else if (msg.method === "Log.entryAdded") {
    if (msg.params.entry.level === "error") errors.push(msg.params.entry.text);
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
await send("Log.enable");
await send("Page.enable");
await evaljs(`window.location.href = ${JSON.stringify(base)}; "nav"`);
await sleep(4000);
for (let i = 0; i < 30; i++) {
  if (await evaljs(`!!document.querySelector('.loader')?.classList.contains('hidden')`)) break;
  await sleep(1000);
}
await sleep(2000);

const report = { errors: [], checks: {} };
report.checks.ready = await evaljs(`!!window.__cf`);
report.checks.defaultStage = await evaljs(`window.__cf.getState().gauge.storm`);

// drive storm
await evaljs(`window.__cf.setHeat(0.9); window.__cf.setMoisture(0.85); window.__cf.setShear(0.8); "ok"`);
await sleep(12000);
const storm = await evaljs(`window.__cf.getState()`);
report.checks.stormStage = storm.gauge.storm;
report.checks.precip = storm.gauge.precipitation;
report.checks.cloudVapor = storm.gauge.vapor;

// harvest
await evaljs(`window.__cf.setHarvest(true); "ok"`);
await sleep(5000);
const harvest = await evaljs(`window.__cf.getState()`);
report.checks.harvestStage = harvest.gauge.storm;
report.checks.harvestPrecip = harvest.gauge.precipitation;

// strike api basic (cooldown-independent direct call)
await evaljs(`window.__cf.strikeAt(40, 40); "ok"`);
await sleep(600);
report.checks.afterStrike = await evaljs(`window.__cf.getState().gauge.lightning`);

// console errors from the run
report.errors = errors.slice(0, 20);
console.log(JSON.stringify(report, null, 2));
ws.close();
process.exit(0);
