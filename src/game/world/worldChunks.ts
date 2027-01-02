/**
 * Pure world chunk math (Phase 3). The map is split into square cells used for
 * distance-based loading, visibility and unloading of scenery. All regions are always
 * available; streaming only changes which scenery meshes are in memory/visible.
 */

export const CHUNK_SIZE = 400;

export interface ChunkCoord {
  cx: number;
  cs: number;
}

export function chunkCoord(x: number, s: number, size = CHUNK_SIZE): ChunkCoord {
  return { cx: Math.floor(x / size), cs: Math.floor(s / size) };
}

export function chunkKey(cx: number, cs: number): string {
  return `${cx},${cs}`;
}

export function chunkKeyFor(x: number, s: number, size = CHUNK_SIZE): string {
  const { cx, cs } = chunkCoord(x, s, size);
  return chunkKey(cx, cs);
}

export function parseChunkKey(key: string): ChunkCoord {
  const [cx, cs] = key.split(',').map((v) => Number(v));
  return { cx: Number.isFinite(cx) ? cx : 0, cs: Number.isFinite(cs) ? cs : 0 };
}

/** Shortest distance from a world point to the square chunk's rectangle. */
export function distanceToChunk(key: string, x: number, s: number, size = CHUNK_SIZE): number {
  const { cx, cs } = parseChunkKey(key);
  const minX = cx * size;
  const maxX = minX + size;
  const minS = cs * size;
  const maxS = minS + size;
  const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0;
  const ds = s < minS ? minS - s : s > maxS ? s - maxS : 0;
  return Math.hypot(dx, ds);
}

/**
 * Picks the chunks to load and to keep visible for a player position and radii.
 * `available` limits the result to chunk keys that contain content.
 */
export function activeChunks(
  keys: Iterable<string>,
  x: number,
  s: number,
  loadRadius: number,
  unloadRadius: number,
  visibleRadius: number,
  size = CHUNK_SIZE,
): { load: string[]; visible: string[]; unload: string[] } {
  const load: string[] = [];
  const visible: string[] = [];
  const unload: string[] = [];
  for (const key of keys) {
    const dist = distanceToChunk(key, x, s, size);
    if (dist <= visibleRadius) visible.push(key);
    if (dist <= loadRadius) load.push(key);
    if (dist > unloadRadius) unload.push(key);
  }
  return { load, visible, unload };
}
