import { describe, expect, it } from "vitest";
import { AtmosphereCore } from "../../src/scene/AtmosphereCore";

function run(seconds: number, inputs: { heat: number; moisture: number; shear: number; harvest?: boolean }) {
  const core = new AtmosphereCore(48);
  let snap = core.tick(0.016, {
    heat: inputs.heat,
    moisture: inputs.moisture,
    shear: inputs.shear,
    harvest: inputs.harvest ?? false,
  });
  for (let i = 0; i < Math.floor(seconds / 0.016); i++) {
    snap = core.tick(0.016, {
      heat: inputs.heat,
      moisture: inputs.moisture,
      shear: inputs.shear,
      harvest: inputs.harvest ?? false,
    });
  }
  return snap;
}

describe("AtmosphereCore", () => {
  it("starts near idle or seed with no inputs", () => {
    const snap = run(2, { heat: 0, moisture: 0, shear: 0 });
    expect(["idle", "seed"]).toContain(snap.storm);
  });

  it("builds a storm when heat, moisture and shear are high", () => {
    void (() => {})();
    const snap = run(24, { heat: 0.9, moisture: 0.85, shear: 0.8 });
    expect(["cumulus", "supercell"]).toContain(snap.storm);
    expect(snap.precip).toBeGreaterThan(0.1);
  });

  it("reaches the supercell state with sustained electric conditions", () => {
    const snap = run(45, { heat: 0.95, moisture: 0.95, shear: 0.9 });
    expect(snap.storm).toBe("supercell");
    expect(snap.lightning).toBeGreaterThan(0.25);
  });

  it("transitions to harvest when the valve opens mid-storm", () => {
    const core = new AtmosphereCore(48);
    const inputs = { heat: 0.9, moisture: 0.85, shear: 0.8, harvest: false };
    for (let i = 0; i < 2000; i++) core.tick(0.016, inputs);
    inputs.harvest = true;
    const snap = core.tick(0.016, inputs);
    expect(snap.storm).toBe("harvest");
  });

  it("reports wind speed that grows with shear", () => {
    const low = run(1, { heat: 0.1, moisture: 0.1, shear: 0.1 });
    const high = run(1, { heat: 0.9, moisture: 0.9, shear: 0.9 });
    expect(high.windSpeed).toBeGreaterThan(low.windSpeed);
  });
});
