import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import {
  createAsphaltRoughness,
  createAsphaltTexture,
  createGroundTexture,
  createLightPoolTexture,
} from '../vehicles/vehicleTextures';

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
const SIGN_GREEN = '#1E6B4E';
const SIGN_BLUE = '#1F4E8C';
const SIGN_WHITE = '#F2F4F7';
const SIGN_FRAME = '#6E747D';
const POST = '#7C8087';
const CONCRETE_DARK = '#6F7277';
const ROCK = '#7D7A74';
const BUILDING_SHADE = '#5A6782';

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

function cone(
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  segments = 7,
): THREE.BufferGeometry {
  const geometry = new THREE.ConeGeometry(radius, height, segments);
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

function blob(
  radius: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  detail = 0,
): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  geometry.translate(x, y, z);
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
      parts.push(box(0.16, 0.014, DASH_LENGTH, x, 0.007, z, VISUAL.lanePaint));
    }
  }
  const edgeX = road.asphaltWidth / 2 - 0.35;
  for (const x of [-edgeX, edgeX]) {
    parts.push(box(0.18, 0.014, length, x, 0.007, -length / 2, VISUAL.lanePaint));
  }
  return mergeParts(parts);
}

/** Barriers, W-beam guardrails, posts and expansion joints. Constant along the 100 m. */
export function createStructuresGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];

  // Left concrete median barrier with a metal top rail and expansion joints.
  const barrierX = -(half + 0.35);
  parts.push(box(0.7, 0.95, length, barrierX, 0.475, -length / 2, VISUAL.concreteBarrier));
  parts.push(box(0.86, 0.08, length, barrierX, 1.0, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.74, 0.2, length, barrierX, 0.1, -length / 2, CONCRETE_DARK));
  for (let i = 0; i < length / 10; i++) {
    parts.push(box(0.72, 0.9, 0.06, barrierX, 0.48, -(i * 10 + 5), CONCRETE_DARK));
  }

  // Right W-beam guardrail: two rails with a shadow gap, backed by posts every 4 m.
  const railX = half + 0.3;
  parts.push(box(0.09, 0.16, length, railX, 0.78, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.09, 0.16, length, railX, 0.56, -length / 2, VISUAL.guardrailMetal));
  parts.push(box(0.05, 0.09, length, railX + 0.04, 0.67, -length / 2, POST));
  const postCount = length / 4;
  for (let i = 0; i < postCount; i++) {
    const z = -(i * 4 + 2);
    parts.push(box(0.13, 0.92, 0.13, railX + 0.09, 0.46, z, POST));
    // Diagonal brace block.
    parts.push(box(0.14, 0.1, 0.2, railX + 0.08, 0.5, z, CONCRETE_DARK));
  }
  // Right shoulder concrete kerb.
  parts.push(box(0.3, 0.16, length, half + 0.15, 0.08, -length / 2, VISUAL.concreteBarrier));
  return mergeParts(parts);
}

/** Emissive details shared by all segments: lamp heads and reflector posts. */
export function createEmissiveGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < length / 50; i++) {
    const z = -(i * 50 + 25);
    parts.push(box(0.95, 0.1, 0.34, 4.6, 8.0, z, VISUAL.streetlight));
  }
  const barrierX = -(half + 0.35);
  const railX = half + 0.3;
  for (let i = 0; i < length / 12.5; i++) {
    const z = -(i * 12.5 + 6.25);
    parts.push(box(0.16, 0.1, 0.14, barrierX, 1.09, z, '#FFB347'));
    parts.push(box(0.12, 0.12, 0.1, railX - 0.02, 0.92, z, VISUAL.lanePaint));
  }
  return mergeParts(parts);
}

