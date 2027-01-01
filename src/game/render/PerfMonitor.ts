import { SIM } from '../config/balance';

export interface PerfSample {
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
}

/** Named simulation/render sections timed when the debug profiler is active. */
export const PERF_BUCKETS = [
  'physics',
  'traffic',
  'police',
  'collisions',
  'particles',
  'score',
  'highway',
  'hud',
  'visuals',
  'camera',
  'audio',
  'render',
] as const;

export type PerfBucket = (typeof PERF_BUCKETS)[number];

const BUCKET_INDEX: Record<PerfBucket, number> = {
  physics: 0,
  traffic: 1,
  police: 2,
  collisions: 3,
  particles: 4,
  score: 5,
  highway: 6,
  hud: 7,
  visuals: 8,
  camera: 9,
  audio: 10,
  render: 11,
};

const FRAME_SAMPLE_CAPACITY = 7200;
/** A 60 Hz frame is 16.67 ms; small scheduler jitter above that is still counted. */
const OVER_16_7_MS = 16.7;
const OVER_33_4_MS = 33.4;

export interface PerfFrameStats {
  frames: number;
  durationMs: number;
  avgFps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
  meanMs: number;
  over16_7: number;
  over33_4: number;
}

export interface PerfReport {
  frames: PerfFrameStats;
  buckets: Record<PerfBucket, { avgMs: number; totalMs: number; count: number }>;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Collects frame and simulation timings and produces one sample every 0.25 s. When the
 * debug profiler is on it also keeps a rolling frame-time distribution and per-section
 * timings for repeatable browser profiling.
 */
export class PerfMonitor {
  private frames = 0;
  private elapsedMs = 0;
  private simMsSum = 0;
  private simSteps = 0;

  private readonly frameSamples = new Float64Array(FRAME_SAMPLE_CAPACITY);
  private frameSampleCount = 0;
  private frameSampleCursor = 0;
  private frameSampleTotalMs = 0;
  private over16_7 = 0;
  private over33_4 = 0;
  private readonly bucketSums = new Float64Array(PERF_BUCKETS.length);
  private readonly bucketCounts = new Float64Array(PERF_BUCKETS.length);

  recordSim(ms: number): void {
    this.simMsSum += ms;
    this.simSteps++;
  }

  /** Adds time spent in one named section. Only called when the debug profiler is on. */
  addBucket(bucket: PerfBucket, ms: number): void {
    const i = BUCKET_INDEX[bucket];
    this.bucketSums[i] += ms;
    this.bucketCounts[i]++;
  }

  /** Clears the rolling distribution and section timings before a measured run. */
  resetStats(): void {
    this.frameSampleCount = 0;
    this.frameSampleCursor = 0;
    this.frameSampleTotalMs = 0;
    this.over16_7 = 0;
    this.over33_4 = 0;
    this.bucketSums.fill(0);
    this.bucketCounts.fill(0);
  }

  recordFrame(frameDeltaMs: number, collectStats = false): PerfSample | null {
    const frameMs = Math.max(0, frameDeltaMs);
    this.frames++;
    this.elapsedMs += frameMs;
    if (collectStats) {
      this.frameSamples[this.frameSampleCursor] = frameMs;
      this.frameSampleCursor = (this.frameSampleCursor + 1) % FRAME_SAMPLE_CAPACITY;
      if (this.frameSampleCount < FRAME_SAMPLE_CAPACITY) this.frameSampleCount++;
      this.frameSampleTotalMs += frameMs;
      if (frameMs > OVER_16_7_MS) this.over16_7++;
      if (frameMs > OVER_33_4_MS) this.over33_4++;
    }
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

  getReport(): PerfReport {
    const count = this.frameSampleCount;
    const samples = this.frameSamples.slice(0, count).sort();
    const percentile = (p: number): number => {
      if (count === 0) return 0;
      const index = Math.min(count - 1, Math.max(0, Math.ceil(p * count) - 1));
      return samples[index];
    };
    const durationMs = this.frameSampleTotalMs;
    const frames: PerfFrameStats = {
      frames: count,
      durationMs: round(durationMs, 1),
      avgFps: durationMs > 0 ? round((count * 1000) / durationMs, 2) : 0,
      p50Ms: round(percentile(0.5), 2),
      p95Ms: round(percentile(0.95), 2),
      p99Ms: round(percentile(0.99), 2),
      worstMs: round(percentile(1), 2),
      meanMs: count > 0 ? round(durationMs / count, 2) : 0,
      over16_7: this.over16_7,
      over33_4: this.over33_4,
    };
    const buckets = {} as PerfReport['buckets'];
    for (let i = 0; i < PERF_BUCKETS.length; i++) {
      const name = PERF_BUCKETS[i];
      const c = this.bucketCounts[i];
      buckets[name] = {
        avgMs: c > 0 ? round(this.bucketSums[i] / c, 4) : 0,
        totalMs: round(this.bucketSums[i], 2),
        count: c,
      };
    }
    return { frames, buckets };
  }

  resetWindow(): void {
    this.frames = 0;
    this.elapsedMs = 0;
  }
}
