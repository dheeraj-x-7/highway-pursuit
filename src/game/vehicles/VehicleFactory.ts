import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';
import type { BlobShadowKit } from '../render/BlobShadow';
import { damageLevel, damageStage } from '../systems/damage';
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
import { createCrackTexture, createScuffTexture } from './vehicleTextures';

export interface CarVisualHandle {
  visual: PlayerCarVisual;
  dispose: () => void;
}

interface PlayerCarParts extends VehicleVisualParts {
  leftHeadGeometry: THREE.BufferGeometry;
  tailGeometry: THREE.BufferGeometry;
  indicatorGeometry: THREE.BufferGeometry;
  glassGeometry: THREE.BufferGeometry;
  glassMaterial: THREE.Material;
  roofGeometry: THREE.BufferGeometry;
  roofMaterial: THREE.Material;
  scuffMeshes: THREE.Mesh[];
  dentMeshes: THREE.Mesh[];
  crackMesh: THREE.Mesh;
}

/**
 * Player sports coupe "Pursuit GT": a lofted, smooth body with clearcoat paint that
 * reflects the environment map, detailed wheels, glass, lights and staged damage
 * (scuffs, dents, cracked windscreen, broken lamps, sagging suspension).
 */
export class PlayerCarVisual extends VehicleVisual {
  private readonly headMaterial: THREE.MeshBasicMaterial;
  private readonly leftHeadMaterial: THREE.MeshBasicMaterial;
  private readonly tailMaterial: THREE.MeshBasicMaterial;
  private readonly indicatorMaterial: THREE.MeshBasicMaterial;
  private readonly leftHeadMesh: THREE.Mesh;
  private readonly crackMesh: THREE.Mesh;
  private readonly scuffMeshes: THREE.Mesh[];
  private readonly dentMeshes: THREE.Mesh[];
  private nightFactor = 0;
  private damageLevelValue = 0;
  private brakeGlow = 0;

  constructor(parts: PlayerCarParts) {
    super(parts);
    this.headMaterial = parts.lightMaterial as THREE.MeshBasicMaterial;
    this.tailMaterial = parts.tailGeometry.userData.material as THREE.MeshBasicMaterial;
    this.indicatorMaterial = parts.indicatorGeometry.userData.material as THREE.MeshBasicMaterial;
    this.leftHeadMaterial = parts.leftHeadGeometry.userData.material as THREE.MeshBasicMaterial;
    this.crackMesh = parts.crackMesh;
    this.scuffMeshes = parts.scuffMeshes;
    this.dentMeshes = parts.dentMeshes;
    this.leftHeadMesh = new THREE.Mesh(parts.leftHeadGeometry, this.leftHeadMaterial);
    const tailMesh = new THREE.Mesh(parts.tailGeometry, this.tailMaterial);
    const indicatorMesh = new THREE.Mesh(parts.indicatorGeometry, this.indicatorMaterial);
    const glassMesh = new THREE.Mesh(parts.glassGeometry, parts.glassMaterial);
    const roofMesh = new THREE.Mesh(parts.roofGeometry, parts.roofMaterial);
    glassMesh.castShadow = true;
    roofMesh.castShadow = true;
    this.chassis.add(
      glassMesh,
      roofMesh,
      this.leftHeadMesh,
      tailMesh,
      indicatorMesh,
      this.crackMesh,
      ...this.scuffMeshes,
      ...this.dentMeshes,
    );
    this.applyNight();
  }