/** Additive light pools on the road under each street lamp (visible at night). */
export function createLightPoolGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of LAMP_POSITIONS) {
    const plane = new THREE.PlaneGeometry(13, 22);
    plane.rotateX(-Math.PI / 2);
    plane.translate(x - 0.7, 0.035, z);
    parts.push(plane);
  }
  return mergeParts(parts);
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
  ],
  [
    { x: 13, z: -14, scale: 0.95, kind: 'broad' },
    { x: 19, z: -30, scale: 1.2, kind: 'pine' },
    { x: 11.5, z: -66, scale: 1.05, kind: 'pine' },
    { x: 17.5, z: -88, scale: 1.25, kind: 'broad' },
    { x: -12.5, z: -22, scale: 1.0, kind: 'broad' },
    { x: -17, z: -78, scale: 1.15, kind: 'pine' },
  ],
  [
    { x: 14.5, z: -12, scale: 1.1, kind: 'pine' },
    { x: 11.8, z: -38, scale: 0.9, kind: 'broad' },
    { x: 18.5, z: -58, scale: 1.3, kind: 'pine' },
    { x: 12.5, z: -84, scale: 1.0, kind: 'broad' },
    { x: -11, z: -48, scale: 1.05, kind: 'pine' },
    { x: -16.5, z: -14, scale: 1.2, kind: 'broad' },
  ],
  [
    { x: 12, z: -24, scale: 1.2, kind: 'broad' },
    { x: 17, z: -50, scale: 1.0, kind: 'pine' },
    { x: 13, z: -80, scale: 1.15, kind: 'pine' },
    { x: 21, z: -18, scale: 1.1, kind: 'broad' },
    { x: -13, z: -36, scale: 0.95, kind: 'pine' },
    { x: -18, z: -88, scale: 1.25, kind: 'broad' },
  ],
  [
    { x: 15, z: -16, scale: 1.0, kind: 'pine' },
    { x: 12, z: -42, scale: 1.25, kind: 'broad' },
    { x: 19, z: -70, scale: 1.05, kind: 'pine' },
    { x: 13.5, z: -92, scale: 1.1, kind: 'broad' },
    { x: -12, z: -58, scale: 1.15, kind: 'pine' },
    { x: -16, z: -24, scale: 1.0, kind: 'broad' },
  ],
];

const FOLIAGE = ['#3F5535', '#4A5D3A', '#55683F', '#3A4E3A'] as const;

function addTree(parts: THREE.BufferGeometry[], spec: TreeSpec, index: number): void {
  const s = spec.scale;
  const foliage = FOLIAGE[index % FOLIAGE.length];
  if (spec.kind === 'pine') {
    parts.push(cylinder(0.16 * s, 1.5 * s, spec.x, 0.75 * s, spec.z, TRUNK, 6));
    parts.push(cone(1.65 * s, 3.0 * s, spec.x, 2.85 * s, spec.z, foliage, 7));
    parts.push(cone(1.25 * s, 2.6 * s, spec.x, 4.15 * s, spec.z, foliage, 7));
    parts.push(cone(0.82 * s, 2.1 * s, spec.x, 5.35 * s, spec.z, foliage, 7));
  } else {
    parts.push(cylinder(0.2 * s, 2.0 * s, spec.x, 1.0 * s, spec.z, TRUNK, 6, 0.13 * s));
    parts.push(blob(1.75 * s, spec.x, 3.0 * s, spec.z, foliage));
    parts.push(blob(1.25 * s, spec.x + 1.1 * s, 2.55 * s, spec.z + 0.3 * s, foliage));
    parts.push(blob(1.2 * s, spec.x - 1.0 * s, 2.7 * s, spec.z - 0.4 * s, foliage));
    parts.push(blob(1.0 * s, spec.x + 0.2 * s, 3.95 * s, spec.z, FOLIAGE[(index + 1) % FOLIAGE.length]));
  }
}

