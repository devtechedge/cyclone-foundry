export type StormStage = "idle" | "seed" | "cumulus" | "supercell" | "harvest";

export interface AtmosInputs {
  heat: number;
  moisture: number;
  shear: number;
  harvest: boolean;
}

export interface AtmosSnapshot {
  vapor: number;
  precip: number;
  cloud: number;
  storm: StormStage;
  windSpeed: number;
  lightning: number;
}

const CELL = 6.25;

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

/**
 * Cyclone Foundry atmosphere core.
 *
 * Artistic, deterministic scalar-field simulation. It is inspired by
 * advection/reaction dynamics but is NOT validated meteorology: the goal is
 * visually plausible storm development, rainfall and electric charge for an
 * interactive art piece.
 *
 * Transport uses a stable semi-Lagrangian scheme: each cell samples its
 * upstream value along the local wind field, then applies sources and
 * diffusion. The wind field is a swirling vortex around the machine plus a
 * gentle ambient drift and small curl noise.
 */
export class AtmosphereCore {
  private N: number;
  private SIZE: number;
  private vapor!: Float32Array;
  private vapor2!: Float32Array;
  private heatF!: Float32Array;
  private cloudF!: Float32Array;
  private swirl = 0.16;
  private driftAngle = 0.6;
  private time = 0;
  private stage: StormStage = "idle";
  private seed = (Math.random() * 1e9) | 0;

