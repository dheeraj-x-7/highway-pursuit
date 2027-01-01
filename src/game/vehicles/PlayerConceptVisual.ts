import * as THREE from 'three';
import { HANDLING } from '../config/balance';
import { VISUAL } from '../config/visuals';
import { approachExp, clamp, lerp } from '../core/math';
import type { BlobShadowKit } from '../render/BlobShadow';
import { damageLevel, damageStage } from '../systems/damage';
import type { PlayerVisual, VehicleVisualState } from './VehicleVisual';
import { VehicleDent, type DentImpact } from './VehicleDent';
import { VehicleScars } from './VehicleScars';
import { createCrackTexture, createScuffTexture } from './vehicleTextures';

/** Tyre radius of the optimised player GLB (meters), from scripts/optimize-player-model.mjs. */
const WHEEL_RADIUS = 0.385;
const WHEEL_STEER_ANGLE = 0.3;
const CAR_WIDTH = 2.1;
const CAR_LENGTH = 4.36;

interface Wheel {
  node: THREE.Object3D;
  front: boolean;
}

interface Decal {
  mesh: THREE.Mesh;
  threshold: number;
}

/**
 * Licensed player sports car ("Pursuit GT"). Wraps the optimised CarConcept GLB
 * (CC-BY 4.0, see docs/ASSET_LICENSES.md) with game materials, rolling and steering wheel
 * nodes, night and brake lamps and raycast-placed damage decals.
 */
export class PlayerConceptVisual implements PlayerVisual {
  readonly root = new THREE.Group();
  private readonly chassis = new THREE.Group();
  private readonly wheels: Wheel[] = [];
  private readonly paintMaterial: THREE.MeshPhysicalMaterial;
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedTextures: Array<{ dispose(): void }> = [];
  private readonly headMaterial: THREE.MeshBasicMaterial;
  private readonly tailMaterial: THREE.MeshBasicMaterial;
  private readonly indicatorMaterial: THREE.MeshBasicMaterial;
  private readonly scuffDecals: Decal[] = [];
  private readonly dentDecals: Decal[] = [];
  private readonly crackDecal: Decal;
  private readonly blobMesh: THREE.Mesh | null = null;
  /** Per-instance deformable copy of the painted body mesh (source GLB stays untouched). */
  private dent: VehicleDent | null = null;
  private readonly scars: VehicleScars;

  private wheelRoll = 0;
  private rearWheelRoll = 0;
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private suspension = 0;
  private damageOffset = 0;
  private nightFactor = 0;
  private damageLevelValue = 0;
  private brakeGlow = 0;
  private currentX = 0;

