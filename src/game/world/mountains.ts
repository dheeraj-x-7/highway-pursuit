import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise1(x: number, seed: number): number {
  const x0 = Math.floor(x);
  const t = x - x0;
  const s = t * t * (3 - 2 * t);
  return hash(x0, 3, seed) * (1 - s) + hash(x0 + 1, 3, seed) * s;
}

function noise2(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// Darker, cooler forest and rock tones so distant ridges keep their colour under haze.
const FOREST = new THREE.Color('#273524');
const HILLS = new THREE.Color('#35462f');
const SLOPE = new THREE.Color('#4d5646');
const ROCK = new THREE.Color('#646a68');
const HIGH = new THREE.Color('#7c8388');
const SNOW = new THREE.Color('#c9d0d6');

function mountainColour(
  height: number,
  maxHeight: number,
  variation: number,
  snowAmount: number,
): THREE.Color {
  const t = Math.min(1, Math.max(0, height / maxHeight));
  const colour = new THREE.Color();
  if (t < 0.26) colour.copy(FOREST).lerp(HILLS, t / 0.26);
  else if (t < 0.5) colour.copy(HILLS).lerp(SLOPE, (t - 0.26) / 0.24);
  else if (t < 0.72) colour.copy(SLOPE).lerp(ROCK, (t - 0.5) / 0.22);
  else colour.copy(ROCK).lerp(HIGH, Math.min(1, (t - 0.72) / 0.28));
  const snow = Math.max(0, (t - 0.82) / 0.18) * snowAmount;
  if (snow > 0) colour.lerp(SNOW, Math.min(0.85, snow * 0.85));
  colour.offsetHSL(0, 0, (variation - 0.5) * 0.055);
  return colour;
}

interface RidgeOptions {
  cols: number;
  rows: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  seed: number;
  peak: number;
  valley?: boolean;
  snow?: number;
}

/**
 * One terrain sheet with several octaves of ridged noise, sharpened crests and uneven
 * shoulder heights. Grid resolution gives real ridges and gullies rather than a smooth
 * wave silhouette.
 */
function buildRidge(options: RidgeOptions): THREE.BufferGeometry {
  const { cols, rows, x0, x1, z0, z1, seed, peak, valley, snow = 0.7 } = options;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * v;

      // Broad mass variation, then a ridged crest, then finer gullies and crags.
      const mass = noise2(u * 2.6 + seed, v * 1.4 + seed * 0.7, seed + 3);
      const crest =
        1 - Math.abs(noise2(u * 5.2 + seed * 1.3 + v * 1.6, v * 2.1 + seed, seed + 11) * 2 - 1);
      const detail = noise2(u * 13 + v * 5 + seed * 2, v * 7 + seed, seed + 23);
      // Sharp jagged crags break the crest line into uneven sub-peaks.
      const crag =
        (noise1(u * 29 + v * 7 + seed * 3, seed + 31) - 0.5) * 0.26 +
        (noise1(u * 53 + v * 3 + seed, seed + 37) - 0.5) * 0.11;
      const along = Math.sin(Math.PI * Math.min(1, Math.max(0, v * 1.06 - 0.03))) ** 0.8;
      const side = Math.min(1, u / 0.14) * Math.min(1, (1 - u) / 0.1);
      const valleyMask = valley ? 0.4 + 0.6 * Math.min(1, Math.min(u, 1 - u) * 4.2) : 1;
      const height =
        Math.max(
          0,
          peak *
            (0.12 + mass * 0.28 + Math.pow(crest, 2.0) * 0.6 + detail * 0.1 + crag) *
            along *
            side *
            valleyMask,
        ) - 1.2;
      positions.push(x, height, z);
      const snowAmount = snow * (0.35 + noise2(u * 9 + seed, v * 6 + seed, seed + 41) * 0.9);
      const colour = mountainColour(height + 1.2, peak, hash(c, r, seed + 9), snowAmount);
      colors.push(colour.r, colour.g, colour.b);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      // x runs left to right, z runs from near to far, so this winding faces the camera (+Z).
      indices.push(a, b, d, b, e, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const nonIndexed = geometry.toNonIndexed();
  geometry.dispose();
  return nonIndexed;
}

/**
 * Mountain range backdrop for one highway segment variant: two flanking ridges with a
 * valley gap for the road and a higher distant range closing the gap. About 1,900
 * triangles per variant.
 */
export function createMountainRangeGeometry(variant: number): THREE.BufferGeometry {
  const shift = (variant % 5) * 11 - 22;
  const parts: THREE.BufferGeometry[] = [
    buildRidge({
      cols: 38,
      rows: 11,
      x0: 46,
      x1: 480,
      z0: -212,
      z1: -392,
      seed: 17 + variant * 3,
      peak: 108,
      snow: 0.65,
    }),
    buildRidge({
      cols: 38,
      rows: 11,
      x0: -480 + shift,
      x1: -46 + shift,
      z0: -212,
      z1: -392,
      seed: 53 + variant * 5,
      peak: 98,
      snow: 0.55,
    }),
    buildRidge({
      cols: 30,
      rows: 9,
      x0: -330,
      x1: 330,
      z0: -372,
      z1: -520,
      seed: 71 + variant * 7,
      peak: 136,
      valley: true,
      snow: 0.9,
    }),
  ];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Could not merge mountain geometry');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}
