import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import { VehicleVisual } from './VehicleVisual';

function ensureNonIndexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geometry.index === null) return geometry;
  const result = geometry.toNonIndexed();
  geometry.dispose();
  return result;
}

function colorize(
  source: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
): THREE.BufferGeometry {
  const geometry = ensureNonIndexed(source);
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
  if (!merged) throw new Error('Could not merge vehicle geometry');
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function boxPart(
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

function cylinderPart(
  radius: number,
  length: number,
  x: number,
  y: number,
  z: number,
  color: THREE.ColorRepresentation,
  axis: 'x' | 'y' | 'z',
  segments = 14,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments);
  if (axis === 'x') geometry.rotateZ(Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  geometry.translate(x, y, z);
  return colorize(geometry, color);
}

/**
 * Side profile in (forward, up) coordinates, extruded across the car width.
 * Forward becomes -Z so the car points down the highway.
 */
function extrudeProfile(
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

function createWheelGeometry(radius: number, width: number): THREE.BufferGeometry {
  return mergeParts([
    cylinderPart(radius, width, 0, 0, 0, VISUAL.tire, 'x', 18),
    cylinderPart(radius * 0.6, width + 0.02, 0, 0, 0, VISUAL.rim, 'x', 14),
    cylinderPart(radius * 0.22, width + 0.035, 0, 0, 0, '#24272D', 'x', 10),
  ]);
}

export interface CarVisualHandle {
  visual: VehicleVisual;
  dispose: () => void;
}

/** Original procedural sports coupe, "Pursuit GT". */
export function createPlayerCarVisual(): CarVisualHandle {
  const width = BALANCE.player.width;
  const length = BALANCE.player.length;
  const half = width / 2;

  const profile = extrudeProfile(
    [
      [length / 2, 0.24],
      [length / 2, 0.58],
      [length / 2 - 0.1, 0.78],
      [1.55, 0.9],
      [0.8, 0.97],
      [0.15, 1.34],
      [-0.85, 1.3],
      [-1.35, 0.99],
      [-2.1, 0.92],
      [-length / 2, 0.78],
      [-length / 2, 0.24],
    ],
    width,
  );
  const spoiler = ensureNonIndexed(
    new THREE.BoxGeometry(1.5, 0.055, 0.24).translate(0, 1.0, 2.08),
  );
  const paintGeometry = mergeParts([profile, spoiler]);

  const detailGeometry = mergeParts([
    // Dark glass: sides, windshield and rear window.
    boxPart(0.02, 0.25, 1.2, half + 0.004, 1.11, 0.28, VISUAL.glass),
    boxPart(0.02, 0.25, 1.2, -half - 0.004, 1.11, 0.28, VISUAL.glass),
    boxPart(1.46, 0.02, 0.7, 0, 1.166, -0.481, VISUAL.glass, -0.516),
    boxPart(1.46, 0.02, 0.56, 0, 1.155, 1.106, VISUAL.glass, 0.555),
    // Lower trim, skirts and bumpers.
    boxPart(0.035, 0.1, 2.6, half + 0.006, 0.26, 0, VISUAL.interceptorBlack),
    boxPart(0.035, 0.1, 2.6, -half - 0.006, 0.26, 0, VISUAL.interceptorBlack),
    boxPart(1.78, 0.05, 0.22, 0, 0.215, -2.2, VISUAL.interceptorBlack),
    boxPart(1.62, 0.16, 0.06, 0, 0.32, 2.255, VISUAL.interceptorBlack),
    boxPart(1.3, 0.16, 0.05, 0, 0.4, -2.25, VISUAL.interceptorBlack),
    // Mirrors and spoiler struts.
    boxPart(0.16, 0.065, 0.11, half + 0.075, 1.0, -0.35, VISUAL.interceptorBlack),
    boxPart(0.16, 0.065, 0.11, -half - 0.075, 1.0, -0.35, VISUAL.interceptorBlack),
    boxPart(0.06, 0.1, 0.12, 0.6, 0.95, 2.08, VISUAL.interceptorBlack),
    boxPart(0.06, 0.1, 0.12, -0.6, 0.95, 2.08, VISUAL.interceptorBlack),
    // Plate and twin exhaust tips.
    boxPart(0.42, 0.12, 0.03, 0, 0.51, 2.256, '#C9CED6'),
    cylinderPart(0.045, 0.14, 0.45, 0.3, 2.27, VISUAL.rim, 'z', 8),
    cylinderPart(0.045, 0.14, -0.45, 0.3, 2.27, VISUAL.rim, 'z', 8),
  ]);

  const lightGeometry = mergeParts([
    boxPart(1.62, 0.085, 0.05, 0, 0.69, 2.245, VISUAL.tailLight),
    boxPart(0.36, 0.075, 0.05, 0.6, 0.55, -2.24, VISUAL.headlight),
    boxPart(0.36, 0.075, 0.05, -0.6, 0.55, -2.24, VISUAL.headlight),
  ]);

  const wheelRadius = 0.35;
  const wheelGeometry = createWheelGeometry(wheelRadius, 0.28);

  const paintMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.playerBlue,
    roughness: 0.3,
    metalness: 0.4,
  });
  const detailMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.2,
  });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const wheelMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.35,
  });

  const visual = new VehicleVisual({
    paintGeometry,
    detailGeometry,
    lightGeometry,
    wheelGeometry,
    wheelPositions: [
      { x: 0.9, y: wheelRadius, z: -1.38 },
      { x: -0.9, y: wheelRadius, z: -1.38 },
      { x: 0.9, y: wheelRadius, z: 1.38 },
      { x: -0.9, y: wheelRadius, z: 1.38 },
    ],
    paintMaterial,
    detailMaterial,
    lightMaterial,
    wheelMaterial,
    wheelRadius,
    wheelSteerAngle: 0.32,
    ownedResources: [
      paintGeometry,
      detailGeometry,
      lightGeometry,
      wheelGeometry,
      paintMaterial,
      detailMaterial,
      lightMaterial,
      wheelMaterial,
    ],
  });

  return { visual, dispose: () => visual.dispose() };
}
