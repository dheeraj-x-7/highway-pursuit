# Highway Pursuit

A browser-based 3D arcade police chase game. Drive a metallic blue sports car down a
three-lane highway through day, sunset, night and dawn. Dodge traffic, outrun and ram
police interceptors, and use nitro to survive as long as possible. The run ends when the
car's damage reaches zero.

Target: 45–60 FPS on desktop and 30–60 FPS on mobile browsers.

## Status

**V1.0.0 is live: https://dheeraj-x-7.github.io/highway-pursuit/**

All phases 0–9 are complete. The repository is public (GitHub Pages on the free plan
needs a public repository), the deploy workflow run 52458136825 passed, and the release
tag `v1.0.0` is pushed. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Visual and gameplay overhaul (after V1.0.0)

A major overhaul is committed on `main` after the V1.0.0 tag. It keeps the same gameplay
rules and adds:

- Lofted sports coupe with clearcoat paint, environment reflections, detailed wheels,
glass, lamps and staged damage visuals (scuffs, dents, cracked windscreen, broken lamps,
sagging suspension). Improved police interceptor (black/white livery, push bar, light bar)
and traffic cars with clearcoat paint.
- Time of day: **Day**, **Night** and **Dynamic** (default) in Settings. The palette
drives sky, sun/moon, stars, fog, hemisphere and sun light, exposure, environment map,
street lamp glow and light pools, real pooled street lights, player/police lamps and a
player headlight spotlight.
- Textured asphalt with tyre tracks and seams, ground texture, W-beam guardrail, concrete
median, reflector posts, varied pines and broadleaf trees, bushes, rocks, overhead
signs, overpasses, billboards, utility poles, far mountains, tree lines and a city
skyline.
- Police AI: spawn 38–64 m behind the player, catch-up pace, lane changes, pursuit lead
(stage 2+), blocking beside the player (stage 3+), stage passed from the director. The
HUD police count matches active units and shows the nearest police distance.
- Barrier impacts: speed and angle based damage with its own cooldown, speed loss, bounce
off the barrier, sparks, camera shake, metallic sound and a `BARRIER -N%` popup. Traffic
and police hits also show a `HIT -N%` popup. Damage stages read Clean / Light / Moderate /
Severe / Critical in the HUD; severe and critical damage lower acceleration and top speed.
- Damage smoke stages (light haze, thicker grey, heavy dark smoke with embers), brake and
steering tyre smoke, gear-based engine pitch, tyre screech, brake hiss and speed wind in
the synthesized audio.

See [docs/OVERHAUL_NOTES.md](docs/OVERHAUL_NOTES.md) for the change list, measured results
and items that still need a manual check.

## Phase 1 — Visual foundation, vehicle assets and rendering quality

Phase 1 replaces the procedural player car with a detailed licensed sports car and upgrades
the highway world. Gameplay rules, physics, police AI and UI flows are unchanged.

