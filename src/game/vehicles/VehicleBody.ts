import type { InputState } from '../../shared/types';
import { BALANCE } from '../config/balance';
import { clamp, moveTowards, msToKmh } from '../core/math';

export type EdgeSide = -1 | 0 | 1;

/**
 * Shared arcade motion math. Positions are in track space: `s` increases forward and
 * `x` is the lateral position in meters. Pure logic, no rendering, no allocation.
 */
export class VehicleBody {
  readonly halfWidth: number;
  readonly halfLength: number;

  x = 0;
  s = 0;
  speed = 0;
  steerAmount = 0;
  lateralVelocity = 0;
  prevX = 0;
  prevS = 0;

  constructor(width: number, length: number) {
    this.halfWidth = width / 2;
    this.halfLength = length / 2;
  }

  reset(x: number, s: number, speed = 0): void {
    this.x = x;
    this.s = s;
    this.speed = speed;
    this.steerAmount = 0;
    this.lateralVelocity = 0;
    this.prevX = x;
    this.prevS = s;
  }

  capturePrevious(): void {
    this.prevX = this.x;
    this.prevS = this.s;
  }

  /** Smooth steering toward a target in [-1, 1] with a response time in seconds. */
  steer(dt: number, target: number, responseTime: number = BALANCE.player.steerResponse): void {
    const clampedTarget = clamp(target, -1, 1);
    if (responseTime <= 0) {
      this.steerAmount = clampedTarget;
      return;
    }
    this.steerAmount = moveTowards(this.steerAmount, clampedTarget, dt / responseTime);
  }

  /**
   * One fixed-step of player-style driving: speed, steering, lateral limits, edge scrub
   * and forward integration. Returns which road edge was hit, if any. Damage can lower
   * acceleration and top speed through the optional factors (both 1 at full health).
   */
  driveStep(
    dt: number,
    input: InputState,
    nitroActive: boolean,
    accelFactor = 1,
    topSpeedFactor = 1,
  ): EdgeSide {
    this.capturePrevious();
    const p = BALANCE.player;
    const throttle = clamp(input.throttle, 0, 1);
    const brake = clamp(input.brake, 0, 1);
    const topSpeed = p.topSpeed * topSpeedFactor;
    const nitroTopSpeed = p.nitroTopSpeed * topSpeedFactor;
    const acceleration = p.acceleration * accelFactor;
    const nitroAcceleration = p.nitroAcceleration * Math.min(1, accelFactor + 0.1);

    if (brake > 0) {
      if (this.speed > p.minCrawlSpeed) {
        this.speed = Math.max(p.minCrawlSpeed, this.speed - p.braking * brake * dt);
      }
    } else if (nitroActive) {
      if (this.speed < nitroTopSpeed) {
        this.speed = Math.min(
          nitroTopSpeed,
          this.speed + this.accelerationAt(nitroTopSpeed - this.speed, nitroAcceleration) * dt,
        );
      } else if (this.speed > nitroTopSpeed) {
        this.speed = Math.max(nitroTopSpeed, this.speed - p.overspeedDecel * dt);
      }
    } else if (throttle > 0) {
      if (this.speed < topSpeed) {
        this.speed = Math.min(
          topSpeed,
          this.speed + this.accelerationAt(topSpeed - this.speed, acceleration) * throttle * dt,
        );
      } else if (this.speed > topSpeed) {
        this.speed = Math.max(topSpeed, this.speed - p.overspeedDecel * dt);
      }
    } else {
      const decel = this.speed > topSpeed ? p.overspeedDecel : p.coast;
      this.speed = Math.max(0, this.speed - decel * dt);
    }

    this.steer(dt, input.steer, p.steerResponse);
    const canSteer = msToKmh(this.speed) >= p.minSteerSpeedKmh;
    const speedRatio = canSteer ? clamp(this.speed / p.topSpeed, 0, 1) : 0;
    this.lateralVelocity = this.steerAmount * p.maxLateralSpeed * speedRatio;
    this.x += this.lateralVelocity * dt;

    const limit = BALANCE.road.lateralLimit;
    let edge: EdgeSide = 0;
    if (this.x > limit) {
      this.x = limit;
      edge = 1;
    } else if (this.x < -limit) {
      this.x = -limit;
      edge = -1;
    }
    if (edge !== 0) {
      this.lateralVelocity = 0;
      this.speed = Math.max(0, this.speed * (1 - p.edgeScrubRate * dt));
    }

    this.s += this.speed * dt;
    return edge;
  }

  private accelerationAt(remaining: number, baseAcceleration: number): number {
    const p = BALANCE.player;
    if (remaining <= 0) return 0;
    if (remaining >= p.topSpeedTaper) return baseAcceleration;
    return Math.max(p.minAcceleration, (baseAcceleration * remaining) / p.topSpeedTaper);
  }
}
