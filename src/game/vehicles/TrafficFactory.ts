import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { TRAFFIC_COLORS, VISUAL } from '../config/visuals';
import { VehicleVisual } from './VehicleVisual';
import type { BlobShadowKit } from '../render/BlobShadow';
import {
  boxPart,
  createDetailedWheel,
  extrudeProfile,
  mergeParts,
} from './vehicleGeometry';

export type TrafficType = 'sedan' | 'van' | 'truck' | 'auto' | 'bike';

export interface TrafficVisualKit {
  geometry: Record<TrafficType, TrafficGeometrySet>;
  detailMaterial: THREE.Material;
  lightMaterial: THREE.Material;
  dispose: () => void;
}

interface TrafficGeometrySet {
  paint: THREE.BufferGeometry;
  detail: THREE.BufferGeometry;
  lights: THREE.BufferGeometry;
}

const TRIM = '#1B1D21';
const TRAILER_WHITE = '#E6E8EB';
const TAIL = '#FF3B2E';

function wheel(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  radius: number,
  width: number,
): void {
  const geometry = createDetailedWheel(radius, width, 4);
  geometry.translate(x, radius, z);
  parts.push(geometry);
}


function addSideWindows(
  parts: THREE.BufferGeometry[],
  halfWidth: number,
  y: number,
  length: number,
  z: number,
): void {
  parts.push(boxPart(0.02, 0.3, length, halfWidth + 0.004, y, z, VISUAL.glass));
  parts.push(boxPart(0.02, 0.3, length, -halfWidth - 0.004, y, z, VISUAL.glass));
}

function createSedanGeometry(): TrafficGeometrySet {
  const t = BALANCE.traffic.types.sedan;
  const halfW = t.width / 2;
  const halfL = t.length / 2;
  const paint = extrudeProfile(
    [
      [halfL, 0.3],
      [halfL, 0.72],
      [halfL - 0.3, 0.86],
      [1.2, 0.94],
      [0.45, 1.42],
      [-0.9, 1.44],
      [-1.55, 1.0],
      [-halfL, 0.9],
      [-halfL, 0.3],
    ],
    t.width,
  );
  const detailParts: THREE.BufferGeometry[] = [
    boxPart(0.02, 0.28, 1.7, halfW + 0.004, 1.14, 0.15, VISUAL.glass),
    boxPart(0.02, 0.28, 1.7, -halfW - 0.004, 1.14, 0.15, VISUAL.glass),
    boxPart(t.width - 0.3, 0.02, 0.6, 0, 1.17, 1.08, VISUAL.glass, 0.58),
    boxPart(t.width - 0.3, 0.02, 0.58, 0, 1.155, -0.62, VISUAL.glass, -0.62),
    boxPart(t.width - 0.1, 0.16, 0.08, 0, 0.42, halfL + 0.01, TRIM),
    boxPart(t.width - 0.1, 0.16, 0.08, 0, 0.42, -halfL - 0.01, TRIM),
    boxPart(0.42, 0.12, 0.03, 0, 0.62, halfL + 0.035, '#C9CED6'),
    boxPart(0.16, 0.07, 0.1, halfW + 0.07, 1.0, -0.72, TRIM),
    boxPart(0.16, 0.07, 0.1, -halfW - 0.07, 1.0, -0.72, TRIM),
  ];
  for (const z of [-1.42, 1.42]) {
    wheel(detailParts, halfW - 0.07, z, 0.32, 0.22);
    wheel(detailParts, -halfW + 0.07, z, 0.32, 0.22);
  }
  const lights = mergeParts([
    boxPart(0.44, 0.16, 0.05, 0.58, 0.74, halfL + 0.02, TAIL),
    boxPart(0.44, 0.16, 0.05, -0.58, 0.74, halfL + 0.02, TAIL),
    boxPart(0.36, 0.12, 0.05, 0.58, 0.7, -halfL - 0.02, VISUAL.headlight),
    boxPart(0.36, 0.12, 0.05, -0.58, 0.7, -halfL - 0.02, VISUAL.headlight),
  ]);
  return { paint, detail: mergeParts(detailParts), lights };
}

