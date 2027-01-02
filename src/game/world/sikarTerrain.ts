/**
 * Procedural terrain height for the Sikar-inspired open world (Phase 3).
 * Pure deterministic math shared by the road layout (mountain node heights) and the
 * terrain mesh builder, so mountain roads always sit on the ground.
 */

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise2(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

interface Hill {
  x: number;
  s: number;
  peak: number;
  rx: number;
  rs: number;
}

/** Ridge lobes of Harsh Parvat and the Jeen Mata hill, compressed from real distances. */
const HILLS: readonly Hill[] = [
  // Harsh Parvat massif (south of the city).
  { x: -260, s: -1850, peak: 82, rx: 520, rs: 430 },
  { x: -620, s: -1650, peak: 40, rx: 230, rs: 190 },
  { x: 60, s: -1720, peak: 46, rx: 260, rs: 240 },
  { x: -560, s: -2080, peak: 48, rx: 260, rs: 220 },
  { x: 150, s: -2060, peak: 44, rx: 240, rs: 200 },
  // Jeen Mata hill (south-east of Harsh Parvat).
  { x: 1010, s: -1880, peak: 34, rx: 270, rs: 230 },
  { x: 760, s: -1980, peak: 20, rx: 220, rs: 180 },
];

function hillHeight(x: number, s: number): number {
  let h = 0;
  for (const hill of HILLS) {
    const dx = (x - hill.x) / hill.rx;
    const ds = (s - hill.s) / hill.rs;
    h += hill.peak * Math.exp(-0.5 * (dx * dx + ds * ds));
  }
  return h;
}

/**
 * Height of the natural ground in meters. The urban plain is flat; low rolling noise
 * and rocky ridges appear outside the city and grow towards the southern hills.
 */
export function terrainHeightAt(x: number, s: number): number {
  const hills = hillHeight(x, s);
  // Rolling countryside noise: zero in the city core, gentle in the outskirts.
  const cityDist = Math.hypot(x - 120, s - 40);
  const rural = Math.min(1, Math.max(0, (cityDist - 520) / 520));
  // The highway corridor stays flat for high-speed driving.
  const highwayFlat = s < -600 && x > -40 && x < 620 ? 0.25 : 1;
  const rolling =
    (noise2(x / 210 + 11, s / 210 + 7, 5) - 0.5) * 5.6 +
    (noise2(x / 70 + 3, s / 70 + 19, 9) - 0.5) * 1.8;
  const noise = Math.max(0, rolling) * rural * highwayFlat;
  const ridge = hills > 2 ? noise2(x / 95 + 2, s / 95 + 5, 21) * Math.min(5.5, hills * 0.05) : 0;
  return Math.max(0, hills + noise + ridge);
}

/** Approximate mountain factor 0..1 used for terrain colouring. */
export function terrainRockiness(x: number, s: number): number {
  const h = hillHeight(x, s);
  return Math.min(1, Math.max(0, (h - 4) / 34));
}

export function terrainNoise(x: number, s: number): number {
  return noise2(x / 45 + 13, s / 45 + 29, 3);
}
