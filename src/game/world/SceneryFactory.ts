import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import { createLightPoolTexture } from '../vehicles/vehicleTextures';
import { createMountainRangeGeometry } from './mountains';
import {
  createAsphaltMap,
  createAsphaltNormalMap,
  createAsphaltRoughnessMap,
  createBillboardTexture,
  createFacadeTextures,
  createFoliageAtlas,
  createGroundMap,
  createSignTexture,
} from './sceneryTextures';

/** Lane dash repeat distance. Must divide the 100 m segment length for seamless joins. */
export const DASH_PERIOD = 10;
export const DASH_LENGTH = 4.5;
export const SCENERY_VARIANTS = 5;

/** Local (x, z) of the two street lamps in each 100 m segment. */
export const LAMP_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [4.6, -25],
  [4.6, -75],
];

const POLE = '#5B5F66';
const TRUNK = '#5B4636';
const SIGN_FRAME = '#6E747D';
const POST = '#7C8087';
const CONCRETE_DARK = '#6F7277';
const ROCK = '#7D7A74';

function hash01(i: number, seed: number): number {
  let h = Math.imul((i + 1) ^ Math.imul(seed + 1, 2654435761), 2246822519);
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function colorize(
  source: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const geometry = source.index === null ? source : source.toNonIndexed();
  if (geometry !== source) source.dispose();
  geometry.deleteAttribute('uv');
  const positions = geometry.getAttribute('position');
  const count = positions.count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('Could not merge scenery geometry');
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function box(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}

function cylinder(
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  segments = 8,
  radiusTop = radius,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radiusTop, radius, height, segments);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}

/** Thin bar between two points in the XY plane at a fixed z (lamp arms, braces). */
function beamXY(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  z: number,
  thickness: number,
  color: THREE.ColorRepresentation,
  depth = thickness,
): THREE.BufferGeometry {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const geometry = new THREE.BoxGeometry(Math.hypot(dx, dy), thickness, depth);
  geometry.rotateZ(Math.atan2(dy, dx));
  geometry.translate((x1 + x2) / 2, (y1 + y2) / 2, z);
  return colorize(geometry, color);
}

/** Thin round limb between two 3D points (tree branches). */
function limb(
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  radius: number,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const from = new THREE.Vector3(x1, y1, z1);
  const to = new THREE.Vector3(x2, y2, z2);
  const direction = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(radius * 0.65, radius, direction.length(), 6);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()),
  );
  geometry.translate((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  return colorize(geometry, color);
}

/**
 * Smooth organic blob (welded icosahedron with seeded radial jitter). Used for broadleaf
 * canopies, bushes and rocks so they do not read as perfect spheres or cones.
 */
function organicBlob(
  radius: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  seed: number,
  detail = 1,
  flatten = 0.85,
): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const jitter = 0.8 + hash01(i * 7 + seed * 131, seed) * 0.38;
    positions.setXYZ(
      i,
      positions.getX(i) * jitter,
      positions.getY(i) * jitter * flatten,
      positions.getZ(i) * jitter,
    );
  }
  geometry.translate(x, y, z);
  geometry.computeVertexNormals();
  return colorize(geometry, color);
}

function roadHalfWidth(): number {
  const road = BALANCE.road;
  return road.asphaltWidth / 2 + road.shoulderWidth;
}

/**
 * Lane paint: dashed dividers (10 per 100 m, phase aligned to segment ends) and solid edge
 * lines. Shared by all segments, so the segment ends join without a seam.
 */
export function createPaintGeometry(): THREE.BufferGeometry {
  const road = BALANCE.road;
  const length = road.segmentLength;
  const parts: THREE.BufferGeometry[] = [];
  const dividerX = road.laneWidth / 2;
  const dashCount = length / DASH_PERIOD;
  for (const x of [-dividerX, dividerX]) {
    for (let i = 0; i < dashCount; i++) {
      const z = -(i * DASH_PERIOD + DASH_PERIOD / 2);
      parts.push(box(0.16, 0.012, DASH_LENGTH, x, 0.012, z, VISUAL.lanePaint));
    }
  }
  const edgeX = road.asphaltWidth / 2 - 0.35;
  for (const x of [-edgeX, edgeX]) {
    parts.push(box(0.18, 0.012, length, x, 0.012, -length / 2, VISUAL.lanePaint));
  }
  return mergeParts(parts);
}

/** Extrudes a CCW (x, y) profile along z from 0 to -length with flat face normals. */
function prismAlongZ(
  profile: ReadonlyArray<readonly [number, number]>,
  length: number,
  offsetX: number,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const count = profile.length;
  const px = (index: number) => profile[index][0] + offsetX;
  const py = (index: number) => profile[index][1];
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const ax = px(i);
    const ay = py(i);
    const bx = px(j);
    const by = py(j);
    // Side quad: outward normal follows the CCW profile.
    positions.push(
      ax, ay, 0,
      ax, ay, -length,
      bx, by, -length,
      ax, ay, 0,
      bx, by, -length,
      bx, by, 0,
    );
  }
  // End caps as fans.
  for (let i = 1; i < count - 1; i++) {
    positions.push(px(0), py(0), 0, px(i), py(i), 0, px(i + 1), py(i + 1), 0);
    positions.push(px(0), py(0), -length, px(i + 1), py(i + 1), -length, px(i), py(i), -length);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return colorize(geometry, color);
}

/** Barriers, W-beam guardrails, posts, median profile and expansion joints. */
export function createStructuresGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];

  // Left Jersey-profile concrete median barrier with steel top rail and expansion joints.
  const barrierX = -(half + 0.35);
  const jerseyProfile: ReadonlyArray<readonly [number, number]> = [
    [-0.38, 0.0],
    [0.38, 0.0],
    [0.36, 0.12],
    [0.23, 0.36],
    [0.2, 0.82],
    [0.28, 0.9],
    [0.28, 1.0],
    [-0.28, 1.0],
    [-0.28, 0.9],
    [-0.2, 0.82],
    [-0.23, 0.36],
    [-0.36, 0.12],
  ];
  parts.push(prismAlongZ(jerseyProfile, length, barrierX, VISUAL.concreteBarrier));
  parts.push(box(0.72, 0.07, length, barrierX, 1.035, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.5, 0.06, length, barrierX, 1.085, -length / 2, POST));
  for (let i = 0; i < length / 10; i++) {
    parts.push(box(0.62, 0.52, 0.05, barrierX, 0.42, -(i * 10 + 5), CONCRETE_DARK));
    parts.push(box(0.5, 0.3, 0.04, barrierX, 0.93, -(i * 10 + 5), '#A4A7AC'));
  }

  // Right W-beam guardrail: two rails with a shadow gap, backed by posts every 4 m.
  const railX = half + 0.3;
  parts.push(box(0.09, 0.17, length, railX, 0.79, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.09, 0.17, length, railX, 0.55, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.05, 0.1, length, railX + 0.035, 0.67, -length / 2, POST));
  parts.push(box(0.045, 0.05, length, railX - 0.03, 0.79, -length / 2, '#E1E4E8'));
  const postCount = length / 4;
  for (let i = 0; i < postCount; i++) {
    const z = -(i * 4 + 2);
    parts.push(box(0.14, 0.94, 0.14, railX + 0.1, 0.47, z, POST));
    parts.push(box(0.16, 0.1, 0.22, railX + 0.08, 0.5, z, CONCRETE_DARK));
    parts.push(box(0.2, 0.05, 0.2, railX + 0.1, 0.96, z, '#8C9096'));
  }
  // Right shoulder concrete kerb.
  parts.push(box(0.3, 0.16, length, half + 0.15, 0.08, -length / 2, VISUAL.concreteBarrier));
  return mergeParts(parts);
}