function createVanGeometry(): TrafficGeometrySet {
  const t = BALANCE.traffic.types.van;
  const halfW = t.width / 2;
  const halfL = t.length / 2;
  const paint = extrudeProfile(
    [
      [halfL, 0.3],
      [halfL, 0.98],
      [halfL - 0.35, 1.12],
      [halfL - 0.65, 1.92],
      [-halfL, 1.96],
      [-halfL, 0.3],
    ],
    t.width,
  );
  const detailParts: THREE.BufferGeometry[] = [
    boxPart(t.width - 0.24, 0.02, 0.84, 0, 1.52, -halfL + 0.48, VISUAL.glass, -1.19),
    boxPart(t.width - 0.28, 0.56, 0.04, 0, 1.52, halfL + 0.005, VISUAL.glass),
    boxPart(t.width - 0.1, 0.2, 0.1, 0, 0.4, halfL + 0.01, TRIM),
    boxPart(t.width - 0.1, 0.2, 0.1, 0, 0.4, -halfL - 0.01, TRIM),
    boxPart(0.42, 0.12, 0.03, 0, 0.62, halfL + 0.065, '#C9CED6'),
    boxPart(0.02, 0.04, 1.9, 0, 0.4, halfL + 0.006, '#B9BDC3'),
    boxPart(0.16, 0.08, 0.1, halfW + 0.08, 1.2, -halfL + 0.85, TRIM),
    boxPart(0.16, 0.08, 0.1, -halfW - 0.08, 1.2, -halfL + 0.85, TRIM),
  ];
  addSideWindows(detailParts, halfW, 1.5, 0.95, -halfL + 0.95);
  addSideWindows(detailParts, halfW, 1.5, 1.9, 0.5);
  for (const z of [-1.75, 1.75]) {
    wheel(detailParts, halfW - 0.07, z, 0.35, 0.24);
    wheel(detailParts, -halfW + 0.07, z, 0.35, 0.24);
  }
  const lights = mergeParts([
    boxPart(0.18, 0.58, 0.05, 0.8, 1.02, halfL + 0.02, TAIL),
    boxPart(0.18, 0.58, 0.05, -0.8, 1.02, halfL + 0.02, TAIL),
    boxPart(0.38, 0.14, 0.05, 0.68, 0.78, -halfL - 0.02, VISUAL.headlight),
    boxPart(0.38, 0.14, 0.05, -0.68, 0.78, -halfL - 0.02, VISUAL.headlight),
  ]);
  return { paint, detail: mergeParts(detailParts), lights };
}

function createTruckGeometry(): TrafficGeometrySet {
  const t = BALANCE.traffic.types.truck;
  const halfW = t.width / 2;
  const halfL = t.length / 2;
  const cab = [
    boxPart(t.width - 0.12, 2.0, 2.0, 0, 1.65, -halfL + 1.15, '#FFFFFF'),
    boxPart(t.width - 0.3, 0.35, 0.9, 0, 2.82, -halfL + 1.5, '#FFFFFF'),
  ];
  const paint = mergeParts(cab);
  const cargoHalf = 2.9;
  const cargoZ = halfL - cargoHalf - 0.05;
  const detailParts: THREE.BufferGeometry[] = [
    boxPart(1.9, 0.35, t.length - 0.5, 0, 0.62, 0, '#2A2C30'),
    boxPart(t.width, 2.5, cargoHalf * 2, 0, 2.2, cargoZ, TRAILER_WHITE),
    boxPart(0.04, 2.3, 0.02, 0, 2.2, cargoZ + cargoHalf + 0.012, '#B9BDC3'),
    boxPart(t.width + 0.04, 0.16, 0.05, 0, 3.44, cargoZ + cargoHalf + 0.02, '#C3C7CD'),
    boxPart(t.width - 0.2, 0.22, 0.2, 0, 0.62, cargoZ + cargoHalf + 0.02, TRIM),
    boxPart(2.0, 0.6, 0.06, 0, 2.05, -halfL - 0.01, VISUAL.glass),
    boxPart(1.6, 0.5, 0.06, 0, 1.2, -halfL - 0.01, TRIM),
    boxPart(0.02, 0.55, 0.9, halfW - 0.055, 2.0, -halfL + 0.85, VISUAL.glass),
    boxPart(0.02, 0.55, 0.9, -halfW + 0.055, 2.0, -halfL + 0.85, VISUAL.glass),
    boxPart(0.42, 0.12, 0.03, 0, 0.95, -halfL - 0.04, '#C9CED6'),
    boxPart(0.2, 0.5, 0.1, halfW + 0.07, 1.9, -halfL + 0.55, TRIM),
    boxPart(0.2, 0.5, 0.1, -halfW - 0.07, 1.9, -halfL + 0.55, TRIM),
  ];
  for (const z of [-halfL + 1.2, 1.9, 2.95]) {
    const width = z > 0 ? 0.4 : 0.3;
    wheel(detailParts, 0.94, z, 0.46, width);
    wheel(detailParts, -0.94, z, 0.46, width);
  }
  const rear = cargoZ + cargoHalf;
  const lights = mergeParts([
    boxPart(0.24, 0.14, 0.05, 0.95, 0.86, rear + 0.04, TAIL),
    boxPart(0.24, 0.14, 0.05, -0.95, 0.86, rear + 0.04, TAIL),
    boxPart(0.12, 0.08, 0.05, 0.85, 3.38, rear + 0.05, '#FF5A3C'),
    boxPart(0.12, 0.08, 0.05, -0.85, 3.38, rear + 0.05, '#FF5A3C'),
    boxPart(0.34, 0.16, 0.05, 0.85, 0.95, -halfL - 0.04, VISUAL.headlight),
    boxPart(0.34, 0.16, 0.05, -0.85, 0.95, -halfL - 0.04, VISUAL.headlight),
  ]);
  return { paint, detail: mergeParts(detailParts), lights };
}

