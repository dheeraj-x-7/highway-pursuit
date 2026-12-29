import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import { VehicleVisual } from './VehicleVisual';
import type { BlobShadowKit } from '../render/BlobShadow';
import {
  boxPart,
  createWheelGeometry,
  cylinderPart,
  ensureNonIndexed,
  extrudeProfile,
  mergeParts,
} from './vehicleGeometry';

export interface CarVisualHandle {
  visual: VehicleVisual;
  dispose: () => void;
}

/** Original procedural sports coupe, "Pursuit GT". */
export function createPlayerCarVisual(blobShadow?: BlobShadowKit): CarVisualHandle {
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
    blobShadow: blobShadow ? { kit: blobShadow, width, length } : undefined,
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