/** Emissive details shared by all segments: lamp lenses and reflector posts. */
export function createEmissiveGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < length / 50; i++) {
    const z = -(i * 50 + 25);
    parts.push(box(0.86, 0.08, 0.3, 4.6, 8.56, z, VISUAL.streetlight));
  }
  const barrierX = -(half + 0.35);
  const railX = half + 0.3;
  for (let i = 0; i < length / 12.5; i++) {
    const z = -(i * 12.5 + 6.25);
    parts.push(box(0.16, 0.1, 0.14, barrierX, 1.115, z, '#FFB347'));
    parts.push(box(0.12, 0.12, 0.1, railX - 0.02, 0.93, z, VISUAL.lanePaint));
  }
  return mergeParts(parts);
}

/** Additive light pools on the road under each street lamp (visible at night). */
export function createLightPoolGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of LAMP_POSITIONS) {
    const plane = new THREE.PlaneGeometry(13, 22);
    plane.rotateX(-Math.PI / 2);
    plane.translate(x - 0.7, 0.04, z);
    parts.push(plane);
  }
  return mergeParts(parts);
}

// ---------------------------------------------------------------------------
// Vegetation and rocks
// ---------------------------------------------------------------------------

const FOLIAGE_TINTS = ['#ffffff', '#e9f2df', '#dbe8d0', '#f4f7e6', '#d2e2cc', '#eef2e0'] as const;

/**
 * One alpha-tested foliage card mapped to a cell of the 2x2 foliage atlas. Three crossed
 * cards per tree give volume from every camera angle without a cone or blob silhouette.
 * A tint vertex colour varies each tree slightly so no two trees look identical.
 */
function foliageCard(
  parts: THREE.BufferGeometry[],
  cellCol: number,
  cellRow: number,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  rotationY: number,
  tint: THREE.ColorRepresentation,
): void {
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.getAttribute('uv');
  const u0 = cellCol * 0.5;
  const v1 = 1 - cellRow * 0.5;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * 0.5, v1 - 0.5 + uv.getY(i) * 0.5);
  }
  geometry.rotateY(rotationY);
  geometry.translate(x, y, z);
  // Keep the UVs (colorize strips them); the tint is a plain vertex-colour multiplier.
  const positions = geometry.getAttribute('position');
  const c = new THREE.Color(tint);
  const colours = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i++) {
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  parts.push(geometry);
}

function addPine(
  parts: THREE.BufferGeometry[],
  foliage: THREE.BufferGeometry[],
  x: number,
  z: number,
  s: number,
  seed: number,
): void {
  const tint = FOLIAGE_TINTS[seed % FOLIAGE_TINTS.length];
  // Visible 3D trunk and lower dead limbs; the needle crown is on crossed cards.
  parts.push(cylinder(0.17 * s, 3.4 * s, x, 1.7 * s, z, TRUNK, 7, 0.08 * s));
  parts.push(limb(x, 2.0 * s, z, x + 0.85 * s, 1.55 * s, z + 0.25 * s, 0.055 * s, TRUNK));
  parts.push(limb(x, 1.75 * s, z, x - 0.7 * s, 1.35 * s, z - 0.3 * s, 0.05 * s, TRUNK));
  const width = (4.2 + hash01(seed, 4) * 0.9) * s;
  const height = (8.2 + hash01(seed, 6) * 0.9) * s;
  const base = 0.35 * s;
  const offset = hash01(seed, 7) * Math.PI;
  for (let i = 0; i < 3; i++) {
    foliageCard(
      foliage,
      0,
      0,
      x,
      base + height / 2,
      z,
      width,
      height,
      offset + (i * Math.PI) / 3,
      tint,
    );
  }
}

function addBroadleaf(
  parts: THREE.BufferGeometry[],
  foliage: THREE.BufferGeometry[],
  x: number,
  z: number,
  s: number,
  seed: number,
): void {
  const tint = FOLIAGE_TINTS[(seed + 2) % FOLIAGE_TINTS.length];
  parts.push(cylinder(0.24 * s, 3.2 * s, x, 1.6 * s, z, TRUNK, 8, 0.13 * s));
  parts.push(limb(x, 2.5 * s, z, x + 1.0 * s, 3.9 * s, z + 0.4 * s, 0.1 * s, TRUNK));
  parts.push(limb(x, 2.3 * s, z, x - 0.95 * s, 3.8 * s, z - 0.35 * s, 0.095 * s, TRUNK));
  parts.push(limb(x, 2.7 * s, z, x + 0.2 * s, 4.4 * s, z - 0.6 * s, 0.085 * s, TRUNK));
  const width = (5.8 + hash01(seed, 14) * 1.2) * s;
  const height = (5.0 + hash01(seed, 16) * 0.9) * s;
  const base = 2.15 * s;
  const offset = hash01(seed, 17) * Math.PI;
  for (let i = 0; i < 3; i++) {
    foliageCard(
      foliage,
      1,
      0,
      x,
      base + height / 2,
      z,
      width,
      height,
      offset + (i * Math.PI) / 3,
      tint,
    );
  }
}

function addBush(
  _parts: THREE.BufferGeometry[],
  foliage: THREE.BufferGeometry[],
  x: number,
  z: number,
  scale: number,
  seed = 1,
): void {
  const tint = FOLIAGE_TINTS[(seed + 1) % FOLIAGE_TINTS.length];
  const width = (2.5 + hash01(seed, 21) * 0.7) * scale;
  const height = (1.9 + hash01(seed, 22) * 0.4) * scale;
  const offset = hash01(seed, 23) * Math.PI;
  for (let i = 0; i < 2; i++) {
    foliageCard(
      foliage,
      0,
      1,
      x,
      0.04 + height / 2,
      z,
      width,
      height,
      offset + (i * Math.PI) / 2,
      tint,
    );
  }
}