function createAutoGeometry(): TrafficGeometrySet {
  const t = BALANCE.traffic.types.auto;
  const halfW = t.width / 2;
  const halfL = t.length / 2;
  const paint = extrudeProfile(
    [
      [halfL, 0.28],
      [halfL, 1.02],
      [halfL - 0.14, 1.7],
      [0.25, 1.78],
      [-halfL + 0.28, 1.74],
      [-halfL, 1.08],
      [-halfL, 0.28],
    ],
    t.width,
  );
  const detailParts: THREE.BufferGeometry[] = [
    boxPart(t.width - 0.2, 0.02, 0.06, 0, 1.22, -halfL + 0.17, VISUAL.glass, -0.2),
    boxPart(t.width - 0.22, 0.5, 0.04, 0, 1.22, halfL + 0.005, VISUAL.glass),
    boxPart(t.width + 0.16, 0.08, 2.2, 0, 1.8, 0.05, '#1B1D21'),
    boxPart(0.04, 0.74, 0.04, halfW + 0.005, 0.9, -halfL + 0.5, '#1B1D21'),
    boxPart(0.04, 0.74, 0.04, -halfW - 0.005, 0.9, -halfL + 0.5, '#1B1D21'),
    boxPart(t.width - 0.1, 0.14, 0.08, 0, 0.38, halfL + 0.01, TRIM),
    boxPart(0.14, 0.07, 0.09, halfW + 0.06, 1.16, -halfL + 0.5, TRIM),
    boxPart(0.14, 0.07, 0.09, -halfW - 0.06, 1.16, -halfL + 0.5, TRIM),
  ];
  wheel(detailParts, 0, -halfL + 0.52, 0.26, 0.14);
  for (const side of [-1, 1]) wheel(detailParts, side * (halfW - 0.1), halfL - 0.62, 0.29, 0.16);
  const lights = mergeParts([
    boxPart(0.24, 0.14, 0.05, 0.4, 0.82, halfL + 0.02, TAIL),
    boxPart(0.24, 0.14, 0.05, -0.4, 0.82, halfL + 0.02, TAIL),
    boxPart(0.22, 0.14, 0.05, 0, 0.78, -halfL - 0.02, VISUAL.headlight),
  ]);
  return { paint, detail: mergeParts(detailParts), lights };
}

