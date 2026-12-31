/**
 * Asset manifest (TECHNICAL_ARCHITECTURE.md §18, ADR-012).
 *
 * `player_pursuit_gt` is the licensed "CarConcept" GLB from the Khronos glTF sample
 * assets (CC-BY 4.0), optimised by `scripts/optimize-player-model.mjs`.
 * `police_interceptor` is based on the "Crown Victoria 2008 P71" model from the My Garage
 * vehicle library (CC BY-SA 4.0), optimised by `scripts/optimize-police-model.mjs`.
 * Licence, source URL, author and attribution text for both models are recorded in
 * `docs/ASSET_LICENSES.md`. Every other asset is original procedural work built in code.
 *
 * If an entry fails to load, the engine keeps the procedural vehicle fallback.
 */
export interface AssetEntry {
  id: string;
  kind: 'model' | 'texture' | 'audio';
  /** Relative URL, resolved against the page URL so sub-folder hosting works. */
  url: string;
  /** Short credit shown in the asset documentation. */
  credit?: string;
  license?: string;
}

export const ASSET_MANIFEST: readonly AssetEntry[] = [
  {
    id: 'player_pursuit_gt',
    kind: 'model',
    url: './assets/models/player_pursuit_gt.glb',
    credit: 'CarConcept by Unity Fan, optimised by the Khronos glTF-Sample-Assets project',
    license: 'CC-BY-4.0',
  },
  {
    id: 'police_interceptor',
    kind: 'model',
    url: './assets/models/police_interceptor.glb',
    credit: 'Crown Victoria 2008 P71 by My Garage (sunoj/my-garage-models), modified',
    license: 'CC-BY-SA-4.0',
  },
];

/** Procedural assets. Every id not in ASSET_MANIFEST is only built in code. */
export const PROCEDURAL_ASSETS = [
  'traffic_sedan',
  'traffic_van',
  'traffic_truck',
  'highway_segment_kit',
  'scenery_props',
  'sky_dome_shader',
] as const;

/** Procedural fallbacks kept in memory if a GLB cannot be loaded. */
export const PROCEDURAL_FALLBACKS = ['player_pursuit_gt', 'police_interceptor'] as const;
