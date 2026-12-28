import { describe, expect, it } from 'vitest';
import { BALANCE, SIM } from '../config/balance';
import {
  initialSegmentIndices,
  recycleIndex,
  segmentStartZ,
  trackToRenderZ,
} from './highwayLayout';

describe('player-anchored highway layout', () => {
  it('places ahead objects at negative z relative to the anchor', () => {
    expect(trackToRenderZ(100, 40)).toBe(-60);
    expect(trackToRenderZ(40, 40)).toBeCloseTo(0, 10);
    expect(trackToRenderZ(10, 40)).toBe(30);
  });

  it('keeps six consecutive segments, road under the camera and at least 480 m ahead for 5 minutes', () => {
    const length = BALANCE.road.segmentLength;
    let anchorS = 0;
    const indices = initialSegmentIndices(anchorS);
    let maxIndex = indices[indices.length - 1];
    const cameraZ = 6.5;
    const dt = SIM.FIXED_DT;
    const speed = 83.3;

    for (let step = 0; step < 60 * 300; step++) {
      anchorS += speed * dt;
      for (let i = 0; i < indices.length; i++) {
        const next = recycleIndex(indices[i], maxIndex, anchorS);
        if (next !== null) {
          indices[i] = next;
          maxIndex = next;
        }
      }
      if (step % 30 === 0) {
        const sorted = [...indices].sort((a, b) => a - b);
        expect(sorted).toHaveLength(BALANCE.road.segmentPool);
        for (let j = 1; j < sorted.length; j++) {
          expect(sorted[j]).toBe(sorted[j - 1] + 1);
        }
        // Pool covers from the near edge of the first segment to the far edge of the last.
        const nearEdgeZ = segmentStartZ(sorted[0], anchorS);
        const farEdgeZ = segmentStartZ(sorted[sorted.length - 1], anchorS) - length;
        expect(nearEdgeZ).toBeGreaterThanOrEqual(cameraZ);
        expect(farEdgeZ).toBeLessThanOrEqual(anchorS - 480);
      }
    }
  });
});