- Player car "Pursuit GT": optimised GLB based on the **CarConcept** model from the Khronos
glTF-Sample-Assets project (CC-BY-4.0, original concept car by Unity Fan), converted by
`scripts/optimize-player-model.mjs` to 2.48 MB, 130k triangles and 20 meshes with no
embedded textures or Khronos logos. Loaded by the new asset loader (`AssetLoader`,
`GltfModel`, `PlayerConceptVisual`); if loading fails the engine keeps the procedural car.
Licence, attribution and rejected candidates: [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
- Police interceptor: smooth lofted body normals, white roof/door panels, push bar,
spotlights, generic canvas "POLICE" door livery, separate red/blue light bar. (Phase 1.1
replaced this procedural model with a licensed GLB - see below.)
- Environment: new canvas asphalt (albedo, roughness, normal), ground, facade + night-window
atlas, sign and billboard atlases; Jersey-profile concrete median; curved-arm street lamps;
textured overhead/overpass signs and fictional billboards; 7-building skyline variants with
setbacks and roof plant; layered pines, organic broadleaf canopies, bushes and rocks; smooth
ridged mountain ranges; round night stars.
- Camera: closer menu hero framing and slightly closer chase framing.
- Measured (headless Chrome 1366 × 768, software WebGL, Medium): 60 FPS, 117–127 draw calls,
366k–381k triangles while driving (day/night), production GLB served 200 (2,478,412 bytes),
no console errors or warnings; GLB-blocked fallback test passed.

See [docs/PHASE1_VISUAL_FOUNDATION.md](docs/PHASE1_VISUAL_FOUNDATION.md) for details,
measurements, screenshots and limits.

## Phase 1.1 — Visual correction and quality improvement

Phase 1.1 is a visual-quality correction milestone. Gameplay rules, driving physics,
police AI, UI flows and Phase 2 systems are untouched.

- **Police interceptor:** the procedural car is replaced by a licensed detailed GLB based on
  the **Crown Victoria 2008 P71** model by **My Garage** (CC BY-SA 4.0), optimised by
  `scripts/optimize-police-model.mjs` to 1.27 MB and 51,829 triangles in 11 body and wheel
  meshes, with separate rotating wheels, real sedan proportions, detailed front/rear/wheels/
  glass and no textures. Shown by `PoliceInterceptorVisual` with engine PBR materials, black body, white
  roof and clean white door panels, a readable generic "POLICE" decal, and a roof light bar
  with red/blue lenses and flashing meshes. Movement stays in `PoliceSystem`; if loading
  fails the procedural interceptor is kept. Licence and attribution:
  [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md).
- **Environment:** trees and bushes now use alpha-tested cross-plane foliage cards drawn on
  a procedural atlas (ragged needles, leaf clusters, grass) with 3D trunks and limbs; the
  low-poly far cone trees are gone. Mountains use sharper multi-octave ridged terrain with
  darker forest/rock colour bands and sparse snow caps, placed closer with longer day fog so
  they no longer wash out to pale grey. The facade atlas grew to 1024² with 16 tiles
  (storefronts, awnings, industrial, dark glass) and ground-floor shop bands, roof plants and
  per-building tint variation. Fog distances on Low/Medium/High were extended.
- **Player car:** the licensed Pursuit GT is kept unchanged; its ground contact, scale and
  chase framing were reviewed together with the police car.
- **Measured (production build, headless Chrome 1366 × 768, target AMD Radeon integrated GPU
  through ANGLE D3D11):** Medium 60.1 FPS by day and 57.5–60.0 FPS at night while driving at
  about 235 km/h, Low 57.7 FPS, High 60.0 FPS, menu 57.2 FPS. One 0.2 s frame hitch appeared
  in two of the Medium samples (night and Low); a repeated night run had 0 slow frames. Dev
  instrumentation at Medium showed 124–136 draw calls and 381k–406k triangles while driving.
  Both GLBs loaded with HTTP 200 (player 2,478,412 bytes; police 1,273,468 bytes), no console
  errors or warnings; `player.visual` and `policeVisual` both `gltf`. With
  `police_interceptor.glb` blocked, the game still loaded and ran with the procedural
  interceptor (`policeVisual: 'procedural'`, 17 meshes). Software WebGL (SwiftShader) is far
  slower (about 3 FPS) and is not representative of the real GPU.
- **Screenshots:** `docs/screenshots/phase1-1/` (police front/rear/side day and night,
  vehicles together, gameplay day/night, environment, trees, mountains, buildings, menus).
  Phase 1 frames for comparison are in `docs/screenshots/phase1/`.

## Phase 2 — Driving physics and vehicle feel

Phase 2 replaces the old lateral-slide steering with a lightweight arcade bicycle model.
Gameplay rules, police AI, road, GLB models, UI flows and graphics profiles are preserved.

- New 2D physics in `VehicleBody`: heading, angular velocity, forward and lateral velocity,
  lateral tyre grip, speed-dependent steering angle, lateral-acceleration yaw cap (natural
  understeer), a friction circle, handbrake drift with quick grip recovery, reverse after
  braking, progressive acceleration, braking and coast drag. All handling values are in
  `HANDLING` in `src/game/config/balance.ts`. Fixed 60 Hz step, no physics library and no
  frame-loop allocation.
- Controls: `Space` is now **handbrake / drift**, and `Shift` is nitro. Touch controls gain
  a **Drift** button. How to Play text is updated.
- Visuals driven by real physics: the car root follows heading; body roll, pitch and small
  suspension movement follow acceleration; front wheels steer by the actual steering angle
  and wheels roll with travel; rear wheels lock under handbrake. The chase camera follows a
  blend of heading and travel direction. Tyre smoke and screech use real slip and handbrake.
- Tests: new `DrivingPhysics.test.ts` (18 tests) plus updated vehicle and collision tests.
  `npm test`: 16 files, 113 tests pass. Lint and production build pass.
- Browser check (headless Chrome 1366 × 768, AMD Radeon integrated GPU via ANGLE D3D11,
  Medium profile): all 11 driving scenarios passed in the dev build. Production build held
  **59.97 FPS** (480 frames in 8 s, worst frame 17.9 ms) during medium-speed traffic and
  police driving; 157 draw calls, 461,535 triangles, sim step 0.30 ms. No console errors,
  warnings or failed requests; both GLBs loaded. Screenshots are in
  `docs/screenshots/phase2/`. This is automated browser verification, not human feel testing;
  touch, other browsers and long-session profiles were not re-checked.

See [docs/PHASE2_DRIVING_PHYSICS.md](docs/PHASE2_DRIVING_PHYSICS.md) for details.

## Phase 2.1 — Collision and performance stabilization

Phase 2.1 fixes vehicle-to-vehicle contact and removes a late-game frame hitch. The Phase 2
physics model, GLBs, police AI, road, UI, graphics profiles and asset pipeline are preserved.

- **Collision bug fixed:** collision response was gated by a contact flag that only let the
  first overlapping step apply separation, and the police AI drove straight back in, so a
  police car could pass through the player. Separation and impulse now run on every
  overlapping step, police AI gets a short separation window and knock velocity, and a
  mid-step check covers fast encounters.
- **Solid impacts:** mass-weighted separation, restitution 0.22 friction 0.3 impulse into the
  existing speed/slip state, bounded yaw response, speed scrub, police knock and recovery,
  impact-scaled camera shake, directional camera punch, sparks, sound and a brief body jolt.
  Values are in `BALANCE.collision` in `src/game/config/balance.ts`.
- **Profiling:** `?debug=perf` (and dev) now keeps frame-time percentiles and section timings
  (physics, traffic, police, collisions, particles, score, highway, HUD, visuals, camera,
  audio, render), read with `window.__game.getPerfReport()`.
- **Hitch removed:** in the default dynamic time-of-day mode, turning on the street lamps and
  headlight at dusk added lights to the scene, which made Three.js recompile every material
  and produced a 1416 ms frame. Lights now stay in the scene with zero intensity by day, and
  time-of-day visuals update at 10 Hz. The same dusk run now holds **60 FPS**, p99 17.4 ms,
  worst frame 18.0 ms, 0 frames over 33.4 ms (was 50.6 FPS, 4 frames over 33.4 ms).
- **Profiling results (Medium, 1280×720, AMD Radeon integrated, production build):** 5
  scenarios of 8 s each (solo, traffic, 1 police, 3 police day, 3 police night) all hold
  60 FPS with p99 ≤ 17.4 ms and worst frame ≤ 18.4 ms. Simulation sections total about
  0.18–0.38 ms per step; collision allocation was removed from SAT. Draw calls 108–202
  (3 police night: 202 draws, 607,445 triangles; Medium profile).
- **Tests:** new `VehicleCollision.test.ts` (14 tests). `npm test`: 17 files, 127 tests pass.
  Lint and production build pass.
- **Browser check:** scripted production runs cover head-on, rear-end, side, angled,
  high-speed, repeated contact, pursuit recovery, barrier, traffic and night collisions.
  No overlap or pass-through was observed; no console errors or failed asset requests.
  Screenshots are in `docs/screenshots/phase2-1/`. This is automated browser testing, not
  human gameplay testing; phone/touch and other browsers were not checked.

## Phase 2.2 — Visible vehicle collision dents

Phase 2.2 adds localized body deformation on collisions. Physics, damage numbers, AI, audio,
sparks, day/night, road, UI, camera, graphics profiles and the GLB pipeline are unchanged.

- **GLB handling:** the original GLBs and their source geometry never change. Each visual
  clones only its deformable body mesh per instance. Player: `Body_paint` (33,136 vertices,
  62,455 triangles). Police: `Body` (21,348 vertices, 34,209 triangles), cloned per pooled
  unit. Glass, lights, trim, mirrors, wheels, light bars and chassis are not deformed. The
  police door livery panels are subdivided (14×5 panel, 8×3 decal) and follow the door
  through `VehicleDent.addSurface`, so they bend with a door dent instead of hiding it.
- **Deformation (`VehicleDent.ts`):** a smooth central indentation with a subtle raised rim
  (`(1-q²)²` core minus a Gaussian rim) aligned to the contact normal. Only vertices inside
  the dent radius move; the rest of the body keeps its proportions. Original positions,
  offsets and normals are kept per surface; vertex offsets are clamped to
  `BALANCE.dent.maxAccumulatedDepth` (0.17 m) so repeated hits stay bounded and stable.
- **Real contact data:** `CollisionSystem` emits a `vehicleDent` event for player–traffic,
  player–police (both cars, nitro ram and normal) and police–traffic contacts. The contact
  normal comes from the existing SAT result; its lateral/forward direction is converted to
  model space (`+X` right, `-Z` front), extended to the body box boundary to get the contact
  point, and the dent pushes along the inward normal. Barrier hits emit a dent on the side
  facing the rail from `GameEngine`. Collision strength is the same 0..1 value used by
  sparks, camera shake and sound.
- **Intensity:** minimum strength 0.18; depth 0.018–0.145 m and radius 0.34–0.82 m grow with
  strength (`t^1.15` and `t^0.85`). Browser-observed maximum body displacement on the player:
  low-speed strength 0.352 → 0.027 m; medium 0.727 → 0.083 m; strong 1.0 → 0.130 m; rear-end
  1.0 → 0.145 m; side 0.776 → 0.075 m (police side 0.103 m). Weak hits below 0.18 are ignored.
- **Supporting detail (`VehicleScars.ts`):** a pool of 5 small transparent scratch/scuff
  planes per car placed at the deepest dent vertex, only for strength ≥ 0.45. They use a
  new procedural `createDentScratchTexture()` with thin light/dark scrapes and a faint
  smudge. Geometry deformation remains the main visual; there are no dark spot blobs.
- **Persistence and reset:** dents accumulate across the run; later hits do not erase
  earlier dents. `PlayerConceptVisual.reset()` and `PoliceInterceptorVisual.reset()` restore
  all original positions, normals, offsets, dent records and scar visibility; a fresh run
  calls these from the existing reset path. No damage persists across runs.
- **Performance:** deformation runs only inside `applyDent` on a qualifying collision, never
  in the frame loop. On impact, normals are recomputed only for triangles touching moved
  vertices (CSR vertex→triangle adjacency built once at load) instead of rebuilding the full
  mesh; bounds are inflated once at construction and stay valid without per-impact rebuilds.
  Browser-measured (production, 1280×720, AMD Radeon integrated via ANGLE D3D11, Medium):
  dent application averaged 1.53 ms (player 1.78 ms avg / 4 ms max; police 1.24 ms avg / 4 ms
  max) across 15 dents. Normal driving: 60.0 FPS, p99 16.9 ms, worst 17.5 ms. Repeated real
  collisions (7 rear-end hits, 15 dents): 60.0 FPS, p99 16.9 ms, worst 17.1 ms, 0 frames over
  33.4 ms; `collisions` bucket averaged 0.085 ms over the run. No console errors or failed
  requests. The Phase 2.1 environment-map and light-count fixes are untouched.
- **Tests:** new `VehicleDent.test.ts` (14 tests) loads the real player and police GLBs in
  Node and inspects actual vertex positions, normals, bounds and records for all 13 required
  behaviours plus collision-to-local dent event generation. `npm test`: 18 files, 141 tests
  pass; lint and production build pass.
- **Browser verification:** production build on hardware WebGL (ANGLE AMD Radeon). Scripted
  studio scenarios A–H (low-speed, medium frontal, strong frontal, side, rear-end, multiple
  hits, both cars, fresh run) and ordinary chase-camera gameplay with repeated real loop
  collisions passed. All 4 damaged cars restored exactly to original positions after a fresh
  run (`equal: true`, records 0, scars hidden). Screenshots are in
  `docs/screenshots/phase2-2/`: undamaged front/rear/side, A–H studio views, comparable
  before/after angles, both cars, plus `chase-undamaged.jpg`,
  `chase-after-first-rear-hit.jpg`, `chase-after-several-hits.jpg` and
  `chase-after-multiple-hits.jpg` from ordinary chase-camera gameplay. This is automated
  browser testing, not human playtesting; phone/touch, Firefox/Edge/Safari, Low/High profiles
  and subjective feel were not re-checked in this phase.

## Phase 3 — Connected Open World: Sikar, Rajasthan

Phase 3 replaces the endless highway loop with a connected, Sikar-inspired open world while
keeping the existing driving physics, GLBs, damage and dents, day/night, camera, audio, UI,
profiles, save data and environment map. See [docs/MAP_DESIGN.md](docs/MAP_DESIGN.md) for
the full map description, sources, uncertainties and attribution.

- **Road graph:** 131 nodes and 181 spline edges (straight or quadratic Bézier with world
  control points, widths, lanes, design speeds, sidewalk widths, layers, conditions) in
  `src/game/world/sikarMap.ts` and `src/game/world/roadGraph.ts`. Layer-aware nearest-road
  search and Dijkstra routing. Road classes: market, street, arterial, highway, country,
  mountain, dirt, service and ramp.
- **Regions (all open from the start, no locks):** Old Sikar City, Station Road, Piprali
  Road, Nawalgarh Road, Fatehpur Road, Jaipur Road (NH-52), Harsh Parvat, Jeen Mata,
  Villages, Industrial Area, and outer Rajasthan countryside. Regions connect by several
  routes; the player spawns on a safe stretch of Jaipur Road facing the city.
- **Landmarks:** Ghanta Ghar at Subhash Chowk, Sikar Railway Station, Milan Restaurant and
  District Court on Station Road, Jawaharji Pandya, GCI, Matrix, Sanjay Restaurant and
  ALLEN on Piprali Road, Harshnath Temple on Harsh Parvat and the Jeen Mata temple
  complex. Nine wind turbines stand on the Harsh ridges with spinning rotors. All geometry
  and signs are original procedural work; real names and relative positions only were
  taken from public map data (© OpenStreetMap contributors, ODbL) and public listings.
- **Two separate flyovers:** the Piprali Road Flyover and the Fatehpur Road Flyover, each
  with an elevated deck at 6.5 m, two ramps and a connected ground road with its own
  junctions beneath it. Decks have no junction with the ground road; ramps join at each end.
- **Construction and broken roads:** four construction sections narrow the drivable bound
  on one side with barricades and cones (Piprali north road, Nawalgarh drain work, east
  village repair, NH-52 widening); four broken stretches stay drivable with patchy, rough
  visuals. `VehicleBody.driveStep` accepts an optional `BodyBounds`, so the car bounces off
  the construction barricades.
- **Indian traffic and graph police:** traffic (sedan, van, truck, auto rickshaw,
  motorcycle; 12 pooled slots) walks road edges in the left-hand lane and chooses onward
  edges at junctions. Police follow Dijkstra routes on the graph with pure-pursuit
  steering, layer awareness, traffic avoidance and the existing state machine, damage,
  dent and takedown behaviour.
- **World streaming:** `WorldManager` splits the map into 400 m chunks (visible
  `fogFar + 110 m`, load `fogFar + 200 m`, unload `fogFar + 420 m`; max 2 chunk builds per
  update, 8 on reset; density Low 0.5 / Medium 0.85 / High 1). The existing player-anchored
  render group moves with the player; hills and flyover decks render at correct height.
- **Tests:** `roadGraph.test.ts` (20 tests) and `worldSystems.test.ts` (9 tests) cover
  graph integrity, routing, chunks, traffic and police on the graph, guided driving across
  junctions and ramps, construction bounds and the normal clamp. `npm test`: 20 files, 170
  tests pass; `npm run lint` and `npm run build` pass.
- **Measured (production build, headless Chrome 1280 × 720, AMD Radeon integrated GPU via
  ANGLE D3D11, 6 s window at the spawn highway):** Low 60.0 FPS (p99 17.3 ms, worst
  18.3 ms, 68 draw calls, 263k triangles); Medium 60.0 FPS (p99 17.3 ms, worst 18.0 ms,
  99 draw calls, 536k triangles, heap 98 MB); High 60.0 FPS (p99 17.2 ms, worst 17.5 ms,
  83 draw calls, 482k triangles). Medium simulation: physics 0.12 ms, traffic 0.07 ms,
  police 0.18 ms, render 2.10 ms; 0 frames over 33.4 ms. Values vary slightly by run.
- **Browser verification:** scripted checks A–N on the production build on hardware WebGL:
  14/14 passed, 0 console errors or warnings. Checks cover menu and spawn, keyboard
  driving, traffic types, police pursuit, Old City (Ghanta Ghar, market), Station Road
  (station, Milan, court), Piprali Road (coaching landmarks, flyover ramp/deck and ground
  road below), Fatehpur Road (second flyover and ground road), Harsh Parvat (mountain
  road, Harshnath, 9 spinning rotors), Jeen Mata, construction and broken roads (driving
  W+D stayed inside the narrowed bound), frame times on Low/Medium/High, and the console.
  Screenshots are in `docs/screenshots/phase3/`. This is automated browser testing; no
  human playtest, touch check or other-browser check was done.

## Setup

Requirements: Node.js 22 LTS and npm. Developed on Node 22.17.1.

```bash
npm install
npm run dev       # dev server at http://localhost:5173
npm run build     # type-check + production build to dist/
npm run preview   # serve dist/ locally
npm run lint      # ESLint
npm test          # Vitest unit tests
npm run format    # Prettier
```

## Play locally and hosting

```bash
npm run build
npm run preview   # serves the production build at http://localhost:4173
```

- Portal package: `release/highway-pursuit-v1.0.0-portal.zip` contains only `dist/`
  contents with relative paths, so it runs from any folder or static host.
- GitHub Pages: live at https://dheeraj-x-7.github.io/highway-pursuit/. The workflow at
  `.github/workflows/deploy.yml` is manual only (`workflow_dispatch`), so a push never
  deploys. Re-run it from **Actions → Deploy to GitHub Pages → Run workflow**. Steps are
  in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- Release tag: `v1.0.0` (annotated, points to `09e9d73`).

## V1 verification (Phase 9, local production build)

- `npm run build`, `npm run lint` and `npm test` pass (13 test files, 82 tests).
- `dist/`: 1.2 MB total, no source maps, relative asset and font paths.
- Portal zip extracted and served from a subfolder (`/game/`): load to menu 1.23 s, fonts
  loaded, no console errors, no failed requests; full loop passed (Play → countdown 3 →
  run → pause → resume countdown 1 → Busted at 722 m → Retry countdown 3 → Quit), and
  best score and Pursuit Points persisted after reload.
- Lighthouse 12.6 desktop (local production URL): Performance 93, Accessibility 92, Best
  Practices 100, SEO 100; FCP 1.2 s, LCP 1.3 s, TBT 50 ms, CLS 0.
- Live site (headless Chrome, 2026-12-29): menu loaded with fonts and `v1.0.0`, no
  console errors, no failed requests, no 4xx/5xx responses; full loop passed (Play →
  countdown 3 → run → pause (distance frozen) → Resume countdown 1 → Busted 626 m → Retry
  countdown 3 → pause → Quit → Main Menu), then Busted 1.2 km / 1,386 on a second run;
  menu stats and `highway-pursuit:save` stayed the same after reload.
- Not yet verified: Firefox, Edge, and a real Android phone.

## Planned technology

| Area | Choice |
| --- | --- |
| UI | React 19 + TypeScript 6 + Vite 8 |
| 3D | Three.js 0.188 with WebGL 2 (plain Three.js, separate from React) |
| Styling | Tailwind CSS 4 with CSS-variable palette tokens |
| Audio | Web Audio API (no audio library) |
| Save data | Browser `localStorage` |
| Vehicle motion | Custom arcade model, no physics library |
| Tests | Vitest |

Runtime dependencies are only `react`, `react-dom` and `three`. V1 has no backend, no
accounts and no multiplayer.

## V1 scope in one view

- One mode: **Endless Pursuit**.
- One player car, one sunset highway, neutral traffic (sedan, van, truck), police
  interceptors (1–3 active units, 2 on Low).
- Arcade driving: accelerate, brake, reverse, steer, handbrake drift, nitro.
- Collisions and damage; the run ends at zero damage.
- Distance, score, combo multiplier and Pursuit Points.
- Main menu, Garage, Settings, How to Play, HUD, Pause, Game Over.
- Local save data (settings, personal bests, Pursuit Points).
- Keyboard controls on desktop and touch controls on mobile.

Out of scope for V1: multiplayer, online accounts, backend, open world, complex physics,
ads, extra cars, upgrades and extra modes. See `docs/GAME_DESIGN.md` §2 and §14.

## Project layout

```text
public/
  fonts/            Self-hosted WOFF2 fonts (Chakra Petch, Inter) + OFL licenses
  assets/           Models, audio and credits (Phase 6+)
src/
  app/              React UI: screens, components, store, theme
  game/             Three.js engine: core, config, render, world, vehicles, systems, save, assets
  shared/           Types shared by UI and engine (snapshot, save, bridge)
docs/               Design, architecture, visual, performance and roadmap documents
```

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Accelerate | `W` / `ArrowUp` | Automatic |
| Brake / reverse | `S` / `ArrowDown` | Brake button |
| Steer | `A` / `D` / `ArrowLeft` / `ArrowRight` | Left / Right buttons |
| Handbrake / drift | `Space` | Drift button |
| Nitro | `Shift` | Nitro button |
| Pause / resume | `Escape` / `P` | Pause button |
| Confirm in menus | `Enter` | Tap |

## Documentation

| File | What it covers |
| --- | --- |
| [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) | Vision, V1 scope, controls, vehicle rules, nitro, damage, traffic, police, scoring, screens, future features, risks |
| [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) | Layers, React–engine bridge, game loop, rendering, input, vehicle, police AI, traffic, highway recycling, collisions, camera, score, audio, save data, mobile input, asset loading, module map |
| [docs/VISUAL_DESIGN.md](docs/VISUAL_DESIGN.md) | Art direction, references vs approved assets, color palette, typography, environment, vehicles, effects, UI layouts, logo, responsive rules |
| [docs/PERFORMANCE_PLAN.md](docs/PERFORMANCE_PLAN.md) | Hardware targets, frame/scene/memory budgets, Low/Medium/High profiles, adaptive resolution, measurement method, phase gates |
| [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) | Phases 0–9 with deliverables and measurable acceptance criteria, risk register |
| [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) | 16 accepted architecture decision records (ADR-001 to ADR-016) |
| [docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md) | Phase 8 measured desktop, adaptive, memory and mobile-emulation results and limits |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Static hosting, GitHub Pages workflow, portal zip and post-deploy checklist |
| [docs/RELEASE_NOTES_V1.md](docs/RELEASE_NOTES_V1.md) | V1.0.0 release notes |
| [docs/OVERHAUL_NOTES.md](docs/OVERHAUL_NOTES.md) | Post-V1.0.0 visual and gameplay overhaul: changes, measurements, open checks |
| [docs/ASSET_LICENSES.md](docs/ASSET_LICENSES.md) | Third-party asset sources, licences, attribution, modifications and rejected candidates |
| [docs/PHASE1_VISUAL_FOUNDATION.md](docs/PHASE1_VISUAL_FOUNDATION.md) | Phase 1 visual work: player GLB, environment, lighting, camera, measurements, screenshots, limits |
| [docs/PHASE2_DRIVING_PHYSICS.md](docs/PHASE2_DRIVING_PHYSICS.md) | Phase 2 arcade physics, handling config, visuals, tests, browser checks, measurements, limits |
| [docs/MAP_DESIGN.md](docs/MAP_DESIGN.md) | Phase 3 Sikar open world: road graph, regions A–J, landmarks, flyovers, construction/broken roads, traffic and police navigation, sources, attribution, uncertainties, verification, screenshots |
| [docs/PORTAL_PACKAGE.md](docs/PORTAL_PACKAGE.md) | Portal description, controls and credits text |
| [AGENTS.md](AGENTS.md) | Rules for coding agents: architecture, hardware limits, dependency policy, testing and honest reporting |

## Architecture summary

1. **Separate React UI and Three.js engine**, linked only by a typed bridge. React never
   imports Three.js; the engine never imports React.
2. **Custom arcade vehicle physics.** No physics library.
3. **Fixed 60 Hz simulation** with render interpolation. HUD updates at 15 Hz.
4. **Player-anchored scrolling world.** The player car stays near the world origin; track
   position `s` is the true position and the highway scrolls past.
5. **Pooled highway segments** (6 × 100 m) and pooled vehicles (12 traffic, 3 police).
6. **2D collision in the road plane** with manual arcade resolution rules.
7. **Low-cost rendering for integrated graphics.** No post-processing, one shadow light on
   Medium/High, pooled particles, DOM speed-line overlay.
8. **Three graphics profiles plus adaptive resolution.** Low / Medium / High and Auto.
9. **Web Audio API directly.** Synthesized engine, siren, nitro and effects.
10. **Versioned `localStorage` save.** Static build deployable to any static host.

## Development machine and performance baseline

- Windows 11, AMD Ryzen 7 7730U, 16 GB RAM, integrated AMD Radeon Graphics.
- Initial budgets: desktop 45–60 FPS, mobile 30–60 FPS; 6–10 traffic vehicles; 1–3 police
  vehicles; ≤ 12 MB total assets; ≤ 64 MB GPU texture memory. Budgets are measured and
  adjusted with recorded evidence in `docs/PERFORMANCE_PLAN.md`.

### Measured performance (Phase 8, headless Chrome, 1920 × 1080)

| Profile | Avg FPS | Draw calls | Triangles | Sim step |
| --- | --- | --- | --- | --- |
| Low | 59.4 | 67–73 | ~11.5k | 0.14 ms |
| Medium | 60.0 | 82–95 | ~16.3k | 0.14 ms |
| High | 60.0 | 82–89 | ~16.8k | 0.10 ms |

- 5-minute run at 1920 × 1080 Medium: 57.5 FPS average, heap 19–46 MB (GC sawtooth, no
  upward trend), geometries flat at 45 after pool warm-up, 11 constant audio voices and
  at most 2 one-shot voices.
- Adaptive resolution dropped from 1.00 to 0.60 within 1 s of a forced frame-time spike
  and recovered after the recovery delay; Auto stepped Medium → Low under sustained load.
- Production build size: 1.14 MB total (254 KB gzip JS, 8 KB gzip CSS, 188 KB fonts).
- Mobile checks used Chrome touch emulation (740 × 360 and 360 × 640), not a physical
  phone. Real-device FPS and thermal numbers are not measured.
- Full report: [docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md).

## Roadmap at a glance

| Phase | Name | Status |
| --- | --- | --- |
| 0 | Planning and architecture | Complete |
| 1 | Environment setup and project foundation | Complete |
| 2 | Three.js rendering foundation | Complete |
| 3 | Player vehicle and controls | Complete |
| 4 | Highway and traffic | Complete |
| 5 | Police pursuit AI | Complete |
| 6 | Visual assets and effects | Complete |
| 7 | Game systems and interface | Complete |
| 8 | Mobile and performance optimization | Complete |
| 9 | Hosting and portal preparation | Complete (live on GitHub Pages) |
| 3 (post-V1) | Connected open world: Sikar, Rajasthan | Complete (awaiting approval) |

## Open questions

1. Source of the final 3D models and textures. V1 uses original procedural low-poly
   geometry built in code, so no third-party model licenses are required.
2. Source of the music. V1 synthesizes menu and gameplay music in the browser.
3. Low profile caps active police at 2; Medium and High allow 3.
4. Title "Highway Pursuit" and text logo direction.
5. Hosting and portal targets for Phase 9.

## License

Not yet chosen. Decide before the first public release. Fonts are self-hosted under the
SIL Open Font License; see `public/fonts/OFL-*.txt`. See `public/assets/CREDITS.md` for
asset sources.
