import { useEffect, useRef, useState } from "react";
import { SceneManager } from "../scene/SceneManager";
import { useFoundry, type LogEntry } from "../state/store";

const STAGE_LABEL: Record<string, string> = {
  idle: "Idle",
  seed: "Seed puffs",
  cumulus: "Cumulus",
  supercell: "SUPERCELL",
  harvest: "Harvest",
};

function Dial({
  label,
  value,
  onChange,
  hot,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hot?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let dragging = false;
    let startX = 0;
    let startV = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
      startX = e.clientX;
      startV = value;
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = (e.clientX - startX) / 180;
      onChange(Math.min(1, Math.max(0, startV + dx)));
    };
    const up = () => {
      dragging = false;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
  }, [onChange, value]);
  const angle = -120 + value * 240;
  return (
    <div className="dial-wrap">
      <div className="deck-label">{label}</div>
      <div className="dial" ref={ref} data-testid={`dial-${label.toLowerCase().replace(/\s+/g, "-")}`} role="slider" aria-label={label} aria-valuenow={Math.round(value * 100)} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(0, value - 0.05));
          if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(1, value + 0.05));
        }}>
        <div className="needle" style={{ transform: `rotate(${angle}deg)`, transformOrigin: "50% 100%" }} />
        <div className="center" />
      </div>
      <div className="dial-val" style={hot ? { color: "var(--amber)" } : undefined}>
        {Math.round(value * 100)}%
      </div>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<SceneManager | null>(null);
  const [logId, setLogId] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const t = document.documentElement.getAttribute("data-theme");
    return t === "light" ? "light" : "dark";
  });

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("cf-theme", next);
    } catch {
      /* ignore */
    }
  };

  const {
    heat, moisture, shear, harvest,
    setHeat, setMoisture, setShear, setHarvest,
    muted, toggleMuted, helpOpen, toggleHelp, logOpen, toggleLog,
    cam, setCam, gauge, loading, ready, tier, setTier,
  } = useFoundry();

  useEffect(() => {
    const el = mountRef.current;
    if (!el || managerRef.current) return;
    const mgr = new SceneManager(el);
    managerRef.current = mgr;
    mgr.start();
    (window as any).__cf = {
      setHeat,
      setMoisture,
      setShear,
      setHarvest,
      strikeAt: (x: number, z: number) => mgr.strikeAt(x, z),
      cam: (i: number) => setCam(i),
      getState: () => useFoundry.getState(),
    };
    return () => {
      mgr.dispose();
      managerRef.current = null;
      delete (window as any).__cf;
    };
  }, []);

  useEffect(() => {
    managerRef.current?.preselect(cam);
  }, [cam]);

  // welcome -> close help automatically once interior
  useEffect(() => {
    if (ready && helpOpen) {
      const t = setTimeout(() => toggleHelp(), 6000);
      return () => clearTimeout(t);
    }
  }, [ready, helpOpen, toggleHelp]);

  const stamp = () => {
    const entry: LogEntry = {
      id: logId + 1,
      time: Math.round(performance.now() / 1000),
      stage: gauge.storm,
      label: STAGE_LABEL[gauge.storm],
    };
    setLogId(entry.id);
    useFoundry.setState((s) => ({ gauge: { ...s.gauge } }));
    // push to a side list in local state
    // (log entries kept in a module-level array for simplicity)
    logEntries.push(entry);
    useFoundry.setState({});
  };

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

      <div className="vig-overlay" aria-hidden="true" />
      <div className="overlay">
        <div className="title-row">
          <h1>CYCLONE FOUNDRY</h1>
          <span className="sub">A machine for making weather</span>
        </div>

        <div className="top-right">
          <button className="icon-btn" onClick={toggleHelp} aria-label="Help" title="Help">
            ?
          </button>
          <button className="icon-btn" onClick={toggleLog} aria-label="Log" title="Observation log">
            ▤
          </button>
          <button className="icon-btn" onClick={toggleMuted} aria-label="Mute" title="Mute">
            {muted ? "🔇" : "🔊"}
          </button>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme" title="Light / dark">
            {theme === "dark" ? "☀" : "☾"}
          </button>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as "high" | "medium" | "low")}
            aria-label="Quality tier"
            style={{
              background: "var(--panel)",
              color: "var(--paper)",
              border: "1px solid var(--panel-line)",
              borderRadius: 8,
              padding: "6px 8px",
              fontSize: 12,
            }}
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="cam-strip panel" data-testid="cam-strip">
          {["Wide", "Ring", "Hub", "Plinth", "Field"].map((name, i) => (
            <button key={name} data-testid={`cam-${i}`} className={`cam-chip ${cam === i ? "active" : ""}`} onClick={() => setCam(i)}>
              {name}
            </button>
          ))}
        </div>

        <div className="hint">
          Drag to look · scroll to zoom · click ground to strike lightning
        </div>

        <div className="control-deck panel bottom-center">
          <Dial label="Updraft heat" value={heat} onChange={setHeat} hot />
          <Dial label="Moisture feed" value={moisture} onChange={setMoisture} />
          <Dial label="Wind shear" value={shear} onChange={setShear} />
          <div className="deck-section">
            <div className="deck-label">Master valve</div>
            <button data-testid="master-valve" className={`valve-btn ${harvest ? "on" : ""}`} onClick={() => setHarvest(!harvest)}>
              {harvest ? "Harvesting" : "Harvest"}
            </button>
          </div>
        </div>

        <div className="gauge-panel panel">
          {(
            [
              ["Storm", STAGE_LABEL[gauge.storm]],
              ["Vapor", `${Math.round(gauge.vapor * 100)}%`],
              ["Rain", `${Math.round(gauge.precipitation * 100)}%`],
              ["Wind", `${gauge.wind} m/s`],
              ["Charge", `${Math.round(gauge.lightning * 100)}%`],
            ] as const
          ).map(([k, v]) => (
            <div className="gauge-row" key={k}>
              <span className="k">{k}</span>
              <span className={`v ${k === "Storm" && gauge.storm === "supercell" ? "hot" : ""}`}>{v}</span>
            </div>
          ))}
          <div className="gauge-row">
            <span className="k">FPS</span>
            <span className="v">{gauge.fps}</span>
          </div>
        </div>

        {logOpen && (
          <div className="log-panel panel">
            <h3>Observation log</h3>
            {logEntries.slice(-8).reverse().map((e) => (
              <div className="log-entry" key={e.id}>
                <b>{e.label}</b> · t+{e.time}s
              </div>
            ))}
            <button className="stamp-btn" data-testid="stamp" onClick={stamp}>Stamp observation</button>
          </div>
        )}

        {helpOpen && (
          <div className="help-panel panel">
            <h3>How the foundry works</h3>
            <p style={{ margin: "0 0 10px", color: "rgba(216,212,200,.75)" }}>
              Raise heat, moisture and shear to forge a storm. Open the master valve to harvest rain and close the loop.
            </p>
            {(
              [
                ["Heat", "Updraft drives cloud growth"],
                ["Moisture", "Vapor feeds cumulus"],
                ["Shear", "Spins storm into a supercell"],
                ["Click ground", "Strike lightning"],
                ["Stamp", "Record an observation"],
              ] as const
            ).map(([k, v]) => (
              <div className="row" key={k}>
                <span className="k">{k}</span>
                <span style={{ textAlign: "right" }}>{v}</span>
              </div>
            ))}
          </div>
        )}

        <div className={`loader ${ready ? "hidden" : ""}`}>
          <div className="inner">
            <h2>Cyclone Foundry</h2>
            <div className="bar"><i style={{ width: `${Math.round(loading * 100)}%` }} /></div>
            <div style={{ fontSize: 13, color: "rgba(216,212,200,.6)" }}>
              Forging the machine…
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// module-level log list (lightweight)
const logEntries: LogEntry[] = [
  { id: 0, time: 0, stage: "idle", label: "Foundry lit" },
];
