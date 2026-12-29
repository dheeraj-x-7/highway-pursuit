import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import { VehicleVisual } from './VehicleVisual';
import type { BlobShadowKit } from '../render/BlobShadow';
import {
  boxPart,
  createWheelGeometry,
  cylinderPart,
  extrudeProfile,
  mergeParts,
} from './vehicleGeometry';

export interface PoliceVisualHandle {
  visual: VehicleVisual;
  redLight: THREE.Mesh;
  blueLight: THREE.Mesh;
  dispose: () => void;
}

/** Placeholder police interceptor: black sedan with white roof/doors and a light bar. */
export function createPoliceCarVisual(blobShadow?: BlobShadowKit): PoliceVisualHandle {
  const p = BALANCE.police;
  const width = p.width;
  const length = p.length;
  const half = width / 2;
  const halfL = length / 2;

  const paintGeometry = extrudeProfile(
    [
      [halfL, 0.26],
      [halfL, 0.62],
      [halfL - 0.25, 0.8],
      [1.1, 0.9],
      [0.45, 1.4],
      [-0.9, 1.42],
      [-1.6, 1.0],
      [-halfL, 0.88],
      [-halfL, 0.26],
    ],
    width,
  );

  const detailGeometry = mergeParts([
    // White roof and front doors.
    boxPart(1.56, 0.03, 1.32, 0, 1.425, 0.22, VISUAL.interceptorWhite),
    boxPart(0.025, 0.52, 1.05, half + 0.004, 0.74, -0.62, VISUAL.interceptorWhite),
    boxPart(0.025, 0.52, 1.05, -half - 0.004, 0.74, -0.62, VISUAL.interceptorWhite),
    // Glass.
    boxPart(0.02, 0.25, 1.4, half + 0.012, 1.12, 0.2, VISUAL.glass),
    boxPart(0.02, 0.25, 1.4, -half - 0.012, 1.12, 0.2, VISUAL.glass),
    boxPart(1.48, 0.02, 0.66, 0, 1.185, -0.62, VISUAL.glass, -0.52),
    boxPart(1.48, 0.02, 0.58, 0, 1.175, 1.12, VISUAL.glass, 0.56),
    // Push bar, trim and bumpers.
    boxPart(1.7, 0.3, 0.09, 0, 0.55, -halfL - 0.07, VISUAL.interceptorBlack),
    boxPart(0.09, 0.5, 0.09, 0.55, 0.6, -halfL - 0.1, VISUAL.interceptorBlack),
    boxPart(0.09, 0.5, 0.09, -0.55, 0.6, -halfL - 0.1, VISUAL.interceptorBlack),
    boxPart(width - 0.08, 0.16, 0.07, 0, 0.38, halfL + 0.01, VISUAL.interceptorBlack),
    boxPart(width - 0.08, 0.16, 0.07, 0, 0.38, -halfL - 0.005, VISUAL.interceptorBlack),
    boxPart(0.36, 0.12, 0.03, 0, 0.6, halfL + 0.045, '#C9CED6'),
    boxPart(0.16, 0.07, 0.11, half + 0.08, 1.0, -0.38, VISUAL.interceptorBlack),
    boxPart(0.16, 0.07, 0.11, -half - 0.08, 1.0, -0.38, VISUAL.interceptorBlack),
    // Light bar base and exhaust tips.
    boxPart(1.2, 0.06, 0.3, 0, 1.46, 0.15, VISUAL.interceptorBlack),
    cylinderPart(0.045, 0.14, 0.45, 0.3, halfL + 0.03, VISUAL.rim, 'z', 8),
    cylinderPart(0.045, 0.14, -0.45, 0.3, halfL + 0.03, VISUAL.rim, 'z', 8),
  ]);

  const lightGeometry = mergeParts([
    boxPart(1.56, 0.09, 0.05, 0, 0.68, halfL + 0.025, VISUAL.tailLight),
    boxPart(0.34, 0.08, 0.05, 0.6, 0.56, -halfL - 0.03, VISUAL.headlight),
    boxPart(0.34, 0.08, 0.05, -0.6, 0.56, -halfL - 0.03, VISUAL.headlight),
  ]);

  const wheelRadius = 0.35;
  const wheelGeometry = createWheelGeometry(wheelRadius, 0.28);

  const paintMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.interceptorBlack,
    roughness: 0.38,
    metalness: 0.35,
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
      { x: 0.92, y: wheelRadius, z: -1.5 },
      { x: -0.92, y: wheelRadius, z: -1.5 },
      { x: 0.92, y: wheelRadius, z: 1.5 },
      { x: -0.92, y: wheelRadius, z: 1.5 },
    ],
    paintMaterial,
    detailMaterial,
    lightMaterial,
    wheelMaterial,
    wheelRadius,
    wheelSteerAngle: 0.28,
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

  const redGeometry = new THREE.BoxGeometry(0.5, 0.12, 0.24);
  const blueGeometry = new THREE.BoxGeometry(0.5, 0.12, 0.24);
  const redMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenRed, toneMapped: false });
  const blueMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenBlue, toneMapped: false });
  const redLight = new THREE.Mesh(redGeometry, redMaterial);
  redLight.position.set(-0.31, 1.55, 0.15);
  const blueLight = new THREE.Mesh(blueGeometry, blueMaterial);
  blueLight.position.set(0.31, 1.55, 0.15);
  visual.root.add(redLight, blueLight);
  visual.root.visible = false;

  return {
    visual,
    redLight,
    blueLight,
    dispose: () => {
      visual.dispose();
      redGeometry.dispose();
      blueGeometry.dispose();
      redMaterial.dispose();
      blueMaterial.dispose();
    },
  };
}
