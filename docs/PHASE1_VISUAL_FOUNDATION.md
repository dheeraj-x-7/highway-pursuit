# Highway Pursuit — Phase 1: Visual Foundation, Vehicle Assets and Rendering Quality

Date: 2026-12-30. Base commit: `f9d0e1e` (post-V1.0.0 overhaul). No gameplay rules, physics,
police AI, UI flows or compilation targets were changed for Phase 2 work; Phase 2 was not
started.

Screenshots in this document were taken in headless Chrome (1366 × 768, software WebGL) from
the **production build** (`npm run preview`) or the dev server where noted. They are real
frames, not mockups. Files are in [`docs/screenshots/phase1/`](screenshots/phase1/).

## 1. Original technical audit (summary)

Before Phase 1 the project was a V1.0.0 + post-V1.0.0 overhaul build with:

- A procedural player car (lofted body, clearcoat paint, about 12k triangles) - recognisable
  but not a realistic sports-car asset. No third-party car models or asset pipeline were in
  use; `AssetLoader` was a stub manifest/loader that nothing called at runtime.
- A procedural police interceptor with flat-shaded body panels, no side livery, simple
  wheels and a red/blue light bar.
- A highway built from 5 scenery variants per 100 m segment: canvas asphalt (blurry at low
  repeat), cone trees, cone hills, box skyline silhouettes, flat sign boards with bars
  instead of legible text (billboards read as blank/abstract shapes), simple lamp posts,
  no textured facades. Night showed unlit black boxes for distant buildings.
- Stars in the sky shader were uniform square cells (visible blocky white squares at night).
- Camera: menu hero camera was far and high (`positionBack` 6.5 / height 2.4; menu
  `(-3.4, 1.75, 8.0)`), so the player car read small in the menu.
- Measured baseline (headless Chrome, software WebGL, Medium, 1366 × 768): 60 FPS,
  83–104 draw calls, 71k–132k triangles.

## 2. Player vehicle asset

**Asset:** `public/assets/models/player_pursuit_gt.glb` (renamed Pursuit GT), based on
**CarConcept** from the Khronos glTF-Sample-Assets project, CC-BY-4.0, original concept car
by Unity Fan (public domain). Full source, licence, restrictions, modifications and
attribution are in [`docs/ASSET_LICENSES.md`](ASSET_LICENSES.md).

**Optimisation pipeline** (`scripts/optimize-player-model.mjs`, offline Node script using
only existing dev tools):

- Input: `CarConcept.glb` from Khronos glTF-Sample-Assets (11.8 MB, 213k triangles,
  97 meshes, 14 embedded PNGs including Khronos logos).
- Output: 2,478,412 bytes, **130,116 triangles, 20 meshes (draw calls), 12 materials**
  (`paint`, `trim`, `glass`, `headlight`, `brakelight`, `signallight`, `plate`, `rim`,
  `tire`, `disc`, `caliper`, `chrome`).
- Removed interior, engine, axles, brake pads, underbody, wipers, hood underside and all
  textures/extensions (this also removes every Khronos logo, emblem and tyre text).
- Straightened the showcase model's steered front wheels, grounded wheels at y = 0, rotated
  front to −Z, merged by material.
- Measured bounding box: width ±1.17 m, body y 0.11..1.15 m, z −2.13..+2.23 m; wheel radius
  0.385 m; front axle z ≈ −1.2 m, rear axle z ≈ +1.6 m. Visual mesh only - collision box
  and arcade physics are unchanged.

**Runtime integration (visual separate from physics):**

- `src/game/assets/AssetManifest.ts` - manifest entry (id, url, credit, licence) and
  `PROCEDURAL_FALLBACKS`.
- `src/game/assets/AssetLoader.ts` - streams a GLB with progress (`ReadableStream` +
  `Content-Length`), caches buffers, records failures, disposes cached data.
- `src/game/assets/GltfModel.ts` - parses a GLB buffer to a `THREE.Group` with
  `GLTFLoader.parseAsync` (Three.js example loader, no new dependency).
