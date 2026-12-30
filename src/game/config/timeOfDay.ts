import type { TimeOfDaySetting } from '../../shared/types';

/** All colours and light levels for one moment of the day. Pure data, no Three.js. */
export interface TimeOfDayPalette {
  skyZenith: string;
  skyMidA: string;
  skyMidB: string;
  skyHorizon: string;
  sunGlow: string;
  sunDisc: string;
  fog: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunLight: string;
  sunIntensity: number;
  /** Unit vector from the world toward the sun or moon. */
  sunDir: [number, number, number];
  /** 1 when the sky body is the moon (small, pale disc), 0 for the sun. */
  moon: number;
  /** 0 = full daylight, 1 = full night. Drives lamps, headlights and stars. */
  nightFactor: number;
  exposure: number;
  envIntensity: number;
  /** Multiplier for the far fog distance. */
  fogScale: number;
}

/** One keyframe in the dynamic cycle. `at` is in [0, 1). */
export interface TimeOfDayKey {
  at: number;
  palette: TimeOfDayPalette;
}

const DAY: TimeOfDayPalette = {
  skyZenith: '#2f6fb0',
  skyMidA: '#5a97cf',
  skyMidB: '#9cc3df',
  skyHorizon: '#f6d9b4',
  sunGlow: '#fff0cf',
  sunDisc: '#fffaf0',
  fog: '#cfd9de',
  hemiSky: '#a9c8ee',
  hemiGround: '#7a6a52',
  hemiIntensity: 1.5,
  sunLight: '#fff0d2',
  sunIntensity: 3.1,
  sunDir: [-0.38, 0.62, -0.68],
  moon: 0,
  nightFactor: 0,
  exposure: 1.06,
  envIntensity: 0.95,
  fogScale: 1,
};

const SUNSET: TimeOfDayPalette = {
  skyZenith: '#22315c',
  skyMidA: '#6a4c93',
  skyMidB: '#c75b7a',
  skyHorizon: '#ff9e6d',
  sunGlow: '#ffd3a5',
  sunDisc: '#fff1d6',
  fog: '#e89b7a',
  hemiSky: '#9a8fc4',
  hemiGround: '#6b5040',
  hemiIntensity: 1.2,
  sunLight: '#ffb877',
  sunIntensity: 2.9,
  sunDir: [-0.24, 0.12, -0.965],
  moon: 0,
  nightFactor: 0.15,
  exposure: 1.04,
  envIntensity: 0.9,
  fogScale: 0.95,
};

const DUSK: TimeOfDayPalette = {
  skyZenith: '#0f1a3c',
  skyMidA: '#2b2f6b',
  skyMidB: '#7a4a7d',
  skyHorizon: '#d9786a',
  sunGlow: '#ffb38a',
  sunDisc: '#ffe2c4',
  fog: '#6f5c7c',
  hemiSky: '#5b5f9c',
  hemiGround: '#3a3438',
  hemiIntensity: 0.72,
  sunLight: '#c98a8a',
  sunIntensity: 0.9,
  sunDir: [-0.22, -0.06, -0.97],
  moon: 0,
  nightFactor: 0.62,
  exposure: 1.0,
  envIntensity: 0.7,
  fogScale: 0.9,
};

const NIGHT: TimeOfDayPalette = {
  skyZenith: '#050a1c',
  skyMidA: '#0b1634',
  skyMidB: '#16264c',
  skyHorizon: '#263a66',
  sunGlow: '#a8c2ff',
  sunDisc: '#e8eeff',
  fog: '#0d1730',
  hemiSky: '#3a4f88',
  hemiGround: '#151a26',
  hemiIntensity: 0.58,
  sunLight: '#9fb8ff',
  sunIntensity: 0.55,
  sunDir: [0.3, 0.5, -0.81],
  moon: 1,
  nightFactor: 1,
  exposure: 1.0,
  envIntensity: 0.55,
  fogScale: 0.82,
};

const DAWN: TimeOfDayPalette = {
  skyZenith: '#1c3a6e',
  skyMidA: '#50659c',
  skyMidB: '#c98a94',
  skyHorizon: '#ffb98a',
  sunGlow: '#ffe0bd',
  sunDisc: '#fff4e2',
  fog: '#c7a7a8',
  hemiSky: '#8ea2cf',
  hemiGround: '#5d5047',
  hemiIntensity: 1.15,
  sunLight: '#ffcf9c',
  sunIntensity: 2.3,
  sunDir: [0.34, 0.1, -0.935],
  moon: 0,
  nightFactor: 0.32,
  exposure: 1.03,
  envIntensity: 0.85,
  fogScale: 0.92,
};

