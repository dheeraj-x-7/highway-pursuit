import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultSave,
  SAVE_CORRUPT_KEY,
  SAVE_STORAGE_KEY,
  type SaveDataV1,
} from '../../shared/saveTypes';
import type { RunSummary } from '../../shared/types';
import {
  migrateSave,
  SAVE_WRITE_DEBOUNCE_MS,
  SaveManager,
  validateSave,
  type StorageLike,
} from './SaveManager';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function sampleSave(): SaveDataV1 {
  const save = createDefaultSave();
  save.settings.graphicsProfile = 'high';
  save.settings.volumes = { master: 0.5, music: 0.25, sfx: 0.75 };
  save.settings.reducedFlash = true;
  save.wallet.pursuitPoints = 120;
  save.stats.bestScore = 5000;
  save.stats.bestDistanceM = 2000;
  save.stats.bestCombo = 2.5;
  save.stats.totalRuns = 4;
  save.flags.howToPlaySeen = true;
  return save;
}

const summary: RunSummary = {
  distanceM: 1200,
  score: 3000,
  bestScore: 5000,
  newBest: false,
  maxCombo: 2.25,
  nearMisses: 3,
  takedowns: 1,
  pursuitPointsEarned: 30,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('SaveManager validation and migration', () => {
  it('accepts a valid v1 save and rejects broken fields', () => {
    const valid = sampleSave();
    expect(validateSave(valid)).toEqual(valid);
    expect(migrateSave(valid)).toEqual(valid);

    expect(validateSave({ ...valid, version: 2 })).toBeNull();
    expect(validateSave({ ...valid, version: '1' })).toBeNull();
    expect(validateSave({ ...valid, settings: { ...valid.settings, graphicsProfile: 'ultra' } })).toBeNull();
    expect(validateSave({ ...valid, settings: { ...valid.settings, volumes: { master: 1.5, music: 0.5, sfx: 0.5 } } })).toBeNull();
    expect(validateSave({ ...valid, wallet: { pursuitPoints: -5 } })).toBeNull();
    expect(validateSave({ ...valid, stats: { ...valid.stats, bestCombo: 0.5 } })).toBeNull();
    expect(validateSave({ ...valid, stats: { ...valid.stats, bestScore: Number.NaN } })).toBeNull();
    expect(validateSave({ ...valid, garage: { selectedCarId: 'other', ownedCarIds: ['pursuit_gt'] } })).toBeNull();
    expect(validateSave({ ...valid, flags: { howToPlaySeen: 'yes' } })).toBeNull();
    expect(validateSave(null)).toBeNull();
    expect(validateSave({ version: 1 })).toBeNull();
  });

  it('defaults time of day to dynamic, accepts all settings and rejects invalid values', () => {
    expect(createDefaultSave().settings.timeOfDay).toBe('dynamic');
    const valid = sampleSave();
    for (const timeOfDay of ['day', 'night', 'dynamic'] as const) {
      const withTime = { ...valid, settings: { ...valid.settings, timeOfDay } };
      expect(validateSave(withTime)).toEqual(withTime);
    }
    expect(
      validateSave({ ...valid, settings: { ...valid.settings, timeOfDay: 'midnight' } }),
    ).toBeNull();
    // A save from before the time-of-day feature loads with the dynamic default.
    const { timeOfDay: _omit, ...olderSettings } = valid.settings;
    const migrated = validateSave({ ...valid, settings: olderSettings });
    expect(migrated?.settings.timeOfDay).toBe('dynamic');
  });

  it('loads an empty store as defaults and a valid save as loaded', () => {
    const empty = new SaveManager(memoryStorage());
    expect(empty.load()).toEqual(createDefaultSave());
    expect(empty.status).toBe('default');

    const saved = sampleSave();
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: JSON.stringify(saved) });
    const manager = new SaveManager(storage);
    expect(manager.load()).toEqual(saved);
    expect(manager.status).toBe('loaded');
  });

  it('invalid v1 content falls back to defaults without touching storage', () => {
    const broken = JSON.stringify({ ...sampleSave(), stats: { bestScore: -1 } });
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: broken });
    const manager = new SaveManager(storage);
    expect(manager.load()).toEqual(createDefaultSave());
    expect(manager.status).toBe('default');
    expect(storage.data.get(SAVE_STORAGE_KEY)).toBe(broken);
    expect(storage.data.has(SAVE_CORRUPT_KEY)).toBe(false);
  });

  it('copies a corrupt raw save to the corrupt key and starts with defaults', () => {
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: '{not json' });
    const manager = new SaveManager(storage);
    expect(manager.load()).toEqual(createDefaultSave());
    expect(manager.status).toBe('corrupt');
    expect(storage.data.get(SAVE_CORRUPT_KEY)).toBe('{not json');
  });

  it('keeps an unknown future version untouched and never overwrites it', () => {
    const future = JSON.stringify({ version: 99, somethingNew: true });
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: future });
    const manager = new SaveManager(storage);
    expect(manager.load()).toEqual(createDefaultSave());
    expect(manager.status).toBe('future');
    manager.update({ wallet: { pursuitPoints: 999 } });
    expect(manager.flush()).toBe(false);
    expect(storage.data.get(SAVE_STORAGE_KEY)).toBe(future);
  });

  it('works in memory when storage is unavailable', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    };
    const manager = new SaveManager(throwing);
    expect(manager.load()).toEqual(createDefaultSave());
    expect(manager.storageAvailable).toBe(false);
    expect(manager.status).toBe('unavailable');
    manager.update({ wallet: { pursuitPoints: 5 } });
    expect(manager.flush()).toBe(false);
    expect(manager.save.wallet.pursuitPoints).toBe(5);

    const noStorage = new SaveManager(null);
    expect(noStorage.load()).toEqual(createDefaultSave());
    expect(noStorage.storageAvailable).toBe(false);
  });
});

