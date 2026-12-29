import { BALANCE } from '../config/balance';

/**
 * Returns the side of the passed traffic car (-1 left, +1 right) when the crossing counts
 * as a near miss, otherwise 0. `delta` is player.s - traffic.s.
 */
export function nearMissSide(
  previousDelta: number,
  delta: number,
  lateralGap: number,
  closingSpeedKmh: number,
  contacted: boolean,
  vehicleX: number,
  playerX: number,
): -1 | 0 | 1 {
  const s = BALANCE.score;
  if (contacted) return 0;
  if (!(previousDelta < 0 && delta >= 0)) return 0;
  if (!(lateralGap > 0 && lateralGap < s.nearMissMaxGap)) return 0;
  if (closingSpeedKmh < s.nearMissMinClosingKmh) return 0;
  return vehicleX < playerX ? -1 : 1;
}
