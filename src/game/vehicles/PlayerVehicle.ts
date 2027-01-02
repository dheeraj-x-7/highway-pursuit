import type { InputState } from '../../shared/types';
import { BALANCE, HANDLING } from '../config/balance';
import { clamp } from '../core/math';
import { damageLevel, damagePerformance } from '../systems/damage';
import { VehicleBody, type BodyBounds, type EdgeSide } from './VehicleBody';

export interface BarrierHit {
  side: -1 | 1;
  damage: number;
  /** 0.35 .. 1.0 impact strength for camera shake, sound and sparks. */
  strength: number;
}

export interface PlayerStepResult {
  edgeSide: EdgeSide;
  nitroActive: boolean;
  nitroStarted: boolean;
  nitroEnded: boolean;
  /** Set when a hard barrier impact applied damage this step. */
  barrierHit: BarrierHit | null;
}

/**
 * Player state on top of the shared VehicleBody: damage, nitro, nitro lockout, the
 * collision mercy timer and the barrier impact cooldown. Rules come from
 * GAME_DESIGN.md §6-§8.
 */
export class PlayerVehicle {
  readonly body: VehicleBody;

  damage: number = BALANCE.player.startDamage;
  nitro: number = BALANCE.nitro.start;
  nitroActive = false;
  nitroLockout = 0;
  mercyTimer = 0;
  barrierCooldown = 0;
  /** Distance driven in meters, used as the open-world run distance instead of `s`. */
  odometer = 0;

  constructor() {
    this.body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
  }

  reset(x = 0, s = 0, heading = 0): void {
    this.body.reset(x, s, 0, heading);
    this.damage = BALANCE.player.startDamage;
    this.nitro = BALANCE.nitro.start;
    this.nitroActive = false;
    this.nitroLockout = 0;
    this.mercyTimer = 0;
    this.barrierCooldown = 0;
    this.odometer = 0;
  }

  addNitro(amount: number): void {
    this.nitro = clamp(this.nitro + amount, 0, BALANCE.nitro.capacity);
  }

  /**
   * Apply a collision result. Push and speed loss always apply; damage and the mercy window
   * apply only when the mercy timer is not active. Returns true when damage was applied.
   */
  applyHit(
    damage: number,
    pushX: number,
    speedFactor: number,
    bounds: BodyBounds | null = null,
    pushS = 0,
  ): boolean {
    const body = this.body;
    if (bounds) {
      body.x += pushX;
      body.s += pushS;
      clampToBounds(body, bounds);
    } else {
      const limit = BALANCE.road.lateralLimit;
      body.x = clamp(body.x + pushX, -limit, limit);
    }
    body.scaleVelocity(clamp(speedFactor, 0, 1));
    if (this.mercyTimer > 0) return false;
    this.damage = Math.max(0, this.damage - Math.max(0, damage));
    this.mercyTimer = BALANCE.damage.mercyTime;
    return true;
  }

  step(dt: number, input: InputState, bounds: BodyBounds | null = null): PlayerStepResult {
    this.mercyTimer = Math.max(0, this.mercyTimer - dt);
    this.nitroLockout = Math.max(0, this.nitroLockout - dt);
    this.barrierCooldown = Math.max(0, this.barrierCooldown - dt);

    const nitro = BALANCE.nitro;
    const wasActive = this.nitroActive;
    const wantsNitro = input.nitro && input.brake <= 0 && !input.handbrake;

    if (this.nitroActive) {
      if (!wantsNitro || this.nitro <= 0) this.nitroActive = false;
    } else if (wantsNitro && this.nitroLockout <= 0 && this.nitro >= nitro.minActivate) {
      this.nitroActive = true;
    }

    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - nitro.drainPerSecond * dt);
      if (this.nitro <= 0) {
        this.nitro = 0;
        this.nitroActive = false;
        this.nitroLockout = nitro.lockoutTime;
      }
    }

    const perf = damagePerformance(damageLevel(this.damage));
    const body = this.body;
    const startX = body.x;
    const startS = body.s;
    const edgeSide = body.driveStep(
      dt,
      input,
      this.nitroActive,
      perf.accelFactor,
      perf.topSpeedFactor,
      bounds,
    );

    // A hard barrier impact needs speed and steering into the wall. It uses its own
    // cooldown so a light scrape never drains the car, but holding into the wall at
    // speed still costs damage, speed and a bounce off the barrier.
    let barrierHit: BarrierHit | null = null;
    const d = BALANCE.damage;
    const hitSpeed = body.groundSpeed;
    if (
      edgeSide !== 0 &&
      this.barrierCooldown <= 0 &&
      body.steerAmount * edgeSide >= d.barrierMinSteer &&
      hitSpeed >= d.barrierMinSpeed
    ) {
      const speedRatio = clamp(
        (hitSpeed - d.barrierMinSpeed) / (HANDLING.maxSpeed - d.barrierMinSpeed),
        0,
        1,
      );
      const steerRatio = clamp(Math.abs(body.steerAmount), 0, 1);
      const damage = Math.min(
        d.barrierMax,
        d.barrierMin + (d.barrierMax - d.barrierMin) * speedRatio * (0.55 + 0.45 * steerRatio),
      );
      this.damage = Math.max(0, this.damage - damage);
      body.scaleVelocity(d.barrierSpeedLoss);
      if (bounds) {
        body.x -= edgeSide * bounds.nx * d.barrierBounce;
        body.s -= edgeSide * bounds.ns * d.barrierBounce;
        body.applyBarrierBounce(edgeSide, 2.2, bounds.nx, bounds.ns);
      } else {
        body.x = edgeSide * (BALANCE.road.lateralLimit - d.barrierBounce);
        body.applyBarrierBounce(edgeSide, 2.2);
      }
      this.barrierCooldown = d.barrierCooldown;
      barrierHit = {
        side: edgeSide,
        damage,
        strength: clamp(0.35 + 0.65 * speedRatio, 0, 1),
      };
    }

    this.odometer += Math.hypot(body.x - startX, body.s - startS);

    return {
      edgeSide,
      nitroActive: this.nitroActive,
      nitroStarted: !wasActive && this.nitroActive,
      nitroEnded: wasActive && !this.nitroActive,
      barrierHit,
    };
  }
}

function clampToBounds(body: VehicleBody, bounds: BodyBounds): void {
  const lateral = (body.x - bounds.x) * bounds.nx + (body.s - bounds.s) * bounds.ns;
  if (lateral > bounds.max) {
    const excess = lateral - bounds.max;
    body.x -= bounds.nx * excess;
    body.s -= bounds.ns * excess;
  } else if (lateral < bounds.min) {
    const excess = lateral - bounds.min;
    body.x -= bounds.nx * excess;
    body.s -= bounds.ns * excess;
  }
}
