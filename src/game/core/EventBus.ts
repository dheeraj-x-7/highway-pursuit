/** Gameplay facts emitted inside the engine and consumed by score, audio and effects. */
export interface GameplayEvents {
  playerHit: {
    kind: 'traffic' | 'police' | 'nitroRam' | 'barrier';
    strength: number;
    x: number;
    z: number;
    damaged: boolean;
    /** Damage taken by the player on this hit (0 when absorbed by the mercy window). */
    damage: number;
  };
  collisionSparks: { x: number; z: number; count: number; strength: number };
  /** Visible body dent request, in the target vehicle's model space (front = -Z). */
  vehicleDent: {
    target: 'player' | 'police';
    /** Pool index for police targets; 0 for the player. */
    index: number;
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    strength: number;
  };
  nearMiss: { side: -1 | 1; x: number; z: number };
  takedown: { x: number; z: number };
  policeDisabled: { x: number; z: number };
  edgeScrape: { side: -1 | 1; strength: number };
  nitroToggle: { active: boolean };
  countdownBeep: { final: boolean };
  runEnded: Record<string, never>;
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameplayEvents, Set<Listener<never>>>();

  on<K extends keyof GameplayEvents>(event: K, listener: Listener<GameplayEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<Listener<never>>();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => {
      set?.delete(listener as Listener<never>);
    };
  }

  emit<K extends keyof GameplayEvents>(event: K, payload: GameplayEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      (listener as Listener<GameplayEvents[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
