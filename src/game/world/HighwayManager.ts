import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { BALANCE } from '../config/balance';
import {
  createHighwayKit,
  disposeHighwayKit,
  HighwaySegment,
  type HighwayKit,
} from './HighwaySegment';
import {
  initialSegmentIndices,
  recycleIndex,
  segmentStartZ,
  trackToRenderZ,
} from './highwayLayout';

const LAMP_SPACING = 50;
const MAX_STREET_LIGHTS = 3;
const STREET_LIGHT_INTENSITY = 120;
const STREET_LIGHT_DISTANCE = 36;
const STREET_LIGHT_HEIGHT = 7.4;
const STREET_LIGHT_X = 4.2;

/** Owns the pooled highway segments, street lamp lights and recycles them as the anchor advances. */
export class HighwayManager {
  readonly group = new THREE.Group();
  private readonly kit: HighwayKit;
  private readonly segments: HighwaySegment[] = [];
  private readonly indices = new Int32Array(BALANCE.road.segmentPool);
  private readonly groundMesh: THREE.Mesh;
  private readonly streetLights: THREE.PointLight[] = [];
  private maxIndex = 0;
  private nightFactor = 0;
  private lightBudget = MAX_STREET_LIGHTS;
  private anchorS = 0;

  constructor(config: GraphicsProfileConfig) {
    this.group.name = 'highway';
    this.kit = createHighwayKit();
    this.groundMesh = new THREE.Mesh(this.kit.groundGeometry, this.kit.groundMaterial);
    this.groundMesh.name = 'ground';
    this.groundMesh.receiveShadow = false;
    this.group.add(this.groundMesh);

    for (let i = 0; i < BALANCE.road.segmentPool; i++) {
      const segment = new HighwaySegment(this.kit);
      this.segments.push(segment);
      this.group.add(segment.group);
    }
    // Pooled street lamp lights follow the nearest lamps ahead of the player.
    for (let i = 0; i < MAX_STREET_LIGHTS; i++) {
      const light = new THREE.PointLight('#ffd2a0', 0, STREET_LIGHT_DISTANCE, 1.7);
      light.visible = false;
      light.castShadow = false;
      this.streetLights.push(light);
      this.group.add(light);
    }
    this.applyProfile(config);
    this.reset(0);
  }

  trackToRenderZ(trackS: number, anchorS: number): number {
    return trackToRenderZ(trackS, anchorS);
  }

  reset(anchorS: number): void {
    const indices = initialSegmentIndices(anchorS);
    for (let i = 0; i < this.segments.length; i++) {
      this.indices[i] = indices[i];
      this.segments[i].setIndex(indices[i]);
      this.segments[i].place(segmentStartZ(indices[i], anchorS));
    }
    this.maxIndex = indices[indices.length - 1];
    this.anchorS = anchorS;
    this.updateStreetLights();
  }

  update(anchorS: number): void {
    this.anchorS = anchorS;
    for (let i = 0; i < this.segments.length; i++) {
      const next = recycleIndex(this.indices[i], this.maxIndex, anchorS);
      if (next !== null) {
        this.indices[i] = next;
        this.maxIndex = next;
        this.segments[i].setIndex(next);
      }
      // Every segment scrolls with the anchor; only recycled segments change index.
      this.segments[i].place(segmentStartZ(this.indices[i], anchorS));
    }
    if (this.nightFactor > 0.02) this.updateStreetLights();
  }

  /** Night factor in 0..1: drives lamp glow, road light pools and real street lights. */
  setNight(nightFactor: number): void {
    const n = Math.min(1, Math.max(0, nightFactor));
    this.nightFactor = n;
    // Lamp heads glow brighter at night; reflectors stay visible in both.
    const glow = 0.62 + 0.75 * n;
    this.kit.emissiveMaterial.color.setRGB(glow, glow * 0.97, glow * 0.92);
    this.kit.lightPoolMaterial.opacity = 0.72 * n;
    // Lit windows, illuminated signs and softly glowing billboards at night.
    this.kit.buildingMaterial.emissiveIntensity = 1.05 * n;
    this.kit.signMaterial.emissiveIntensity = 0.22 * n;
    this.kit.billboardMaterial.emissiveIntensity = 0.5 * n;
    for (const segment of this.segments) segment.setNight(n);
    this.updateStreetLights();
  }

  applyProfile(config: GraphicsProfileConfig): void {
    for (const segment of this.segments) {
      segment.setDensity(config.sceneryDensity);
    }
    for (const texture of this.kit.textures) {
      texture.anisotropy = config.anisotropy;
      texture.needsUpdate = true;
    }
    this.lightBudget = config.name === 'low' ? 1 : config.name === 'medium' ? 2 : 3;
    this.updateStreetLights();
  }

  dispose(): void {
    for (const segment of this.segments) segment.dispose();
    this.segments.length = 0;
    for (const light of this.streetLights) light.removeFromParent();
    this.streetLights.length = 0;
    this.groundMesh.removeFromParent();
    disposeHighwayKit(this.kit);
    this.group.removeFromParent();
    this.group.clear();
  }

  private updateStreetLights(): void {
    // Street lamps sit at segment-local z = -25 and -75, i.e. track s = 25 + 50k.
    const firstK = Math.floor((this.anchorS - 12 - 25) / LAMP_SPACING);
    for (let i = 0; i < this.streetLights.length; i++) {
      const light = this.streetLights[i];
      const on = i < this.lightBudget;
      // Lamp lights stay in the scene all day with zero intensity. Adding or removing a
      // light changes the shader program for every material, which stalls the frame when
      // the dynamic cycle reaches dusk.
      light.visible = on;
      if (!on || this.nightFactor <= 0.03) {
        light.intensity = 0;
        continue;
      }
      const lampS = 25 + (firstK + i) * LAMP_SPACING;
      const z = trackToRenderZ(lampS, this.anchorS);
      light.position.set(STREET_LIGHT_X, STREET_LIGHT_HEIGHT, z);
      light.intensity = STREET_LIGHT_INTENSITY * this.nightFactor;
    }
  }
}