/** Roadside tree line on the grass, drawn with the same foliage cards as the near trees. */
function addTreeLine(foliage: THREE.BufferGeometry[], variant: number): void {
  for (let i = 0; i < 14; i++) {
    const z = -(i * 7.2 + 3 + (variant % 3));
    const rightX = 31 + ((i * 7 + variant * 5) % 19);
    const leftX = -(31 + ((i * 5 + variant * 3) % 21));
    const scale = 0.85 + ((i + variant) % 3) * 0.22;
    for (const [x, side] of [
      [rightX, 0],
      [leftX, 1],
    ] as const) {
      const seed = i * 5 + variant * 11 + side * 3;
      const tint = FOLIAGE_TINTS[seed % FOLIAGE_TINTS.length];
      const pine = (i + variant + side) % 2 === 0;
      const width = (pine ? 4.6 : 6.0) * scale;
      const height = (pine ? 8.0 : 5.4) * scale;
      const base = pine ? 0.4 : 2.2 * scale;
      const offset = hash01(seed, 31) * Math.PI;
      for (let c = 0; c < 2; c++) {
        foliageCard(
          foliage,
          pine ? 0 : 1,
          0,
          x,
          base + height / 2,
          z,
          width,
          height,
          offset + (c * Math.PI) / 2,
          tint,
        );
      }
    }
  }
}

function addRock(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  scale: number,
  seed = 2,
): void {
  parts.push(organicBlob(0.66 * scale, x, 0.34 * scale, z, ROCK, seed, 1, 0.62));
  parts.push(
    organicBlob(0.4 * scale, x + 0.58 * scale, 0.22 * scale, z + 0.3 * scale, '#6A6762', seed + 7, 0, 0.66),
  );
}

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  kind: 'pine' | 'broad';
}

const TREES: ReadonlyArray<readonly TreeSpec[]> = [
  [
    { x: 11.5, z: -18, scale: 1.0, kind: 'pine' },
    { x: 16, z: -44, scale: 1.3, kind: 'broad' },
    { x: 12.5, z: -72, scale: 0.9, kind: 'pine' },
    { x: 20, z: -90, scale: 1.15, kind: 'broad' },
    { x: -11.5, z: -34, scale: 1.1, kind: 'pine' },
    { x: -15, z: -66, scale: 1.2, kind: 'broad' },
    { x: 24, z: -24, scale: 1.2, kind: 'pine' },
  ],
  [
    { x: 13, z: -14, scale: 0.95, kind: 'broad' },
    { x: 19, z: -30, scale: 1.2, kind: 'pine' },
    { x: 11.5, z: -66, scale: 1.05, kind: 'pine' },
    { x: 17.5, z: -88, scale: 1.25, kind: 'broad' },
    { x: -12.5, z: -22, scale: 1.0, kind: 'broad' },
    { x: -17, z: -78, scale: 1.15, kind: 'pine' },
    { x: -23, z: -48, scale: 1.1, kind: 'pine' },
  ],
  [
    { x: 14.5, z: -12, scale: 1.1, kind: 'pine' },
    { x: 11.8, z: -38, scale: 0.9, kind: 'broad' },
    { x: 18.5, z: -58, scale: 1.3, kind: 'pine' },
    { x: 12.5, z: -84, scale: 1.0, kind: 'broad' },
    { x: -11, z: -48, scale: 1.05, kind: 'pine' },
    { x: -16.5, z: -14, scale: 1.2, kind: 'broad' },
    { x: 25, z: -34, scale: 1.0, kind: 'broad' },
  ],
  [
    { x: 12, z: -24, scale: 1.2, kind: 'broad' },
    { x: 17, z: -50, scale: 1.0, kind: 'pine' },
    { x: 13, z: -80, scale: 1.15, kind: 'pine' },
    { x: 21, z: -18, scale: 1.1, kind: 'broad' },
    { x: -13, z: -36, scale: 0.95, kind: 'pine' },
    { x: -18, z: -88, scale: 1.25, kind: 'broad' },
    { x: 24, z: -68, scale: 1.05, kind: 'pine' },
  ],
  [
    { x: 15, z: -16, scale: 1.0, kind: 'pine' },
    { x: 12, z: -42, scale: 1.25, kind: 'broad' },
    { x: 19, z: -70, scale: 1.05, kind: 'pine' },
    { x: 13.5, z: -92, scale: 1.1, kind: 'broad' },
    { x: -12, z: -58, scale: 1.15, kind: 'pine' },
    { x: -16, z: -24, scale: 1.0, kind: 'broad' },
    { x: -22, z: -76, scale: 1.15, kind: 'broad' },
  ],
];

// ---------------------------------------------------------------------------
// Roadside objects
// ---------------------------------------------------------------------------

function addLampPost(parts: THREE.BufferGeometry[], z: number): void {
  const x = 8.5;
  parts.push(box(0.46, 0.5, 0.46, x, 0.25, z, '#4C5056'));
  parts.push(box(0.34, 0.12, 0.34, x, 0.56, z, POLE));
  parts.push(cylinder(0.085, 8.0, x, 4.55, z, POLE, 8, 0.075));
  parts.push(box(0.16, 0.34, 0.06, x - 0.1, 0.95, z + 0.06, '#3F4349'));
  // Curved arm reaching over the right lane.
  parts.push(beamXY(8.5, 8.36, 7.3, 8.86, z, 0.11, POLE));
  parts.push(beamXY(7.3, 8.86, 5.8, 8.97, z, 0.1, POLE));
  parts.push(beamXY(5.8, 8.97, 4.96, 8.88, z, 0.09, POLE));
  // Cobra-head housing around the glowing lens.
  parts.push(box(1.08, 0.2, 0.44, 4.52, 8.76, z, '#34383E'));
  parts.push(box(1.0, 0.06, 0.36, 4.55, 8.65, z, '#1E2125'));
}

