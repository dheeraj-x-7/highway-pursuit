import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function ensureNonIndexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index === null) return geometry;
  const result = geometry.toNonIndexed();
  geometry.dispose();
  return result;
}

export function colorize(
  source: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const geometry = ensureNonIndexed(source);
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

export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('Could not merge vehicle geometry');
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

export function boxPart(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  rotationX = 0,
  rotationY = 0,
  rotationZ = 0,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  if (rotationX !== 0) geometry.rotateX(rotationX);
  if (rotationY !== 0) geometry.rotateY(rotationY);
  if (rotationZ !== 0) geometry.rotateZ(rotationZ);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}

/** Uncolored box for paint geometry, optionally rotated. */
export function plainBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  rotationX = 0,
  rotationY = 0,
  rotationZ = 0,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  if (rotationX !== 0) geometry.rotateX(rotationX);
  if (rotationY !== 0) geometry.rotateY(rotationY);
  if (rotationZ !== 0) geometry.rotateZ(rotationZ);
  geometry.translate(x, y, z);
  const result = ensureNonIndexed(geometry);
  result.deleteAttribute('uv');
  return result;
}

export function cylinderPart(
  radius: number,
  length: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  axis: 'x' | 'y' | 'z',
  segments = 14,
  radiusTop = radius,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radiusTop, radius, length, segments);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}

/**
 * Side profile in (forward, up) coordinates, extruded across the car width.
 * Forward becomes -Z so the car points down the highway.
 */
export function extrudeProfile(
  points: ReadonlyArray<readonly [number, number]>,
  width: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -width / 2);
  geometry.rotateY(Math.PI / 2);
  return ensureNonIndexed(geometry);
}

export function createWheelGeometry(radius: number, width: number): THREE.BufferGeometry {
  return mergeParts([
    cylinderPart(radius, width, 0, 0, 0, '#141517', 'x', 18),
    cylinderPart(radius * 0.6, width + 0.02, 0, 0, 0, '#B8BCC2', 'x', 14),
    cylinderPart(radius * 0.22, width + 0.035, 0, 0, 0, '#24272D', 'x', 10),
  ]);
}

/**
 * Detailed wheel: rounded tyre, rim barrel, five twin spokes on both faces and a hub cap.
 * The axis is X so the same geometry serves both sides of the car. Vertex colours let one
 * shared material draw dark rubber and bright alloy together.
 */
export function createDetailedWheel(radius: number, width: number, spokes = 5): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tyre = new THREE.CylinderGeometry(radius, radius, width, 28, 1, false);
  tyre.rotateZ(Math.PI / 2);
  parts.push(colorize(tyre, '#0e0f11'));

  // Rounded tyre shoulders.
  for (const side of [-1, 1]) {
    const shoulder = new THREE.TorusGeometry(radius * 0.93, radius * 0.09, 6, 24);
    shoulder.rotateY(Math.PI / 2);
    shoulder.translate(side * width * 0.48, 0, 0);
    parts.push(colorize(shoulder, '#111214'));
  }

  // Alloy rim barrel and outer lips.
  const barrel = new THREE.CylinderGeometry(radius * 0.7, radius * 0.7, width + 0.015, 22);
  barrel.rotateZ(Math.PI / 2);
  parts.push(colorize(barrel, '#7d838c'));
  for (const side of [-1, 1]) {
    const lip = new THREE.TorusGeometry(radius * 0.7, radius * 0.045, 6, 24);
    lip.rotateY(Math.PI / 2);
    lip.translate(side * (width * 0.5 + 0.004), 0, 0);
    parts.push(colorize(lip, '#c8ccd2'));
  }

  // Brake disc visible behind the spokes.
  const disc = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 0.35, 20);
  disc.rotateZ(Math.PI / 2);
  parts.push(colorize(disc, '#4b4f55'));

  // Spokes and hub on both faces.
  for (const side of [-1, 1]) {
    const faceX = side * (width * 0.5 + 0.012);
    for (let i = 0; i < spokes; i++) {
      const angle = (i / spokes) * Math.PI * 2;
      for (const offset of [-0.13, 0.13]) {
        const spoke = new THREE.BoxGeometry(0.036, radius * 0.62, radius * 0.085);
        spoke.rotateY(offset);
        spoke.rotateX(angle);
        spoke.translate(faceX, 0, 0);
        parts.push(colorize(spoke, '#d2d6dc'));
      }
    }
    const hub = new THREE.CylinderGeometry(radius * 0.19, radius * 0.2, 0.05, 12);
    hub.rotateZ(Math.PI / 2);
    hub.translate(side * (width * 0.5 + 0.02), 0, 0);
    parts.push(colorize(hub, '#aeb3ba'));
  }
  return mergeParts(parts);
}