function addBush(parts: THREE.BufferGeometry[], x: number, z: number, scale: number): void {
  parts.push(blob(0.8 * scale, x, 0.5 * scale, z, '#4C5C3A'));
  parts.push(blob(0.55 * scale, x + 0.7 * scale, 0.35 * scale, z - 0.4 * scale, '#56683F'));
}

function addRock(parts: THREE.BufferGeometry[], x: number, z: number, scale: number): void {
  const rock = blob(0.6 * scale, x, 0.32 * scale, z, ROCK);
  parts.push(rock);
  parts.push(blob(0.38 * scale, x + 0.55 * scale, 0.22 * scale, z + 0.3 * scale, '#6A6762'));
}

function addLampPost(parts: THREE.BufferGeometry[], z: number): void {
  const x = 8.5;
  parts.push(box(0.36, 0.5, 0.36, x, 0.25, z, POLE));
  parts.push(cylinder(0.11, 8.2, x, 4.1, z, POLE, 8, 0.085));
  // Curved arm reaching over the right lane.
  parts.push(box(4.4, 0.14, 0.16, x - 2.05, 8.2, z, POLE));
  parts.push(box(0.5, 0.2, 0.5, 4.6, 8.08, z, '#3A3D42'));
}

function addOverheadSign(parts: THREE.BufferGeometry[], variant: number): void {
  const z = variant % 2 === 0 ? -50 : -38;
  parts.push(cylinder(0.16, 7.4, -8.4, 3.7, z, SIGN_FRAME, 8));
  parts.push(cylinder(0.16, 7.4, 8.4, 3.7, z, SIGN_FRAME, 8));
  parts.push(box(17.2, 0.3, 0.3, 0, 7.3, z, SIGN_FRAME));
  parts.push(box(17.2, 0.2, 0.2, 0, 6.1, z, SIGN_FRAME));
  const boardColor = variant === 3 ? SIGN_BLUE : SIGN_GREEN;
  // Two boards across the carriageway.
  for (const boardX of [-2.6, 3.0]) {
    const boardY = 6.85;
    const front = z + 0.24;
    const w = 5.0;
    parts.push(box(w, 1.75, 0.14, boardX, boardY, z + 0.16, boardColor));
    parts.push(box(w - 0.22, 0.07, 0.02, boardX, boardY + 0.78, front, SIGN_WHITE));
    parts.push(box(w - 0.22, 0.07, 0.02, boardX, boardY - 0.78, front, SIGN_WHITE));
    parts.push(box(0.07, 1.58, 0.02, boardX - w / 2 + 0.14, boardY, front, SIGN_WHITE));
    parts.push(box(0.07, 1.58, 0.02, boardX + w / 2 - 0.14, boardY, front, SIGN_WHITE));
    parts.push(box(2.9, 0.17, 0.02, boardX - 0.5, boardY + 0.4, front, SIGN_WHITE));
    parts.push(box(2.0, 0.17, 0.02, boardX - 0.95, boardY, front, SIGN_WHITE));
    parts.push(box(1.3, 0.17, 0.02, boardX - 1.3, boardY - 0.4, front, SIGN_WHITE));
    // Small arrow chevron.
    parts.push(box(0.5, 0.12, 0.02, boardX + 1.5, boardY + 0.25, front, SIGN_WHITE));
    parts.push(box(0.5, 0.12, 0.02, boardX + 1.6, boardY - 0.1, front, SIGN_WHITE));
  }
}

