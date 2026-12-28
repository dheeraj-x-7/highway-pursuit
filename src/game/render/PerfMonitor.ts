import { SIM } from '../config/balance';

export interface PerfSample {
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
}

/** Collects frame and simulation timings and produces one sample every 0.25 s. */
export class PerfMonitor {
  private frames = 0;
  private elapsedMs = 0;
  private simMsSum = 0;
  private simSteps = 0;

  recordSim(ms: number): void {
    this.simMsSum += ms;
    this.simSteps++;
  }

  recordFrame(frameDeltaMs: number): PerfSample | null {
    this.frames++;
    this.elapsedMs += Math.max(0, frameDeltaMs);
    if (this.elapsedMs < SIM.PERF_PUBLISH_INTERVAL * 1000) return null;

    const sample: PerfSample = {
      fps: (this.frames * 1000) / this.elapsedMs,
      frameTimeMs: this.elapsedMs / this.frames,
      simTimeMs: this.simSteps > 0 ? this.simMsSum / this.simSteps : 0,
    };
    this.frames = 0;
    this.elapsedMs = 0;
    this.simMsSum = 0;
    this.simSteps = 0;
    return sample;
  }

  resetWindow(): void {
    this.frames = 0;
    this.elapsedMs = 0;
  }
}