/** One station of a lofted car body. All values are meters; z grows toward the rear. */
export interface LoftStation {
  z: number;
  /** Half width at the lower body and at the top shoulder. */
  wB: number;
  wT: number;
  /** Bottom and top of the section. */
  yB: number;
  yT: number;
}

const ROUND = 0.055;

function ringPoints(station: LoftStation): Array<[number, number]> {
  const { wB, wT, yB, yT } = station;
  const h = Math.max(0.001, yT - yB);
  const r = Math.min(ROUND, h * 0.3, wT * 0.3);
  return [
    [-wB * 0.82, yB],
    [-wB, yB + r * 0.6],
    [-wB, yB + h * 0.5],
    [-wT, yT - r],
    [-wT + r, yT],
    [wT - r, yT],
    [wT, yT - r],
    [wB, yB + h * 0.5],
    [wB, yB + r * 0.6],
    [wB * 0.82, yB],
    [0, yB],
  ];
}

/**
 * Smooth car body lofted through cross-sections. Produces outward-facing smooth normals
 * (side, shoulder, top and underbody), so the paint catches light like real bodywork.
 */
export function loftBody(stations: ReadonlyArray<LoftStation>): THREE.BufferGeometry {
  const rings = stations.map((station) =>
    ringPoints(station).map(([x, y]) => [x, y, station.z] as const),
  );
  const ringSize = rings[0].length;
  const positions: number[] = [];
  const indices: number[] = [];

  // Shared vertices along the body let computeVertexNormals make smooth highlights
  // across stations; caps duplicate their ring so the end faces stay crisp.
  for (const ring of rings) {
    for (const p of ring) positions.push(p[0], p[1], p[2]);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < ringSize; j++) {
      const next = (j + 1) % ringSize;
      const a = i * ringSize + j;
      const b = i * ringSize + next;
      const c = (i + 1) * ringSize + j;
      const d = (i + 1) * ringSize + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const addCap = (ring: ReadonlyArray<readonly [number, number, number]>, front: boolean) => {
    let cx = 0;
    let cy = 0;
    for (const p of ring) {
      cx += p[0];
      cy += p[1];
    }
    cx /= ring.length;
    cy /= ring.length;
    const base = positions.length / 3;
    for (const p of ring) positions.push(p[0], p[1], p[2]);
    positions.push(cx, cy, ring[0][2]);
    const center = base + ringSize;
    for (let j = 0; j < ringSize; j++) {
      const a = base + j;
      const b = base + ((j + 1) % ringSize);
      if (front) indices.push(center, a, b);
      else indices.push(center, b, a);
    }
  };
  addCap(rings[0], true);
  addCap(rings[rings.length - 1], false);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Merging helpers need non-indexed data; normals baked above stay smooth.
  const nonIndexed = geometry.toNonIndexed();
  geometry.dispose();
  nonIndexed.computeBoundingSphere();
  nonIndexed.computeBoundingBox();
  return nonIndexed;
}

/**
 * A thin box that spans two points in the YZ plane (pillars, braces, beams). Used for
 * windscreen pillars, spoiler struts and roof rails.
 */
export function beamYZ(
  x: number,
  y1: number,
  z1: number,
  y2: number,
  z2: number,
  width: number,
  thickness: number,
  color?: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const dy = y2 - y1;
  const dz = z2 - z1;
  const length = Math.hypot(dy, dz);
  const angle = Math.atan2(dy, dz);
  const geometry = new THREE.BoxGeometry(width, thickness, length);
  geometry.rotateX(angle);
  geometry.translate(x, (y1 + y2) / 2, (z1 + z2) / 2);
  if (color !== undefined) return colorize(geometry, color);
  const result = ensureNonIndexed(geometry);
  result.deleteAttribute('uv');
  return result;
}

/** Half-torus wheel arch lip in the YZ plane at lateral position x. */
export function archLip(
  x: number,
  y: number,
  z: number,
  radius: number,
  thickness: number,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const geometry = new THREE.TorusGeometry(radius, thickness, 6, 14, Math.PI);
  geometry.rotateY(Math.PI / 2);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}