/** Overpass bridge crossing above the highway with piers and a side barrier. */
function addOverpass(parts: THREE.BufferGeometry[], z: number): void {
  const deckY = 7.6;
  parts.push(box(46, 0.9, 5.4, 0, deckY, z, VISUAL.concreteBarrier));
  parts.push(box(46, 0.35, 0.3, 0, deckY + 1.05, z - 2.55, '#A3A6AB'));
  parts.push(box(46, 0.35, 0.3, 0, deckY + 1.05, z + 2.55, '#A3A6AB'));
  parts.push(box(46, 0.5, 0.5, 0, deckY - 0.55, z - 2.4, CONCRETE_DARK));
  parts.push(box(46, 0.5, 0.5, 0, deckY - 0.55, z + 2.4, CONCRETE_DARK));
  // Piers outside the carriageway.
  for (const x of [-10.5, 10.5]) {
    parts.push(box(1.4, deckY - 0.45, 1.6, x, (deckY - 0.45) / 2, z, VISUAL.concreteBarrier));
    parts.push(box(2.1, 0.5, 2.3, x, 0.25, z, CONCRETE_DARK));
    parts.push(box(2.4, 0.5, 2.4, x, deckY - 0.75, z, CONCRETE_DARK));
  }
  // Green direction sign mounted on the bridge face toward the player.
  parts.push(box(5.4, 1.3, 0.12, 0, deckY + 1.75, z - 2.3, SIGN_GREEN));
  parts.push(box(4.6, 0.14, 0.03, -0.2, deckY + 2.05, z - 2.38, SIGN_WHITE));
  parts.push(box(3.2, 0.14, 0.03, -0.9, deckY + 1.65, z - 2.38, SIGN_WHITE));
  parts.push(box(1.8, 0.14, 0.03, -1.6, deckY + 1.3, z - 2.38, SIGN_WHITE));
}

function addUtilityPole(parts: THREE.BufferGeometry[], z: number): void {
  const x = 10.2;
  parts.push(cylinder(0.11, 8.2, x, 4.1, z, '#6B5A4A', 6, 0.08));
  parts.push(box(2.4, 0.12, 0.12, x, 7.5, z, '#6B5A4A'));
  parts.push(box(1.8, 0.1, 0.1, x, 7.0, z, '#6B5A4A'));
  // A simple transformer drum.
  parts.push(cylinder(0.28, 0.6, x + 0.35, 6.55, z, '#5B5D62', 8));
}

function addBillboard(parts: THREE.BufferGeometry[], z: number): void {
  const x = 17.5;
  parts.push(cylinder(0.22, 7.6, x - 1.8, 3.8, z, SIGN_FRAME, 8));
  parts.push(cylinder(0.22, 7.6, x + 1.8, 3.8, z, SIGN_FRAME, 8));
  parts.push(box(9.6, 4.2, 0.3, x, 6.4, z, '#1B1E24'));
  parts.push(box(8.8, 3.4, 0.14, x, 6.4, z + 0.2, '#C75B35'));
  parts.push(box(6.2, 0.5, 0.06, x - 0.6, 7.3, z + 0.29, SIGN_WHITE));
  parts.push(box(4.4, 0.34, 0.06, x - 1.5, 6.5, z + 0.29, '#1B1E24'));
  parts.push(box(5.4, 0.34, 0.06, x - 1.0, 5.7, z + 0.29, '#1B1E24'));
}

/** Variant props for one segment: lamps, trees, bushes and landmarks per variant. */
export function createPropVariant(variant: number, sparse: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addLampPost(parts, -25);
  addLampPost(parts, -75);
  const trees = TREES[variant % TREES.length];
  const count = sparse ? Math.min(2, trees.length) : trees.length;
  for (let i = 0; i < count; i++) addTree(parts, trees[i], i + variant);
  if (sparse) return mergeParts(parts);

  // Landmarks and small scenery, one main landmark per variant.
  switch (variant) {
    case 0:
      addOverheadSign(parts, variant);
      addBush(parts, 10.5, -56, 1.1);
      addBush(parts, -10.5, -18, 0.9);
      addRock(parts, 13, -60, 1.0);
      break;
    case 1:
      addOverpass(parts, -50);
      addRock(parts, 12.5, -82, 1.2);
      addBush(parts, 10.8, -14, 1.0);
      break;
    case 2:
      addOverheadSign(parts, variant);
      addUtilityPole(parts, -18);
      addUtilityPole(parts, -68);
      addBush(parts, 10.5, -92, 1.2);
      break;
    case 3:
      addBillboard(parts, -58);
      addRock(parts, -11.5, -70, 1.1);
      addBush(parts, 11, -22, 0.9);
      break;
    default:
      addOverpass(parts, -50);
      addOverheadSign(parts, 0);
      addBush(parts, 10.6, -86, 1.0);
      addRock(parts, 14, -30, 0.9);
      break;
  }
  // A few extra bushes close to the guardrail on every dense variant.
  addBush(parts, 10.4, -40, 0.85);
  addBush(parts, -10.6, -84, 0.8);
  return mergeParts(parts);
}

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

