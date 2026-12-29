export interface KeyboardCallbacks {
  onConfirm?: () => void;
  onPause?: () => void;
}

const GAME_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** Captures physical key codes and clears all held keys on window blur or tab hide. */
export class KeyboardSource {
  private readonly keys = new Set<string>();
  private readonly callbacks: KeyboardCallbacks;
  private attached = false;

  constructor(callbacks: KeyboardCallbacks = {}) {
    this.callbacks = callbacks;
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.keys.clear();
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  clear(): void {
    this.keys.clear();
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isEditableTarget(event.target)) return;

    if (event.code === 'Enter') {
      if (!(document.activeElement instanceof HTMLButtonElement)) {
        this.callbacks.onConfirm?.();
      }
      return;
    }
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) this.callbacks.onPause?.();
      return;
    }
    if (!GAME_CODES.has(event.code)) return;

    // Let a focused button use Space and Enter normally.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;

    event.preventDefault();
    this.keys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
  };

  private readonly handleVisibility = (): void => {
    if (document.hidden) this.keys.clear();
  };
}
