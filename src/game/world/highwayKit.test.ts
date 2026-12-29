import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import {
  createHighwayKit,
  DASH_PERIOD,
  disposeHighwayKit,
  SCENERY_VARIANTS,
} from './SceneryFactory';

describe('highway segment kit seams', () => {
  it('keeps the lane dash period aligned to the segment length', () => {
    expect(BALANCE.road.segmentLength % DASH_PERIOD).toBe(0);
  });

  it('spans exactly 0 to -100 m for road, paint and structures', () => {
    const kit = createHighwayKit();
    try {
      for (const geometry of [kit.roadGeometry, kit.paintGeometry, kit.structuresGeometry]) {
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        expect(box.min.z).toBeCloseTo(-BALANCE.road.segmentLength, 4);
        expect(box.max.z).toBeCloseTo(0, 4);
      }
    } finally {
      disposeHighwayKit(kit);
    }
  });

  it('builds the same number of dense, sparse and far variants', () => {
    const kit = createHighwayKit();
    try {
      expect(kit.propVariants).toHaveLength(SCENERY_VARIANTS);
      expect(kit.sparseVariants).toHaveLength(SCENERY_VARIANTS);
      expect(kit.farVariants).toHaveLength(SCENERY_VARIANTS);
      for (let v = 0; v < SCENERY_VARIANTS; v++) {
        expect(kit.propVariants[v].getAttribute('position').count).toBeGreaterThan(
          kit.sparseVariants[v].getAttribute('position').count,
        );
      }
    } finally {
      disposeHighwayKit(kit);
    }
  });
});