function addOverheadSign(
  structures: THREE.BufferGeometry[],
  signs: THREE.BufferGeometry[],
  signTexture: boolean,
  _variant: number,
  z: number,
): void {
  for (const x of [-8.6, 8.6]) {
    structures.push(cylinder(0.16, 7.6, x, 3.8, z, SIGN_FRAME, 8, 0.13));
    structures.push(box(0.7, 0.4, 0.7, x, 0.2, z, CONCRETE_DARK));
  }
  structures.push(box(17.6, 0.26, 0.26, 0, 7.36, z, SIGN_FRAME));
  structures.push(box(17.6, 0.2, 0.2, 0, 6.2, z, SIGN_FRAME));
  // Diagonal truss braces.
  for (const x of [-5.6, 0, 5.6]) {
    structures.push(beamXY(x - 1.0, 6.2, x + 1.0, 7.36, z, 0.07, '#5E636B'));
    structures.push(beamXY(x + 1.0, 6.2, x - 1.0, 7.36, z, 0.07, '#5E636B'));
  }
  // Green direction board, centre-left across the lanes.
  structures.push(box(8.82, 2.08, 0.14, -0.4, 6.82, z + 0.07, '#3A3E44'));
  structures.push(box(8.9, 0.1, 0.2, -0.4, 7.88, z + 0.08, SIGN_FRAME));
  structures.push(box(8.9, 0.1, 0.2, -0.4, 5.76, z + 0.08, SIGN_FRAME));
  // Textured sign faces live in the separate sign mesh so props never z-fight with them.
  if (signTexture) {
    signs.push(signQuad(8.7, 1.96, -0.4, 6.82, z + 0.15, 0.5, 1));
    structures.push(box(3.5, 1.1, 0.14, 5.75, 6.5, z + 0.07, '#3A3E44'));
    signs.push(signQuad(3.4, 1.0, 5.75, 6.5, z + 0.15, 0, 0.5));
  }
}

/** Overpass bridge crossing above the highway with piers, girders and a sign plate. */
function addOverpass(
  structures: THREE.BufferGeometry[],
  signs: THREE.BufferGeometry[],
  signTexture: boolean,
  z: number,
): void {
  const deckY = 7.6;
  structures.push(box(46, 0.7, 5.4, 0, deckY, z, VISUAL.concreteBarrier));
  structures.push(box(46, 0.22, 0.3, 0, deckY + 1.06, z - 2.55, '#A3A6AB'));
  structures.push(box(46, 0.22, 0.3, 0, deckY + 1.06, z + 2.55, '#A3A6AB'));
  // Bridge parapet posts.
  for (let x = -22; x <= 22; x += 2.75) {
    structures.push(box(0.16, 0.5, 0.16, x, deckY + 0.86, z + 2.55, '#8E9298'));
  }
  // Girders and fascia beams under the deck.
  for (const dz of [-2.2, 0, 2.2]) {
    structures.push(box(46, 0.55, 0.42, 0, deckY - 0.55, z + dz, CONCRETE_DARK));
  }
  structures.push(box(46, 0.42, 0.36, 0, deckY - 0.38, z - 2.7, '#83868C'));
  structures.push(box(46, 0.42, 0.36, 0, deckY - 0.38, z + 2.7, '#83868C'));
  // Piers outside the carriageway.
  for (const x of [-10.5, 10.5]) {
    structures.push(box(1.5, deckY - 0.45, 1.7, x, (deckY - 0.45) / 2, z, VISUAL.concreteBarrier));
    structures.push(box(2.2, 0.5, 2.4, x, 0.25, z, CONCRETE_DARK));
    structures.push(box(2.6, 0.55, 2.7, x, deckY - 0.68, z, CONCRETE_DARK));
    structures.push(box(0.08, deckY - 1.4, 0.08, x + 0.5, 3.7, z + 0.95, '#5D6066'));
  }
  // Green direction sign mounted on the bridge face toward oncoming traffic (+Z).
  structures.push(box(6.9, 1.75, 0.14, 0, deckY + 1.85, z + 2.78, '#3A3E44'));
  structures.push(box(7.0, 0.12, 0.2, 0, deckY + 2.78, z + 2.8, SIGN_FRAME));
  structures.push(box(7.0, 0.12, 0.2, 0, deckY + 0.92, z + 2.8, SIGN_FRAME));
  if (signTexture) {
    signs.push(signQuad(6.7, 1.62, 0, deckY + 1.85, z + 2.87, 0.5, 1));
  }
}

function addUtilityPole(parts: THREE.BufferGeometry[], z: number): void {
  const x = 10.2;
  parts.push(cylinder(0.13, 8.6, x, 4.3, z, '#6B5A4A', 7, 0.085));
  parts.push(box(2.6, 0.13, 0.13, x, 7.85, z, '#6B5A4A'));
  parts.push(box(2.0, 0.11, 0.11, x, 7.35, z, '#6B5A4A'));
  for (const dx of [-1.1, -0.55, 0, 0.55, 1.1]) {
    parts.push(cylinder(0.055, 0.16, x + dx, 8.0, z, '#C9CDD2', 6));
  }
  parts.push(cylinder(0.3, 0.68, x + 0.4, 6.7, z, '#5B5D62', 8));
}

function addCallBox(parts: THREE.BufferGeometry[], z: number): void {
  const x = 9.6;
  parts.push(box(0.8, 0.18, 0.8, x, 0.09, z, CONCRETE_DARK));
  parts.push(cylinder(0.08, 1.45, x, 0.9, z, '#5A5E64', 7));
  parts.push(box(0.52, 0.86, 0.34, x, 1.95, z, '#D7A21C'));
  parts.push(box(0.44, 0.4, 0.04, x, 2.06, z + 0.18, '#1F4E8C'));
  parts.push(box(0.2, 0.24, 0.05, x, 2.06, z + 0.2, '#E8ECF2'));
  parts.push(box(0.56, 0.1, 0.38, x, 2.42, z, '#2E3238'));
}

function addBillboard(
  structures: THREE.BufferGeometry[],
  billboards: THREE.BufferGeometry[],
  adIndex: number,
  z: number,
  billboardTexture: boolean,
): void {
  const x = 17.5;
  structures.push(cylinder(0.24, 8.4, x - 2.4, 4.2, z, SIGN_FRAME, 8, 0.18));
  structures.push(cylinder(0.24, 8.4, x + 2.4, 4.2, z, SIGN_FRAME, 8, 0.18));
  structures.push(box(3.4, 0.3, 0.24, x, 2.8, z, SIGN_FRAME));
  // Backing panel and frame.
  structures.push(box(9.94, 4.5, 0.32, x, 6.45, z, '#22262C'));
  structures.push(box(10.1, 0.16, 0.44, x, 8.7, z, '#3A3E44'));
  structures.push(box(10.1, 0.16, 0.44, x, 4.2, z, '#3A3E44'));
  // Small catwalk and lamps along the top edge.
  structures.push(box(9.0, 0.1, 0.5, x, 8.86, z + 0.35, '#3F4349'));
  for (const dx of [-3.4, 0, 3.4]) {
    structures.push(box(0.12, 0.5, 0.12, x + dx, 9.1, z + 0.6, '#33373D'));
    structures.push(box(0.4, 0.16, 0.24, x + dx, 8.98, z + 0.76, '#262A2F'));
  }
  if (billboardTexture) {
    billboards.push(signQuad(9.5, 4.14, x, 6.45, z + 0.18, adIndex === 0 ? 0.5 : 0, adIndex === 0 ? 1 : 0.55));
  }
}

