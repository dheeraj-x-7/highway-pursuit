import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { PlayerVehicle } from '../vehicles/PlayerVehicle';
import { nearMissSide } from './NearMissRules';
import { ScoreSystem } from './ScoreSystem';

function setup(): { player: PlayerVehicle; score: ScoreSystem } {
  const player = new PlayerVehicle();
  player.reset();
  const score = new ScoreSystem(player);
  score.reset();
  return { player, score };
}

describe('near miss detection', () => {
  it('counts a close pass on the left or right', () => {
    expect(nearMissSide(-5, 5, 1.0, 80, false, -3.6, 0)).toBe(-1);
    expect(nearMissSide(-5, 5, 1.0, 80, false, 3.6, 0)).toBe(1);
  });

  it('ignores contact, wide gaps, slow closing and non-crossing', () => {
    expect(nearMissSide(-5, 5, 1.0, 80, true, 3.6, 0)).toBe(0);
    expect(nearMissSide(-5, 5, 2.0, 80, false, 3.6, 0)).toBe(0);
    expect(nearMissSide(-5, 5, 1.0, 39, false, 3.6, 0)).toBe(0);
    expect(nearMissSide(5, 2, 1.0, 80, false, 3.6, 0)).toBe(0);
    expect(nearMissSide(-5, -1, 1.0, 80, false, 3.6, 0)).toBe(0);
  });
});

describe('ScoreSystem', () => {
  it('awards 1 point per meter and 1 nitro per 150 m', () => {
    const { player, score } = setup();
    player.nitro = 0;
    score.update(0.1, 140, player);
    expect(score.score).toBeCloseTo(140, 6);
    expect(player.nitro).toBe(0);
    score.update(0.1, 160, player);
    expect(score.score).toBeCloseTo(160, 6);
    expect(player.nitro).toBe(BALANCE.nitro.distanceGain);
    expect(score.distanceM).toBe(160);
  });

  it('scores near misses as 75 x combo and raises the combo by 0.25 up to 3.0', () => {
    const { player, score } = setup();
    player.nitro = 0;
    expect(score.handleNearMiss()).toBeCloseTo(75, 6);
    expect(score.combo).toBeCloseTo(1.25, 6);
    expect(score.handleNearMiss()).toBeCloseTo(75 * 1.25, 6);
    expect(score.combo).toBeCloseTo(1.5, 6);
    expect(score.nearMisses).toBe(2);
    expect(player.nitro).toBe(12);
    expect(score.comboTimer).toBeCloseTo(BALANCE.score.comboWindow, 6);
    for (let i = 0; i < 10; i++) score.handleNearMiss();
    expect(score.combo).toBeCloseTo(3, 6);
    expect(score.maxCombo).toBeCloseTo(3, 6);
  });

  it('resets the combo after the 4 s window or on damaging contact', () => {
    const { score } = setup();
    score.handleNearMiss();
    score.update(3, 0);
    expect(score.combo).toBeCloseTo(1.25, 6);
    expect(score.comboTimerRatio).toBeCloseTo(0.25, 6);
    score.update(1.1, 0);
    expect(score.combo).toBe(1);
    expect(score.comboTimerRatio).toBe(0);

    score.handleNearMiss();
    score.handlePlayerHit('traffic', false);
    expect(score.combo).toBeCloseTo(1.25, 6);
    score.handlePlayerHit('traffic', true);
    expect(score.combo).toBe(1);
  });

  it('shows a short damage popup for damaging hits and barrier impacts', () => {
    const { score } = setup();
    score.handlePlayerHit('traffic', true, 22);
    expect(score.activePopups().some((p) => p.kind === 'damage' && p.text === 'HIT -22%')).toBe(true);
    expect(score.combo).toBe(1);
    score.reset();
    score.handlePlayerHit('barrier', true, 9.4);
    expect(score.activePopups().some((p) => p.kind === 'damage' && p.text === 'BARRIER -9%')).toBe(
      true,
    );
    // A hit absorbed by the mercy window shows no popup.
    score.reset();
    score.handlePlayerHit('police', false, 12);
    expect(score.activePopups()).toHaveLength(0);
  });

  it('pays a nitro ram at 50 x combo without a combo reset or raise', () => {
    const { player, score } = setup();
    score.handleNearMiss();
    player.nitro = 0;
    score.handlePlayerHit('nitroRam', true);
    expect(score.score).toBeCloseTo(75 + 50 * 1.25, 6);
    expect(score.combo).toBeCloseTo(1.25, 6);
    expect(player.nitro).toBe(BALANCE.nitro.policeRamGain);
  });

  it('pays a takedown at 500 x combo, raises the combo and counts the takedown', () => {
    const { player, score } = setup();
    player.nitro = 0;
    score.handlePoliceDisabled();
    expect(score.score).toBeCloseTo(500, 6);
    expect(score.combo).toBeCloseTo(1.25, 6);
    expect(score.takedowns).toBe(1);
    expect(player.nitro).toBe(BALANCE.nitro.takedownGain);
    expect(score.activePopups().some((p) => p.kind === 'takedown')).toBe(true);
  });

  it('expires popups and builds the run summary with pursuit points', () => {
    const { score } = setup();
    score.update(1, 12345);
    score.handleNearMiss();
    expect(score.activePopups()).toHaveLength(1);
    score.update(BALANCE.run.popupLifetimeSeconds + 0.01, 12345);
    expect(score.activePopups()).toHaveLength(0);

    const summary = score.buildSummary(1000);
    expect(summary.score).toBe(Math.floor(12345 + 75));
    expect(summary.newBest).toBe(true);
    expect(summary.bestScore).toBe(summary.score);
    expect(summary.pursuitPointsEarned).toBe(Math.floor(summary.score / 100));
    expect(summary.distanceM).toBe(12345);
    expect(summary.nearMisses).toBe(1);

    const lower = score.buildSummary(999999);
    expect(lower.newBest).toBe(false);
    expect(lower.bestScore).toBe(999999);
  });
});
