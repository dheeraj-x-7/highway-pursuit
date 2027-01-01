import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import type { BlobShadowKit } from '../render/BlobShadow';
import type { DentImpact } from './VehicleDent';
import { VehicleVisual, type VehicleVisualParts, type VehicleVisualState } from './VehicleVisual';
import {
  archLip,
  beamYZ,
  boxPart,
  createDetailedWheel,
  cylinderPart,
  loftBody,
  mergeParts,
  plainBox,
  type LoftStation,
} from './vehicleGeometry';
import { createPoliceLiveryTexture } from './vehicleTextures';

/** Minimal visual surface that PoliceSystem drives for pooled units. */
export interface PoliceVisualTarget {
  readonly root: THREE.Group;
  reset(): void;
  applyDent?(impact: DentImpact): boolean;
  setBlobVisible(visible: boolean): void;
}

export interface PoliceVisualHandle {
  visual: PoliceVisualTarget;
  redLight: THREE.Mesh;
  blueLight: THREE.Mesh;
  setNight: (factor: number) => void;
  setBrake: (active: boolean) => void;
  /** Optional per-frame wheel animation; movement itself stays in PoliceSystem. */
  advance?: (dt: number, speed: number) => void;
  /** Optional localized dent on GLB-based interceptors. */
  applyDent?: (impact: DentImpact) => boolean;
  dispose: () => void;
}

interface PoliceParts extends VehicleVisualParts {
  whiteGeometry: THREE.BufferGeometry;
  whiteMaterial: THREE.Material;
  tailGeometry: THREE.BufferGeometry;
  tailMaterial: THREE.MeshBasicMaterial;
  headLeftGeometry: THREE.BufferGeometry;
  headLeftMaterial: THREE.MeshBasicMaterial;
  glassGeometry: THREE.BufferGeometry;
  glassMaterial: THREE.Material;
}

/** Police interceptor visual with night lamps, brake lamps and a flashing light bar. */
export class PoliceVisual extends VehicleVisual {
  private readonly headMaterial: THREE.MeshBasicMaterial;
  private readonly headLeftMaterial: THREE.MeshBasicMaterial;
  private readonly tailMaterial: THREE.MeshBasicMaterial;
  private nightFactor = 0;
  private brake = false;

  constructor(parts: PoliceParts) {
    super(parts);
    this.headMaterial = parts.lightMaterial as THREE.MeshBasicMaterial;
    this.headLeftMaterial = parts.headLeftMaterial;
    this.tailMaterial = parts.tailMaterial;
    const white = new THREE.Mesh(parts.whiteGeometry, parts.whiteMaterial);
    white.castShadow = true;
    const tail = new THREE.Mesh(parts.tailGeometry, this.tailMaterial);
    const headLeft = new THREE.Mesh(parts.headLeftGeometry, this.headLeftMaterial);
    this.chassis.add(white, tail, headLeft);
    this.applyLamps();
  }

  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    this.applyLamps();
  }

  setBrake(active: boolean): void {
    if (this.brake === active) return;
    this.brake = active;
    this.applyLamps();
  }

  override update(
    dt: number,
    alpha: number,
    previousX: number,
    x: number,
    state: VehicleVisualState,
  ): void {
    super.update(dt, alpha, previousX, x, state);
    this.setBrake(state.brake > 0 || state.speed < 1);
  }

  private applyLamps(): void {
    const n = this.nightFactor;
    const glow = 0.85 + 0.35 * n;
    this.headMaterial.color.setRGB(1.0 * glow, 0.94 * glow, 0.8 * glow);
    this.headLeftMaterial.color.setRGB(1.0 * glow, 0.94 * glow, 0.8 * glow);
    const base = (0.62 + 0.38 * n) * (this.brake ? 1.85 + 0.7 * n : 1);
    this.tailMaterial.color.setRGB(
      Math.min(2.6, 1.0 * base),
      Math.min(2.2, 0.16 * base),
      Math.min(2.0, 0.12 * base),
    );
  }
}

