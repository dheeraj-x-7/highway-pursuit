import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';

/** Lane dash repeat distance. Must divide the 100 m segment length for seamless joins. */
export const DASH_PERIOD = 10;
export const DASH_LENGTH = 4.5;
export const SCENERY_VARIANTS = 3;

const POLE = '#5B5F66';
const TRUNK = '#5B4636';
const SIGN_GREEN = '#1E6B4E';
const SIGN_WHITE = '#F2F4F7';
const SIGN_FRAME = '#6E747D';
const POST = '#7C8087';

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
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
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

/** Barriers, guardrails and posts. Cross-sections are constant along the full 100 m. */
export function createStructuresGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];

  // Left concrete median barrier with a metal top rail.
  const barrierX = -(half + 0.35);
  parts.push(box(0.7, 0.95, length, barrierX, 0.475, -length / 2, VISUAL.concreteBarrier));
  parts.push(box(0.86, 0.08, length, barrierX, 1.0, -length / 2, VISUAL.guardrailMetal));

  // Right metal guardrail with posts every 5 m.
  const railX = half + 0.25;
  parts.push(box(0.08, 0.3, length, railX, 0.62, -length / 2, VISUAL.guardrailMetal));
  const postCount = length / 5;
  for (let i = 0; i < postCount; i++) {
    parts.push(box(0.12, 0.82, 0.12, railX + 0.06, 0.41, -(i * 5 + 2.5), POST));
  }
  return mergeParts(parts);
}

/** Small emissive details shared by all segments: lamp heads and reflector posts. */
export function createEmissiveGeometry(): THREE.BufferGeometry {
  const length = BALANCE.road.segmentLength;
  const half = roadHalfWidth();
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < length / 50; i++) {
    const z = -(i * 50 + 25);
    parts.push(box(0.9, 0.1, 0.32, 4.6, 8.0, z, VISUAL.streetlight));
  }
  const barrierX = -(half + 0.35);
  const railX = half + 0.25;
  for (let i = 0; i < length / 12.5; i++) {
    const z = -(i * 12.5 + 6.25);
    parts.push(box(0.16, 0.1, 0.14, barrierX, 1.09, z, '#FFB347'));
    parts.push(box(0.1, 0.1, 0.1, railX, 0.84, z, VISUAL.lanePaint));
  }
  return mergeParts(parts);
}

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
}

const TREES: ReadonlyArray<readonly TreeSpec[]> = [
  [
    { x: 11.5, z: -18, scale: 1.0 },
    { x: 16, z: -44, scale: 1.3 },
    { x: 12.5, z: -72, scale: 0.9 },
    { x: 20, z: -90, scale: 1.15 },
  ],
  [
    { x: 13, z: -14, scale: 0.95 },
    { x: 19, z: -30, scale: 1.2 },
    { x: 11.5, z: -66, scale: 1.05 },
    { x: 17.5, z: -88, scale: 1.25 },
  ],
  [
    { x: 14.5, z: -12, scale: 1.1 },
    { x: 11.8, z: -38, scale: 0.9 },
    { x: 18.5, z: -58, scale: 1.3 },
    { x: 12.5, z: -84, scale: 1.0 },
  ],
];

function addTree(parts: THREE.BufferGeometry[], spec: TreeSpec): void {
  const s = spec.scale;
  parts.push(cylinder(0.16 * s, 1.3 * s, spec.x, 0.65 * s, spec.z, TRUNK, 6));
  parts.push(cone(1.55 * s, 3.1 * s, spec.x, 2.9 * s, spec.z, VISUAL.treeFoliage, 6));
  parts.push(
    cone(1.15 * s, 2.5 * s, spec.x, 4.2 * s, spec.z, VISUAL.treeFoliage, 6),
  );
}

function addLampPost(parts: THREE.BufferGeometry[], z: number): void {
  const x = 8.5;
  parts.push(box(0.34, 0.5, 0.34, x, 0.25, z, POLE));
  parts.push(cylinder(0.11, 8.2, x, 4.1, z, POLE, 8));
  parts.push(box(4.4, 0.14, 0.16, x - 2.05, 8.2, z, POLE));
}

function addOverheadSign(parts: THREE.BufferGeometry[]): void {
  const z = -50;
  parts.push(cylinder(0.14, 7.0, -8.2, 3.5, z, SIGN_FRAME, 8));
  parts.push(cylinder(0.14, 7.0, 8.2, 3.5, z, SIGN_FRAME, 8));
  parts.push(box(16.8, 0.28, 0.28, 0, 7.0, z, SIGN_FRAME));
  const boardX = 0.4;
  const boardY = 7.6;
  const front = z + 0.27;
  parts.push(box(6.4, 1.8, 0.14, boardX, boardY, z + 0.2, SIGN_GREEN));
  // White border and text-like bars on the face that looks toward the player.
  parts.push(box(6.16, 0.06, 0.02, boardX, boardY + 0.82, front, SIGN_WHITE));
  parts.push(box(6.16, 0.06, 0.02, boardX, boardY - 0.82, front, SIGN_WHITE));
  parts.push(box(0.06, 1.64, 0.02, boardX - 3.05, boardY, front, SIGN_WHITE));
  parts.push(box(0.06, 1.64, 0.02, boardX + 3.05, boardY, front, SIGN_WHITE));
  parts.push(box(3.5, 0.16, 0.02, boardX - 1.1, boardY + 0.42, front, SIGN_WHITE));
  parts.push(box(2.4, 0.16, 0.02, boardX - 1.65, boardY, front, SIGN_WHITE));
  parts.push(box(1.3, 0.16, 0.02, boardX - 2.2, boardY - 0.42, front, SIGN_WHITE));
}

