import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { TimeOfDayPalette } from '../config/timeOfDay';

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMidA;
  uniform vec3 uMidB;
  uniform vec3 uHorizon;
  uniform vec3 uSunGlow;
  uniform vec3 uSunDiscColor;
  uniform vec3 uFog;
  uniform vec3 uSunDir;
  uniform float uShowSunDisc;
  uniform float uMoon;
  uniform float uStars;
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uMidB, smoothstep(0.0, 0.11, h));
    col = mix(col, uMidA, smoothstep(0.05, 0.26, h));
    col = mix(col, uZenith, smoothstep(0.16, 0.68, h));

    // Stars fade in at night, above the horizon haze. Each star is a small round point
    // placed inside its own cell, so the sky does not show square blocks.
    if (uStars > 0.01 && h > 0.03) {
      vec3 p = d * 210.0;
      vec3 cell = floor(p);
      vec3 f = fract(p) - 0.5;
      float rnd = hash(cell);
      if (rnd > 0.991) {
        vec3 offset = vec3(hash(cell + 1.7), hash(cell + 5.3), hash(cell + 9.1)) - 0.5;
        float dist = length(f - offset * 0.55);
        float size = mix(0.1, 0.19, fract(rnd * 937.0));
        float star = smoothstep(size, 0.0, dist);
        float bright = (rnd - 0.991) / 0.009;
        float fade = smoothstep(0.03, 0.2, h) * uStars;
        col += vec3(0.78, 0.85, 1.0) * star * (0.35 + bright * 0.65) * fade;
      }
    }

    vec3 sunDir = normalize(uSunDir);
    float sunDot = max(dot(d, sunDir), 0.0);
    float above = smoothstep(-0.14, 0.03, sunDir.y);
    float glowStrength = mix(0.42, 0.12, uMoon) * above;
    col += uSunGlow * pow(sunDot, 10.0) * glowStrength;
    col += uHorizon * pow(sunDot, 3.0) * 0.12 * above;

    float discEdge = mix(0.99905, 0.9993, uMoon);
    float discEdge2 = mix(0.99955, 0.99968, uMoon);
    float disc = smoothstep(discEdge, discEdge2, sunDot) * uShowSunDisc * above;
    vec3 discColor = uSunDiscColor * mix(1.35, 0.95, uMoon);
    col = mix(col, discColor, disc);

    col = mix(uFog, col, smoothstep(-0.05, 0.015, h));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class SkyDome {
  readonly mesh: THREE.Mesh;
  private geometry: THREE.SphereGeometry;
  private readonly material: THREE.ShaderMaterial;

  constructor(config: GraphicsProfileConfig) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uZenith: { value: new THREE.Color('#22315C') },
        uMidA: { value: new THREE.Color('#6A4C93') },
        uMidB: { value: new THREE.Color('#C75B7A') },
        uHorizon: { value: new THREE.Color('#FF9E6D') },
        uSunGlow: { value: new THREE.Color('#FFD3A5') },
        uSunDiscColor: { value: new THREE.Color('#FFF1D6') },
        uFog: { value: new THREE.Color('#E89B7A') },
        uSunDir: { value: new THREE.Vector3(-0.24, 0.105, -0.965).normalize() },
        uShowSunDisc: { value: config.sunBillboard ? 1 : 0 },
        uMoon: { value: 0 },
        uStars: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: true,
    });
    this.geometry = this.createGeometry(config);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.matrixAutoUpdate = true;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    this.material.uniforms.uShowSunDisc.value = config.sunBillboard ? 1 : 0;
    const next = this.createGeometry(config);
    this.mesh.geometry = next;
    this.geometry.dispose();
    this.geometry = next;
  }

  setPalette(palette: TimeOfDayPalette): void {
    const u = this.material.uniforms;
    (u.uZenith.value as THREE.Color).set(palette.skyZenith);
    (u.uMidA.value as THREE.Color).set(palette.skyMidA);
    (u.uMidB.value as THREE.Color).set(palette.skyMidB);
    (u.uHorizon.value as THREE.Color).set(palette.skyHorizon);
    (u.uSunGlow.value as THREE.Color).set(palette.sunGlow);
    (u.uSunDiscColor.value as THREE.Color).set(palette.sunDisc);
    (u.uFog.value as THREE.Color).set(palette.fog);
    (u.uSunDir.value as THREE.Vector3).set(...palette.sunDir);
    u.uMoon.value = palette.moon;
    u.uStars.value = Math.max(0, (palette.nightFactor - 0.35) / 0.65);
  }

  /** Keep the dome centered on the camera so the horizon stays fixed. */
  update(cameraPosition: THREE.Vector3): void {
    this.mesh.position.set(cameraPosition.x, 0, cameraPosition.z);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private createGeometry(config: GraphicsProfileConfig): THREE.SphereGeometry {
    const widthSegments = config.skySegments;
    return new THREE.SphereGeometry(900, widthSegments, Math.max(8, Math.floor(widthSegments / 2)));
  }
}
