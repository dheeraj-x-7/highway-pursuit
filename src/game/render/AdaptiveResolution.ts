import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { ADAPTIVE } from '../config/graphicsProfiles';

export interface AdaptiveSampleResult {
  scaleChanged: boolean;
  /** True when resolution is already at the profile minimum and Auto should step down. */
  qualityStepDown: boolean;
}

/** Smoothed frame-time monitor that adjusts render resolution to protect frame rate. */
export class AdaptiveResolution {
  private readonly samples = new Float32Array(60);
  private sampleIndex = 0;
  private sampleCount = 0;
  private sampleSum = 0;

  private readonly isTouch: boolean;
  private config: GraphicsProfileConfig;
  private scale = 1;
  private secondTimer = 0;
  private secondsSinceDowngrade = 999;
  private elapsed = 0;
  private upgradePauseUntil = 0;
  private recentDowngrades: number[] = [];
  private wasEnabled = false;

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
    this.secondsSinceDowngrade = 999;
    this.elapsed = 0;
    this.upgradePauseUntil = 0;
    this.recentDowngrades = [];
    this.clearSamples();
  }

  /**
   * Record one rendered frame. Call once per animation frame while the simulation is active.
   */
  sample(frameMs: number, dtSeconds: number, enabled: boolean): AdaptiveSampleResult {
    const result: AdaptiveSampleResult = { scaleChanged: false, qualityStepDown: false };
    if (!enabled) {
      this.wasEnabled = false;
      return result;
    }
    if (!this.wasEnabled) {
      this.wasEnabled = true;
      this.clearSamples();
      this.secondTimer = 0;
    }

    const clamped = Math.min(Math.max(frameMs, 0), 100);
    if (this.sampleCount < this.samples.length) {
      this.samples[this.sampleIndex] = clamped;
      this.sampleSum += clamped;
      this.sampleCount++;
    } else {
      this.sampleSum -= this.samples[this.sampleIndex];
      this.samples[this.sampleIndex] = clamped;
      this.sampleSum += clamped;
    }
    this.sampleIndex = (this.sampleIndex + 1) % this.samples.length;

    this.elapsed += dtSeconds;
    this.secondsSinceDowngrade += dtSeconds;
    this.secondTimer += dtSeconds;
    if (this.secondTimer < 1) return result;
    this.secondTimer -= 1;

    const average = this.sampleSum / Math.max(1, this.sampleCount);
    const upper = this.isTouch ? ADAPTIVE.mobileUpperFrameMs : ADAPTIVE.desktopUpperFrameMs;
    const lower = this.isTouch ? ADAPTIVE.mobileLowerFrameMs : ADAPTIVE.desktopLowerFrameMs;

    if (average > upper) {
      if (this.scale > this.config.minResolutionScale + 1e-6) {
        this.scale = Math.max(this.config.minResolutionScale, this.scale - ADAPTIVE.downgradePerSecond);
        this.secondsSinceDowngrade = 0;
        this.noteDowngrade();
        result.scaleChanged = true;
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

  private clearSamples(): void {
    this.sampleIndex = 0;
    this.sampleCount = 0;
    this.sampleSum = 0;
  }
}
