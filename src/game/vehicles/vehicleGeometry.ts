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
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  if (rotationX !== 0) geometry.rotateX(rotationX);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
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
