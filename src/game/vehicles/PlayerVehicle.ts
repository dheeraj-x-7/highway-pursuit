import type { InputState } from '../../shared/types';
import { BALANCE, HANDLING } from '../config/balance';
import { clamp } from '../core/math';
import { damageLevel, damagePerformance } from '../systems/damage';
import { VehicleBody, type EdgeSide } from './VehicleBody';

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

  constructor() {
    this.body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
  }

  reset(): void {
    this.body.reset(0, 0, 0);
    this.damage = BALANCE.player.startDamage;
    this.nitro = BALANCE.nitro.start;
    this.nitroActive = false;
    this.nitroLockout = 0;
    this.mercyTimer = 0;
    this.barrierCooldown = 0;
  }

  addNitro(amount: number): void {
    this.nitro = clamp(this.nitro + amount, 0, BALANCE.nitro.capacity);
  }

  /**
   * Apply a collision result. Push and speed loss always apply; damage and the mercy window
   * apply only when the mercy timer is not active. Returns true when damage was applied.
   */
  applyHit(damage: number, pushX: number, speedFactor: number): boolean {
    const limit = BALANCE.road.lateralLimit;
    this.body.x = clamp(this.body.x + pushX, -limit, limit);
    this.body.scaleVelocity(clamp(speedFactor, 0, 1));
    if (this.mercyTimer > 0) return false;
    this.damage = Math.max(0, this.damage - Math.max(0, damage));
    this.mercyTimer = BALANCE.damage.mercyTime;
    return true;
  }

  step(dt: number, input: InputState): PlayerStepResult {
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
    const edgeSide = body.driveStep(
      dt,
      input,
      this.nitroActive,
      perf.accelFactor,
      perf.topSpeedFactor,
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
      body.x = edgeSide * (BALANCE.road.lateralLimit - d.barrierBounce);
      body.applyBarrierBounce(edgeSide, 2.2);
      this.barrierCooldown = d.barrierCooldown;
      barrierHit = {
        side: edgeSide,
        damage,
        strength: clamp(0.35 + 0.65 * speedRatio, 0, 1),
      };
    }

    return {
      edgeSide,
      nitroActive: this.nitroActive,
      nitroStarted: !wasActive && this.nitroActive,
      nitroEnded: wasActive && !this.nitroActive,
      barrierHit,
    };
  }
}
