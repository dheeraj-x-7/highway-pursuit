import { BALANCE } from '../config/balance';

/** Active traffic target: `min(profileMax, 6 + floor(distance / 1000))`. */
export function trafficTargetFor(distanceM: number, profileMax: number): number {
  const t = BALANCE.traffic;
  const distance = Math.max(0, distanceM);
  return Math.min(profileMax, t.baseTarget + Math.floor(distance / t.targetPerMeters));
}

/**
 * Owns run progression. Phase 4 uses only the traffic target; police stages are added
 * in Phase 5.
 */
export class DifficultyDirector {
  distanceM = 0;
  trafficTarget = 0;

  reset(): void {
    this.distanceM = 0;
    this.trafficTarget = 0;
  }

  step(distanceM: number, profileMaxTraffic: number): number {
    this.distanceM = Math.max(0, distanceM);
    this.trafficTarget = trafficTargetFor(this.distanceM, profileMaxTraffic);
    return this.trafficTarget;
  }

  getTrafficTarget(): number {
    return this.trafficTarget;
  }
}
