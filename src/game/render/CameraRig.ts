import * as THREE from 'three';
import { CAMERA } from '../config/graphicsProfiles';
import { approachExp, clamp, lerp, lerpAngle, msToKmh } from '../core/math';

export type CameraMode = 'menu' | 'chase' | 'gameover';

export interface CameraState {
  mode: CameraMode;
  playerX: number;
  /** Vehicle heading in radians; positive turns right. */
  heading: number;
  /** Direction of travel in radians, blended with heading so the camera follows the slide. */
  velocityAngle: number;
  speed: number;
  nitroActive: boolean;
  gameOverBlend: number;
  reducedMotion: boolean;
  /** Road elevation under the player in meters (0 on the old flat highway). */
  playerY?: number;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private elapsed = 0;
  private fov: number = CAMERA.baseFov;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeStrength = 0;
  /** Sideways push direction (-1..1) for the collision camera punch. */
  private shakePunchDir = 0;
  private chaseInitialized = false;
  private chaseYaw = 0;
  private readonly lookTarget = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.baseFov, aspect, 0.1, 1100);
    this.snapToMenu();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = Math.max(0.1, aspect);
    this.camera.updateProjectionMatrix();
  }

  shake(strength: number, punchDir = 0): void {
    if (strength <= 0) return;
    this.shakeStrength = Math.max(this.shakeStrength, clamp(strength, 0, 1.4));
    this.shakeDuration = CAMERA.shakeDuration;
    this.shakeTime = CAMERA.shakeDuration;
    this.shakePunchDir = clamp(punchDir, -1, 1);
  }

  resetFov(value = CAMERA.baseFov): void {
    this.fov = value;
    this.camera.fov = value;
    this.camera.updateProjectionMatrix();
  }

  snapToMenu(): void {
    this.chaseInitialized = false;
    this.fov = CAMERA.baseFov;
    this.camera.fov = this.fov;
    this.camera.position.set(
      CAMERA.menuPosition.x,
      CAMERA.menuPosition.y,
      CAMERA.menuPosition.z,
    );
    this.lookTarget.set(CAMERA.menuLookAt.x, CAMERA.menuLookAt.y, CAMERA.menuLookAt.z);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, state: CameraState): void {
    this.elapsed += dt;
    if (state.mode === 'menu') {
      this.updateMenu(dt);
      return;
    }
    this.updateChase(dt, state);
  }

  private updateMenu(dt: number): void {
    this.chaseInitialized = false;
    const sway = Math.sin(this.elapsed * 0.22);
    const bob = Math.sin(this.elapsed * 0.31);
    this.camera.position.set(
      CAMERA.menuPosition.x + sway * 0.35,
      CAMERA.menuPosition.y + bob * 0.08,
      CAMERA.menuPosition.z + Math.abs(sway) * 0.15,
    );
    this.lookTarget.set(
      CAMERA.menuLookAt.x + sway * 0.5,
      CAMERA.menuLookAt.y + bob * 0.05,
      CAMERA.menuLookAt.z,
    );
    this.camera.lookAt(this.lookTarget);
    this.fov = approachExp(this.fov, CAMERA.baseFov, dt, CAMERA.fovReleaseSeconds);
    this.applyFov();
  }

  private updateChase(dt: number, state: CameraState): void {
    // Camera yaw blends the car heading with its travel direction. In a drift this keeps the
    // road ahead readable while the car visibly points into the slide.
    const targetYaw = lerpAngle(state.heading, state.velocityAngle, CAMERA.velocityYawBlend);
    const speedT = clamp(
      (msToKmh(state.speed) - CAMERA.fovSpeedStartKmh) /
        (CAMERA.fovSpeedEndKmh - CAMERA.fovSpeedStartKmh),
      0,
      1,
    );
    const back = CAMERA.positionBack + speedT * CAMERA.speedPullBack + state.gameOverBlend * CAMERA.gameOverPullBack;
    const elevation = state.playerY ?? 0;
    const desiredY = elevation + CAMERA.positionHeight;
    const lookY = elevation + CAMERA.lookHeight;

    if (!this.chaseInitialized) {
      this.chaseInitialized = true;
      this.chaseYaw = targetYaw;
      const yawForward = Math.sin(this.chaseYaw) * CAMERA.yawOrbitFactor;
      const yawBack = Math.cos(this.chaseYaw) * CAMERA.yawOrbitFactor;
      this.camera.position.set(
        state.playerX * CAMERA.positionLateralFollow - yawForward * back,
        Math.max(desiredY, 2.2),
        yawBack * back + 0.8,
      );
      this.lookTarget.set(
        state.playerX * CAMERA.lookLateralFollow + Math.sin(this.chaseYaw) * CAMERA.lookAhead,
        lookY,
        -Math.cos(this.chaseYaw) * CAMERA.lookAhead,
      );
    } else {
      this.chaseYaw = lerpAngle(this.chaseYaw, targetYaw, 1 - Math.exp(-dt / CAMERA.yawTimeConstant));
      const yawForward = Math.sin(this.chaseYaw) * CAMERA.yawOrbitFactor;
      const yawBack = Math.cos(this.chaseYaw) * CAMERA.yawOrbitFactor;
      const targetX = state.playerX * CAMERA.positionLateralFollow - yawForward * back;
      const targetZ = yawBack * back;
      const targetLookX = state.playerX * CAMERA.lookLateralFollow + Math.sin(this.chaseYaw) * CAMERA.lookAhead;
      const targetLookZ = -Math.cos(this.chaseYaw) * CAMERA.lookAhead;
      this.camera.position.x = approachExp(this.camera.position.x, targetX, dt, CAMERA.followTimeConstant);
      this.camera.position.y = approachExp(
        this.camera.position.y,
        desiredY + state.gameOverBlend * CAMERA.gameOverHeight,
        dt,
        CAMERA.followTimeConstant,
      );
      this.camera.position.z = approachExp(this.camera.position.z, targetZ, dt, CAMERA.followTimeConstant);
      this.lookTarget.x = approachExp(this.lookTarget.x, targetLookX, dt, CAMERA.followTimeConstant);
      this.lookTarget.y = approachExp(this.lookTarget.y, lookY, dt, CAMERA.followTimeConstant);
      this.lookTarget.z = approachExp(this.lookTarget.z, targetLookZ, dt, CAMERA.followTimeConstant);
    }

    const speedFov = lerp(CAMERA.baseFov, CAMERA.maxFovAtSpeed, speedT);
    const targetFov = state.nitroActive && state.mode === 'chase' ? CAMERA.nitroMaxFov : speedFov;
    const tau =
      targetFov > this.fov && state.nitroActive ? CAMERA.fovAttackSeconds : CAMERA.fovReleaseSeconds;
    this.fov = approachExp(this.fov, targetFov, dt, tau);
    this.applyFov();

    let shakeX = 0;
    let shakeY = 0;
    let shakeLookX = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const fade = this.shakeDuration > 0 ? this.shakeTime / this.shakeDuration : 0;
      const reduced = state.reducedMotion ? 0.15 : 1;
      const t = (1 - fade) * this.shakeDuration;
      const amount = this.shakeStrength * fade * CAMERA.shakeAmount * reduced;
      shakeX = Math.sin(t * 87) * amount;
      shakeY = Math.sin(t * 61 + 1.3) * amount * 0.7;
      shakeLookX = Math.sin(t * 53 + 0.4) * amount * 0.12;
      // A brief sideways push in the impact direction that fades with the shake.
      shakeX += this.shakePunchDir * this.shakeStrength * fade * CAMERA.shakePunch * reduced;
      if (this.shakeTime === 0) {
        this.shakeStrength = 0;
        this.shakePunchDir = 0;
      }
    }

    this.camera.position.x += shakeX;
    this.camera.position.y = Math.max(1.1, this.camera.position.y + shakeY);
    this.lookTarget.x += shakeLookX;
    this.camera.lookAt(this.lookTarget);
  }

  private applyFov(): void {
    if (Math.abs(this.camera.fov - this.fov) > 0.001) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