function createBikeGeometry(): TrafficGeometrySet {
  const t = BALANCE.traffic.types.bike;
  const halfL = t.length / 2;
  const paint = extrudeProfile(
    [
      [halfL - 0.2, 0.42],
      [halfL - 0.3, 0.88],
      [0.2, 1.0],
      [-0.25, 1.08],
      [-halfL + 0.35, 0.98],
      [-halfL + 0.25, 0.42],
    ],
    t.width * 0.62,
  );
  const detailParts: THREE.BufferGeometry[] = [
    boxPart(t.width * 0.72, 0.14, 0.85, 0, 0.94, 0.12, '#1B1D21'),
    boxPart(0.05, 0.52, 0.05, 0, 0.86, -halfL + 0.34, '#9AA1A8', -0.28),
    boxPart(0.74, 0.05, 0.05, 0, 1.18, -halfL + 0.28, '#2A2D31'),
    boxPart(0.1, 0.16, 0.16, 0.3, 1.2, -halfL + 0.24, '#2A2D31'),
    boxPart(0.1, 0.16, 0.16, -0.3, 1.2, -halfL + 0.24, '#2A2D31'),
    boxPart(0.36, 0.1, 0.05, 0, 0.78, halfL - 0.18, TRIM),
  ];
  wheel(detailParts, 0, -halfL + 0.34, 0.31, 0.1);
  wheel(detailParts, 0, halfL - 0.32, 0.31, 0.12);
  const lights = mergeParts([
    boxPart(0.16, 0.1, 0.05, 0, 0.86, halfL - 0.16, TAIL),
    boxPart(0.16, 0.12, 0.05, 0, 0.96, -halfL + 0.25, VISUAL.headlight),
  ]);
  return { paint, detail: mergeParts(detailParts), lights };
}

/** Shared geometry and materials for all traffic placeholder vehicles. */
export function createTrafficVisualKit(): TrafficVisualKit {
  const geometry: Record<TrafficType, TrafficGeometrySet> = {
    sedan: createSedanGeometry(),
    van: createVanGeometry(),
    truck: createTruckGeometry(),
    auto: createAutoGeometry(),
    bike: createBikeGeometry(),
  };
  const detailMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    metalness: 0.15,
  });
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return {
    geometry,
    detailMaterial,
    lightMaterial,
    dispose: () => {
      geometry.sedan.paint.dispose();
      geometry.sedan.detail.dispose();
      geometry.sedan.lights.dispose();
      geometry.van.paint.dispose();
      geometry.van.detail.dispose();
      geometry.van.lights.dispose();
      geometry.truck.paint.dispose();
      geometry.truck.detail.dispose();
      geometry.truck.lights.dispose();
      geometry.auto.paint.dispose();
      geometry.auto.detail.dispose();
      geometry.auto.lights.dispose();
      geometry.bike.paint.dispose();
      geometry.bike.detail.dispose();
      geometry.bike.lights.dispose();
      detailMaterial.dispose();
      lightMaterial.dispose();
    },
  };
}

export interface TrafficVisualHandle {
  visual: VehicleVisual;
  paintMaterial: THREE.MeshPhysicalMaterial;
  setColor: (colorIndex: number) => void;
  setNight: (factor: number) => void;
}

export function createTrafficVisual(
  kit: TrafficVisualKit,
  type: TrafficType,
  blobShadow?: BlobShadowKit,
): TrafficVisualHandle {
  const set = kit.geometry[type];
  const size = BALANCE.traffic.types[type];
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: TRAFFIC_COLORS[0],
    roughness: 0.4,
    metalness: 0.45,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.05,
  });
  const visual = new VehicleVisual({
    paintGeometry: set.paint,
    detailGeometry: set.detail,
    lightGeometry: set.lights,
    paintMaterial,
    detailMaterial: kit.detailMaterial,
    lightMaterial: kit.lightMaterial,
    ownedResources: [paintMaterial],
    blobShadow: blobShadow ? { kit: blobShadow, width: size.width, length: size.length } : undefined,
  });
  visual.root.visible = false;
  return {
    visual,
    paintMaterial,
    setColor: (colorIndex: number) => {
      const index = ((colorIndex % TRAFFIC_COLORS.length) + TRAFFIC_COLORS.length) % TRAFFIC_COLORS.length;
      paintMaterial.color.set(TRAFFIC_COLORS[index]);
    },
    setNight: (factor: number) => {
      // Traffic lamps are unlit by day and glow at night; tail lamps stay red.
      paintMaterial.envMapIntensity = 0.6 + 0.5 * factor;
    },
  };
}
