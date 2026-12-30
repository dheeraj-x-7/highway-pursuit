import type { HudPopup, PopupKind, RunSummary } from '../../shared/types';
import { BALANCE } from '../config/balance';
import { clamp } from '../core/math';
import type { PlayerVehicle } from '../vehicles/PlayerVehicle';

interface PopupEntry {
  id: number;
  kind: PopupKind;
  text: string;
  expiresAt: number;
}

/**
 * Score, combo, near misses, ram and takedown rewards, popups and the run summary
 * (GAME_DESIGN.md §11). Pure logic with a reference to the player for nitro gains.
 */
export class ScoreSystem {
  private readonly player: PlayerVehicle;
  score = 0;
  combo: number = BALANCE.score.comboMin;
  comboTimer = 0;
  maxCombo: number = BALANCE.score.comboMin;
  nearMisses = 0;
  takedowns = 0;
  distanceM = 0;
  private elapsed = 0;
  private previousDistance = 0;
  private distanceNitroMeter = 0;
  private nextPopupId = 1;
  private readonly popups: PopupEntry[] = [];

  constructor(player: PlayerVehicle) {
    this.player = player;
  }

  reset(): void {
    this.score = 0;
    this.combo = BALANCE.score.comboMin;
    this.comboTimer = 0;
    this.maxCombo = BALANCE.score.comboMin;
    this.nearMisses = 0;
    this.takedowns = 0;
    this.distanceM = 0;
    this.elapsed = 0;
    this.previousDistance = 0;
    this.distanceNitroMeter = 0;
    this.nextPopupId = 1;
    this.popups.length = 0;
  }

  get comboTimerRatio(): number {
    const s = BALANCE.score;
    if (this.combo <= s.comboMin) return 0;
    return clamp(this.comboTimer / s.comboWindow, 0, 1);
  }

  get pursuitPointsEarned(): number {
    return Math.floor(this.score / BALANCE.score.pursuitPointDivisor);
  }

  /** Advances timers, distance score and the distance nitro drip. */
  update(dt: number, distanceM: number, player: PlayerVehicle = this.player): void {
    const s = BALANCE.score;
    this.elapsed += dt;
    const distance = Math.max(this.previousDistance, distanceM);
    const delta = distance - this.previousDistance;
    this.previousDistance = distance;
    this.distanceM = distance;
    this.score += delta * s.perMeter;

    this.distanceNitroMeter += delta;
    const nitro = BALANCE.nitro;
    while (this.distanceNitroMeter >= nitro.distanceInterval) {
      this.distanceNitroMeter -= nitro.distanceInterval;
      player.addNitro(nitro.distanceGain);
    }

    if (this.combo > s.comboMin) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = s.comboMin;
      }
    }
    while (this.popups.length > 0 && this.popups[0].expiresAt <= this.elapsed) {
      this.popups.shift();
    }
  }

  handleNearMiss(): number {
    const s = BALANCE.score;
    this.nearMisses++;
    const points = this.raiseComboAndScore(s.nearMiss, true);
    this.player.addNitro(BALANCE.nitro.nearMissGain);
    this.addPopup('nearmiss', `NEAR MISS +${Math.round(points)}`);
    return points;
  }

  handlePlayerHit(
    kind: 'traffic' | 'police' | 'nitroRam' | 'barrier',
    damaged: boolean,
    damageAmount = 0,
  ): void {
    const s = BALANCE.score;
    if (kind === 'nitroRam') {
      const points = s.policeRam * this.combo;
      this.score += points;
      this.player.addNitro(BALANCE.nitro.policeRamGain);
      this.addPopup('info', `RAM +${Math.round(points)}`);
      if (damaged && damageAmount >= 1) {
        this.addPopup('damage', `HIT -${Math.round(damageAmount)}%`);
      }
      return;
    }
    if (damaged) {
      this.resetCombo();
      if (damageAmount >= 1) {
        const label = kind === 'barrier' ? 'BARRIER' : 'HIT';
        this.addPopup('damage', `${label} -${Math.round(damageAmount)}%`);
      }
    }
  }

  handlePoliceDisabled(): void {
    const s = BALANCE.score;
    this.takedowns++;
    const points = this.raiseComboAndScore(s.takedown, true);
    this.player.addNitro(BALANCE.nitro.takedownGain);
    this.addPopup('takedown', `TAKEDOWN +${Math.round(points)}`);
  }

  resetCombo(): void {
    this.combo = BALANCE.score.comboMin;
    this.comboTimer = 0;
  }

  activePopups(): HudPopup[] {
    return this.popups.map((p) => ({ id: p.id, kind: p.kind, text: p.text }));
  }

  buildSummary(previousBestScore: number): RunSummary {
    const finalScore = Math.floor(this.score);
    return {
      distanceM: Math.floor(this.distanceM),
      score: finalScore,
      bestScore: Math.max(previousBestScore, finalScore),
      newBest: finalScore > previousBestScore,
      maxCombo: this.maxCombo,
      nearMisses: this.nearMisses,
      takedowns: this.takedowns,
      pursuitPointsEarned: this.pursuitPointsEarned,
    };
  }

  private raiseComboAndScore(basePoints: number, raiseCombo: boolean): number {
    const s = BALANCE.score;
    const points = basePoints * this.combo;
    this.score += points;
    if (raiseCombo) {
      this.combo = Math.min(s.comboMax, this.combo + s.comboStep);
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    }
    this.comboTimer = s.comboWindow;
    return points;
  }

  private addPopup(kind: PopupKind, text: string): void {
    const limit = BALANCE.run.popupHistoryLimit;
    while (this.popups.length >= limit) this.popups.shift();
    this.popups.push({
      id: this.nextPopupId++,
      kind,
      text,
      expiresAt: this.elapsed + BALANCE.run.popupLifetimeSeconds,
    });
  }
}
