import type { GraphicsProfileSetting, TimeOfDaySetting } from './types';

export interface SaveSettings {
  graphicsProfile: GraphicsProfileSetting;
  timeOfDay: TimeOfDaySetting;
  volumes: {
    master: number;
    music: number;
    sfx: number;
  };
  /** Reserved for a future manual touch throttle. Always true in V1. */
  autoAccelerate: boolean;
  reducedFlash: boolean;
}

export interface SaveStats {
  bestDistanceM: number;
  bestScore: number;
  bestCombo: number;
  totalRuns: number;
  totalDistanceM: number;
  totalNearMisses: number;
  totalTakedowns: number;
}

export interface SaveGarage {
  selectedCarId: 'pursuit_gt';
  ownedCarIds: ['pursuit_gt'];
}

export interface SaveFlags {
  howToPlaySeen: boolean;
}

export interface SaveDataV1 {
  version: 1;
  settings: SaveSettings;
  wallet: {
    pursuitPoints: number;
  };
  stats: SaveStats;
  garage: SaveGarage;
  flags: SaveFlags;
}

export type SaveData = SaveDataV1;

export const SAVE_STORAGE_KEY = 'highway-pursuit:save';
export const SAVE_CORRUPT_KEY = 'highway-pursuit:save.corrupt';
export const SAVE_VERSION = 1 as const;

export function createDefaultSave(): SaveDataV1 {
  return {
    version: SAVE_VERSION,
    settings: {
      graphicsProfile: 'auto',
      timeOfDay: 'dynamic',
      volumes: { master: 0.8, music: 0.55, sfx: 0.8 },
      autoAccelerate: true,
      reducedFlash: false,
    },
    wallet: {
      pursuitPoints: 0,
    },
    stats: {
      bestDistanceM: 0,
      bestScore: 0,
      bestCombo: 1,
      totalRuns: 0,
      totalDistanceM: 0,
      totalNearMisses: 0,
      totalTakedowns: 0,
    },
    garage: {
      selectedCarId: 'pursuit_gt',
      ownedCarIds: ['pursuit_gt'],
    },
    flags: {
      howToPlaySeen: false,
    },
  };
}
