import { ASSET_MANIFEST, PROCEDURAL_ASSETS, type AssetEntry } from './AssetManifest';

export interface LoadedAssets {
  /** Loaded model data by manifest id. Empty in the procedural V1 build. */
  models: Map<string, ArrayBuffer>;
  /** Manifest ids that failed to load. Their procedural placeholder stays in use. */
  failed: string[];
  /** Procedural asset ids that are always available as the fallback. */
  procedural: readonly string[];
}

/**
 * Loads manifest entries with a progress callback. Failed entries are reported and the
 * caller keeps the procedural placeholder. With the current empty manifest it resolves
 * on the next microtask with progress 1.
 */
export class AssetLoader {
  progress = 0;

  async load(onProgress?: (progress: number) => void): Promise<LoadedAssets> {
    const loaded: LoadedAssets = {
      models: new Map<string, ArrayBuffer>(),
      failed: [],
      procedural: PROCEDURAL_ASSETS,
    };
    const entries: readonly AssetEntry[] = ASSET_MANIFEST;
    if (entries.length === 0) {
      this.progress = 1;
      onProgress?.(1);
      return loaded;
    }
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      try {
        const response = await fetch(entry.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        loaded.models.set(entry.id, await response.arrayBuffer());
      } catch {
        // Keep the procedural placeholder for this asset.
        loaded.failed.push(entry.id);
      }
      this.progress = (i + 1) / entries.length;
      onProgress?.(this.progress);
    }
    return loaded;
  }
}