const BODY_STATIONS: readonly LoftStation[] = [
  { z: -2.45, wB: 0.78, wT: 0.74, yB: 0.34, yT: 0.62 },
  { z: -2.32, wB: 0.92, wT: 0.88, yB: 0.28, yT: 0.74 },
  { z: -1.75, wB: 0.98, wT: 0.95, yB: 0.24, yT: 0.88 },
  { z: -1.0, wB: 1.0, wT: 0.96, yB: 0.22, yT: 0.94 },
  { z: 0.0, wB: 1.0, wT: 0.96, yB: 0.22, yT: 0.96 },
  { z: 1.0, wB: 1.0, wT: 0.95, yB: 0.22, yT: 0.98 },
  { z: 1.9, wB: 0.96, wT: 0.92, yB: 0.24, yT: 0.98 },
  { z: 2.35, wB: 0.86, wT: 0.84, yB: 0.3, yT: 0.94 },
  { z: 2.45, wB: 0.72, wT: 0.7, yB: 0.36, yT: 0.86 },
];

const CABIN_STATIONS: readonly LoftStation[] = [
  { z: -0.95, wB: 0.86, wT: 0.78, yB: 0.9, yT: 1.0 },
  { z: -0.35, wB: 0.88, wT: 0.76, yB: 0.9, yT: 1.36 },
  { z: 0.55, wB: 0.88, wT: 0.76, yB: 0.9, yT: 1.42 },
  { z: 1.35, wB: 0.86, wT: 0.74, yB: 0.9, yT: 1.36 },
  { z: 1.85, wB: 0.8, wT: 0.7, yB: 0.92, yT: 1.08 },
];

const ROOF_STATIONS: readonly LoftStation[] = [
  { z: -0.32, wB: 0.77, wT: 0.75, yB: 1.35, yT: 1.38 },
  { z: 0.55, wB: 0.77, wT: 0.75, yB: 1.41, yT: 1.445 },
  { z: 1.32, wB: 0.75, wT: 0.73, yB: 1.35, yT: 1.38 },
];