  constructor(n = 96) {
    this.N = n;
    this.SIZE = n * CELL;
    this.vapor = new Float32Array(n * n);
    this.vapor2 = new Float32Array(n * n);
    this.heatF = new Float32Array(n * n);
    this.cloudF = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const x = i % n;
      const y = (i / n) | 0;
      this.vapor[i] =
        hash2(x, y, this.seed) * 0.22 + hash2(x + 71, y, this.seed) * 0.1;
    }
  }

  index(x: number, y: number): number {
    const n = this.N;
    return (((y + n) % n) * n + ((x + n) % n)) | 0;
  }

  /** Wind velocity (grid cells per second) at a cell. */
  velocityAt(ix: number, iy: number, shear: number): { u: number; v: number } {
    const cx = this.N / 2;
    const cy = this.N / 2;
    const dx = ix - cx;
    const dy = iy - cy;
    const r = Math.max(0.5, Math.hypot(dx, dy));
    const rot = this.swirl * (1 + shear * 0.9) * Math.min(1, 14 / r);
    let u = -dy / r * rot;
    let v = dx / r * rot;
    // ambient drift
    const da = this.driftAngle;
    u += Math.cos(da) * 0.45;
    v += Math.sin(da) * 0.45;
    // curl noise
    const n = Math.sin(ix * 0.35 + this.time * 0.35) * Math.cos(iy * 0.3) * 0.5;
    u += n * 0.3;
    v -= n * 0.3;
    return { u, v };
  }

  /** Semi-Lagrangian sample of a field at fractional grid coords (wrapped). */
  private sampleField(f: Float32Array, fx: number, fy: number): number {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const x1 = x0 + 1;
    const y1 = y0 + 1;
    const v00 = f[this.index(x0, y0)];
    const v10 = f[this.index(x1, y0)];
    const v01 = f[this.index(x0, y1)];
    const v11 = f[this.index(x1, y1)];
    const a = v00 + (v10 - v00) * tx;
    const b = v01 + (v11 - v01) * tx;
    return a + (b - a) * ty;
  }

  cloudAt(wx: number, wz: number): number {
    const cx = Math.floor((wx + this.SIZE / 2) / CELL);
    const cz = Math.floor((wz + this.SIZE / 2) / CELL);
    return this.cloudF[this.index(cx, cz)];
  }

  vaporAt(wx: number, wz: number): number {
    const cx = Math.floor((wx + this.SIZE / 2) / CELL);
    const cz = Math.floor((wz + this.SIZE / 2) / CELL);
    return this.vapor[this.index(cx, cz)];
  }

  heatAt(wx: number, wz: number): number {
    const cx = Math.floor((wx + this.SIZE / 2) / CELL);
    const cz = Math.floor((wz + this.SIZE / 2) / CELL);
    return this.heatF[this.index(cx, cz)];
  }

  windAt(wx: number, wz: number, shear: number): { x: number; z: number } {
    const cx = Math.floor((wx + this.SIZE / 2) / CELL);
    const cz = Math.floor((wz + this.SIZE / 2) / CELL);
    const vel = this.velocityAt(cx, cz, shear);
    return { x: vel.u, z: vel.v };
  }

  tick(dtRaw: number, inp: AtmosInputs): AtmosSnapshot {
    const dt = Math.min(dtRaw, 0.12);
    this.time += dt;
    const shear = inp.shear;
    const moist = inp.moisture;
    const heatTarget = inp.heat;

    const N = this.N;
    const cx = N / 2;
    const cy = N / 2;

    // ---- advect vapor (semi-Lagrangian)
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const vel = this.velocityAt(x, y, shear);
        const bx = x - vel.u * dt / CELL;
        const by = y - vel.v * dt / CELL;
        let v = this.sampleField(this.vapor, bx, by);

        // sources: plume + ambient moisture
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.sqrt(dx * dx + dy * dy);
        const nearCore = smoothstep(16, 4, r);
        const heatVal = this.heatF[this.index(x, y)];
        v += (0.02 + moist * 0.09) * dt;
        if (nearCore > 0.04) {
          v += (heatVal * 0.55 + moist * 0.2) * dt * nearCore;
        }
        // mild diffusion
        v += (this.sampleField(this.vapor, x + 1, y) +
              this.sampleField(this.vapor, x - 1, y) +
              this.sampleField(this.vapor, x, y + 1) +
              this.sampleField(this.vapor, x, y - 1) - 4 * v) * 0.05 * dt;
        v -= Math.max(0, v - 1.05) * 0.18 * dt;
        this.vapor2[this.index(x, y)] = Math.max(0, Math.min(1.08, v));
      }
    }
    const tmp = this.vapor;
    this.vapor = this.vapor2;
    this.vapor2 = tmp;

    // ---- heat field
    let vaporSum = 0;
    let cloudSum = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = this.index(x, y);
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.sqrt(dx * dx + dy * dy);
        const inCore = r < 8;
        let h = this.heatF[i];
        const hSrc = heatTarget * (0.9 + 0.3 * Math.sin(this.time * 1.7 + r * 0.4));
        h += (0.55 * (inCore ? hSrc : 0) - h * 0.06) * dt;
        h = Math.max(-0.05, h);
        this.heatF[i] = h;

        const v = this.vapor[i];
        const cloud = smoothstep(0.45, 0.85, v) * (0.55 + h * 2.0);
        this.cloudF[i] = cloud;
        vaporSum += v;
        cloudSum += cloud;
      }
    }

    const total = N * N;
    const vaporAvg = vaporSum / total;
    const cloudAvg = cloudSum / total;
    const precipRaw =
      smoothstep(0.34, 0.62, cloudAvg) *
      smoothstep(0.25, 0.7, (this.heatF.reduce((a, b) => a + b, 0) / total) * 4);
    const precip = Math.min(1, precipRaw * 1.6);
    const lightning = Math.min(
      1,
      smoothstep(0.4, 0.78, cloudAvg) *
        smoothstep(0.35, 0.85, shear) *
        smoothstep(0.3, 0.7, vaporAvg) *
        (inp.harvest ? 0.05 : 1),
    );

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

    return {
      vapor: vaporAvg,
      precip,
      cloud: cloudAvg,
      storm: this.stage,
      windSpeed: 1.2 + shear * 5.5 + cloudAvg * 2.5,
      lightning,
    };
  }
}