/**
 * Variant props for one segment: lamps, trees, bushes and landmarks per variant. Foliage
 * cards (tree crowns and bushes) are collected in `foliage` for the alpha-tested mesh;
 * solid props (lamps, rocks, signs, structures, trunks) use the vertex-colour mesh.
 */
export function createPropVariant(
  variant: number,
  sparse: boolean,
  foliage: THREE.BufferGeometry[] = [],
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addLampPost(parts, -25);
  addLampPost(parts, -75);
  const trees = TREES[variant % TREES.length];
  const count = sparse ? Math.min(2, trees.length) : trees.length;
  for (let i = 0; i < count; i++) {
    const tree = trees[i];
    const seed = variant * 7 + i * 3 + 1;
    if (tree.kind === 'pine') addPine(parts, foliage, tree.x, tree.z, tree.scale, seed);
    else addBroadleaf(parts, foliage, tree.x, tree.z, tree.scale, seed);
  }
  addTreeLine(foliage, variant);
  if (sparse) return mergeParts(parts);

  const dummySigns: THREE.BufferGeometry[] = [];
  const dummyBillboards: THREE.BufferGeometry[] = [];
  switch (variant % 5) {
    case 0:
      addOverheadSign(parts, dummySigns, false, variant, -44);
      addBillboard(parts, dummyBillboards, 0, -70, false);
      addBush(parts, foliage, 10.5, -56, 1.1, 3);
      addBush(parts, foliage, -10.5, -18, 0.9, 5);
      addRock(parts, 13, -60, 1.0, 4);
      break;
    case 1:
      addOverpass(parts, dummySigns, false, -50);
      addRock(parts, 12.5, -82, 1.2, 6);
      addBush(parts, foliage, 10.8, -14, 1.0, 2);
      addBush(parts, foliage, -10.8, -80, 0.9, 7);
      break;
    case 2:
      addOverheadSign(parts, dummySigns, false, variant, -50);
      addUtilityPole(parts, -18);
      addUtilityPole(parts, -68);
      parts.push(box(2.6, 0.025, 0.025, 10.2, 7.95, -43, '#1A1B1E'));
      addBush(parts, foliage, 10.5, -92, 1.2, 1);
      addCallBox(parts, -34);
      break;
    case 3:
      addBillboard(parts, dummyBillboards, 1, -58, false);
      addRock(parts, -11.5, -70, 1.1, 8);
      addBush(parts, foliage, 11, -22, 0.9, 4);
      addBush(parts, foliage, -10.6, -44, 1.0, 9);
      break;
    default:
      addOverpass(parts, dummySigns, false, -50);
      addOverheadSign(parts, dummySigns, false, 0, -86);
      addBush(parts, foliage, 10.6, -86, 1.0, 6);
      addRock(parts, 14, -30, 0.9, 2);
      break;
  }
  // A few extra bushes and rocks close to the guardrail on every dense variant.
  addBush(parts, foliage, 10.4, -40, 0.85, variant + 2);
  addBush(parts, foliage, -10.6, -84, 0.8, variant + 5);
  addRock(parts, 12.2, -34, 0.8, variant + 9);
  return mergeParts(parts);
}

// ---------------------------------------------------------------------------
// Textured signs and billboards
// ---------------------------------------------------------------------------

function mapQuadUV(geometry: THREE.BufferGeometry, u0: number, v0: number, u1: number, v1: number): void {
  const uv = geometry.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
}

/** Textured quad in the XY plane at z, facing +Z (toward the player). */
function signQuad(
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  vStart: number,
  vEnd: number,
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height);
  mapQuadUV(geometry, 0, vStart, 1, vEnd);
  geometry.translate(x, y, z);
  return geometry;
}

function buildSignGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  switch (variant % 5) {
    case 0:
      addOverheadSign([], parts, true, variant, -44);
      break;
    case 1:
      addOverpass([], parts, true, -50);
      break;
    case 2:
      addOverheadSign([], parts, true, variant, -50);
      break;
    case 4:
      addOverpass([], parts, true, -50);
      addOverheadSign([], parts, true, 0, -86);
      break;
    default:
      break;
  }
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }
  return mergeParts(parts);
}

function buildBillboardGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  switch (variant % 5) {
    case 0:
      addBillboard([], parts, 0, -70, true);
      break;
    case 3:
      addBillboard([], parts, 1, -58, true);
      break;
    default:
      break;
  }
  if (parts.length === 0) {
    return new THREE.BufferGeometry();
  }
  return mergeParts(parts);
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  /** Facade atlas tile: 0 glass blue, 1 glass teal, 2 concrete, 3 brick, 4 white, 5 steel. */
  tile: number;
  setbackFrac?: number;
  setbackTile?: number;
  mast?: boolean;
}

// Facade atlas: 4 columns x 4 rows of 256 px tiles (tile 6 roof, tile 7 plain concrete,
// tile 8 dark glass, 9 industrial, 10 storefront, 11 awning, 12 gravel roof, 13 metal).
const ATLAS_COLS = 4;
const ATLAS_ROWS = 4;

function tileRect(tile: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  const u0 = col / ATLAS_COLS;
  const u1 = (col + 1) / ATLAS_COLS;
  const v1 = 1 - row / ATLAS_ROWS;
  const v0 = 1 - (row + 1) / ATLAS_ROWS;
  return { u0, v0, u1, v1 };
}

type Point3 = readonly [number, number, number];

function addTexturedQuad(
  parts: THREE.BufferGeometry[],
  a: Point3,
  b: Point3,
  c: Point3,
  d: Point3,
  normal: Point3,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  colour: readonly [number, number, number] = [1, 1, 1],
): void {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const cx = e1[1] * e2[2] - e1[2] * e2[1];
  const cy = e1[2] * e2[0] - e1[0] * e2[2];
  const cz = e1[0] * e2[1] - e1[1] * e2[0];
  const flip = cx * normal[0] + cy * normal[1] + cz * normal[2] < 0;
  const order: Point3[] = flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d];
  const uvs: Array<[number, number]> = flip
    ? [
        [u0, v0],
        [u0, v1],
        [u1, v1],
        [u0, v0],
        [u1, v1],
        [u1, v0],
      ]
    : [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v0],
        [u1, v1],
        [u0, v1],
      ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvArray: number[] = [];
  const colourArray: number[] = [];
  for (let i = 0; i < 6; i++) {
    positions.push(order[i][0], order[i][1], order[i][2]);
    normals.push(normal[0], normal[1], normal[2]);
    uvArray.push(uvs[i][0], uvs[i][1]);
    colourArray.push(colour[0], colour[1], colour[2]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArray, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colourArray, 3));
  parts.push(geometry);
}

