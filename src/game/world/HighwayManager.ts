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

/** Owns the pooled highway segments and recycles them as the player anchor advances. */
export class HighwayManager {
  readonly group = new THREE.Group();
  private readonly kit: HighwayKit;
  private readonly segments: HighwaySegment[] = [];
  private readonly indices = new Int32Array(BALANCE.road.segmentPool);
  private readonly groundMesh: THREE.Mesh;
  private maxIndex = 0;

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
  }

  update(anchorS: number): void {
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
  }

  applyProfile(config: GraphicsProfileConfig): void {
    for (const segment of this.segments) {
      segment.setDensity(config.sceneryDensity, config.farTrees);
    }
  }

  dispose(): void {
    for (const segment of this.segments) segment.dispose();
    this.segments.length = 0;
    this.groundMesh.removeFromParent();
    disposeHighwayKit(this.kit);
    this.group.removeFromParent();
    this.group.clear();
  }
}
