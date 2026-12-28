import { BALANCE } from '../config/balance';

const SEGMENT_LENGTH = BALANCE.road.segmentLength;
const POOL_SIZE = BALANCE.road.segmentPool;
const RECYCLE_THRESHOLD = BALANCE.road.segmentRecycleBehind + BALANCE.road.segmentRecycleLate;

/**
 * Render-space Z for a track position. Forward is -Z and the player anchor sits at z = 0.
 */
export function trackToRenderZ(trackS: number, anchorS: number): number {
  return -(trackS - anchorS);
}

/** Render-space Z of the near (start) edge of segment `index`. */
export function segmentStartZ(index: number, anchorS: number): number {
  return -index * SEGMENT_LENGTH + anchorS;
}

export function initialSegmentIndices(anchorS: number): number[] {
  const first = Math.floor(anchorS / SEGMENT_LENGTH) - 1;
  const indices: number[] = [];
  for (let i = 0; i < POOL_SIZE; i++) indices.push(first + i);
  return indices;
}

/**
 * Returns the new segment index when a segment has fallen far enough behind, or null.
 *
 * A segment is recycled once its near edge is RECYCLE_THRESHOLD (110 m) behind the player.
 * At that moment its far edge is 10 m behind the player, which keeps the chase camera
 * (6.5 m behind) over road. The pool then always covers 490-590 m ahead, more than the
 * 480 m maximum fog distance.
 */
export function recycleIndex(index: number, maxIndex: number, anchorS: number): number | null {
  return segmentStartZ(index, anchorS) > RECYCLE_THRESHOLD ? maxIndex + 1 : null;
}