describe('SaveManager writes, rewards and reset', () => {
  it('debounces writes and persists on flush', () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const manager = new SaveManager(storage);
    manager.load();
    manager.update({ settings: { ...manager.save.settings, graphicsProfile: 'low' } });
    expect(storage.data.has(SAVE_STORAGE_KEY)).toBe(false);
    vi.advanceTimersByTime(SAVE_WRITE_DEBOUNCE_MS);
    expect(storage.data.has(SAVE_STORAGE_KEY)).toBe(true);
    const written = JSON.parse(storage.data.get(SAVE_STORAGE_KEY)!) as SaveDataV1;
    expect(written.settings.graphicsProfile).toBe('low');
  });

  it('applies run rewards to wallet, bests and totals', () => {
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: JSON.stringify(sampleSave()) });
    const manager = new SaveManager(storage);
    manager.load();
    manager.applyRunSummary(summary);
    manager.flush();
    const save = manager.save;
    expect(save.wallet.pursuitPoints).toBe(150);
    expect(save.stats.totalRuns).toBe(5);
    expect(save.stats.totalDistanceM).toBe(1200);
    expect(save.stats.totalNearMisses).toBe(3);
    expect(save.stats.totalTakedowns).toBe(1);
    expect(save.stats.bestScore).toBe(5000);
    expect(save.stats.bestDistanceM).toBe(2000);
    expect(save.stats.bestCombo).toBe(2.5);

    const newBest: RunSummary = { ...summary, distanceM: 5000, score: 9000, maxCombo: 3, pursuitPointsEarned: 90 };
    manager.applyRunSummary(newBest);
    manager.flush();
    expect(manager.save.stats.bestScore).toBe(9000);
    expect(manager.save.stats.bestDistanceM).toBe(5000);
    expect(manager.save.stats.bestCombo).toBe(3);
    expect(manager.save.wallet.pursuitPoints).toBe(240);

    // A fresh manager reads the persisted values back.
    const reloaded = new SaveManager(storage);
    expect(reloaded.load()).toEqual(manager.save);
  });

  it('reset restores defaults and writes them', () => {
    const storage = memoryStorage({ [SAVE_STORAGE_KEY]: JSON.stringify(sampleSave()) });
    const manager = new SaveManager(storage);
    manager.load();
    expect(manager.reset()).toEqual(createDefaultSave());
    expect(manager.flush()).toBe(true);
    const written = JSON.parse(storage.data.get(SAVE_STORAGE_KEY)!) as SaveDataV1;
    expect(written).toEqual(createDefaultSave());
  });
});
