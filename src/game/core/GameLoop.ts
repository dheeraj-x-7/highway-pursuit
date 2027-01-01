import { SIM } from '../config/balance';
import { clamp } from './math';

export interface LoopCallbacks {
  fixedUpdate(dt: number): void;
  renderFrame(alpha: number, frameDeltaMs: number): void;
}

/**
 * requestAnimationFrame loop with a fixed 60 Hz simulation step and render interpolation.
 * Extra accumulator time after a hitch is dropped instead of replayed.
 */
export class GameLoop {
  private rafId = 0;
  private running = false;
  private lastTime = 0;
  private accumulator = 0;
  private readonly callbacks: LoopCallbacks;
  private readonly boundFrame: (now: number) => void;

  constructor(callbacks: LoopCallbacks) {
    this.callbacks = callbacks;
    this.boundFrame = this.frame.bind(this);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.boundFrame);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  get isRunning(): boolean {
    return this.running;
  }

  private frame(now: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.boundFrame);

    let delta = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (!(delta > 0)) delta = 0;
    const frameDeltaMs = delta * 1000;
    if (delta > SIM.MAX_FRAME_DELTA) delta = SIM.MAX_FRAME_DELTA;

    this.accumulator += delta;
    let steps = 0;
    while (this.accumulator >= SIM.FIXED_DT && steps < SIM.MAX_STEPS_PER_FRAME) {
      this.callbacks.fixedUpdate(SIM.FIXED_DT);
      this.accumulator -= SIM.FIXED_DT;
      steps++;
    }
    if (steps === SIM.MAX_STEPS_PER_FRAME) this.accumulator = 0;

    const alpha = clamp(this.accumulator / SIM.FIXED_DT, 0, 1);
    this.callbacks.renderFrame(alpha, frameDeltaMs);
  }
}