  /** 0 = day, 1 = full night. Brightens lamps and lets brake lamps glow. */
  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    this.applyNight();
  }

  get stage(): string {
    return damageStage(this.damageLevelValue >= 4 ? 0 : this.damageFromLevel(this.damageLevelValue));
  }

  override reset(): void {
    super.reset();
    this.setDamageLevel(0);
    this.brakeGlow = 0;
    this.applyNight();
  }

  override update(
    dt: number,
    alpha: number,
    previousX: number,
    x: number,
    state: VehicleVisualState,
  ): void {
    super.update(dt, alpha, previousX, x, state);
    const braking = state.brake > 0 && state.speed > 1;
    this.brakeGlow += ((braking ? 1 : 0) - this.brakeGlow) * Math.min(1, dt * 14);
    this.applyNight();
    if (state.damage !== undefined) {
      const level = damageLevel(state.damage);
      if (level !== this.damageLevelValue) this.setDamageLevel(level);
    }
  }

  private damageFromLevel(level: number): number {
    return [100, 90, 60, 30, 10][level] ?? 100;
  }

  private setDamageLevel(level: number): void {
    this.damageLevelValue = level;
    // Light: scuffs and scratches on the flanks and rear bumper.
    for (let i = 0; i < this.scuffMeshes.length; i++) {
      this.scuffMeshes[i].visible = level >= 1 && i < 2 + level * 2;
    }
    // Moderate: dents appear on the doors and fenders.
    for (let i = 0; i < this.dentMeshes.length; i++) {
      this.dentMeshes[i].visible = level >= 2 && i < 1 + (level - 2) * 2;
    }
    // Severe: cracked windscreen and the left headlight breaks.
    this.crackMesh.visible = level >= 3;
    // Critical: both front lamps dim and the chassis sags on its suspension.
    this.chassis.position.y = level >= 4 ? -0.035 : level >= 3 ? -0.02 : 0;
    this.applyNight();
  }

  private applyNight(): void {
    const n = this.nightFactor;
    const level = this.damageLevelValue;
    const glow = 0.85 + 0.35 * n;
    // Right headlight stays lit until critical damage; left breaks at severe.
    if (level >= 4) {
      this.headMaterial.color.setRGB(0.28 * glow, 0.27 * glow, 0.25 * glow);
    } else {
      this.headMaterial.color.setRGB(1.0 * glow, 0.94 * glow, 0.8 * glow);
    }
    if (level >= 3) {
      this.leftHeadMaterial.color.setRGB(0.2, 0.2, 0.2);
    } else {
      this.leftHeadMaterial.color.setRGB(1.0 * glow, 0.94 * glow, 0.8 * glow);
    }
    const tailBase = 0.66 + 0.34 * n;
    const boost = 1 + this.brakeGlow * (1.2 + 0.8 * n);
    this.tailMaterial.color.setRGB(
      Math.min(2.6, 1.0 * tailBase * boost),
      Math.min(2.2, 0.16 * tailBase * boost),
      Math.min(2.0, 0.12 * tailBase * boost),
    );
    this.indicatorMaterial.color.setRGB(1.1, 0.55, 0.1);
  }
}

const BODY_STATIONS: readonly LoftStation[] = [
  { z: -2.25, wB: 0.72, wT: 0.66, yB: 0.3, yT: 0.52 },
  { z: -2.12, wB: 0.86, wT: 0.8, yB: 0.24, yT: 0.6 },
  { z: -1.7, wB: 0.92, wT: 0.88, yB: 0.2, yT: 0.7 },
  { z: -1.05, wB: 0.95, wT: 0.92, yB: 0.18, yT: 0.82 },
  { z: -0.35, wB: 0.95, wT: 0.9, yB: 0.18, yT: 0.88 },
  { z: 0.55, wB: 0.95, wT: 0.9, yB: 0.18, yT: 0.9 },
  { z: 1.35, wB: 0.93, wT: 0.88, yB: 0.2, yT: 0.92 },
  { z: 1.9, wB: 0.86, wT: 0.82, yB: 0.24, yT: 0.9 },
  { z: 2.2, wB: 0.76, wT: 0.74, yB: 0.3, yT: 0.82 },
  { z: 2.3, wB: 0.62, wT: 0.6, yB: 0.36, yT: 0.74 },
];

const CABIN_STATIONS: readonly LoftStation[] = [
  { z: -0.62, wB: 0.8, wT: 0.7, yB: 0.84, yT: 0.97 },
  { z: -0.1, wB: 0.82, wT: 0.68, yB: 0.84, yT: 1.26 },
  { z: 0.55, wB: 0.83, wT: 0.68, yB: 0.84, yT: 1.31 },
  { z: 1.2, wB: 0.8, wT: 0.66, yB: 0.84, yT: 1.26 },
  { z: 1.62, wB: 0.74, wT: 0.62, yB: 0.86, yT: 1.04 },
];