- `src/game/vehicles/PlayerConceptVisual.ts` - `PlayerVisual` implementation: shared PBR
  materials by material name, Pursuit Blue clearcoat paint, dark glass, wheel spin/steer
  (`WHEEL_RADIUS = 0.385`, steer 0.3 rad), body roll/pitch/yaw, night/brake lamp emissive,
  damage decal placement by raycast, blob shadow on Low, `stage` damage hooks, `dispose`.
- `src/game/GameEngine.ts` - loads the GLB during the loading phase (label "Loading Pursuit
  GT..." with real progress), swaps the procedural visual for the GLB visual before the
  menu appears, then keeps the physics body unchanged. `getDebugState().player.visual`
  reports `'gltf'` or `'procedural'`.
- **Fallback:** if the fetch or parse fails, the engine logs a dev warning, keeps the
  procedural car and still reaches the menu. Tested by blocking the GLB request in the
  production build: menu loaded with the procedural car, no page errors.
- **Disposal:** `AssetLoader.dispose()` runs in `GameEngine.dispose()`; vehicle visuals
  dispose their geometries, materials and textures.

## 3. Police vehicle

The police interceptor stays **original procedural art** (no suitable high-quality,
clearly licensed sedan GLB with a direct download was found - see Section 2 of
`docs/ASSET_LICENSES.md` for the candidates checked and rejected).

Phase 1 upgrades in `src/game/vehicles/PoliceFactory.ts`, `vehicleGeometry.ts` and
`vehicleTextures.ts`:

- `loftBody` now builds indexed geometry with computed smooth vertex normals (crisp caps
  kept) so bodywork catches light like curved metal instead of flat facets.
- White roof skin and front door panels, push bar, A-pillar spotlights, antenna and exhausts
  retained.
- New original canvas livery decal (`createPoliceLiveryTexture`, 512 × 160): generic
  "POLICE" wordmark with blue/red stripes and "HIGHWAY PATROL · UNIT 07". Placed just
  outside the door panel on both sides; no real department, badge or brand.
- Roof light bar stays separate meshes (`redLight`, `blueLight`, white centre module) so it
  can be animated later. No pursuit/police AI logic changed.

## 4. Environment improvements

All environment art is original procedural/canvas work (`SceneryFactory.ts`,
`sceneryTextures.ts`, `mountains.ts`).

- **Road:** new 1024² asphalt albedo (aggregate, low-contrast tonal patches, tyre tracks,
  tar seams, sealed repair patch, hairline cracks), 512² roughness map (slightly polished
  wet-look-free tracks) and 512² aggregate normal map. Material is `MeshStandardMaterial`
  with `roughness = 1` (roughness map drives polish), `normalScale 0.55`, repeat (1, 2),
  anisotropy from the active graphics profile. Dry, dark, non-mirror asphalt.
- **Ground:** new 512² dry grass / dirt / gravel canvas map with mottled patches, grass
  strokes and stones, repeated 52 × 66 over the terrain plane.
- **Barriers and edges:** left median is now a concrete **Jersey-profile** prism with steel
  top rail and expansion joints; right side keeps a W-beam guardrail with highlight strip,
  posts, concrete kerb and reflector posts.
- **Street lamps:** tapered mast, base, access panel and curved three-segment arm ending in
  a cobra-head housing around the glowing lens; light pools stay additive at night.
- **Signage and billboards:** new 512 × 256 sign atlas (green "PURSUIT CITY / EXIT 12 ·
  2 km" with arrow, blue "RIVERSIDE / NEXT RIGHT") on overhead gantries and overpass bridge
  faces; new 512 × 448 billboard atlas with two original fictional ads ("TURBO COLA / ICE
  COLD SPEED", "SUNSET FM 98.6 / NON-STOP DRIVE") on detailed boards with backing panels,
  frames, catwalk and top lamps. Textured faces live in their own meshes so they never
  z-fight with the frame structures; signs glow softly and billboards glow at night.
- **Buildings:** 5 skyline variants of 7 buildings each (towers 30–66 m plus 11–17 m
  mid-rises) with setbacks, parapets, roof plant, lift overruns and antenna masts. Facades
  use a 512 × 1024 atlas of 8 tile styles (blue glass, teal glass, concrete, brick, white
  panel, steel, roof, plain) with 2 × 2 window bays per tile and an emissive night-window
  map (warm/cool lit windows with blinds and ceiling strips). Facades are mapped by
  world-space bay quads with even bay/floor counts.
- **Vegetation:** pines are now five jittered tiers with per-tier scale and tint variation;
  broadleaf trees have trunks, limbs and 4–7 welded/jittered smooth canopy blobs with
  varied greens; new bushes (3-blob clusters with dry grass tufts) and rocks; far tree lines
  are layered cones and organic blobs near the horizon.
- **Mountains:** `mountains.ts` builds smooth ridged terrain grids per variant (two flanking
  ridges with a valley gap plus a distant range; about 1,300 triangles/variant) with smooth
  normals and height-based vertex colours (green foothills → grey-green mid → blue-grey
  peaks, atmospheric haze from fog). The old low-poly cone hills are gone. Mountains and far
  tree lines are merged into `farVariants` and stay visible on Low.
- **Sky:** star field fixed - stars are now small round points placed inside per-cell
  offsets, fading near the horizon, instead of uniform square cells.

## 5. Rendering, materials, lighting and camera

- Texture colour spaces: albedo/facade/sign/billboard/ground maps use sRGB;
  roughness/normal maps use `NoColorSpace`; colour maps are sRGB. Textures are power-of-two
  canvas textures with mipmaps; anisotropy is applied from the active profile in
  `HighwayManager.applyProfile` and all textures are tracked in `kit.textures` for disposal.
- Lighting: existing day/night palette, exposure/fog, PMREM environment, pooled street
  lights and headlight spots are kept; night additions are building window emissive
  (`1.05 × nightFactor`), sign emissive (`0.22 ×`), billboard emissive (`0.5 ×`) and the lamp
  glow/pool scaling already present. No post-processing was added (ADR-009).
- Camera (`src/game/config/graphicsProfiles.ts`): menu hero camera moved closer to the car
  (`menuPosition (-3.1, 1.5, 5.8)`, `menuLookAt (1.0, 0.72, -6)`); chase camera slightly
  closer and higher-context (`positionBack 6.2`, `positionHeight 2.2`, `lookAhead 13.5`,
  `lookHeight 0.95`). No new handling or shake behaviour.
- Geometry reuse: per-variant props/far/signs/billboards/buildings are built once in the
  shared kit and swapped by index on segment recycle (no per-recycle allocations).

## 6. Measured results

All numbers are from this machine in **headless Chrome 1366 × 768 with software WebGL**
(not the integrated AMD GPU) using `?debug=perf`, Medium profile.

| Point | FPS | Draw calls | Triangles | Heap |
| --- | --- | --- | --- | --- |
| Before Phase 1 (overhaul baseline, driving) | 60 | 83–104 | 71k–132k | 29–39 MB |
| Player GLB integrated (menu / driving) | 56 | 81 / 112 | 283,766 / 329,898 | 53–54 MB |
| Phase 1 final, dev menu (day) | 60 | 94 | 323,262 | 53 MB |
| Phase 1 final, dev driving day | 60 | 117–121 | 366k–381k | 64–72 MB |
| Phase 1 final, dev driving night | 60 | 127 | 373k–377k | 72 MB |

- `simTimeMs` stayed at 0.03–0.35 ms (fixed 60 Hz step unchanged).
- Production build: `dist/assets/index-CX4ogoJr.js` 1,105.39 kB (301.87 kB gzip), CSS
  46.28 kB (8.61 kB gzip), plus `assets/models/player_pursuit_gt.glb` 2,478,412 bytes
  served with HTTP 200. Total payload is about 3.8 MB, inside the 12 MB asset budget.
- The triangle count rose mostly because of the 130k-triangle licensed car and textured
  buildings/trees (the baseline was 71k–132k). Draw calls rose from 83–104 to about
  94–127 (six pooled segments plus signs, billboards, buildings, far range and vehicles).
- Headless software rendering cannot predict real frames on the integrated GPU. The 60 FPS
  headless figure and `qualityStep 0` show the frame loop and adaptive logic stay stable,
  but **real integrated-GPU FPS was not measured**; check it with `?debug=perf` on the
  target laptop.

## 7. Browser testing

Production build (`npm run preview`, 1366 × 768):

- Menu loads with the GLB player car; Settings → Day/Night → Back through the real UI;
  Play → countdown → run; W held for 6.2 s reached 116 km/h (day) and 111 km/h (night);
  HUD showed score/distance/damage 100%/stage 1/police 1/nearest police 15–16 m.
- Network: `index-CHlNWinN.css` 200, `index-CX4ogoJr.js` 200,
  `player_pursuit_gt.glb` 200 (2,478,412 bytes); repeat visit 304 for cached assets.
- Console errors/warnings: **none** in day and night runs.
- Fallback: GLB request aborted; menu still loaded with the procedural car; the only
  console error was the aborted resource fetch itself (`net::ERR_FAILED`); no page errors
  and no stuck loading screen.
- dev server (`npm run dev`, `?debug=perf`): `getDebugState().player.visual === 'gltf'`,
  traffic and police active (1–6 traffic, 1 police attacking at 12–16 m), zero console
  errors/warnings in all runs.

## 8. Screenshots (headless Chrome 1366 × 768)

| File | Source | Shows |
| --- | --- | --- |
| [menu-day.jpg](screenshots/phase1/menu-day.jpg) | production | Day menu with Pursuit GT and highway scene |
| [gameplay-chase-day.jpg](screenshots/phase1/gameplay-chase-day.jpg) | production | Day chase at 101 km/h, city skyline, billboard, trees, mountains |
| [menu-night.jpg](screenshots/phase1/menu-night.jpg) | production | Night menu with lit windows, lamp glow |
| [gameplay-chase-night.jpg](screenshots/phase1/gameplay-chase-night.jpg) | production | Night chase, lit buildings/billboard, light pools, stars |
| [player-car-closeup-front.jpg](screenshots/phase1/player-car-closeup-front.jpg) | dev, camera override | Close-up of the licensed player car (front 3/4) |
| [player-car-closeup-rear.jpg](screenshots/phase1/player-car-closeup-rear.jpg) | dev, camera override | Close-up of the licensed player car (rear 3/4) |
| [police-interceptor-front.jpg](screenshots/phase1/police-interceptor-front.jpg) | dev, camera override | Police interceptor front 3/4 with push bar, spotlights, light bar and door livery |
| [police-interceptor-rear.jpg](screenshots/phase1/police-interceptor-rear.jpg) | dev, camera override | Police interceptor rear 3/4 with livery, light bar and tail lamps |
| [environment-highway.jpg](screenshots/phase1/environment-highway.jpg) | dev, camera override | Road, overpass, "PURSUIT CITY" sign, buildings, trees, barriers |

## 9. Files changed or added in Phase 1

- `scripts/optimize-player-model.mjs` (new) - offline CarConcept GLB optimiser.
- `public/assets/models/player_pursuit_gt.glb` (new) - optimised licensed player car.
- `src/game/assets/AssetManifest.ts` - player GLB entry, credits, licence, procedural list.
- `src/game/assets/AssetLoader.ts` - streaming progress, cache, failures, dispose.
- `src/game/assets/GltfModel.ts` (new) - GLB buffer parser.
- `src/game/vehicles/PlayerConceptVisual.ts` (new) - GLB player visual.
- `src/game/vehicles/VehicleVisual.ts` - exported `PlayerVisual` interface.
- `src/game/GameEngine.ts` - loading gate, GLB load/swap/fallback, debug `player.visual`.
- `src/game/vehicles/PoliceFactory.ts` - smooth loft body, livery decals, removed old door
  block; light bar kept separate.
- `src/game/vehicles/vehicleGeometry.ts` - smooth normals in `loftBody`.
- `src/game/vehicles/vehicleTextures.ts` - `createPoliceLiveryTexture`.
- `src/game/world/sceneryTextures.ts` (new) - asphalt, roughness, normal, ground, facade,
  sign and billboard canvas textures.
- `src/game/world/mountains.ts` (new) - smooth ridged mountain ranges.
- `src/game/world/SceneryFactory.ts` - rewritten scenery/road/barrier/lamp/tree/building/
  sign/billboard/prop kit and materials.
- `src/game/world/HighwaySegment.ts`, `HighwayManager.ts` - extra meshes, visibility,
  density, anisotropy, night emissive.
- `src/game/render/SkyDome.ts` - round star field.
- `src/game/config/graphicsProfiles.ts` - camera framing values.
- `docs/ASSET_LICENSES.md` (new), `public/assets/CREDITS.md`, `README.md`,
  `docs/VISUAL_DESIGN.md`, `docs/TECHNICAL_ARCHITECTURE.md`, this file.
- `docs/screenshots/phase1/*.jpg` (new) - captured test frames.

## 10. Remaining issues and limits

> Items marked **[fixed in Phase 1.1]** were addressed by the follow-up visual correction
> pass; see the Phase 1.1 addendum at the end and `docs/screenshots/phase1-1/`.

- **Police car asset:** **[fixed in Phase 1.1]** replaced by a licensed detailed GLB.
- **Player car triangles:** 130k triangles is the largest single cost. On the integrated GPU
  this may reduce FPS; measure on real hardware. If needed, a future pass can add a low-poly
  LOD or decimate further.
- **Mountain palette:** **[fixed in Phase 1.1]** sharper ridged terrain, closer ranges,
  darker palette and longer day fog distances.
- **Not verified:** real integrated-GPU FPS/heat, manual keyboard feel, audio (muted in
  headless), Firefox, Edge, real mobile devices, Low/High profile measurements after Phase 1
  (only Medium was measured; shared code paths and unit tests pass).
- **Phase 2+ items intentionally not started:** new physics, drifting, open world, police
  capture logic, damage mechanics, dynamic weather, missions, rewards, garage, upgrades,
  progression.

## 11. Phase 1.1 addendum — visual correction and quality improvement (2026-12-31)

Phase 1.1 fixed the visual gaps listed in section 10 without touching gameplay rules,
physics, police AI, UI flows or Phase 2 work. Only the files listed below changed.

### 11.1 Police interceptor

- Procedural model replaced by `public/assets/models/police_interceptor.glb`: a licensed
  detailed sedan based on "Crown Victoria 2008 P71" (distant mesh) by **My Garage**
  (`sunoj/my-garage-models`), CC BY-SA 4.0. Full source, licence, attribution, changes and
  restrictions: `docs/ASSET_LICENSES.md` §1.2 and `public/assets/CREDITS.md`.
- Offline conversion with `scripts/optimize-police-model.mjs`: decoded meshopt source,
  rotated front to −Z, grounded wheels, split four rotating wheels, merged the body into
  named meshes with vertex colours, baked the white roof and wrote an uncompressed GLB:
  **1,273,468 bytes, 51,829 triangles, 11 meshes** (source was 313,380 bytes but needed a
  runtime meshopt decoder; the 2.45 MB 529k-triangle full model was rejected as too heavy).
- Runtime `PoliceInterceptorVisual` (with shared `PoliceModelResource`): owned PBR/basic
  materials, black body, white roof and clean white door panels, generic "POLICE" decal
  (dark navy on white), glass, glowing head/tail/marker lamps, a new roof light bar with
  red/blue lenses and brighter flashing meshes, rotating wheels with axle split, blob shadow
  and night factor. One `advance(dt, speed)` call in `PoliceSystem.render` rolls wheels.
- `PoliceSystem.useGltfModel` swaps handles once after load and keeps active/visible state,
  night, blob shadow and all physics/AI code unchanged. If the fetch or parse fails, the
  procedural interceptor stays; `getDebugState().world.policeVisual` reports the mode.
  `GameEngine` loads both GLBs independently, each with its own try/catch and fallback.

### 11.2 Environment

- **Trees and bushes:** replaced cone/stacked shapes with alpha-tested cross-plane foliage
  cards (3 crossed cards per tree, 2 for far tree line/bushes) using a new procedural 2×2
  atlas (pine, broadleaf, bush) and 3D trunks and limbs. `alphaTest: 0.42`, no blended
  transparency. The far tree line now uses cards; `farVariants` are mountains only.
- **Mountains** (`src/game/world/mountains.ts`): rewritten ridged multi-octave terrain with
  stronger crag noise, sharper crests, 38 × 11 near ranges (z −212..−392) and 30 × 9 distant
  ranges (z −372..−520), about 1,900 triangles per variant; darker forest/slope/rock bands
  and sparser snow caps.
- **Fog:** day fog distances extended on all profiles (Low 220/540, Medium 270/680, High
  290/740; Phase 1 was 150/320, 200/450, 220/480) so mountains no longer wash pale.
- **Buildings:** facade atlas grew from 512² to 1024² with 16 tiles (dark glass, industrial,
  storefront, awning, gravel roof, metal panel, ribbed concrete, dark brick added), ground-
  floor shop bands on tall/mid buildings, per-building tint variation and shopfront detail.
  Existing tile indices 6 (roof) and 7 (plain) and roof plant are unchanged.
- **Roadside:** signs, billboards, lamps, barriers, guardrail posts and utility poles were
  reviewed; no object needed a geometry change after the Phase 1 pass, and the new tree and
  mountain work fixes the background behind them.

### 11.3 Player car

- The licensed `player_pursuit_gt.glb` is unchanged. Reviewed together with the police car
  in `docs/screenshots/phase1-1/vehicles-together-day.jpg`: 2.0 m wide sports car next to the
  2.0 m wide sedan, wheels on the road surface, correct stance and chase framing. Minor
  specular speckles along panel seams are a pre-existing GLB/material artifact, not a
  grounding or scale error.

### 11.4 Verification and measurements

- `npm run lint`, `npm test` (15 files, 94 tests) and `npm run build` pass.
- Production build (`npm run preview`), headless Chrome 1366 × 768 on the target AMD Radeon
  integrated GPU (ANGLE D3D11), while driving at about 233–235 km/h: **Medium day 60.1 FPS,
  Medium night 57.5–60.0 FPS, Low 57.7 FPS, High 60.0 FPS, menu 57.2 FPS.** One ~0.2 s
  frame hitch appeared in two samples (night, Low); a repeated night run had no slow frames.
  Cause not isolated; no sustained drop.
- Dev instrumentation, Medium, one active police unit: 124–136 draw calls and 381k–406k
  triangles during the day/night chase. The GLB police visual has 26 meshes and 54,839
  triangles in total (51,829-triangle body GLB plus light bar, lamps, decals and brake
  lights), against 17 meshes and 8,752 triangles for the procedural fallback: about +46k
  triangles per active unit. Phase 1 measured 366k–381k triangles and 117–127 draw calls.
- Network (production, fresh load): both GLBs HTTP 200; player 2,478,412 bytes, police
  1,273,468 bytes. No console errors or warnings in normal play.
- Fallback: blocking `police_interceptor.glb` in dev and production still loads the menu and
  runs the chase (production HUD 163 km/h, Stage 1, 119 m; dev `policeVisual:
  'procedural'`, 17 fallback meshes, active unit present). Only the expected network error is
  logged.
- Development screenshots were captured with software WebGL (SwiftShader, about 3 FPS, not
  representative of GPU speed); production gameplay shots were captured on the real GPU.
  All frames in `docs/screenshots/phase1-1/` are real browser captures.
- **Not verified:** real mobile devices, Firefox/Edge, manual keyboard feel, audio (muted in
  headless), Low/High screenshots (FPS only). Phase 2 work not started.

### 11.5 Files changed in Phase 1.1

- New: `scripts/optimize-police-model.mjs`, `public/assets/models/police_interceptor.glb`,
  `src/game/vehicles/PoliceInterceptorVisual.ts`, `docs/screenshots/phase1-1/*.jpg`.
- Changed: `src/game/vehicles/PoliceFactory.ts`, `src/game/systems/PoliceSystem.ts`,
  `src/game/assets/AssetManifest.ts`, `src/game/GameEngine.ts`,
  `src/game/vehicles/vehicleTextures.ts`, `src/game/world/sceneryTextures.ts`,
  `src/game/world/SceneryFactory.ts`, `src/game/world/HighwaySegment.ts`,
  `src/game/world/mountains.ts`, `src/game/config/graphicsProfiles.ts`.
- Docs: `docs/ASSET_LICENSES.md`, `public/assets/CREDITS.md`, `README.md`,
  `docs/VISUAL_DESIGN.md`, `docs/TECHNICAL_ARCHITECTURE.md`, this file.
