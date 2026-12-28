import * as THREE from 'three';
import { CAMERA } from '../config/graphicsProfiles';
import { approachExp, clamp, lerp, msToKmh } from '../core/math';

export type CameraMode = 'menu' | 'chase' | 'gameover';

export interface CameraState {
  mode: CameraMode;
  playerX: number;
  speed: number;
  nitroActive: boolean;
  gameOverBlend: number;
  reducedMotion: boolean;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private elapsed = 0;
  private fov: number = CAMERA.baseFov;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeStrength = 0;
  private chaseInitialized = false;
  private readonly lookTarget = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.baseFov, aspect, 0.1, 1100);
    this.snapToMenu();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = Math.max(0.1, aspect);
    this.camera.updateProjectionMatrix();
  }

  shake(strength: number): void {
    if (strength <= 0) return;
    this.shakeStrength = Math.max(this.shakeStrength, clamp(strength, 0, 1.4));
    this.shakeDuration = CAMERA.shakeDuration;
    this.shakeTime = CAMERA.shakeDuration;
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
    const desiredX = state.playerX * CAMERA.positionLateralFollow;
    const desiredY = CAMERA.positionHeight;
    const desiredZ = CAMERA.positionBack + state.gameOverBlend * CAMERA.gameOverPullBack;
    const lookX = state.playerX * CAMERA.lookLateralFollow;
    const lookY = CAMERA.lookHeight;
    const lookZ = -CAMERA.lookAhead;

    if (!this.chaseInitialized) {
      this.chaseInitialized = true;
      this.camera.position.set(desiredX, Math.max(desiredY, 2.2), desiredZ + 0.8);
      this.lookTarget.set(lookX, lookY, lookZ);
    } else {
      this.camera.position.x = approachExp(this.camera.position.x, desiredX, dt, CAMERA.followTimeConstant);
      this.camera.position.y = approachExp(
        this.camera.position.y,
        desiredY + state.gameOverBlend * CAMERA.gameOverHeight,
        dt,
        CAMERA.followTimeConstant,
      );
      this.camera.position.z = approachExp(this.camera.position.z, desiredZ, dt, CAMERA.followTimeConstant);
      this.lookTarget.x = approachExp(this.lookTarget.x, lookX, dt, CAMERA.followTimeConstant);
      this.lookTarget.y = approachExp(this.lookTarget.y, lookY, dt, CAMERA.followTimeConstant);
      this.lookTarget.z = approachExp(this.lookTarget.z, lookZ, dt, CAMERA.followTimeConstant);
    }

    const kmh = msToKmh(state.speed);
    const speedT = clamp(
      (kmh - CAMERA.fovSpeedStartKmh) / (CAMERA.fovSpeedEndKmh - CAMERA.fovSpeedStartKmh),
      0,
      1,
    );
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
      if (this.shakeTime === 0) this.shakeStrength = 0;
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
