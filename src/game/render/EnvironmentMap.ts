import * as THREE from 'three';
import type { TimeOfDayPalette } from '../config/timeOfDay';
import { paletteDelta } from '../config/timeOfDay';

const ENV_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENV_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uSunPower;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.22, d.y));
    sky = mix(sky, uZenith, smoothstep(0.18, 0.7, d.y));
    float sun = max(dot(d, normalize(uSunDir)), 0.0);
    sky += uSunColor * (pow(sun, 12.0) * 0.55 + pow(sun, 64.0) * uSunPower);
    vec3 ground = mix(uGround, uHorizon * 0.55, smoothstep(-0.35, 0.0, d.y));
    vec3 col = mix(ground, sky, smoothstep(-0.03, 0.02, d.y));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Small procedural environment map built from the current sky palette. It is rebuilt only
 * when the palette changes enough, so the reflections on paint and glass follow the time
 * of day without real-time planar reflections.
 */
export class EnvironmentMap {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envScene: THREE.Scene;
  private readonly material: THREE.ShaderMaterial;
  private readonly sphereGeometry: THREE.SphereGeometry;
  private target: THREE.WebGLRenderTarget | null = null;
  private lastPalette: TimeOfDayPalette | null = null;
  private lastNight = -1;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();
    this.envScene = new THREE.Scene();
    this.sphereGeometry = new THREE.SphereGeometry(50, 24, 16);
    this.material = new THREE.ShaderMaterial({
      vertexShader: ENV_VERTEX,
      fragmentShader: ENV_FRAGMENT,
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uGround: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, -1) },
        uSunPower: { value: 2 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.sphereGeometry, this.material);
    mesh.frustumCulled = false;
    this.envScene.add(mesh);
    this.lastPalette = null;
  }

  /** Rebuilds the map when the palette changed enough. `force` skips the delta check. */
  update(scene: THREE.Scene, palette: TimeOfDayPalette, force = false): void {
    const changed =
      force ||
      this.target === null ||
      this.lastPalette === null ||
      paletteDelta(this.lastPalette, palette) > 0.035 ||
      Math.abs(this.lastNight - palette.nightFactor) > 0.05;
    scene.environmentIntensity = palette.envIntensity;
    if (!changed) return;

    const u = this.material.uniforms;
    (u.uZenith.value as THREE.Color).set(palette.skyZenith);
    (u.uMid.value as THREE.Color).set(palette.skyMidA);
    (u.uHorizon.value as THREE.Color).set(palette.skyHorizon);
    (u.uGround.value as THREE.Color).set(palette.nightFactor > 0.5 ? '#12141c' : palette.hemiGround);
    (u.uSunColor.value as THREE.Color).set(palette.sunGlow);
    (u.uSunDir.value as THREE.Vector3).set(...palette.sunDir);
    u.uSunPower.value = palette.moon > 0.5 ? 1.2 : 3;
    // Uniform changes only: the shader source never changes, so no program rebuild.
    const next = this.pmrem.fromScene(this.envScene, 0.04, 0.1, 100);
    if (this.target) this.target.dispose();
    this.target = next;
    scene.environment = next.texture;
    this.lastPalette = palette;
    this.lastNight = palette.nightFactor;
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    this.sphereGeometry.dispose();
    this.material.dispose();
    this.pmrem.dispose();
  }
}