  constructor(model: THREE.Group, blobShadow?: BlobShadowKit) {
    this.root.name = 'player';
    this.root.add(this.chassis);

    this.paintMaterial = new THREE.MeshPhysicalMaterial({
      color: VISUAL.playerBlue,
      metalness: 0.72,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    });
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#0a1018',
      metalness: 0.45,
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.2,
    });
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: '#15171b',
      metalness: 0.25,
      roughness: 0.58,
    });
    const chromeMaterial = new THREE.MeshStandardMaterial({
      color: '#c4c9d0',
      metalness: 0.95,
      roughness: 0.18,
    });
    const rimMaterial = new THREE.MeshStandardMaterial({
      color: '#b4b9c2',
      metalness: 0.88,
      roughness: 0.28,
    });
    const tireMaterial = new THREE.MeshStandardMaterial({
      color: '#0d0e10',
      metalness: 0,
      roughness: 0.94,
    });
    const discMaterial = new THREE.MeshStandardMaterial({
      color: '#7c828b',
      metalness: 0.85,
      roughness: 0.42,
    });
    const caliperMaterial = new THREE.MeshStandardMaterial({
      color: '#d2332b',
      metalness: 0.3,
      roughness: 0.38,
    });
    const plateMaterial = new THREE.MeshStandardMaterial({
      color: '#d7dbe0',
      metalness: 0.1,
      roughness: 0.55,
    });
    this.headMaterial = new THREE.MeshBasicMaterial({
      color: VISUAL.headlight,
      toneMapped: false,
    });
    this.tailMaterial = new THREE.MeshBasicMaterial({
      color: VISUAL.tailLight,
      toneMapped: false,
    });
    this.indicatorMaterial = new THREE.MeshBasicMaterial({
      color: '#FF8C1F',
      toneMapped: false,
    });
    const byName = new Map<string, THREE.Material>([
      ['paint', this.paintMaterial],
      ['glass', glassMaterial],
      ['trim', trimMaterial],
      ['chrome', chromeMaterial],
      ['rim', rimMaterial],
      ['tire', tireMaterial],
      ['disc', discMaterial],
      ['caliper', caliperMaterial],
      ['plate', plateMaterial],
      ['headlight', this.headMaterial],
      ['brakelight', this.tailMaterial],
      ['signallight', this.indicatorMaterial],
    ]);
    this.ownedMaterials.push(
      this.paintMaterial,
      glassMaterial,
      trimMaterial,
      chromeMaterial,
      rimMaterial,
      tireMaterial,
      discMaterial,
      caliperMaterial,
      plateMaterial,
      this.headMaterial,
      this.tailMaterial,
      this.indicatorMaterial,
    );

    const emissiveKeys = new Set(['headlight', 'brakelight', 'signallight']);
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const loadedMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const key = loadedMaterial?.name ?? '';
      const replacement = byName.get(key);
      if (replacement) mesh.material = replacement;
      if (loadedMaterial && !byName.has(key)) loadedMaterial.dispose();
      mesh.castShadow = !emissiveKeys.has(key);
      mesh.receiveShadow = false;
      const sourceGeometry = mesh.geometry as THREE.BufferGeometry | undefined;
      if (sourceGeometry) {
        this.ownedGeometries.push(sourceGeometry);
        // Only the painted body shell deforms. Glass, lights, trim and wheels stay as-is.
        if (mesh.name === 'Body_paint') {
          this.dent = new VehicleDent(sourceGeometry);
          mesh.geometry = this.dent.geometry;
        }
      }
    });

    for (const name of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
      const node = model.getObjectByName(name);
      if (!node) continue;
      node.rotation.order = 'YXZ';
      this.wheels.push({ node, front: name.startsWith('WheelFront') });
    }

    this.chassis.add(model);
    this.scars = new VehicleScars(this.chassis);
    model.updateMatrixWorld(true);

    // Raycast-placed damage decals sit flush on the real body surface.
    const paintTargets = this.collectTargets(model, 'paint');
    const glassTargets = this.collectTargets(model, 'glass');
    const scuffTexture = createScuffTexture();
    const crackTexture = createCrackTexture();
    const scuffMaterial = new THREE.MeshBasicMaterial({
      map: scuffTexture ?? undefined,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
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
    if (scuffTexture) this.ownedTextures.push(scuffTexture);
    if (crackTexture) this.ownedTextures.push(crackTexture);
    const scuffGeometry = new THREE.PlaneGeometry(0.55, 0.42);
    const dentGeometry = new THREE.PlaneGeometry(0.46, 0.32);
    const crackGeometry = new THREE.PlaneGeometry(1.0, 0.52);
    this.ownedMaterials.push(scuffMaterial, dentMaterial, crackMaterial);
    this.ownedGeometries.push(scuffGeometry, dentGeometry, crackGeometry);

    const sideSamples: Array<[number, number, number, number]> = [
      [-1, 0.5, -1.1, 0.15],
      [1, 0.52, -0.2, -0.2],
      [1, 0.48, 0.75, 0.25],
      [-1, 0.5, 1.05, -0.1],
      [-1, 0.58, 1.75, 0.2],
      [1, 0.56, 1.8, -0.15],
      [1, 0.46, -1.35, 0.1],
      [-1, 0.46, -0.55, -0.12],
    ];
    sideSamples.forEach(([side, y, z, roll], index) => {
      const decal = this.placeDecal(
        new THREE.Vector3(side * 3, y + 0.35, z),
        new THREE.Vector3(-side, -0.12, 0),
        paintTargets,
        scuffGeometry,
        scuffMaterial,
        index + 1,
        2,
      );
      if (decal) {
        decal.mesh.rotateZ(roll);
        this.scuffDecals.push({ mesh: decal.mesh, threshold: index < 4 ? 1 : 2 });
      }
    });
    const dentSamples: Array<[number, number, number]> = [
      [-1, 0.52, 0.3],
      [1, 0.5, 1.25],
      [-1, 0.55, -1.55],
    ];
    dentSamples.forEach(([side, y, z], index) => {
      const decal = this.placeDecal(
        new THREE.Vector3(side * 3, y + 0.25, z),
        new THREE.Vector3(-side, -0.1, 0),
        paintTargets,
        dentGeometry,
        dentMaterial,
        index * 2 + 1,
        3,
      );
      if (decal) this.dentDecals.push({ mesh: decal.mesh, threshold: index === 0 ? 2 : 3 });
    });
    const crack = this.placeDecal(
      new THREE.Vector3(0.1, 1.75, -1.9),
      new THREE.Vector3(-0.03, -0.72, 0.7),
      glassTargets,
      crackGeometry,
      crackMaterial,
      40,
      4,
    );
    this.crackDecal = crack ?? {
      mesh: this.makeFallbackMesh(crackGeometry, crackMaterial, new THREE.Vector3(0, 1.03, -0.62), new THREE.Euler(-0.62, 0, 0.04)),
      threshold: 3,
    };

    if (blobShadow) {
      const blob = new THREE.Mesh(blobShadow.geometry, blobShadow.material);
      blob.scale.set(CAR_WIDTH * 1.2, 1, CAR_LENGTH * 1.12);
      blob.position.y = 0.025;
      blob.renderOrder = 1;
      blob.visible = false;
      this.blobMesh = blob;
      this.root.add(blob);
    }

    this.applyLamps();
  }

  get stage(): string {
    const probes = [100, 90, 60, 30, 10];
    return damageStage(probes[this.damageLevelValue] ?? 100);
  }

  setBlobVisible(visible: boolean): void {
    if (this.blobMesh) this.blobMesh.visible = visible;
  }

  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    this.applyLamps();
  }

  /** Applies a localized collision dent in model space (front = -Z). */
  applyDent(impact: DentImpact): boolean {
    if (!this.dent) return false;
    const record = this.dent.applyDent(impact);
    if (!record) return false;
    if (record.scar) this.scars.add(record.scar, impact.strength);
    return true;
  }

  reset(): void {
    this.dent?.reset();
    this.scars.reset();
    this.wheelRoll = 0;
    this.rearWheelRoll = 0;
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.suspension = 0;
    this.damageOffset = 0;
    this.currentX = 0;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.chassis.rotation.set(0, 0, 0);
    this.chassis.position.set(0, 0, 0);
    for (const wheel of this.wheels) wheel.node.rotation.set(0, 0, 0);
    this.brakeGlow = 0;
    this.setDamageLevel(0);
  }

  update(
    dt: number,
    alpha: number,
    previousX: number,
    x: number,
    state: VehicleVisualState,
  ): void {
    this.currentX = lerp(previousX, x, alpha);
    this.root.position.x = this.currentX;
    this.root.position.z = 0;
    // The actual heading rotates the whole car; steering no longer fakes a yaw angle.
    this.root.rotation.y = -(state.heading ?? 0);

    const lateralAccel = state.lateralAccel ?? 0;
    const lateralT = clamp(lateralAccel / HANDLING.maxLateralAccel, -1, 1);
    const longitudinalAccel = state.longitudinalAccel;
    const targetRoll = lateralT * 0.055 + (state.impactRoll ?? 0);
    const targetPitch =
      (longitudinalAccel !== undefined
        ? longitudinalAccel >= 0
          ? clamp(longitudinalAccel / HANDLING.acceleration, 0, 1) * 0.026
          : clamp(longitudinalAccel / HANDLING.braking, -1, 0) * 0.045
        : state.nitroActive
          ? 0.032
          : state.brake > 0 && state.speed > 4
            ? -0.045
            : state.throttle > 0
              ? 0.016
              : 0) + (state.impactPitch ?? 0);
    this.roll = approachExp(this.roll, targetRoll, dt, 0.09);
    this.pitch = approachExp(this.pitch, targetPitch, dt, 0.12);
    this.yaw = approachExp(this.yaw, 0, dt, 0.1);
    this.chassis.rotation.set(this.pitch, this.yaw, this.roll);

    // Suspension: a small squat/dive response that rebounds smoothly. The GLB wheels live
    // inside the chassis, so the offset stays tiny to keep tyre contact on the road.
    const suspensionTarget = -(
      Math.abs(lateralT) * 0.008 +
      clamp(Math.abs(longitudinalAccel ?? 0) / HANDLING.braking, 0, 1) * 0.006
    );
    this.suspension = approachExp(this.suspension, suspensionTarget, dt, 0.1);
    this.chassis.position.y = this.damageOffset + this.suspension;

    const handbrake = state.handbrake === true;
    const rollDelta = (state.speed / WHEEL_RADIUS) * dt;
    this.wheelRoll -= rollDelta;
    if (!handbrake) this.rearWheelRoll -= rollDelta;
    const steerAngle = -(state.steeringAngle ?? state.steer * WHEEL_STEER_ANGLE);
    for (const wheel of this.wheels) {
      wheel.node.rotation.y = wheel.front ? steerAngle : 0;
      // The handbrake locks the rear wheels while the fronts keep rolling.
      wheel.node.rotation.x = wheel.front ? this.wheelRoll : this.rearWheelRoll;
    }

    const braking =
      (state.brake > 0 && state.speed > 1) || (handbrake && Math.abs(state.speed) > 1);
    this.brakeGlow += ((braking ? 1 : 0) - this.brakeGlow) * Math.min(1, dt * 14);
    if (state.damage !== undefined) {
      const level = damageLevel(state.damage);
      if (level !== this.damageLevelValue) this.setDamageLevel(level);
    }
    this.applyLamps();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    this.chassis.clear();
    this.wheels.length = 0;
    this.dent?.dispose();
    this.dent = null;
    this.scars.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    this.ownedGeometries.length = 0;
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedMaterials.length = 0;
    for (const texture of this.ownedTextures) texture.dispose();
    this.ownedTextures.length = 0;
  }

  private collectTargets(model: THREE.Group, key: string): THREE.Mesh[] {
    // Material names are replaced by our own, so match the optimiser's mesh node names.
    const suffix = `_${key}`;
    const targets: THREE.Mesh[] = [];
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.name.endsWith(suffix)) targets.push(mesh);
    });
    return targets;
  }

  private placeDecal(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    targets: THREE.Mesh[],
    geometry: THREE.PlaneGeometry,
    material: THREE.Material,
    seed: number,
    renderOrder: number,
  ): Decal | null {
    if (targets.length === 0) return null;
    const raycaster = new THREE.Raycaster(origin, direction.clone().normalize(), 0.01, 12);
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(hit.point).addScaledVector(hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1), 0.012);
    const up = Math.abs(hit.face ? hit.face.normal.y : 0) > 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
    const helper = new THREE.Object3D();
    helper.position.copy(mesh.position);
    helper.up.copy(up);
    helper.lookAt(mesh.position.clone().add(normal));
    mesh.quaternion.copy(helper.quaternion);
    void seed;
    mesh.renderOrder = renderOrder;
    mesh.visible = false;
    this.chassis.add(mesh);
    return { mesh, threshold: 1 };
  }

  private makeFallbackMesh(
    geometry: THREE.PlaneGeometry,
    material: THREE.Material,
    position: THREE.Vector3,
    rotation: THREE.Euler,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.rotation.copy(rotation);
    mesh.renderOrder = 4;
    mesh.visible = false;
    this.chassis.add(mesh);
    return mesh;
  }

  private setDamageLevel(level: number): void {
    this.damageLevelValue = level;
    for (const decal of this.scuffDecals) decal.mesh.visible = level >= decal.threshold;
    for (const decal of this.dentDecals) decal.mesh.visible = level >= decal.threshold;
    this.crackDecal.mesh.visible = level >= 3;
    this.damageOffset = level >= 4 ? -0.03 : level >= 3 ? -0.016 : 0;
    this.chassis.position.y = this.damageOffset + this.suspension;
    this.applyLamps();
  }

  private applyLamps(): void {
    const n = this.nightFactor;
    const level = this.damageLevelValue;
    const glow = 0.85 + 0.35 * n;
    // Severe damage dims the headlights; critical damage almost kills them.
    const headDamage = level >= 4 ? 0.16 : level >= 3 ? 0.42 : 1;
    this.headMaterial.color.setRGB(1.0 * glow * headDamage, 0.94 * glow * headDamage, 0.8 * glow * headDamage);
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

export function createPlayerConceptVisual(
  scene: THREE.Group,
  blobShadow?: BlobShadowKit,
): PlayerConceptVisual {
  return new PlayerConceptVisual(scene, blobShadow);
}