/** Small textured box for roof plant, parapets and masts. */
function addUVBox(
  parts: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  tile: number,
): void {
  const { u0, v0, u1, v1 } = tileRect(tile);
  const x0 = x - w / 2;
  const x1 = x + w / 2;
  const y0 = y - h / 2;
  const y1 = y + h / 2;
  const z0 = z - d / 2;
  const z1 = z + d / 2;
  addTexturedQuad(parts, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], u0, v0, u1, v1);
  addTexturedQuad(parts, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], u0, v0, u1, v1);
  addTexturedQuad(parts, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], u0, v0, u1, v1);
  addTexturedQuad(parts, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], u0, v0, u1, v1);
  addTexturedQuad(parts, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], u0, v0, u1, v1);
}

interface Block {
  w: number;
  d: number;
  cx: number;
  cz: number;
  y0: number;
  h: number;
  tile: number;
  roof: boolean;
  parapet: boolean;
  groundTile?: number;
  tint?: [number, number, number];
}

function addBlock(parts: THREE.BufferGeometry[], block: Block): void {
  const { w, d, cx, cz, y0, h, tile, groundTile, tint } = block;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const f = tileRect(tile);
  if (groundTile !== undefined && h > 14) {
    // Ground-floor shop band: one tile row (two floors of the atlas) about 6.4 m tall.
    const baseH = 6.4;
    addBlock(parts, { w, d, cx, cz, y0, h: baseH, tile: groundTile, roof: false, parapet: false, tint });
    addBlock(parts, {
      w,
      d,
      cx,
      cz,
      y0: y0 + baseH,
      h: h - baseH,
      tile,
      roof: block.roof,
      parapet: block.parapet,
      tint,
    });
    return;
  }
  const y1 = y0 + h;
  // Even bay and floor counts so each quad maps a full 2x2-window atlas tile.
  const bays = Math.max(2, 2 * Math.round(w / 6.6));
  const floors = Math.max(2, 2 * Math.round(h / 6.4));
  const nx = bays / 2;
  const ny = floors / 2;
  const shade = tint ?? [1, 1, 1];
  for (let ix = 0; ix < nx; ix++) {
    const xa = x0 + (ix / nx) * w;
    const xb = x0 + ((ix + 1) / nx) * w;
    const za = z0 + (ix / nx) * d;
    const zb = z0 + ((ix + 1) / nx) * d;
    for (let iy = 0; iy < ny; iy++) {
      const ya = y0 + (iy / ny) * h;
      const yb = y0 + ((iy + 1) / ny) * h;
      addTexturedQuad(parts, [xa, ya, z1], [xb, ya, z1], [xb, yb, z1], [xa, yb, z1], [0, 0, 1], f.u0, f.v0, f.u1, f.v1, shade);
      addTexturedQuad(parts, [xb, ya, z0], [xa, ya, z0], [xa, yb, z0], [xb, yb, z0], [0, 0, -1], f.u0, f.v0, f.u1, f.v1, shade);
      addTexturedQuad(parts, [x0, ya, za], [x0, ya, zb], [x0, yb, zb], [x0, yb, za], [-1, 0, 0], f.u0, f.v0, f.u1, f.v1, shade);
      addTexturedQuad(parts, [x1, ya, zb], [x1, ya, za], [x1, yb, za], [x1, yb, zb], [1, 0, 0], f.u0, f.v0, f.u1, f.v1, shade);
    }
  }
  if (block.roof) {
    const r = tileRect(6);
    addTexturedQuad(parts, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], r.u0, r.v0, r.u1, r.v1, shade);
  }
  if (block.parapet) {
    const ph = 0.75;
    const pt = 0.32;
    addUVBox(parts, w + pt, ph, pt, cx, y1 + ph / 2, z1, 7);
    addUVBox(parts, w + pt, ph, pt, cx, y1 + ph / 2, z0, 7);
    addUVBox(parts, pt, ph, d + pt, x0, y1 + ph / 2, cz, 7);
    addUVBox(parts, pt, ph, d + pt, x1, y1 + ph / 2, cz, 7);
  }
}

function addBuilding(parts: THREE.BufferGeometry[], spec: BuildingSpec): void {
  const seed = Math.abs(Math.round(spec.x + spec.z));
  const palette: Record<number, [number, number, number]> = {
    0: [0.92, 0.96, 1.0],
    1: [0.9, 0.97, 0.96],
    2: [1.0, 0.97, 0.92],
    3: [1.0, 0.94, 0.88],
    4: [0.97, 0.97, 0.95],
    5: [0.88, 0.9, 0.94],
  };
  const baseTint = palette[spec.tile] ?? [1, 1, 1];
  const vary = 0.9 + hash01(seed, 37) * 0.14;
  const tint: [number, number, number] = [baseTint[0] * vary, baseTint[1] * vary, baseTint[2] * vary];
  // Taller towers get a street-level shop band; glass towers get a dark lobby glass band.
  const groundTile = spec.h >= 28 ? (spec.tile === 3 ? 11 : spec.tile === 2 || spec.tile === 4 ? 10 : 8) : spec.h > 12 ? 8 : undefined;
  addBlock(parts, {
    w: spec.w,
    d: spec.d,
    cx: spec.x,
    cz: spec.z,
    y0: 0,
    h: spec.h,
    tile: spec.tile,
    roof: true,
    parapet: true,
    groundTile,
    tint,
  });
  let top = spec.h;
  let topW = spec.w;
  let topD = spec.d;
  if (spec.setbackFrac) {
    const w2 = spec.w * spec.setbackFrac;
    const d2 = spec.d * spec.setbackFrac;
    const h2 = Math.max(10, Math.min(20, spec.h * 0.34));
    addBlock(parts, {
      w: w2,
      d: d2,
      cx: spec.x,
      cz: spec.z,
      y0: spec.h,
      h: h2,
      tile: spec.setbackTile ?? spec.tile,
      roof: true,
      parapet: true,
      tint,
    });
    top = spec.h + h2;
    topW = w2;
    topD = d2;
  }
  // Roof plant: air handling boxes, lift overrun and an antenna mast.
  addUVBox(parts, 2.4, 1.2, 1.8, spec.x - topW * 0.2, top + 0.6, spec.z - topD * 0.15, 7);
  addUVBox(parts, 1.6, 0.9, 1.4, spec.x + topW * 0.12, top + 0.45, spec.z + topD * 0.16, 7);
  if (hash01(seed, 41) > 0.4) {
    addUVBox(parts, 2.0, 1.7, 2.0, spec.x - topW * 0.05, top + 0.85, spec.z + topD * 0.05, 7);
  }
  if (spec.mast) {
    const mastH = 6 + hash01(seed, 43) * 5;
    addUVBox(parts, 0.16, mastH, 0.16, spec.x, top + mastH / 2, spec.z - topD * 0.2, 7);
    addUVBox(parts, 1.4, 0.1, 0.1, spec.x, top + mastH * 0.78, spec.z - topD * 0.2, 7);
    addUVBox(parts, 0.9, 0.1, 0.1, spec.x, top + mastH * 0.58, spec.z - topD * 0.2, 7);
  }
}

