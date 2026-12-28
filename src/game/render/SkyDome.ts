import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { SUN_DIRECTION, VISUAL } from '../config/visuals';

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
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uMidB, smoothstep(0.0, 0.10, h));
    col = mix(col, uMidA, smoothstep(0.05, 0.24, h));
    col = mix(col, uZenith, smoothstep(0.16, 0.64, h));

    float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunGlow * pow(sunDot, 10.0) * 0.42;
    col += uHorizon * pow(sunDot, 3.0) * 0.12;
    float disc = smoothstep(0.99905, 0.99955, sunDot) * uShowSunDisc;
    col = mix(col, uSunDiscColor * 1.35, disc);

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
        uZenith: { value: new THREE.Color(VISUAL.skyZenith) },
        uMidA: { value: new THREE.Color(VISUAL.skyMidA) },
        uMidB: { value: new THREE.Color(VISUAL.skyMidB) },
        uHorizon: { value: new THREE.Color(VISUAL.skyHorizon) },
        uSunGlow: { value: new THREE.Color(VISUAL.sunGlow) },
        uSunDiscColor: { value: new THREE.Color(VISUAL.sunDisc) },
        uFog: { value: new THREE.Color(VISUAL.fog) },
        uSunDir: { value: new THREE.Vector3(...SUN_DIRECTION).normalize() },
        uShowSunDisc: { value: config.sunBillboard ? 1 : 0 },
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
