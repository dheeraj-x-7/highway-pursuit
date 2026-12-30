import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { TimeOfDayPalette } from '../config/timeOfDay';

const LIGHT_DISTANCE = 90;

/**
 * Hemisphere plus one shadowed directional light (sun by day, moon by night). The shadow
 * frustum is kept tight around the player and re-centered every frame to avoid the wide,
 * smeared shadow artifacts of a large static frustum.
 */
export class Lighting {
  readonly hemisphere: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  private readonly direction = new THREE.Vector3(-0.4, 0.6, -0.7).normalize();
  private readonly target = new THREE.Vector3(0, 0, -16);

  constructor(scene: THREE.Scene, config: GraphicsProfileConfig) {
    this.hemisphere = new THREE.HemisphereLight('#a9c8ee', '#7a6a52', 1.5);
    this.hemisphere.position.set(0, 40, 0);

    this.sun = new THREE.DirectionalLight('#fff0d2', 3.1);
    this.sun.castShadow = config.shadows;
    this.sun.target.position.copy(this.target);
    this.placeSun();

    scene.add(this.hemisphere);
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.applyProfile(config);
  }

  applyProfile(config: GraphicsProfileConfig): void {
    this.sun.castShadow = config.shadows;
    if (!config.shadows) return;

    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== config.shadowMapSize) {
      shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
      shadow.map?.dispose();
      // Setting map to null lets Three.js recreate it at the new size.
      shadow.map = null;
    }
    const half = config.shadowFrustum / 2;
    const camera = shadow.camera;
    camera.left = -half;
    camera.right = half;
    camera.top = half;
    camera.bottom = -half;
    camera.near = 1;
    camera.far = LIGHT_DISTANCE + config.shadowFrustum;
    camera.updateProjectionMatrix();
    // Bias plus normal bias removes shadow acne; a small radius keeps edges soft.
    shadow.bias = -0.0004;
    shadow.normalBias = 0.055;
    shadow.radius = config.shadowSoft ? 2.0 : 1.2;
  }

  setPalette(palette: TimeOfDayPalette): void {
    this.hemisphere.color.set(palette.hemiSky);
    this.hemisphere.groundColor.set(palette.hemiGround);
    this.hemisphere.intensity = palette.hemiIntensity;
    this.sun.color.set(palette.sunLight);
    this.sun.intensity = palette.sunIntensity;
    // Never light the scene from below, even when the visible sun is on the horizon.
    this.direction.set(palette.sunDir[0], Math.max(0.18, palette.sunDir[1]), palette.sunDir[2]).normalize();
    this.placeSun();
  }

  /** Keeps the shadow frustum centered ahead of the player anchor. */
  update(anchorZ = 0): void {
    this.target.set(0, 0, anchorZ - 16);
    this.sun.target.position.copy(this.target);
    this.placeSun();
    this.sun.target.updateMatrixWorld();
  }

  dispose(): void {
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.hemisphere.dispose();
  }

  private placeSun(): void {
    this.sun.position.copy(this.target).addScaledVector(this.direction, LIGHT_DISTANCE);
  }
}