/** Original procedural sports coupe, "Pursuit GT". */
export function createPlayerCarVisual(blobShadow?: BlobShadowKit): CarVisualHandle {
  const width = BALANCE.player.width;
  const length = BALANCE.player.length;
  const half = width / 2;

  const bodyLoft = loftBody(BODY_STATIONS);
  bodyLoft.deleteAttribute('uv');
  const paintParts: THREE.BufferGeometry[] = [bodyLoft];
  // Rear spoiler wing, struts and end plates.
  paintParts.push(plainBox(1.54, 0.055, 0.26, 0, 1.0, 2.12));
  paintParts.push(plainBox(0.07, 0.16, 0.12, 0.56, 0.9, 2.1));
  paintParts.push(plainBox(0.07, 0.16, 0.12, -0.56, 0.9, 2.1));
  paintParts.push(plainBox(0.05, 0.14, 0.2, 0.77, 1.0, 2.12));
  paintParts.push(plainBox(0.05, 0.14, 0.2, -0.77, 1.0, 2.12));
  // Side mirrors and a small roof scoop.
  paintParts.push(plainBox(0.19, 0.075, 0.12, half + 0.08, 0.99, -0.42));
  paintParts.push(plainBox(0.19, 0.075, 0.12, -half - 0.08, 0.99, -0.42));
  paintParts.push(plainBox(0.42, 0.07, 0.42, 0, 1.31, -0.25));
  const paintGeometry = mergeParts(paintParts);

  // Cabin glass shell and roof skin.
  const cabin = loftBody(CABIN_STATIONS);
  cabin.deleteAttribute('uv');
  const glassGeometry = mergeParts([cabin]);
  const roof = loftBody([
    { z: -0.05, wB: 0.68, wT: 0.66, yB: 1.255, yT: 1.285 },
    { z: 0.55, wB: 0.68, wT: 0.66, yB: 1.3, yT: 1.33 },
    { z: 1.2, wB: 0.66, wT: 0.64, yB: 1.25, yT: 1.28 },
  ]);
  roof.deleteAttribute('uv');
  const roofGeometry = mergeParts([roof]);

  const detailGeometry = mergeParts([
    // A, B and C pillars in dark trim.
    beamYZ(0.74, 0.92, -0.55, 1.25, 0.06, 0.045, 0.045, VISUAL.interceptorBlack),
    beamYZ(-0.74, 0.92, -0.55, 1.25, 0.06, 0.045, 0.045, VISUAL.interceptorBlack),
    beamYZ(0.76, 0.9, 0.5, 1.28, 0.56, 0.04, 0.06, VISUAL.interceptorBlack),
    beamYZ(-0.76, 0.9, 0.5, 1.28, 0.56, 0.04, 0.06, VISUAL.interceptorBlack),
    beamYZ(0.72, 0.94, 1.18, 1.2, 1.6, 0.05, 0.07, VISUAL.interceptorBlack),
    beamYZ(-0.72, 0.94, 1.18, 1.2, 1.6, 0.05, 0.07, VISUAL.interceptorBlack),
    // Side skirts, splitter, diffuser, grille and intakes.
    boxPart(0.06, 0.12, 2.5, half + 0.005, 0.2, 0.05, VISUAL.interceptorBlack),
    boxPart(0.06, 0.12, 2.5, -half - 0.005, 0.2, 0.05, VISUAL.interceptorBlack),
    boxPart(1.74, 0.045, 0.28, 0, 0.185, -2.18, VISUAL.interceptorBlack),
    boxPart(1.56, 0.2, 0.08, 0, 0.34, 2.27, VISUAL.interceptorBlack),
    boxPart(1.2, 0.16, 0.05, 0, 0.36, -2.285, VISUAL.interceptorBlack),
    boxPart(0.94, 0.13, 0.05, 0, 0.5, -2.27, '#101216'),
    boxPart(0.3, 0.14, 0.06, 0.72, 0.4, -2.24, '#0d0e11'),
    boxPart(0.3, 0.14, 0.06, -0.72, 0.4, -2.24, '#0d0e11'),
    // Hood vents.
    boxPart(0.36, 0.025, 0.42, 0.38, 0.725, -1.25, '#0e1013'),
    boxPart(0.36, 0.025, 0.42, -0.38, 0.725, -1.25, '#0e1013'),
    // Wheel arch lips.
    archLip(half + 0.005, 0.33, -1.42, 0.42, 0.03, VISUAL.interceptorBlack),
    archLip(-half - 0.005, 0.33, -1.42, 0.42, 0.03, VISUAL.interceptorBlack),
    archLip(half + 0.005, 0.33, 1.42, 0.42, 0.03, VISUAL.interceptorBlack),
    archLip(-half - 0.005, 0.33, 1.42, 0.42, 0.03, VISUAL.interceptorBlack),
    // Brake calipers behind the spokes.
    boxPart(0.07, 0.16, 0.1, 0.74, 0.35, -1.56, '#D2332B'),
    boxPart(0.07, 0.16, 0.1, -0.74, 0.35, -1.56, '#D2332B'),
    boxPart(0.07, 0.16, 0.1, 0.74, 0.35, 1.28, '#D2332B'),
    boxPart(0.07, 0.16, 0.1, -0.74, 0.35, 1.28, '#D2332B'),
    // Rear plate and twin exhaust tips.
    boxPart(0.44, 0.12, 0.03, 0, 0.56, 2.315, '#C9CED6'),
    cylinderPart(0.055, 0.16, 0.4, 0.3, 2.33, '#9BA1A9', 'z', 10),
    cylinderPart(0.055, 0.16, -0.4, 0.3, 2.33, '#9BA1A9', 'z', 10),
    cylinderPart(0.04, 0.02, 0.4, 0.3, 2.415, '#111214', 'z', 10),
    cylinderPart(0.04, 0.02, -0.4, 0.3, 2.415, '#111214', 'z', 10),
  ]);

  const headMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.headlight, toneMapped: false });
  const leftHeadMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.headlight, toneMapped: false });
  const tailMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.tailLight, toneMapped: false });
  const indicatorMaterial = new THREE.MeshBasicMaterial({ color: '#FF8C1F', toneMapped: false });

  // Right lamp group and indicator (left lamp group is a separate controlled mesh).
  const rightHeadGeometry = mergeParts([
    boxPart(0.44, 0.075, 0.06, 0.55, 0.55, -2.245, '#ffffff'),
    boxPart(0.18, 0.045, 0.05, 0.72, 0.44, -2.235, '#ffffff'),
  ]);
  rightHeadGeometry.userData.material = headMaterial;
  const leftHeadGeometry = mergeParts([
    boxPart(0.44, 0.075, 0.06, -0.55, 0.55, -2.245, '#ffffff'),
    boxPart(0.18, 0.045, 0.05, -0.72, 0.44, -2.235, '#ffffff'),
  ]);
  leftHeadGeometry.userData.material = leftHeadMaterial;
  const tailGeometry = mergeParts([
    boxPart(0.56, 0.075, 0.05, 0.5, 0.71, 2.3, '#ffffff'),
    boxPart(0.56, 0.075, 0.05, -0.5, 0.71, 2.3, '#ffffff'),
    boxPart(0.36, 0.035, 0.05, 0.52, 0.76, 2.285, '#ffffff'),
    boxPart(0.36, 0.035, 0.05, -0.52, 0.76, 2.285, '#ffffff'),
  ]);
  tailGeometry.userData.material = tailMaterial;
  const indicatorGeometry = mergeParts([
    boxPart(0.16, 0.04, 0.05, 0.78, 0.5, -2.19, '#ffffff'),
    boxPart(0.16, 0.04, 0.05, -0.78, 0.5, -2.19, '#ffffff'),
  ]);
  indicatorGeometry.userData.material = indicatorMaterial;

  const wheelRadius = 0.35;
  const wheelGeometry = createDetailedWheel(wheelRadius, 0.27, 5);

  // Damage decals (two small canvas textures).
  const scuffTexture = createScuffTexture();
  const crackTexture = createCrackTexture();
  const scuffMaterial = new THREE.MeshBasicMaterial({
    map: scuffTexture ?? undefined,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const dentMaterial = new THREE.MeshBasicMaterial({
    map: scuffTexture ?? undefined,
    transparent: true,
    depthWrite: false,
    opacity: 0.95,
    color: '#8e8e94',
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const crackMaterial = new THREE.MeshBasicMaterial({
    map: crackTexture ?? undefined,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const scuffGeometry = new THREE.PlaneGeometry(0.75, 0.6);
  const scuffMeshes: THREE.Mesh[] = [];
  const scuffPlacements: Array<[number, number, number, number, number]> = [
    [half + 0.012, 0.56, -1.15, Math.PI / 2, 0.2],
    [-half - 0.012, 0.54, 0.35, -Math.PI / 2, -0.25],
    [half + 0.012, 0.5, 0.95, Math.PI / 2, -0.35],
    [-half - 0.012, 0.52, -0.95, -Math.PI / 2, 0.3],
    [0.3, 0.8, 2.27, 0, 0],
    [-0.35, 0.79, 2.27, 0, 0],
    [half + 0.013, 0.52, 1.7, Math.PI / 2, 0.15],
    [-half - 0.013, 0.5, -1.6, -Math.PI / 2, -0.15],
  ];
  for (const [x, y, z, rotY, rotZ] of scuffPlacements) {
    const mesh = new THREE.Mesh(scuffGeometry, scuffMaterial);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, rotY, rotZ);
    mesh.renderOrder = 2;
    mesh.visible = false;
    scuffMeshes.push(mesh);
  }
  const dentGeometry = new THREE.PlaneGeometry(0.6, 0.42);
  const dentMeshes: THREE.Mesh[] = [];
  const dentPlacements: Array<[number, number, number, number]> = [
    [half + 0.014, 0.5, -0.35, Math.PI / 2],
    [-half - 0.014, 0.48, 1.0, -Math.PI / 2],
    [half + 0.014, 0.46, 1.65, Math.PI / 2],
  ];
  for (const [x, y, z, rotY] of dentPlacements) {
    const mesh = new THREE.Mesh(dentGeometry, dentMaterial);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, rotY, 0);
    mesh.renderOrder = 3;
    mesh.visible = false;
    dentMeshes.push(mesh);
  }
  const crackGeometry = new THREE.PlaneGeometry(1.18, 0.62);
  const crackMesh = new THREE.Mesh(crackGeometry, crackMaterial);
  crackMesh.position.set(0.02, 1.105, -0.36);
  crackMesh.rotation.set(-0.62, 0, 0.04);
  crackMesh.renderOrder = 4;
  crackMesh.visible = false;

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: VISUAL.playerBlue,
    metalness: 0.72,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35,
  });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: '#0b1119',
    metalness: 0.4,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
  });
  const roofMaterial = new THREE.MeshPhysicalMaterial({
    color: VISUAL.playerDeepBlue,
    metalness: 0.7,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.3,
  });
  const detailMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.3,
  });
  const wheelMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.45,
  });

  const owned: Array<{ dispose(): void } | null> = [
    paintGeometry,
    roofGeometry,
    glassGeometry,
    detailGeometry,
    rightHeadGeometry,
    leftHeadGeometry,
    tailGeometry,
    indicatorGeometry,
    wheelGeometry,
    paintMaterial,
    glassMaterial,
    roofMaterial,
    detailMaterial,
    headMaterial,
    leftHeadMaterial,
    tailMaterial,
    indicatorMaterial,
    wheelMaterial,
    scuffGeometry,
    scuffMaterial,
    dentGeometry,
    dentMaterial,
    crackGeometry,
    crackMaterial,
    scuffTexture,
    crackTexture,
  ];

  const visual = new PlayerCarVisual({
    paintGeometry,
    detailGeometry,
    lightGeometry: rightHeadGeometry,
    wheelGeometry,
    wheelPositions: [
      { x: 0.86, y: wheelRadius, z: -1.42 },
      { x: -0.86, y: wheelRadius, z: -1.42 },
      { x: 0.86, y: wheelRadius, z: 1.42 },
      { x: -0.86, y: wheelRadius, z: 1.42 },
    ],
    paintMaterial,
    detailMaterial,
    lightMaterial: headMaterial,
    wheelMaterial,
    wheelRadius,
    wheelSteerAngle: 0.32,
    blobShadow: blobShadow ? { kit: blobShadow, width, length } : undefined,
    ownedResources: owned.filter((r): r is { dispose(): void } => r !== null),
    leftHeadGeometry,
    tailGeometry,
    indicatorGeometry,
    glassGeometry,
    glassMaterial,
    roofGeometry,
    roofMaterial,
    scuffMeshes,
    dentMeshes,
    crackMesh,
  });

  return { visual, dispose: () => visual.dispose() };
}
