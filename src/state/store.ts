import { create } from "zustand";

export type StormStage = "idle" | "seed" | "cumulus" | "supercell" | "harvest";

export interface GaugeReadout {
  heat: number;
  moisture: number;
  shear: number;
  vapor: number;
  precipitation: number;
  storm: StormStage;
  wind: number;
  lightning: number;
  fps: number;
}

export interface LogEntry {
  id: number;
  time: number;
  stage: StormStage;
  label: string;
}

interface FoundryState {
  heat: number;
  moisture: number;
  shear: number;
  harvest: boolean;
  muted: boolean;
  helpOpen: boolean;
  logOpen: boolean;
  cam: number;
  tier: "high" | "medium" | "low";
  gauge: GaugeReadout;
  loading: number;
  ready: boolean;
  allowAudio: boolean;
  setHeat: (v: number) => void;
  setMoisture: (v: number) => void;
  setShear: (v: number) => void;
  setHarvest: (v: boolean) => void;
  toggleMuted: () => void;
  toggleHelp: () => void;
  toggleLog: () => void;
  setCam: (i: number) => void;
  setTier: (t: "high" | "medium" | "low") => void;
  setGauge: (g: Partial<GaugeReadout>) => void;
  setLoading: (p: number) => void;
  setReady: (b: boolean) => void;
  enableAudio: () => void;
}

export const useFoundry = create<FoundryState>((set) => ({
  heat: 0.35,
  moisture: 0.35,
  shear: 0.3,
  harvest: false,
  muted: false,
  helpOpen: true,
  logOpen: true,
  cam: 0,
  tier: "high",
  gauge: {
    heat: 0.35,
    moisture: 0.35,
    shear: 0.3,
    vapor: 0,
    precipitation: 0,
    storm: "idle",
    wind: 0,
    lightning: 0,
    fps: 0,
  },
  loading: 0,
  ready: false,
  allowAudio: false,
  setHeat: (v) => set({ heat: v }),
  setMoisture: (v) => set({ moisture: v }),
  setShear: (v) => set({ shear: v }),
  setHarvest: (v) => set({ harvest: v }),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  toggleHelp: () => set((s) => ({ helpOpen: !s.helpOpen })),
  toggleLog: () => set((s) => ({ logOpen: !s.logOpen })),
  setCam: (i) => set({ cam: i }),
  setTier: (t) => set({ tier: t }),
  setGauge: (g) => set((s) => ({ gauge: { ...s.gauge, ...g } })),
  setLoading: (p) => set({ loading: p }),
  setReady: (b) => set({ ready: b }),
  enableAudio: () => set({ allowAudio: true }),
}));
