import { ASSET_MANIFEST, PROCEDURAL_FALLBACKS, type AssetEntry } from './AssetManifest';

export interface LoadedAssets {
  /** Loaded model data by manifest id. */
  models: Map<string, ArrayBuffer>;
  /** Manifest ids that failed to load. Their procedural fallback stays in use. */
  failed: string[];
  /** Procedural asset ids that are always available as the fallback. */
  procedural: readonly string[];
}

/**
 * Loads manifest entries with a progress callback. Each file is fetched at most once and
 * cached by manifest id. A failed entry is reported and the caller keeps the procedural
 * placeholder, so a missing model never blocks the game from starting.
 */
export class AssetLoader {
  progress = 0;

  private readonly cache = new Map<string, ArrayBuffer>();

  async load(onProgress?: (progress: number) => void): Promise<LoadedAssets> {
    const loaded: LoadedAssets = {
      models: new Map<string, ArrayBuffer>(),
      failed: [],
      procedural: PROCEDURAL_FALLBACKS,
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
        const data = this.cache.get(entry.id) ?? (await this.fetchEntry(entry, (fraction) => {
          this.report((i + fraction) / entries.length, onProgress);
        }));
        this.cache.set(entry.id, data);
        loaded.models.set(entry.id, data);
      } catch {
        // The caller keeps the procedural fallback for this id.
        loaded.failed.push(entry.id);
      }
      this.report((i + 1) / entries.length, onProgress);
    }
    return loaded;
  }

  has(id: string): boolean {
    return this.cache.has(id);
  }

  dispose(): void {
    this.cache.clear();
  }

  private report(progress: number, onProgress?: (progress: number) => void): void {
    // Progress is monotonic so a partial read never moves the loading bar backwards.
    this.progress = Math.max(this.progress, Math.min(1, progress));
    onProgress?.(this.progress);
  }

  private async fetchEntry(
    entry: AssetEntry,
    onFraction: (fraction: number) => void,
  ): Promise<ArrayBuffer> {
    const response = await fetch(entry.url);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${entry.url}`);
    const total = Number(response.headers.get('content-length') ?? 0);
    if (!response.body || !Number.isFinite(total) || total <= 0) {
      const buffer = await response.arrayBuffer();
      onFraction(1);
      return buffer;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        onFraction(Math.min(0.99, received / total));
      }
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    onFraction(1);
    return merged.buffer;
  }
}