const SKYLINE: ReadonlyArray<readonly BuildingSpec[]> = [
  [
    { x: -72, z: -205, w: 16, h: 44, d: 16, tile: 2, setbackFrac: 0.62, setbackTile: 0, mast: true },
    { x: -50, z: -238, w: 13, h: 64, d: 14, tile: 0, mast: true },
    { x: -96, z: -226, w: 18, h: 36, d: 18, tile: 3 },
    { x: 62, z: -214, w: 15, h: 50, d: 15, tile: 1, setbackFrac: 0.7, setbackTile: 5 },
    { x: 88, z: -244, w: 18, h: 60, d: 16, tile: 4, mast: true },
    { x: 30, z: -104, w: 16, h: 13, d: 12, tile: 4 },
    { x: -31, z: -150, w: 18, h: 17, d: 14, tile: 3 },
  ],
  [
    { x: -78, z: -222, w: 14, h: 56, d: 14, tile: 1, setbackFrac: 0.65, setbackTile: 4 },
    { x: -58, z: -196, w: 12, h: 38, d: 12, tile: 4 },
    { x: -100, z: -240, w: 18, h: 46, d: 16, tile: 2, mast: true },
    { x: 56, z: -228, w: 16, h: 66, d: 16, tile: 0, mast: true },
    { x: 82, z: -198, w: 14, h: 40, d: 14, tile: 3, setbackFrac: 0.6, setbackTile: 5 },
    { x: 104, z: -236, w: 18, h: 52, d: 18, tile: 5 },
    { x: 29, z: -132, w: 15, h: 15, d: 13, tile: 2 },
    { x: -32, z: -92, w: 16, h: 11, d: 12, tile: 4 },
  ],
  [
    { x: -70, z: -208, w: 18, h: 48, d: 16, tile: 3, setbackFrac: 0.66, setbackTile: 2 },
    { x: -96, z: -230, w: 16, h: 62, d: 16, tile: 0, mast: true },
    { x: -47, z: -242, w: 12, h: 50, d: 12, tile: 5 },
    { x: 70, z: -204, w: 16, h: 44, d: 16, tile: 2, setbackFrac: 0.62, setbackTile: 1, mast: true },
    { x: 94, z: -238, w: 14, h: 58, d: 14, tile: 4, mast: true },
    { x: 34, z: -140, w: 17, h: 14, d: 13, tile: 5 },
    { x: -138, z: -252, w: 20, h: 40, d: 18, tile: 1 },
  ],
  [
    { x: -86, z: -214, w: 15, h: 52, d: 15, tile: 4, setbackFrac: 0.64, setbackTile: 0, mast: true },
    { x: -62, z: -246, w: 16, h: 42, d: 16, tile: 2 },
    { x: -106, z: -188, w: 14, h: 30, d: 14, tile: 3 },
    { x: 60, z: -206, w: 17, h: 58, d: 16, tile: 1, setbackFrac: 0.66, setbackTile: 5, mast: true },
    { x: 86, z: -232, w: 15, h: 46, d: 15, tile: 0 },
    { x: 30, z: -96, w: 18, h: 12, d: 13, tile: 3 },
    { x: -33, z: -142, w: 16, h: 16, d: 14, tile: 4 },
  ],
  [
    { x: -76, z: -232, w: 17, h: 62, d: 16, tile: 0, setbackFrac: 0.68, setbackTile: 4, mast: true },
    { x: -54, z: -200, w: 13, h: 36, d: 13, tile: 2 },
    { x: -100, z: -206, w: 16, h: 48, d: 16, tile: 5, mast: true },
    { x: 64, z: -230, w: 16, h: 54, d: 16, tile: 3, setbackFrac: 0.62, setbackTile: 2 },
    { x: 90, z: -204, w: 16, h: 44, d: 16, tile: 4 },
    { x: 32, z: -128, w: 16, h: 14, d: 12, tile: 1 },
    { x: -30, z: -164, w: 17, h: 15, d: 13, tile: 5 },
  ],
];

function buildBuildingsGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const buildings = SKYLINE[variant % SKYLINE.length];
  for (const building of buildings) addBuilding(parts, building);
  return mergeParts(parts);
}

/**
 * Far scenery for one segment: the smooth ridged mountain range. Tree lines live in the
 * foliage variants so every tree uses the same detailed leaf cards.
 */
export function createFarVariant(variant: number): THREE.BufferGeometry {
  return createMountainRangeGeometry(variant);
}

export interface HighwayKit {
  roadGeometry: THREE.BufferGeometry;
  paintGeometry: THREE.BufferGeometry;
  structuresGeometry: THREE.BufferGeometry;
  emissiveGeometry: THREE.BufferGeometry;
  lightPoolGeometry: THREE.BufferGeometry;
  propVariants: THREE.BufferGeometry[];
  sparseVariants: THREE.BufferGeometry[];
  foliageVariants: THREE.BufferGeometry[];
  sparseFoliageVariants: THREE.BufferGeometry[];
  farVariants: THREE.BufferGeometry[];
  signVariants: THREE.BufferGeometry[];
  billboardVariants: THREE.BufferGeometry[];
  buildingsVariants: THREE.BufferGeometry[];
  groundGeometry: THREE.BufferGeometry;
  roadMaterial: THREE.MeshStandardMaterial;
  paintMaterial: THREE.MeshStandardMaterial;
  structureMaterial: THREE.MeshStandardMaterial;
  emissiveMaterial: THREE.MeshBasicMaterial;
  lightPoolMaterial: THREE.MeshBasicMaterial;
  farMaterial: THREE.MeshStandardMaterial;
  foliageMaterial: THREE.MeshLambertMaterial;
  groundMaterial: THREE.MeshStandardMaterial;
  signMaterial: THREE.MeshStandardMaterial;
  billboardMaterial: THREE.MeshStandardMaterial;
  buildingMaterial: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
}