/** Dynamic cycle keyframes: day, sunset, dusk, night, dawn, then back to day. */
export const TIME_KEYS: readonly TimeOfDayKey[] = [
  { at: 0.0, palette: DAY },
  { at: 0.3, palette: DAY },
  { at: 0.42, palette: SUNSET },
  { at: 0.52, palette: DUSK },
  { at: 0.62, palette: NIGHT },
  { at: 0.82, palette: NIGHT },
  { at: 0.92, palette: DAWN },
  { at: 1.0, palette: DAY },
];

export const TIME_OF_DAY = {
  /** Length of one full dynamic day/night cycle in seconds. */
  cycleSeconds: 150,
  /** Fixed phase used by the Day and Night settings. */
  dayPhase: 0.12,
  nightPhase: 0.72,
  /** Phase where the menu run starts; the cycle continues through the run. */
  startPhase: 0.2,
  /** Largest palette change (0-1) before the environment map is rebuilt. */
  envRefreshDelta: 0.07,
} as const;

const COLOR_KEYS = [
  'skyZenith',
  'skyMidA',
  'skyMidB',
  'skyHorizon',
  'sunGlow',
  'sunDisc',
  'fog',
  'hemiSky',
  'hemiGround',
  'sunLight',
] as const;

const NUMBER_KEYS = [
  'hemiIntensity',
  'sunIntensity',
  'moon',
  'nightFactor',
  'exposure',
  'envIntensity',
  'fogScale',
] as const;

function parseHex(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function toHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return `#${((1 << 24) | (part(r) << 16) | (part(g) << 8) | part(b)).toString(16).slice(1)}`;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return toHex(ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t);
}

function mixPalette(a: TimeOfDayPalette, b: TimeOfDayPalette, t: number): TimeOfDayPalette {
  const out = {} as Record<string, string | number | [number, number, number]>;
  for (const key of COLOR_KEYS) out[key] = mixHex(a[key], b[key], t);
  for (const key of NUMBER_KEYS) out[key] = a[key] + (b[key] - a[key]) * t;
  const dir: [number, number, number] = [
    a.sunDir[0] + (b.sunDir[0] - a.sunDir[0]) * t,
    a.sunDir[1] + (b.sunDir[1] - a.sunDir[1]) * t,
    a.sunDir[2] + (b.sunDir[2] - a.sunDir[2]) * t,
  ];
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  out.sunDir = [dir[0] / len, dir[1] / len, dir[2] / len];
  return out as unknown as TimeOfDayPalette;
}

/** Palette for a cycle phase in [0, 1). */
export function paletteAtPhase(phase: number): TimeOfDayPalette {
  const p = ((phase % 1) + 1) % 1;
  for (let i = 0; i < TIME_KEYS.length - 1; i++) {
    const a = TIME_KEYS[i];
    const b = TIME_KEYS[i + 1];
    if (p >= a.at && p <= b.at) {
      const span = b.at - a.at;
      const t = span <= 0 ? 0 : (p - a.at) / span;
      return mixPalette(a.palette, b.palette, t);
    }
  }
  return DAY;
}

/** Largest per-channel difference between two palettes, used to decide env map rebuilds. */
export function paletteDelta(a: TimeOfDayPalette, b: TimeOfDayPalette): number {
  let max = 0;
  for (const key of COLOR_KEYS) {
    const ca = parseHex(a[key]);
    const cb = parseHex(b[key]);
    for (let i = 0; i < 3; i++) max = Math.max(max, Math.abs(ca[i] - cb[i]));
  }
  for (const key of NUMBER_KEYS) max = Math.max(max, Math.abs(a[key] - b[key]));
  for (let i = 0; i < 3; i++) max = Math.max(max, Math.abs(a.sunDir[i] - b.sunDir[i]));
  return max;
}

export function phaseForSetting(setting: TimeOfDaySetting): number {
  if (setting === 'day') return TIME_OF_DAY.dayPhase;
  if (setting === 'night') return TIME_OF_DAY.nightPhase;
  return TIME_OF_DAY.startPhase;
}

/** Advances the cycle phase for a setting. Day and Night hold a fixed phase. */
export function advancePhase(phase: number, dt: number, setting: TimeOfDaySetting): number {
  if (setting !== 'dynamic') return phaseForSetting(setting);
  return (phase + dt / TIME_OF_DAY.cycleSeconds) % 1;
}

/** Human-readable clock label for the current phase, for the HUD. */
export function clockLabel(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.36 || p >= 0.96) return 'Day';
  if (p < 0.47) return 'Sunset';
  if (p < 0.6) return 'Dusk';
  if (p < 0.87) return 'Night';
  return 'Dawn';
}
