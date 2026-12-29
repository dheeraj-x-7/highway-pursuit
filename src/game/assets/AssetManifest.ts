/**
 * V1 asset manifest (TECHNICAL_ARCHITECTURE.md §16, ADR-012).
 *
 * V1 ships with original art built in code: procedural low-poly vehicles and highway kit,
 * shader sky dome and Web Audio synthesis. No external model, texture or audio files are
 * requested, so this list is intentionally empty. The loader still runs and keeps the
 * placeholder (procedural) path working if entries are added and fail to load later.
 */
export interface AssetEntry {
  id: string;
  kind: 'model' | 'texture' | 'audio';
  url: string;
}

export const ASSET_MANIFEST: readonly AssetEntry[] = [];

/** Procedural assets that replace external GLBs in V1 (all original work). */
export const PROCEDURAL_ASSETS = [
  'player_pursuit_gt',
  'police_interceptor',
  'traffic_sedan',
  'traffic_van',
  'traffic_truck',
  'highway_segment_kit',
  'scenery_props',
  'sky_dome_shader',
] as const;
