export type QualityTier = "high" | "medium" | "low";

export interface QualityProfile {
  tier: QualityTier;
  pixelRatioCap: number;
  cloudPuffs: number;
  rainDrops: number;
  updraftParticles: number;
  enableBloom: boolean;
  enableVignette: boolean;
  grassBlades: number;
  shadowMap: boolean;
}

export function detectQuality(): QualityProfile {
  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const coarse =
    typeof navigator !== "undefined" &&
    navigator.hardwareConcurrency &&
    navigator.hardwareConcurrency <= 4;
  const phone = typeof window !== "undefined" && window.innerWidth <= 720;
  let tier: QualityTier = "high";
  if (phone && (coarse || dpr > 2)) tier = "low";
  else if (phone || coarse) tier = "medium";
  const p: Record<QualityTier, QualityProfile> = {
    high: {
      tier: "high",
      pixelRatioCap: 2,
      cloudPuffs: 90,
      rainDrops: 900,
      updraftParticles: 240,
      enableBloom: true,
      enableVignette: true,
      grassBlades: 14000,
      shadowMap: true,
    },
    medium: {
      tier: "medium",
      pixelRatioCap: 1.75,
      cloudPuffs: 55,
      rainDrops: 550,
      updraftParticles: 150,
      enableBloom: true,
      enableVignette: true,
      grassBlades: 8000,
      shadowMap: true,
    },
    low: {
      tier: "low",
      pixelRatioCap: 1.25,
      cloudPuffs: 32,
      rainDrops: 300,
      updraftParticles: 80,
      enableBloom: false,
      enableVignette: true,
      grassBlades: 4000,
      shadowMap: false,
    },
  };
  return p[tier];
}