export function createHighwayKit(): HighwayKit {
  const road = BALANCE.road;
  const roadWidth = road.asphaltWidth + road.shoulderWidth * 2;
  const length = road.segmentLength;

  const roadGeometry = new THREE.BoxGeometry(roadWidth, 0.25, length);
  roadGeometry.translate(0, -0.125, -length / 2);

  const groundGeometry = new THREE.PlaneGeometry(700, 900, 1, 1);
  groundGeometry.rotateX(-Math.PI / 2);
  groundGeometry.translate(0, -0.04, -220);

  const propVariants: THREE.BufferGeometry[] = [];
  const sparseVariants: THREE.BufferGeometry[] = [];
  const foliageVariants: THREE.BufferGeometry[] = [];
  const sparseFoliageVariants: THREE.BufferGeometry[] = [];
  const farVariants: THREE.BufferGeometry[] = [];
  const signVariants: THREE.BufferGeometry[] = [];
  const billboardVariants: THREE.BufferGeometry[] = [];
  const buildingsVariants: THREE.BufferGeometry[] = [];
  for (let v = 0; v < SCENERY_VARIANTS; v++) {
    const denseFoliage: THREE.BufferGeometry[] = [];
    const sparseFoliage: THREE.BufferGeometry[] = [];
    propVariants.push(createPropVariant(v, false, denseFoliage));
    sparseVariants.push(createPropVariant(v, true, sparseFoliage));
    foliageVariants.push(mergeParts(denseFoliage));
    sparseFoliageVariants.push(mergeParts(sparseFoliage));
    farVariants.push(createFarVariant(v));
    signVariants.push(buildSignGeometry(v));
    billboardVariants.push(buildBillboardGeometry(v));
    buildingsVariants.push(buildBuildingsGeometry(v));
  }

  const asphalt = createAsphaltMap();
  const asphaltRoughness = createAsphaltRoughnessMap();
  const asphaltNormal = createAsphaltNormalMap();
  const ground = createGroundMap();
  const lightPool = createLightPoolTexture();
  const facade = createFacadeTextures();
  const signTexture = createSignTexture();
  const billboardTexture = createBillboardTexture();
  const foliageAtlas = createFoliageAtlas();
  if (asphalt) asphalt.repeat.set(1, 2);
  if (asphaltRoughness) asphaltRoughness.repeat.set(1, 2);
  if (asphaltNormal) asphaltNormal.repeat.set(1, 2);
  if (ground) ground.repeat.set(52, 66);
  const textureSources: Array<THREE.Texture | null> = [
    asphalt,
    asphaltRoughness,
    asphaltNormal,
    ground,
    lightPool,
    facade?.map ?? null,
    facade?.emissive ?? null,
    signTexture,
    billboardTexture,
    foliageAtlas,
  ];
  const textures: THREE.Texture[] = textureSources.filter((t): t is THREE.Texture => t !== null);

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: asphalt ? '#ffffff' : VISUAL.asphalt,
    roughness: 1,
    metalness: 0,
  });
  if (asphalt) roadMaterial.map = asphalt;
  if (asphaltRoughness) roadMaterial.roughnessMap = asphaltRoughness;
  if (asphaltNormal) {
    roadMaterial.normalMap = asphaltNormal;
    roadMaterial.normalScale.set(0.55, 0.55);
  }
  const paintMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.lanePaint,
    roughness: 0.62,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const structureMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.16,
  });
  const emissiveMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const lightPoolMaterial = new THREE.MeshBasicMaterial({
    color: lightPool ? '#ffffff' : VISUAL.streetlight,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  if (lightPool) lightPoolMaterial.map = lightPool;
  const farMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  const foliageMaterial = new THREE.MeshLambertMaterial({
    color: foliageAtlas ? '#ffffff' : '#3f5336',
    vertexColors: true,
    map: foliageAtlas ?? null,
    alphaTest: foliageAtlas ? 0.42 : 0,
    side: THREE.DoubleSide,
  });
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: ground ? '#ffffff' : VISUAL.dryGrass,
    roughness: 1,
    metalness: 0,
  });
  if (ground) groundMaterial.map = ground;

  const signMaterial = new THREE.MeshStandardMaterial({
    color: signTexture ? '#ffffff' : '#1E6B4E',
    roughness: 0.68,
    metalness: 0,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  if (signTexture) {
    signMaterial.map = signTexture;
    signMaterial.emissiveMap = signTexture;
  }
  const billboardMaterial = new THREE.MeshStandardMaterial({
    color: billboardTexture ? '#ffffff' : '#C75B35',
    roughness: 0.72,
    metalness: 0,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  if (billboardTexture) {
    billboardMaterial.map = billboardTexture;
    billboardMaterial.emissiveMap = billboardTexture;
  }
  const buildingMaterial = new THREE.MeshStandardMaterial({
    color: facade ? '#ffffff' : '#6A7790',
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
    emissive: '#ffffff',
    emissiveIntensity: 0,
  });
  if (facade) {
    buildingMaterial.map = facade.map;
    buildingMaterial.emissiveMap = facade.emissive;
  }

  return {
    roadGeometry,
    paintGeometry: createPaintGeometry(),
    structuresGeometry: createStructuresGeometry(),
    emissiveGeometry: createEmissiveGeometry(),
    lightPoolGeometry: createLightPoolGeometry(),
    propVariants,
    sparseVariants,
    foliageVariants,
    sparseFoliageVariants,
    farVariants,
    signVariants,
    billboardVariants,
    buildingsVariants,
    groundGeometry,
    roadMaterial,
    paintMaterial,
    structureMaterial,
    emissiveMaterial,
    lightPoolMaterial,
    farMaterial,
    foliageMaterial,
    groundMaterial,
    signMaterial,
    billboardMaterial,
    buildingMaterial,
    textures,
  };
}

export function disposeHighwayKit(kit: HighwayKit): void {
  kit.roadGeometry.dispose();
  kit.paintGeometry.dispose();
  kit.structuresGeometry.dispose();
  kit.emissiveGeometry.dispose();
  kit.lightPoolGeometry.dispose();
  for (const g of kit.propVariants) g.dispose();
  for (const g of kit.sparseVariants) g.dispose();
  for (const g of kit.foliageVariants) g.dispose();
  for (const g of kit.sparseFoliageVariants) g.dispose();
  for (const g of kit.farVariants) g.dispose();
  for (const g of kit.signVariants) g.dispose();
  for (const g of kit.billboardVariants) g.dispose();
  for (const g of kit.buildingsVariants) g.dispose();
  kit.groundGeometry.dispose();
  kit.roadMaterial.dispose();
  kit.paintMaterial.dispose();
  kit.structureMaterial.dispose();
  kit.emissiveMaterial.dispose();
  kit.lightPoolMaterial.dispose();
  kit.farMaterial.dispose();
  kit.foliageMaterial.dispose();
  kit.groundMaterial.dispose();
  kit.signMaterial.dispose();
  kit.billboardMaterial.dispose();
  kit.buildingMaterial.dispose();
  for (const texture of kit.textures) texture.dispose();
  kit.textures.length = 0;
}