function addUtilityPole(parts: THREE.BufferGeometry[], z: number): void {
  const x = 9.6;
  parts.push(cylinder(0.1, 7.6, x, 3.8, z, '#6B5A4A', 6));
  parts.push(box(2.2, 0.1, 0.1, x, 6.9, z, '#6B5A4A'));
}

/** Variant props for one segment: lamps, trees and one landmark per variant. */
export function createPropVariant(variant: number, sparse: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  addLampPost(parts, -25);
  addLampPost(parts, -75);
  const trees = TREES[variant % SCENERY_VARIANTS];
  const count = sparse ? Math.min(2, trees.length) : trees.length;
  for (let i = 0; i < count; i++) addTree(parts, trees[i]);
  if (variant === 1) addOverheadSign(parts);
  if (variant === 2) {
    addUtilityPole(parts, -30);
    addUtilityPole(parts, -80);
  }
  return mergeParts(parts);
}

/** Distant hills and tree lines. Hidden on the Low profile when far trees are off. */
export function createFarVariant(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const hills: ReadonlyArray<readonly [number, number, number, number]> = [
    [-95, -45, 55, 22],
    [110, -70, 60, 26],
    [-150, -90, 50, 18],
  ];
  const shift = variant * 12;
  for (let i = 0; i < hills.length; i++) {
    const [x, z, radius, height] = hills[i];
    const sign = i % 2 === 0 ? -1 : 1;
    parts.push(
      cone(radius, height, x + sign * shift, height / 2 - 0.3, z, VISUAL.distantHills, 7),
    );
  }
  // Far tree lines on both sides of the highway.
  for (let i = 0; i < 9; i++) {
    const z = -(i * 11 + 6);
    const rightX = 34 + ((i * 7 + variant * 5) % 16);
    const leftX = -(34 + ((i * 5 + variant * 3) % 18));
    const scale = 0.8 + ((i + variant) % 3) * 0.25;
    parts.push(cone(2.2 * scale, 5.2 * scale, rightX, 2.5 * scale, z, VISUAL.treeFoliage, 5));
    parts.push(cone(2.0 * scale, 4.8 * scale, leftX, 2.3 * scale, z, VISUAL.treeFoliage, 5));
  }
  return mergeParts(parts);
}

export interface HighwayKit {
  roadGeometry: THREE.BufferGeometry;
  paintGeometry: THREE.BufferGeometry;
  structuresGeometry: THREE.BufferGeometry;
  emissiveGeometry: THREE.BufferGeometry;
  propVariants: THREE.BufferGeometry[];
  sparseVariants: THREE.BufferGeometry[];
  farVariants: THREE.BufferGeometry[];
  groundGeometry: THREE.BufferGeometry;
  roadMaterial: THREE.Material;
  paintMaterial: THREE.Material;
  structureMaterial: THREE.Material;
  emissiveMaterial: THREE.Material;
  farMaterial: THREE.Material;
  groundMaterial: THREE.Material;
}

export function createHighwayKit(): HighwayKit {
  const road = BALANCE.road;
  const roadWidth = road.asphaltWidth + road.shoulderWidth * 2;
  const length = road.segmentLength;

  const roadGeometry = new THREE.BoxGeometry(roadWidth, 0.25, length);
  roadGeometry.translate(0, -0.125, -length / 2);

  const groundGeometry = new THREE.PlaneGeometry(700, 900);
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

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.asphalt,
    roughness: 0.94,
    metalness: 0,
  });
  const paintMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.lanePaint,
    roughness: 0.65,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const structureMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.08,
  });
  const emissiveMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const farMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.dryGrass,
    roughness: 1,
    metalness: 0,
  });

  return {
    roadGeometry,
    paintGeometry: createPaintGeometry(),
    structuresGeometry: createStructuresGeometry(),
    emissiveGeometry: createEmissiveGeometry(),
    propVariants,
    sparseVariants,
    farVariants,
    groundGeometry,
    roadMaterial,
    paintMaterial,
    structureMaterial,
    emissiveMaterial,
    farMaterial,
    groundMaterial,
  };
}

export function disposeHighwayKit(kit: HighwayKit): void {
  kit.roadGeometry.dispose();
  kit.paintGeometry.dispose();
  kit.structuresGeometry.dispose();
  kit.emissiveGeometry.dispose();
  for (const g of kit.propVariants) g.dispose();
  for (const g of kit.sparseVariants) g.dispose();
  for (const g of kit.farVariants) g.dispose();
  kit.groundGeometry.dispose();
  kit.roadMaterial.dispose();
  kit.paintMaterial.dispose();
  kit.structureMaterial.dispose();
  kit.emissiveMaterial.dispose();
  kit.farMaterial.dispose();
  kit.groundMaterial.dispose();
}
