export type StormStage = "idle" | "seed" | "cumulus" | "supercell" | "harvest";

export interface AtmosInputs {
  heat: number;
  moisture: number;
  shear: number;
  harvest: boolean;
}

export interface AtmosSnapshot {
  vapor: number;      // 0..1 mean vapor
  precip: number;     // 0..1 rain intensity
  cloud: number;      // 0..1 mean cloud opacity
  storm: StormStage;
  windSpeed: number;  // m/s
  lightning: number;  // 0..1 storm electric energy
}

const N = 96;
const CELL = 6.25; // metres per cell
const SIZE = N * CELL;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function hash2(x: number, y: number, seed: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ (x * 374761393), 668265263);
  h = Math.imul(h ^ (y * 2246822519), 3266489917);
  h ^= h >>> 13;
  return ((h >>> 0) % 10000) / 10000;
}

export class AtmosphereCore {
  private vapor = new Float32Array(N * N);
  private heatF = new Float32Array(N * N);
  private vapor2 = new Float32Array(N * N);
  private time = 0;
  private stage: StormStage = "idle";
  private seed = (Math.random() * 1e9) | 0;

  constructor() {
    for (let i = 0; i < N * N; i++) {
      const x = i % N;
      const y = (i / N) | 0;
      const base =
        hash2(x, y, this.seed) * 0.25 + hash2(x + 71, y, this.seed) * 0.12;
      this.vapor[i] = base;
    }
  }

  index(x: number, y: number): number {
    return ((y + N) % N) * N + ((x + N) % N);
  }

  /** Sample vapor/cloud at a world position. */
  sampleWorld(wx: number, wz: number): { vapor: number; cloud: number } {
    const cx = Math.floor((wx + SIZE / 2) / CELL);
    const cz = Math.floor((wz + SIZE / 2) / CELL);
    const i = this.index(cx, cz);
    const vapor = this.vapor[i];
    return { vapor, cloud: smoothstep(0.45, 0.9, vapor) };
  }

  /** Wind vector at a world position (swirl around machine + shear drift). */
  windAt(wx: number, wz: number, shear: number): { x: number; z: number } {
    const ang = Math.atan2(wz, wx);
    const r = Math.hypot(wx, wz);
    const swirlStrength = Math.min(1, 55 / (r + 8)) * (0.35 + shear * 0.85);
    return {
      x: Math.cos(ang + Math.PI / 2) * swirlStrength + 0.4,
      z: Math.sin(ang + Math.PI / 2) * swirlStrength,
    };
  }

  tick(dt: number, inp: AtmosInputs): AtmosSnapshot {
    this.time += dt;
    const heatTarget = inp.heat;
    const moist = inp.moisture;
    const shear = inp.shear;

    // center coordinates (machine at origin)
    const cx = N / 2;
    const cy = N / 2;

    const rCenter = 5.0; // cells around machine
    let vaporSum = 0;
    let cloudSum = 0;
    let hotSum = 0;

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.sqrt(dx * dx + dy * dy);
        const inCore = r < rCenter + 3;
        const nearCore = smoothstep(16, 4, r);

        // ---- heat field: source at core, diffuses outward
        let h = this.heatF[i];
        const hSrc = heatTarget * (0.9 + 0.25 * Math.sin(this.time * 1.7 + r * 0.4));
        h += (0.55 * (inCore ? hSrc : 0) - h * 0.06) * dt;
        if (nearCore > 0) {
          h += (hSrc * nearCore * 0.35 - h * 0.08) * dt;
        }
        h = Math.max(-0.05, h);

        // ---- vapor: moisture dial adds ambient humidity; core plume carries it up
        let v = this.vapor[i];
        let source = (0.028 + moist * 0.11) * dt;
        if (nearCore > 0.04) {
          source += h * 0.5 * dt * nearCore;
          source += moist * 0.3 * dt * nearCore;
        }
        v += source;
        // diffusion
        const right = this.vapor[this.index(x + 1, y)];
        const left = this.vapor[this.index(x - 1, y)];
        const up = this.vapor[this.index(x, y + 1)];
        const down = this.vapor[this.index(x, y - 1)];
        const lap = (right + left + up + down - 4 * v) * 0.09;
        v += lap * dt;
        // gentle sink: saturation bleed
        v -= Math.max(0, v - 1.05) * 0.2 * dt;
        v = Math.max(0, Math.min(1.08, v));
        this.vapor2[i] = v;

        const cloud = smoothstep(0.45, 0.85, v) * (0.55 + h * 2.0);
        cloudSum += cloud;
        vaporSum += v;
        hotSum += h;
        this.heatF[i] = h;
      }
    }

    // swap vapor buffers
    const tmp = this.vapor;
    this.vapor = this.vapor2;
    this.vapor2 = tmp;

    const vaporAvg = vaporSum / (N * N);
    const cloudAvg = cloudSum / (N * N);
    const precipRaw = smoothstep(0.34, 0.62, cloudAvg) * smoothstep(0.25, 0.7, hotSum / (N * N) * 4);
    const precip = Math.min(1, precipRaw * 1.6);
    const lightning = Math.min(
      1,
      smoothstep(0.42, 0.8, cloudAvg) *
        smoothstep(0.35, 0.85, shear) *
        smoothstep(0.3, 0.7, vaporAvg) *
        (inp.harvest ? 0.05 : 1),
    );

    // storm stage machine
    if (inp.harvest && cloudAvg > 0.3) {
      this.stage = "harvest";
    } else if (lightning > 0.3 && cloudAvg > 0.38) {
      this.stage = "supercell";
    } else if (cloudAvg > 0.28) {
      this.stage = "cumulus";
    } else if (vaporAvg > 0.3 || cloudAvg > 0.08) {
      this.stage = "seed";
    } else {
      this.stage = "idle";
    }

    const windSpeed = 1.2 + shear * 5.5 + cloudAvg * 2.5;
    return {
      vapor: vaporAvg,
      precip,
      cloud: cloudAvg,
      storm: this.stage,
      windSpeed,
      lightning,
    };
  }
}