const SKYLINE: ReadonlyArray<readonly BuildingSpec[]> = [
  [
    { x: -74, z: -150, w: 16, h: 42, d: 16 },
    { x: -52, z: -178, w: 12, h: 64, d: 14 },
    { x: -92, z: -170, w: 18, h: 36, d: 18 },
    { x: 64, z: -160, w: 14, h: 48, d: 14 },
    { x: 86, z: -186, w: 18, h: 58, d: 16 },
  ],
  [
    { x: -80, z: -166, w: 14, h: 54, d: 14 },
    { x: -60, z: -146, w: 12, h: 38, d: 12 },
    { x: 58, z: -174, w: 16, h: 66, d: 16 },
    { x: 82, z: -148, w: 14, h: 40, d: 14 },
    { x: 104, z: -178, w: 18, h: 50, d: 18 },
  ],
  [
    { x: -70, z: -156, w: 18, h: 46, d: 16 },
    { x: -96, z: -180, w: 16, h: 62, d: 16 },
    { x: -48, z: -190, w: 12, h: 52, d: 12 },
    { x: 70, z: -154, w: 16, h: 44, d: 16 },
    { x: 92, z: -182, w: 14, h: 60, d: 14 },
  ],
];

/** Distant mountains, tree lines and a city skyline. Hidden on Low when far trees are off. */
export function createFarVariant(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const hills: ReadonlyArray<readonly [number, number, number, number]> = [
    [-120, -120, 78, 34],
    [130, -140, 86, 40],
    [-185, -200, 92, 30],
    [20, -260, 120, 38],
    [-40, -300, 140, 46],
  ];
  const shift = variant * 10;
  for (let i = 0; i < hills.length; i++) {
    const [x, z, radius, height] = hills[i];
    const sign = i % 2 === 0 ? -1 : 1;
    parts.push(
      cone(radius, height, x + sign * shift, height / 2 - 0.3, z, VISUAL.distantHills, 9),
    );
  }
  // Far tree lines on both sides of the highway.
  for (let i = 0; i < 12; i++) {
    const z = -(i * 9 + 5);
    const rightX = 32 + ((i * 7 + variant * 5) % 18);
    const leftX = -(32 + ((i * 5 + variant * 3) % 20));
    const scale = 0.8 + ((i + variant) % 3) * 0.25;
    if ((i + variant) % 2 === 0) {
      parts.push(cone(2.3 * scale, 5.6 * scale, rightX, 2.7 * scale, z, VISUAL.treeFoliage, 6));
      parts.push(cone(2.1 * scale, 5.0 * scale, leftX, 2.4 * scale, z, VISUAL.treeFoliage, 6));
    } else {
      parts.push(blob(2.4 * scale, rightX, 3.4 * scale, z, '#46573A'));
      parts.push(blob(2.2 * scale, leftX, 3.1 * scale, z, '#3F4F35'));
    }
  }
  // City skyline blocks with lighter window strips.
  const buildings = SKYLINE[variant % SKYLINE.length];
  for (const b of buildings) {
    // Push the skyline farther back so it reads as a distant city, not roadside towers.
    const z = b.z - 55;
    const h = b.h * 0.8;
    parts.push(box(b.w, h, b.d, b.x, h / 2, z, BUILDING_SHADE));
    parts.push(box(b.w + 1, 0.8, b.d + 1, b.x, h + 0.4, z, '#6B7892'));
    for (let row = 0; row < Math.floor(h / 7); row++) {
      parts.push(
        box(b.w * 0.7, 0.9, 0.3, b.x, 5 + row * 7, z + b.d / 2 + 0.1, '#C9D3E6'),
      );
    }
  }
  return mergeParts(parts);
}

