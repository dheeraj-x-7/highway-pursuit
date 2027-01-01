import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { ADAPTIVE } from '../config/graphicsProfiles';

export interface AdaptiveSampleResult {
  scaleChanged: boolean;
  /** True when resolution is already at the profile minimum and Auto should step down. */
  qualityStepDown: boolean;
}

/**
 * Smoothed frame-time monitor that adjusts render resolution to protect frame rate.
 * Uses an exponential moving average so it responds to a spike within about 1-2 s,
 * then recovers slowly only after ADAPTIVE.recoverDelaySeconds of light frames.
 */
export class AdaptiveResolution {
  // Exponential moving average of frame time: reacts within about a second even at low FPS.
  private emaFrameMs = 0;
  private hasEma = false;

  private readonly isTouch: boolean;
  private config: GraphicsProfileConfig;
  private scale = 1;
  private secondTimer = 0;
  private enabledElapsed = 0;
  private secondsSinceDowngrade = 999;
  private elapsed = 0;
  private upgradePauseUntil = 0;
  private recentDowngrades: number[] = [];
  private wasEnabled = false;
  private readonly result: AdaptiveSampleResult = { scaleChanged: false, qualityStepDown: false };

  constructor(config: GraphicsProfileConfig, isTouch: boolean) {
    this.config = config;
    this.isTouch = isTouch;
  }

  get currentScale(): number {
    return this.scale;
  }

  reset(config: GraphicsProfileConfig, keepScale = false): void {
    this.config = config;
    if (!keepScale) this.scale = 1;
    this.scale = Math.min(1, Math.max(config.minResolutionScale, this.scale));
    this.secondTimer = 0;
    this.enabledElapsed = 0;
    this.secondsSinceDowngrade = 999;
    this.elapsed = 0;
    this.upgradePauseUntil = 0;
    this.recentDowngrades = [];
    this.wasEnabled = false;
    this.emaFrameMs = 0;
    this.hasEma = false;
  }

  /**
   * Record one rendered frame. Call once per animation frame while the simulation is active.
   */
  sample(frameMs: number, dtSeconds: number, enabled: boolean): AdaptiveSampleResult {
    const result = this.result;
    result.scaleChanged = false;
    result.qualityStepDown = false;
    if (!enabled) {
      this.wasEnabled = false;
      return result;
    }
    if (!this.wasEnabled) {
      this.wasEnabled = true;
      this.secondTimer = 0;
      this.enabledElapsed = 0;
      this.emaFrameMs = 0;
      this.hasEma = false;
    }

    // Ignore startup hitches right after the run begins (camera switch, first-frame compile).
    this.enabledElapsed += dtSeconds;
    this.secondsSinceDowngrade += dtSeconds;
    if (this.enabledElapsed < ADAPTIVE.warmupSeconds) return result;

    const clamped = Math.min(Math.max(frameMs, 0), 100);
    if (!this.hasEma) {
      this.emaFrameMs = clamped;
      this.hasEma = true;
    } else {
      const alpha = 1 - Math.exp(-dtSeconds / ADAPTIVE.emaTimeConstantSeconds);
      this.emaFrameMs += (clamped - this.emaFrameMs) * alpha;
    }

    this.elapsed += dtSeconds;
    this.secondTimer += dtSeconds;
    if (this.secondTimer < 1 - 1e-6) return result;
    this.secondTimer = 0;

    const average = this.emaFrameMs;
    const upper = this.isTouch ? ADAPTIVE.mobileUpperFrameMs : ADAPTIVE.desktopUpperFrameMs;
    const lower = this.isTouch ? ADAPTIVE.mobileLowerFrameMs : ADAPTIVE.desktopLowerFrameMs;

    if (average > upper) {
      if (this.scale > this.config.minResolutionScale + 1e-6) {
        if (this.secondsSinceDowngrade >= ADAPTIVE.downgradeCooldownSeconds - 1e-6) {
          this.scale = Math.max(
            this.config.minResolutionScale,
            this.scale - ADAPTIVE.downgradePerSecond,
          );
          this.secondsSinceDowngrade = 0;
          this.noteDowngrade();
          result.scaleChanged = true;
        }
      } else {
        result.qualityStepDown = true;
      }
    } else if (
      average < lower &&
      this.scale < 1 - 1e-6 &&
      this.secondsSinceDowngrade >= ADAPTIVE.recoverDelaySeconds &&
      this.elapsed >= this.upgradePauseUntil
    ) {
      this.scale = Math.min(1, this.scale + ADAPTIVE.upgradePerSecond);
      result.scaleChanged = true;
    }
    return result;
  }

  private noteDowngrade(): void {
    const cutoff = this.elapsed - ADAPTIVE.heavyDowngradeWindowSeconds;
    while (this.recentDowngrades.length > 0 && this.recentDowngrades[0] < cutoff) {
      this.recentDowngrades.shift();
    }
    this.recentDowngrades.push(this.elapsed);
    if (this.recentDowngrades.length >= 2) {
      this.upgradePauseUntil = this.elapsed + ADAPTIVE.heavyDowngradePauseSeconds;
      this.recentDowngrades = [];
    }
  }
}
