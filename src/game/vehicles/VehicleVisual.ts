import * as THREE from 'three';
import { approachExp, clamp, lerp } from '../core/math';
import type { BlobShadowKit } from '../render/BlobShadow';

export interface VehicleVisualState {
  speed: number;
  steer: number;
  throttle: number;
  brake: number;
  nitroActive: boolean;
}

export interface VehicleVisualParts {
  paintGeometry: THREE.BufferGeometry;
  detailGeometry?: THREE.BufferGeometry | null;
  lightGeometry?: THREE.BufferGeometry | null;
  wheelGeometry?: THREE.BufferGeometry | null;
  wheelPositions?: ReadonlyArray<{ x: number; y: number; z: number }>;
  paintMaterial: THREE.Material;
  detailMaterial?: THREE.Material | null;
  lightMaterial?: THREE.Material | null;
  wheelMaterial?: THREE.Material | null;
  wheelRadius?: number;
  wheelSteerAngle?: number;
  /** Set when this visual owns its GPU resources and should dispose them itself. */
  ownedResources?: Array<{ dispose(): void }>;
  /** Shared blob shadow shown on profiles without real shadows. */
  blobShadow?: { kit: BlobShadowKit; width: number; length: number };
}

/**
 * Visual car: one merged paint mesh, optional detail and light meshes, and optional
 * animated wheels. Visual body roll, pitch and yaw never change the gameplay collision box.
 */
export class VehicleVisual {
  readonly root = new THREE.Group();
  private readonly chassis = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly blobMesh: THREE.Mesh | null = null;
  private readonly wheelRadius: number;
  private readonly wheelSteerAngle: number;
  private readonly ownedResources: Array<{ dispose(): void }>;

  private wheelRoll = 0;
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private currentX = 0;

  constructor(parts: VehicleVisualParts) {
    this.root.name = 'vehicle';
    this.root.add(this.chassis);
    this.wheelRadius = parts.wheelRadius ?? 0.36;
    this.wheelSteerAngle = parts.wheelSteerAngle ?? 0.3;
    this.ownedResources = parts.ownedResources ?? [];

    const paint = new THREE.Mesh(parts.paintGeometry, parts.paintMaterial);
    paint.castShadow = true;
    paint.receiveShadow = false;
    this.chassis.add(paint);

    if (parts.detailGeometry && parts.detailMaterial) {
      const details = new THREE.Mesh(parts.detailGeometry, parts.detailMaterial);
      details.castShadow = true;
      this.chassis.add(details);
    }

    if (parts.lightGeometry && parts.lightMaterial) {
      const lights = new THREE.Mesh(parts.lightGeometry, parts.lightMaterial);
      lights.castShadow = false;
      this.chassis.add(lights);
    }

    if (parts.wheelGeometry && parts.wheelMaterial && parts.wheelPositions) {
      for (const pos of parts.wheelPositions) {
        const wheel = new THREE.Mesh(parts.wheelGeometry, parts.wheelMaterial);
        wheel.position.set(pos.x, pos.y, pos.z);
        wheel.rotation.order = 'YXZ';
        wheel.castShadow = true;
        this.wheels.push(wheel);
        this.root.add(wheel);
      }
    }

    if (parts.blobShadow) {
      const blob = new THREE.Mesh(parts.blobShadow.kit.geometry, parts.blobShadow.kit.material);
      blob.scale.set(parts.blobShadow.width * 1.2, 1, parts.blobShadow.length * 1.12);
      blob.position.y = 0.025;
      blob.renderOrder = 1;
      blob.visible = false;
      this.blobMesh = blob;
      this.root.add(blob);
    }
  }

  /** Blob shadows are visible only when real shadow maps are off (Low profile). */
  setBlobVisible(visible: boolean): void {
    if (this.blobMesh) this.blobMesh.visible = visible;
  }

  reset(): void {
    this.wheelRoll = 0;
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.currentX = 0;
    this.root.position.set(0, 0, 0);
    this.chassis.rotation.set(0, 0, 0);
    for (const wheel of this.wheels) wheel.rotation.set(0, 0, 0);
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

    const speedRatio = clamp(state.speed / 66.7, 0, 1.2);
    const targetRoll = state.steer * 0.055 * Math.min(1, speedRatio);
    const targetPitch = state.nitroActive
      ? 0.035
      : state.brake > 0 && state.speed > 4
        ? -0.045
        : state.throttle > 0
          ? 0.018
          : 0;
    this.roll = approachExp(this.roll, targetRoll, dt, 0.09);
    this.pitch = approachExp(this.pitch, targetPitch, dt, 0.12);
    this.yaw = approachExp(this.yaw, -state.steer * 0.05, dt, 0.1);
    this.chassis.rotation.set(this.pitch, this.yaw, this.roll);

    if (this.wheels.length > 0) {
      this.wheelRoll -= (state.speed / this.wheelRadius) * dt;
      const steerAngle = -state.steer * this.wheelSteerAngle;
      for (const wheel of this.wheels) {
        wheel.rotation.y = wheel.position.z < 0 ? steerAngle : 0;
        wheel.rotation.x = this.wheelRoll;
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    this.chassis.clear();
    this.wheels.length = 0;
    for (const resource of this.ownedResources) resource.dispose();
    this.ownedResources.length = 0;
  }
}
