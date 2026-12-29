import type { InputState } from '../../shared/types';
import { BALANCE } from '../config/balance';
import { clamp } from '../core/math';
import { VehicleBody, type EdgeSide } from './VehicleBody';

export interface PlayerStepResult {
  edgeSide: EdgeSide;
  nitroActive: boolean;
  nitroStarted: boolean;
  nitroEnded: boolean;
}

/**
 * Player state on top of the shared VehicleBody: damage, nitro, nitro lockout and the
 * collision mercy timer. Rules come from GAME_DESIGN.md §6-§8.
 */
export class PlayerVehicle {
  readonly body: VehicleBody;

  damage: number = BALANCE.player.startDamage;
  nitro: number = BALANCE.nitro.start;
  nitroActive = false;
  nitroLockout = 0;
  mercyTimer = 0;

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
    this.body.speed = Math.max(0, this.body.speed * clamp(speedFactor, 0, 1));
    if (this.mercyTimer > 0) return false;
    this.damage = Math.max(0, this.damage - Math.max(0, damage));
    this.mercyTimer = BALANCE.damage.mercyTime;
    return true;
  }

  step(dt: number, input: InputState): PlayerStepResult {
    this.mercyTimer = Math.max(0, this.mercyTimer - dt);
    this.nitroLockout = Math.max(0, this.nitroLockout - dt);

    const nitro = BALANCE.nitro;
    const wasActive = this.nitroActive;
    const wantsNitro = input.nitro && input.brake <= 0;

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

    const edgeSide = this.body.driveStep(dt, input, this.nitroActive);
    return {
      edgeSide,
      nitroActive: this.nitroActive,
      nitroStarted: !wasActive && this.nitroActive,
      nitroEnded: wasActive && !this.nitroActive,
    };
  }
}
