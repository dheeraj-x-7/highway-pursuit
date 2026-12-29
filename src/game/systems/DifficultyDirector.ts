import { BALANCE } from '../config/balance';

/** Active traffic target: `min(profileMax, 6 + floor(distance / 1000))`. */
export function trafficTargetFor(distanceM: number, profileMax: number): number {
  const t = BALANCE.traffic;
  const distance = Math.max(0, distanceM);
  return Math.min(profileMax, t.baseTarget + Math.floor(distance / t.targetPerMeters));
}

/** Pursuit stage 1-3 from elapsed run time and distance (GAME_DESIGN.md §10.2). */
export function pursuitStageFor(elapsedSeconds: number, distanceM: number): number {
  const p = BALANCE.police;
  if (elapsedSeconds >= p.stage3Time || distanceM >= p.stage3Distance) return 3;
  if (elapsedSeconds >= p.stage2Time || distanceM >= p.stage2Distance) return 2;
  return 1;
}

/** Target police count for a pursuit stage, capped by the profile maximum. */
export function policeTargetFor(stage: number, maxPolice: number): number {
  const p = BALANCE.police;
  const base =
    stage >= 3 ? p.stage3Target : stage === 2 ? p.stage2Target : p.stage1Target;
  return Math.max(0, Math.min(base, maxPolice));
}

export interface DifficultyTargets {
  stage: number;
  trafficTarget: number;
  policeTarget: number;
}

/**
 * Owns run progression: elapsed time, distance, pursuit stage, traffic target and police
 * target (TECHNICAL_ARCHITECTURE.md §14.1).
 */
export class DifficultyDirector {
  elapsedSeconds = 0;
  elapsed = 0;
  distanceM = 0;
  stage = 1;
  trafficTarget = 0;
  policeTarget = 0;

  reset(): void {
    this.elapsedSeconds = 0;
    this.elapsed = 0;
    this.distanceM = 0;
    this.stage = 1;
    this.trafficTarget = 0;
    this.policeTarget = 0;
  }

  step(
    dt: number,
    distanceM: number,
    profileMaxTraffic: number,
    profileMaxPolice: number,
  ): DifficultyTargets {
    this.elapsed += dt;
    this.elapsedSeconds = this.elapsed;
    this.distanceM = Math.max(0, distanceM);
    this.stage = pursuitStageFor(this.elapsed, this.distanceM);
    this.trafficTarget = trafficTargetFor(this.distanceM, profileMaxTraffic);
    this.policeTarget = policeTargetFor(this.stage, profileMaxPolice);
    return {
      stage: this.stage,
      trafficTarget: this.trafficTarget,
      policeTarget: this.policeTarget,
    };
  }

  getTrafficTarget(): number {
    return this.trafficTarget;
  }

  getPoliceTarget(): number {
    return this.policeTarget;
  }
}
