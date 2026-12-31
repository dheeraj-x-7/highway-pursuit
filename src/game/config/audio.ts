/** Synthesized audio tuning (TECHNICAL_ARCHITECTURE.md §15). All sounds are generated in code. */
export const AUDIO = {
  masterRamp: 0.03,
  pauseDuckLevel: 0.3,
  pauseDuckRamp: 0.1,
  musicCrossfadeSeconds: 0.5,

  engine: {
    idleHz: 55,
    maxHz: 190,
    idleCutoffHz: 400,
    maxCutoffHz: 3200,
    minGain: 0.045,
    maxGain: 0.14,
    nitroBoostGain: 0.05,
    idleGain: 0.035,
    paramRamp: 0.06,
    /** Simulated gearbox: km/h at the top of each gear (last value is the rev limiter). */
    gears: [0, 44, 82, 120, 162, 205, 255, 310],
  },

  nitro: {
    centerHz: 950,
    q: 0.8,
    gain: 0.16,
  },

  siren: {
    lowHz: 650,
    highHz: 900,
    toggleSeconds: 0.45,
    maxDistance: 190,
    gain: 0.13,
    panWidth: 0.85,
    panSpanMeters: 8,
  },

  scrape: {
    centerHz: 2200,
    q: 1.3,
    gain: 0.11,
  },

  tyre: {
    centerHz: 1750,
    q: 1.6,
    gain: 0.085,
    minSpeedKmh: 70,
    minSlipMs: 2.2,
    maxSlipMs: 6,
    minHandbrakeSpeedKmh: 25,
  },

  wind: {
    cutoffHz: 620,
    gain: 0.035,
    maxGain: 0.055,
  },

  brake: {
    cutoffHz: 260,
    gain: 0.06,
  },

  music: {
    menuGain: 0.32,
    runGain: 0.26,
    menuPadHz: [110, 164.81, 220],
    runBassHz: 55,
    runPadHz: 220,
    runPulseHz: 2,
  },

  sfx: {
    hitGain: 0.5,
    hitThumpHz: 85,
    hitSeconds: 0.2,
    ramGain: 0.55,
    nearMissGain: 0.2,
    nearMissSeconds: 0.28,
    nitroStartGain: 0.16,
    takedownGain: 0.32,
    takedownSeconds: 0.38,
    countdownGain: 0.12,
    countdownFinalGain: 0.18,
    countdownFinalHz: 880,
    countdownHz: 440,
    uiClickGain: 0.06,
    gameOverGain: 0.12,
  },
} as const;
