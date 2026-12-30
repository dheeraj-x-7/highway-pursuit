import {
  createDefaultSave,
  SAVE_CORRUPT_KEY,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
  type SaveDataV1,
} from '../../shared/saveTypes';
import type { RunSummary } from '../../shared/types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type LoadStatus = 'loaded' | 'default' | 'corrupt' | 'future' | 'unavailable';

export const SAVE_WRITE_DEBOUNCE_MS = 250;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/** Validates a parsed save object against the v1 schema. Returns a clean copy or null. */
export function validateSave(raw: unknown): SaveDataV1 | null {
  const root = asRecord(raw);
  if (!root || root.version !== SAVE_VERSION) return null;

  const settings = asRecord(root.settings);
  const volumes = settings ? asRecord(settings.volumes) : null;
  const wallet = asRecord(root.wallet);
  const stats = asRecord(root.stats);
  const garage = asRecord(root.garage);
  const flags = asRecord(root.flags);
  if (!settings || !volumes || !wallet || !stats || !garage || !flags) return null;

  const profile = settings.graphicsProfile;
  if (profile !== 'auto' && profile !== 'low' && profile !== 'medium' && profile !== 'high') {
    return null;
  }
  // Saves written before the time-of-day setting existed use the dynamic default.
  const timeOfDay = settings.timeOfDay ?? 'dynamic';
  if (timeOfDay !== 'day' && timeOfDay !== 'night' && timeOfDay !== 'dynamic') return null;
  if (
    !isFiniteInRange(volumes.master, 0, 1) ||
    !isFiniteInRange(volumes.music, 0, 1) ||
    !isFiniteInRange(volumes.sfx, 0, 1)
  ) {
    return null;
  }
  if (!isBoolean(settings.autoAccelerate) || !isBoolean(settings.reducedFlash)) return null;
  if (!isNonNegInt(wallet.pursuitPoints)) return null;
  if (
    !isNonNegInt(stats.bestDistanceM) ||
    !isNonNegInt(stats.bestScore) ||
    !isFiniteInRange(stats.bestCombo, 1, 100) ||
    !isNonNegInt(stats.totalRuns) ||
    !isNonNegInt(stats.totalDistanceM) ||
    !isNonNegInt(stats.totalNearMisses) ||
    !isNonNegInt(stats.totalTakedowns)
  ) {
    return null;
  }
  if (garage.selectedCarId !== 'pursuit_gt') return null;
  if (!Array.isArray(garage.ownedCarIds) || !garage.ownedCarIds.includes('pursuit_gt')) {
    return null;
  }
  if (!isBoolean(flags.howToPlaySeen)) return null;

  return {
    version: 1,
    settings: {
      graphicsProfile: profile,
      timeOfDay,
      volumes: { master: volumes.master, music: volumes.music, sfx: volumes.sfx },
      autoAccelerate: settings.autoAccelerate,
      reducedFlash: settings.reducedFlash,
    },
    wallet: { pursuitPoints: wallet.pursuitPoints },
    stats: {
      bestDistanceM: stats.bestDistanceM,
      bestScore: stats.bestScore,
      bestCombo: stats.bestCombo,
      totalRuns: stats.totalRuns,
      totalDistanceM: stats.totalDistanceM,
      totalNearMisses: stats.totalNearMisses,
      totalTakedowns: stats.totalTakedowns,
    },
    garage: { selectedCarId: 'pursuit_gt', ownedCarIds: ['pursuit_gt'] },
    flags: { howToPlaySeen: flags.howToPlaySeen },
  };
}

/** Migrates older schemas to the current version. V1 only has version 1. */
export function migrateSave(raw: unknown): SaveDataV1 | null {
  const root = asRecord(raw);
  if (!root) return null;
  switch (root.version) {
    case 1:
      return validateSave(root);
    default:
      return null;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Local save data (TECHNICAL_ARCHITECTURE.md §16): load, validate, corrupt backup,
 * debounced writes that never overwrite an unknown future version, run rewards and reset.
 */
export class SaveManager {
  save: SaveDataV1 = createDefaultSave();
  status: LoadStatus = 'default';
  storageAvailable = true;
  private readonly storage: StorageLike | null;
  private preserveUnknown = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
  }

  load(): SaveDataV1 {
    if (!this.storage) {
      this.storageAvailable = false;
      this.status = 'unavailable';
      this.save = createDefaultSave();
      return this.save;
    }
    let raw: string | null;
    try {
      raw = this.storage.getItem(SAVE_STORAGE_KEY);
    } catch {
      this.storageAvailable = false;
      this.status = 'unavailable';
      this.save = createDefaultSave();
      return this.save;
    }
    return this.loadFromRaw(raw);
  }

  update(patch: Partial<SaveDataV1>): SaveDataV1 {
    this.save = { ...this.save, ...patch };
    this.scheduleWrite();
    return this.save;
  }

  /** Applies run rewards: personal bests, totals and Pursuit Points (GAME_DESIGN.md §11.2). */
  applyRunSummary(summary: RunSummary): SaveDataV1 {
    const s = this.save;
    const stats = s.stats;
    this.save = {
      ...s,
      wallet: { pursuitPoints: s.wallet.pursuitPoints + summary.pursuitPointsEarned },
      stats: {
        bestDistanceM: Math.max(stats.bestDistanceM, summary.distanceM),
        bestScore: Math.max(stats.bestScore, summary.score),
        bestCombo: Math.max(stats.bestCombo, summary.maxCombo),
        totalRuns: stats.totalRuns + 1,
        totalDistanceM: stats.totalDistanceM + summary.distanceM,
        totalNearMisses: stats.totalNearMisses + summary.nearMisses,
        totalTakedowns: stats.totalTakedowns + summary.takedowns,
      },
    };
    this.scheduleWrite();
    return this.save;
  }

  reset(): SaveDataV1 {
    this.preserveUnknown = false;
    this.save = createDefaultSave();
    this.scheduleWrite();
    return this.save;
  }

  /** Writes the current save now. Returns false when storage is unavailable or blocked. */
  flush(): boolean {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.storage || this.preserveUnknown) return false;
    try {
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.save));
      return true;
    } catch {
      this.storageAvailable = false;
      return false;
    }
  }

  dispose(): void {
    this.flush();
  }

  private loadFromRaw(raw: string | null): SaveDataV1 {
    if (raw === null) {
      this.preserveUnknown = false;
      this.save = createDefaultSave();
      this.status = 'default';
      return this.save;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.preserveUnknown = false;
      try {
        this.storage?.setItem(SAVE_CORRUPT_KEY, raw);
      } catch {
        // The corrupt backup is best effort only.
      }
      this.save = createDefaultSave();
      this.status = 'corrupt';
      return this.save;
    }

    const root = asRecord(parsed);
    if (root && typeof root.version === 'number' && root.version > SAVE_VERSION) {
      // Never overwrite a newer save written by a future version.
      this.preserveUnknown = true;
      this.save = createDefaultSave();
      this.status = 'future';
      return this.save;
    }

    const migrated = migrateSave(parsed);
    this.preserveUnknown = false;
    if (migrated) {
      this.save = migrated;
      this.status = 'loaded';
    } else {
      this.save = createDefaultSave();
      this.status = 'default';
    }
    return this.save;
  }

  private scheduleWrite(): void {
    if (this.preserveUnknown || this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, SAVE_WRITE_DEBOUNCE_MS);
  }
}
