import type { SaveDataV1 } from './saveTypes';

export type GamePhase =
  | 'boot'
  | 'loading'
  | 'menu'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'gameover';

export type GraphicsProfile = 'low' | 'medium' | 'high';
export type GraphicsProfileSetting = 'auto' | GraphicsProfile;
export type TimeOfDaySetting = 'day' | 'night' | 'dynamic';

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
}

export type PopupKind = 'nearmiss' | 'takedown' | 'info' | 'nitro' | 'damage';

export interface HudPopup {
  id: number;
  kind: PopupKind;
  text: string;
}

export interface HudSnapshot {
  speedKmh: number;
  distanceM: number;
  score: number;
  combo: number;
  /** 1 at a fresh combo window, 0 when it expires. */
  comboTimeRatio: number;
  nitro: number;
  nitroActive: boolean;
  damage: number;
  pursuitStage: number;
  activePolice: number;
  /** Track gap in meters to the nearest active police car, or null when none is active. */
  nearestPoliceM: number | null;
  /** 'none' | 'light' | 'moderate' | 'severe' | 'critical' */
  damageStage: string;
  /** True while the player is scraping a barrier. */
  scraping: boolean;
  bestScore: number;
  popups: HudPopup[];
  /** Countdown caption while waiting to drive ("3", "2", "1", "GO"), otherwise null. */
  countdown: string | null;
}

export interface RunSummary {
  distanceM: number;
  score: number;
  bestScore: number;
  newBest: boolean;
  maxCombo: number;
  nearMisses: number;
  takedowns: number;
  pursuitPointsEarned: number;
}

export interface PerfSnapshot {
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
  renderScale: number;
  pixelRatio: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  activeTraffic: number;
  activePolice: number;
  activeParticles: number;
  qualityStep: number;
  profile: GraphicsProfile;
  heapMb: number | null;
}

export interface LoadingState {
  progress: number;
  label: string;
}

export interface GameSnapshot {
  phase: GamePhase;
  loading: LoadingState;
  hud: HudSnapshot | null;
  runSummary: RunSummary | null;
  save: SaveDataV1;
  perf: PerfSnapshot | null;
  contextLost: boolean;
  fatalError: string | null;
  /** Non-blocking engine notice, for example an Auto quality suggestion. */
  notice: string | null;
}

export interface InputState {
  /** -1 (left) .. +1 (right). */
  steer: number;
  /** 0 .. 1. */
  throttle: number;
  /** 0 .. 1. Brakes to a stop, then reverses at low speed. */
  brake: number;
  /** Handbrake key: lowers rear grip to start a drift. */
  handbrake: boolean;
  nitro: boolean;
}

export interface TouchInputController {
  setSteerLeft(active: boolean): void;
  setSteerRight(active: boolean): void;
  setBrake(active: boolean): void;
  setHandbrake(active: boolean): void;
  setNitro(active: boolean): void;
  clearAll(): void;
}

export interface GameBridge {
  // UI -> engine commands
  startRun(): void;
  pause(): void;
  resume(): void;
  restartRun(): void;
  returnToMenu(): void;
  setGraphicsProfile(setting: GraphicsProfileSetting): void;
  setTimeOfDay(setting: TimeOfDaySetting): void;
  setVolumes(volumes: Partial<Volumes>): void;
  setReducedFlash(enabled: boolean): void;
  resetSaveData(): void;
  markHowToPlaySeen(): void;
  setOrientationPaused(paused: boolean): void;
  unlockAudio(): void;
  uiClick(): void;
  getTouchController(): TouchInputController;

  // engine -> UI state
  getSnapshot(): GameSnapshot;
  subscribe(listener: () => void): () => void;
}
