import type { InputState, TouchInputController } from '../../shared/types';
import { KeyboardSource } from './KeyboardSource';
import { TouchSource } from './TouchSource';

export interface InputManagerOptions {
  isTouchDevice: boolean;
  onConfirm?: () => void;
  onPause?: () => void;
}

/**
 * Merges keyboard and touch intent into one InputState, sampled once per fixed step.
 * Input sources report raw intent; steering smoothing lives in PlayerVehicle.
 */
export class InputManager {
  private readonly keyboard: KeyboardSource;
  private readonly touchSource = new TouchSource();
  private readonly isTouchDevice: boolean;
  private readonly state: InputState = {
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    nitro: false,
  };
  private readonly controller: TouchInputController;
  private attached = false;

  constructor(options: InputManagerOptions) {
    this.isTouchDevice = options.isTouchDevice;
    this.keyboard = new KeyboardSource({
      onConfirm: options.onConfirm,
      onPause: options.onPause,
    });
    this.controller = {
      setSteerLeft: (active) => this.touchSource.setSteerLeft(active),
      setSteerRight: (active) => this.touchSource.setSteerRight(active),
      setBrake: (active) => this.touchSource.setBrake(active),
      setHandbrake: (active) => this.touchSource.setHandbrake(active),
      setNitro: (active) => this.touchSource.setNitro(active),
      clearAll: () => this.touchSource.clearAll(),
    };
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.keyboard.attach();
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.keyboard.detach();
  }

  get touchController(): TouchInputController {
    return this.controller;
  }

  /** Build the merged raw input for this simulation step. Reuses one object. */
  sample(): InputState {
    const left =
      this.keyboard.isDown('KeyA') || this.keyboard.isDown('ArrowLeft') || this.touchSource.left;
    const right =
      this.keyboard.isDown('KeyD') || this.keyboard.isDown('ArrowRight') || this.touchSource.right;
    const keyboardThrottle = this.keyboard.isDown('KeyW') || this.keyboard.isDown('ArrowUp');
    const brakeKey = this.keyboard.isDown('KeyS') || this.keyboard.isDown('ArrowDown');

    this.state.steer = (right ? 1 : 0) - (left ? 1 : 0);
    // Touch devices always accelerate in V1 (ADR-014).
    this.state.throttle = this.isTouchDevice ? 1 : keyboardThrottle ? 1 : 0;
    this.state.brake = brakeKey || this.touchSource.brake ? 1 : 0;
    this.state.handbrake = this.keyboard.isDown('Space') || this.touchSource.handbrake;
    // Shift is nitro; Space is the handbrake.
    this.state.nitro =
      this.keyboard.isDown('ShiftLeft') ||
      this.keyboard.isDown('ShiftRight') ||
      this.touchSource.nitro;
    return this.state;
  }

  clearAll(): void {
    this.keyboard.clear();
    this.touchSource.clearAll();
  }

  dispose(): void {
    this.detach();
    this.clearAll();
  }
}