/** Original procedural police interceptor: black body, white roof/doors, push bar, light bar. */
export function createPoliceCarVisual(blobShadow?: BlobShadowKit): PoliceVisualHandle {
  const p = BALANCE.police;
  const width = p.width;
  const length = p.length;
  const half = width / 2;
  const halfL = length / 2;

  const body = loftBody(BODY_STATIONS);
  body.deleteAttribute('uv');
  const paintParts: THREE.BufferGeometry[] = [body];
  // Painted bumpers are body colour.
  paintParts.push(plainBox(1.72, 0.12, 0.22, 0, 0.34, -halfL + 0.06));
  paintParts.push(plainBox(1.7, 0.14, 0.2, 0, 0.38, halfL - 0.06));
  // Side mirrors.
  paintParts.push(plainBox(0.2, 0.08, 0.13, half + 0.09, 1.02, -0.85));
  paintParts.push(plainBox(0.2, 0.08, 0.13, -half - 0.09, 1.02, -0.85));
  const paintGeometry = mergeParts(paintParts);

  // White roof skin and front door panels.
  const roof = loftBody(ROOF_STATIONS);
  roof.deleteAttribute('uv');
  const whiteParts: THREE.BufferGeometry[] = [roof];
  whiteParts.push(plainBox(0.035, 0.46, 1.2, half + 0.008, 0.86, -0.05));
  whiteParts.push(plainBox(0.035, 0.46, 1.2, -half - 0.008, 0.86, -0.05));
  // White front fender stripes.
  whiteParts.push(plainBox(0.03, 0.1, 0.85, half + 0.01, 0.72, -1.35));
  whiteParts.push(plainBox(0.03, 0.1, 0.85, -half - 0.01, 0.72, -1.35));
  const whiteGeometry = mergeParts(whiteParts);

  // Cabin glass shell.
  const cabin = loftBody(CABIN_STATIONS);
  cabin.deleteAttribute('uv');
  const glassGeometry = mergeParts([cabin]);

  const detailGeometry = mergeParts([
    // A, B, C pillars and door frames.
    beamYZ(0.8, 0.98, -0.9, 1.33, -0.34, 0.055, 0.06, VISUAL.interceptorBlack),
    beamYZ(-0.8, 0.98, -0.9, 1.33, -0.34, 0.055, 0.06, VISUAL.interceptorBlack),
    beamYZ(0.82, 0.96, 0.2, 1.38, 0.2, 0.045, 0.07, VISUAL.interceptorBlack),
    beamYZ(-0.82, 0.96, 0.2, 1.38, 0.2, 0.045, 0.07, VISUAL.interceptorBlack),
    beamYZ(0.78, 1.0, 1.25, 1.32, 1.8, 0.055, 0.07, VISUAL.interceptorBlack),
    beamYZ(-0.78, 1.0, 1.25, 1.32, 1.8, 0.055, 0.07, VISUAL.interceptorBlack),
    // Side skirts and wheel arch lips.
    boxPart(0.06, 0.13, 2.6, half + 0.006, 0.24, 0.05, VISUAL.interceptorBlack),
    boxPart(0.06, 0.13, 2.6, -half - 0.006, 0.24, 0.05, VISUAL.interceptorBlack),
    archLip(half + 0.006, 0.36, -1.5, 0.44, 0.03, VISUAL.interceptorBlack),
    archLip(-half - 0.006, 0.36, -1.5, 0.44, 0.03, VISUAL.interceptorBlack),
    archLip(half + 0.006, 0.36, 1.5, 0.44, 0.03, VISUAL.interceptorBlack),
    archLip(-half - 0.006, 0.36, 1.5, 0.44, 0.03, VISUAL.interceptorBlack),
    // Heavy push bar: uprights, two cross bars and the ram pad.
    boxPart(0.1, 0.56, 0.1, 0.58, 0.62, -halfL - 0.12, VISUAL.interceptorBlack),
    boxPart(0.1, 0.56, 0.1, -0.58, 0.62, -halfL - 0.12, VISUAL.interceptorBlack),
    boxPart(1.46, 0.1, 0.1, 0, 0.86, -halfL - 0.13, '#23262b'),
    boxPart(1.46, 0.1, 0.1, 0, 0.48, -halfL - 0.13, '#23262b'),
    boxPart(0.7, 0.5, 0.05, 0, 0.66, -halfL - 0.18, '#1b1d21'),
    // Rear bumper guard and diffuser.
    boxPart(width - 0.1, 0.16, 0.1, 0, 0.4, halfL + 0.04, VISUAL.interceptorBlack),
    boxPart(1.1, 0.14, 0.05, 0, 0.42, -halfL - 0.01, '#121316'),
    // Grille, rear plate and exhaust tips.
    boxPart(0.9, 0.16, 0.05, 0, 0.62, -halfL + 0.01, '#0d0e11'),
    boxPart(0.44, 0.12, 0.03, 0, 0.62, halfL + 0.022, '#C9CED6'),
    cylinderPart(0.05, 0.14, 0.45, 0.32, halfL + 0.02, '#9BA1A9', 'z', 10),
    cylinderPart(0.05, 0.14, -0.45, 0.32, halfL + 0.02, '#9BA1A9', 'z', 10),
    // Light bar base and antenna.
    boxPart(1.28, 0.07, 0.3, 0, 1.48, 0.28, VISUAL.interceptorBlack),
    cylinderPart(0.012, 0.7, -0.5, 1.78, 0.85, '#15171a', 'y', 6),
    // A-pillar spotlights.
    cylinderPart(0.07, 0.16, 0.72, 1.12, -0.95, '#1d1f23', 'z', 10),
    cylinderPart(0.07, 0.16, -0.72, 1.12, -0.95, '#1d1f23', 'z', 10),
  ]);

  const headMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.headlight, toneMapped: false });
  const headLeftMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.headlight, toneMapped: false });
  const tailMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.tailLight, toneMapped: false });

  const rightHeadGeometry = mergeParts([
    boxPart(0.4, 0.09, 0.06, 0.6, 0.7, -halfL - 0.01, '#ffffff'),
    boxPart(0.14, 0.05, 0.05, 0.82, 0.58, -halfL + 0.01, '#ffffff'),
  ]);
  const headLeftGeometry = mergeParts([
    boxPart(0.4, 0.09, 0.06, -0.6, 0.7, -halfL - 0.01, '#ffffff'),
    boxPart(0.14, 0.05, 0.05, -0.82, 0.58, -halfL + 0.01, '#ffffff'),
  ]);
  const tailGeometry = mergeParts([
    boxPart(0.5, 0.09, 0.05, 0.52, 0.78, halfL + 0.005, '#ffffff'),
    boxPart(0.5, 0.09, 0.05, -0.52, 0.78, halfL + 0.005, '#ffffff'),
    boxPart(0.3, 0.035, 0.05, 0.56, 0.84, halfL - 0.02, '#ffffff'),
    boxPart(0.3, 0.035, 0.05, -0.56, 0.84, halfL - 0.02, '#ffffff'),
  ]);

  const wheelRadius = 0.36;
  const wheelGeometry = createDetailedWheel(wheelRadius, 0.28, 5);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: VISUAL.interceptorBlack,
    metalness: 0.65,
    roughness: 0.34,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });
  const whiteMaterial = new THREE.MeshPhysicalMaterial({
    color: VISUAL.interceptorWhite,
    metalness: 0.2,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
  });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: '#0b1119',
    metalness: 0.4,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
  });
  const detailMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.32,
  });
  const wheelMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.45,
  });

  // Door livery decals: generic POLICE wordmark, stripes and unit number.
  const liveryTexture = createPoliceLiveryTexture();
  const liveryMaterial = new THREE.MeshBasicMaterial({
    map: liveryTexture ?? undefined,
    transparent: true,
    depthWrite: false,
    opacity: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // The white door panel outer face sits at half + 0.0255, so the decal is placed
  // just outside it to stay fully visible instead of sinking into the panel.
  const liveryGeometry = new THREE.PlaneGeometry(0.98, 0.3);
  const liveryLeft = new THREE.Mesh(liveryGeometry, liveryMaterial);
  liveryLeft.position.set(half + 0.04, 0.88, -0.05);
  liveryLeft.rotation.y = Math.PI / 2;
  liveryLeft.renderOrder = 3;
  const liveryRight = new THREE.Mesh(liveryGeometry, liveryMaterial);
  liveryRight.position.set(-half - 0.04, 0.88, -0.05);
  liveryRight.rotation.y = -Math.PI / 2;
  liveryRight.renderOrder = 3;

  const visual = new PoliceVisual({
    paintGeometry,
    detailGeometry,
    lightGeometry: rightHeadGeometry,
    wheelGeometry,
    wheelPositions: [
      { x: 0.9, y: wheelRadius, z: -1.5 },
      { x: -0.9, y: wheelRadius, z: -1.5 },
      { x: 0.9, y: wheelRadius, z: 1.5 },
      { x: -0.9, y: wheelRadius, z: 1.5 },
    ],
    paintMaterial,
    detailMaterial,
    lightMaterial: headMaterial,
    wheelMaterial,
    wheelRadius,
    wheelSteerAngle: 0.28,
    blobShadow: blobShadow ? { kit: blobShadow, width, length } : undefined,
    ownedResources: [
      paintGeometry,
      whiteGeometry,
      glassGeometry,
      detailGeometry,
      rightHeadGeometry,
      headLeftGeometry,
      tailGeometry,
      wheelGeometry,
      paintMaterial,
      whiteMaterial,
      glassMaterial,
      detailMaterial,
      headMaterial,
      headLeftMaterial,
      tailMaterial,
      wheelMaterial,
      liveryGeometry,
      liveryMaterial,
      ...(liveryTexture ? [liveryTexture] : []),
    ],
    whiteGeometry,
    whiteMaterial,
    tailGeometry,
    tailMaterial,
    headLeftGeometry,
    headLeftMaterial,
    glassGeometry,
    glassMaterial,
  });

  // Glass hull added once here (dark clearcoat shell).
  const glass = new THREE.Mesh(glassGeometry, glassMaterial);
  glass.castShadow = true;
  visual.chassis.add(glass);

  visual.chassis.add(liveryLeft, liveryRight);

  // Flashing light bar: red on the left, blue on the right, with a white centre module.
  const redGeometry = new THREE.BoxGeometry(0.5, 0.13, 0.26);
  const blueGeometry = new THREE.BoxGeometry(0.5, 0.13, 0.26);
  const redMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenRed, toneMapped: false });
  const blueMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenBlue, toneMapped: false });
  const redLight = new THREE.Mesh(redGeometry, redMaterial);
  redLight.position.set(-0.34, 1.585, 0.28);
  const blueLight = new THREE.Mesh(blueGeometry, blueMaterial);
  blueLight.position.set(0.34, 1.585, 0.28);
  const centreGeometry = new THREE.BoxGeometry(0.18, 0.11, 0.24);
  const centreMaterial = new THREE.MeshBasicMaterial({ color: '#f2f5ff', toneMapped: false });
  const centre = new THREE.Mesh(centreGeometry, centreMaterial);
  centre.position.set(0, 1.58, 0.28);
  visual.root.add(redLight, blueLight, centre);
  visual.root.visible = false;

  return {
    visual,
    redLight,
    blueLight,
    setNight: (factor: number) => visual.setNight(factor),
    setBrake: (active: boolean) => visual.setBrake(active),
    dispose: () => {
      visual.dispose();
      redGeometry.dispose();
      blueGeometry.dispose();
      redMaterial.dispose();
      blueMaterial.dispose();
      centreGeometry.dispose();
      centreMaterial.dispose();
    },
  };
}