export interface HighwayKit {
  roadGeometry: THREE.BufferGeometry;
  paintGeometry: THREE.BufferGeometry;
  structuresGeometry: THREE.BufferGeometry;
  emissiveGeometry: THREE.BufferGeometry;
  lightPoolGeometry: THREE.BufferGeometry;
  propVariants: THREE.BufferGeometry[];
  sparseVariants: THREE.BufferGeometry[];
  farVariants: THREE.BufferGeometry[];
  groundGeometry: THREE.BufferGeometry;
  roadMaterial: THREE.Material;
  paintMaterial: THREE.Material;
  structureMaterial: THREE.Material;
  emissiveMaterial: THREE.MeshBasicMaterial;
  lightPoolMaterial: THREE.MeshBasicMaterial;
  farMaterial: THREE.Material;
  groundMaterial: THREE.Material;
  textures: Array<{ dispose(): void }>;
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
  const farVariants: THREE.BufferGeometry[] = [];
  for (let v = 0; v < SCENERY_VARIANTS; v++) {
    propVariants.push(createPropVariant(v, false));
    sparseVariants.push(createPropVariant(v, true));
    farVariants.push(createFarVariant(v));
  }

  const asphalt = createAsphaltTexture();
  const asphaltRoughness = createAsphaltRoughness();
  const ground = createGroundTexture();
  const lightPool = createLightPoolTexture();
  if (asphalt) asphalt.repeat.set(1, 4);
  if (asphaltRoughness) asphaltRoughness.repeat.set(1, 4);
  if (ground) ground.repeat.set(64, 80);
  const textures: Array<{ dispose(): void }> = [asphalt, asphaltRoughness, ground, lightPool].filter(
    (t): t is THREE.CanvasTexture => t !== null,
  );

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: asphalt ? '#ffffff' : VISUAL.asphalt,
    roughness: 0.93,
    metalness: 0,
  });
  if (asphalt) roadMaterial.map = asphalt;
  if (asphaltRoughness) {
    roadMaterial.roughnessMap = asphaltRoughness;
    roadMaterial.bumpMap = asphaltRoughness;
    roadMaterial.bumpScale = 0.6;
  }
  const paintMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.lanePaint,
    roughness: 0.6,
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
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: ground ? '#ffffff' : VISUAL.dryGrass,
    roughness: 1,
    metalness: 0,
  });
  if (ground) groundMaterial.map = ground;

  return {
    roadGeometry,
    paintGeometry: createPaintGeometry(),
    structuresGeometry: createStructuresGeometry(),
    emissiveGeometry: createEmissiveGeometry(),
    lightPoolGeometry: createLightPoolGeometry(),
    propVariants,
    sparseVariants,
    farVariants,
    groundGeometry,
    roadMaterial,
    paintMaterial,
    structureMaterial,
    emissiveMaterial,
    lightPoolMaterial,
    farMaterial,
    groundMaterial,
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
  for (const g of kit.farVariants) g.dispose();
  kit.groundGeometry.dispose();
  kit.roadMaterial.dispose();
  kit.paintMaterial.dispose();
  kit.structureMaterial.dispose();
  kit.emissiveMaterial.dispose();
  kit.lightPoolMaterial.dispose();
  kit.farMaterial.dispose();
  kit.groundMaterial.dispose();
  for (const texture of kit.textures) texture.dispose();
  kit.textures.length = 0;
}
