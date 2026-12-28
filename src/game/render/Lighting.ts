import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { VISUAL } from '../config/visuals';

const SUN_OFFSET = new THREE.Vector3(-42, 34, -58);

export class Lighting {
  readonly hemisphere: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;

  constructor(scene: THREE.Scene, config: GraphicsProfileConfig) {
    this.hemisphere = new THREE.HemisphereLight(VISUAL.hemiSky, VISUAL.hemiGround, 1.55);
    this.hemisphere.position.set(0, 40, 0);

    this.sun = new THREE.DirectionalLight(VISUAL.sunLight, 2.65);
    this.sun.castShadow = config.shadows;
    this.sun.target.position.set(0, 0, -15);
    this.sun.position.copy(this.sun.target.position).add(SUN_OFFSET);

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
    camera.far = 190;
    camera.updateProjectionMatrix();
    shadow.bias = -0.00035;
    shadow.normalBias = 0.04;
    shadow.radius = config.shadowSoft ? 2.2 : 1.4;
  }

  /** Keep the shadow frustum centered 15 m ahead of the player anchor. */
  update(anchorZ = 0): void {
    this.sun.target.position.set(0, 0, anchorZ - 15);
    this.sun.position.copy(this.sun.target.position).add(SUN_OFFSET);
    this.sun.target.updateMatrixWorld();
  }

  dispose(): void {
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.hemisphere.dispose();
  }
}
