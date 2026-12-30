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

const LOW = new THREE.Color('#3e4b3e');
const MID = new THREE.Color('#5f6a5a');
const HIGH = new THREE.Color('#79808a');
const PEAK = new THREE.Color('#98a0ab');

function mountainColour(height: number, maxHeight: number, variation: number): THREE.Color {
  const t = Math.min(1, Math.max(0, height / maxHeight));
  const colour = new THREE.Color();
  if (t < 0.32) colour.copy(LOW).lerp(MID, t / 0.32);
  else if (t < 0.66) colour.copy(MID).lerp(HIGH, (t - 0.32) / 0.34);
  else colour.copy(HIGH).lerp(PEAK, Math.min(1, (t - 0.66) / 0.3));
  colour.offsetHSL(0, 0, (variation - 0.5) * 0.07);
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
  edgeRise: number;
  valley?: boolean;
}

function buildRidge(options: RidgeOptions): THREE.BufferGeometry {
  const { cols, rows, x0, x1, z0, z1, seed, peak, edgeRise, valley } = options;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * v;
      // Several octaves of ridged noise shape the skyline.
      const ridge = 1 - Math.abs(noise1(u * 6.5 + seed, seed + 1) * 2 - 1);
      const detail = noise1(u * 19 + v * 3 + seed * 2, seed + 7) * 0.22;
      const along = Math.sin(Math.PI * Math.min(1, Math.max(0, v * 1.08 - 0.04))) ** 0.85;
      const side = Math.min(1, u / edgeRise) * Math.min(1, (1 - u) / 0.12);
      const valleyMask = valley ? Math.min(1, Math.min(u, 1 - u) * 6) : 1;
      const height = Math.max(0, peak * (0.35 + ridge * 0.55 + detail) * along * side * valleyMask);
      positions.push(x, height - 0.4, z);
      const colour = mountainColour(height, peak, hash(c, r, seed + 9));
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
 * valley gap for the road and a distant range closing the gap. Smooth normals and
 * height-based vertex colours replace the earlier low-poly cone hills. About 1,300
 * triangles per variant.
 */
export function createMountainRangeGeometry(variant: number): THREE.BufferGeometry {
  const shift = (variant % 5) * 9 - 18;
  const parts: THREE.BufferGeometry[] = [
    buildRidge({
      cols: 26,
      rows: 6,
      x0: 44,
      x1: 460,
      z0: -252,
      z1: -430,
      seed: 17 + variant * 3,
      peak: 96,
      edgeRise: 0.16,
    }),
    buildRidge({
      cols: 26,
      rows: 6,
      x0: -460 + shift,
      x1: -44 + shift,
      z0: -252,
      z1: -430,
      seed: 53 + variant * 5,
      peak: 88,
      edgeRise: 0.16,
    }),
    buildRidge({
      cols: 22,
      rows: 4,
      x0: -320,
      x1: 320,
      z0: -420,
      z1: -560,
      seed: 71 + variant * 7,
      peak: 118,
      edgeRise: 0.1,
      valley: true,
    }),
  ];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Could not merge mountain geometry');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}
