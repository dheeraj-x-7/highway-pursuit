# Highway Pursuit — Development Roadmap

Status: V1 phases 0–9 complete; post-V1 milestones listed at the end
Last updated: 2027-01-02

This roadmap splits the build of Highway Pursuit V1 into ten phases (0–9). Each phase has a
goal, deliverables, tasks and **measurable acceptance criteria**. A phase starts only after
the previous phase is accepted. Coding agents work on one phase at a time (see `AGENTS.md`).

Rules for every phase:

- Work only on the current phase. Do not start the next phase early.
- The phase report lists changed files and real test results. Unperformed tests are listed
  as "not run".
- Acceptance criteria are checked against the real build on the development machine
  (Ryzen 7 7730U, integrated Radeon Graphics, Windows 11) and, from Phase 8, a real phone.
- If a criterion fails, fix it in the same phase. Do not move it to a later phase without a
  recorded decision.

---

## Phase Overview

| Phase | Name | Main result | Key documents |
| --- | --- | --- | --- |
| 0 | Planning and architecture | Approved design and architecture docs | All docs |
| 1 | Environment setup and project foundation | Vite + React + TS + Tailwind project shell | `TECHNICAL_ARCHITECTURE.md` §2, §21 |
| 2 | Three.js rendering foundation | Canvas, loop, sky, placeholder highway, debug overlay | §5, §6 |
| 3 | Player vehicle and controls | Drivable car with keyboard controls, chase camera | §7, §8, §13 |
| 4 | Highway and traffic | Recycled highway, traffic system | §10, §11 |
| 5 | Police pursuit AI | Police state machine, collisions, damage, game over | §9, §12 |
| 6 | Visual assets and effects | Final GLBs, materials, lighting, particles, audio assets | §14, §18; `VISUAL_DESIGN.md` |
| 7 | Game systems and interface | Full menus, HUD, score, save, audio, pause/game over | §14–§16 |
| 8 | Mobile and performance optimization | Touch controls, responsive UI, measured profiles, adaptive resolution | §17; `PERFORMANCE_PLAN.md` |
| 9 | Hosting and portal submission preparation | Public static build, packaging, release checklist | §21 |

```mermaid
flowchart LR
    P0[Phase 0<br/>Planning] --> P1[Phase 1<br/>Foundation]
    P1 --> P2[Phase 2<br/>Rendering]
    P2 --> P3[Phase 3<br/>Player car]
    P3 --> P4[Phase 4<br/>Highway + traffic]
    P4 --> P5[Phase 5<br/>Police AI]
    P5 --> P6[Phase 6<br/>Assets + FX]
    P6 --> P7[Phase 7<br/>Systems + UI]
    P7 --> P8[Phase 8<br/>Mobile + perf]
    P8 --> P9[Phase 9<br/>Hosting]
```

Why this order: the game is playable as early as Phase 3, and a complete gameplay loop exists
by Phase 5 using placeholder art. Art (Phase 6) and full UI (Phase 7) come after the
gameplay is proven. Mobile and performance measurement (Phase 8) come after all features
exist, using the debug overlay built in Phase 2.

---

## Phase 0 — Planning and Architecture (COMPLETE, awaiting approval)

**Goal.** Agree on design, architecture, visual direction, performance plan and roadmap
before writing any code.

**Deliverables (all created):**

- `docs/GAME_DESIGN.md`
- `docs/TECHNICAL_ARCHITECTURE.md`
- `docs/VISUAL_DESIGN.md`
- `docs/PERFORMANCE_PLAN.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/ARCHITECTURE_DECISIONS.md`
- `AGENTS.md`
- `README.md`

**Acceptance criteria:**

- All eight files exist and are readable Markdown. ✓
- Documents use the same numbers: lanes (3), lane width (3.6 m), segments (6 × 100 m), pool
  sizes (traffic 12, police 3), step rate (60 Hz), HUD rate (15 Hz), save key and schema. ✓
- Every roadmap phase has measurable acceptance criteria. ✓
- No source code, no `package.json`, no `node_modules`, no dependencies installed. ✓
- Open questions are listed. ✓

---

## Phase 1 — Environment Setup and Project Foundation

**Goal.** A clean, working project skeleton with tooling, folder structure and the bridge
types, with no game logic.

**Deliverables:**

- Git repository initialized (if not already) with a `.gitignore` for Node, Vite, OS files.
- Vite + React + TypeScript (strict) project. Exact stable versions pinned in
  `package.json`, locked in `package-lock.json`. Node.js 22 LTS.
- Tailwind CSS configured with the palette tokens and the two fonts from `VISUAL_DESIGN.md`
  (`src/app/theme.css` plus self-hosted WOFF2 in `public/fonts/`).
- ESLint + Prettier configured. Scripts: `dev`, `build`, `preview`, `lint`, `test`, `format`.
- Vitest configured with one trivial passing test.
- Folder skeleton from `TECHNICAL_ARCHITECTURE.md` §22 (empty or placeholder files only).
- Shared types and `GameBridge` interface in `src/shared/` (types only, no implementation).
- `src/game/config/balance.ts` and `graphicsProfiles.ts` filled with the values from the
  docs.
- `README.md` updated with the real setup and scripts.

**Tasks:**

1. Install Node.js 22 LTS if missing; verify `node -v` and `npm -v`.
2. Create the Vite React-TS project in the repo root.
3. Install and configure Tailwind, ESLint, Prettier, Vitest.
4. Create the folder skeleton and shared type files.
5. Add `balance.ts` and `graphicsProfiles.ts` constants.
6. Write `theme.css` tokens and add the fonts.
7. Update `README.md`.
8. Run `npm run build`, `npm run lint`, `npm test`.

**Acceptance criteria:**

- `npm run dev` starts and shows an empty dark app shell ("Highway Pursuit" title text) at
  `http://localhost:5173`.
- `npm run build` exits 0 and writes `dist/`.
- `npm run lint` exits 0 with zero errors.
- `npm test` exits 0 with at least one passing test.
- No `three` import in any `src/app/` file; no `react` import in any `src/game/` file
  (grep check).
- `package.json` runtime dependencies are exactly `react`, `react-dom`, `three`. No others.
- Bundle JS (gzip) for the shell is under 300 KB (Three.js not imported yet).
- All gameplay constants from the docs are present in `balance.ts` (spot check by file
  read).

**Not in this phase:** any rendering, game loop, input handling or screens beyond the shell.

---

## Phase 2 — Three.js Rendering Foundation

**Goal.** A Three.js canvas inside React with the game loop, sunset sky, placeholder
highway, camera and debug overlay.

**Deliverables:**

- `GameCanvas` React component and `GameEngine` creation/disposal.
- `GameLoop` with fixed 60 Hz step and interpolation (empty step for now).
- `Renderer`, `Lighting`, `SkyDome`, `AdaptiveResolution` (basic), `PerfOverlay`
  (`?debug=perf`).
- `HighwayManager` with 6 placeholder segments (boxes for road, barriers) recycling under a
  moving anchor (test speed constant in this phase).
- Basic phase machine: `loading` → `menu` (no menu UI yet beyond text).
- WebGL 2 check and "WebGL 2 is required" message.

**Tasks:**

1. Create renderer with settings from the profile table (Medium default on desktop).
2. Implement the loop and visibility handling.
3. Build placeholder segments and the `trackToRenderZ` formula.
4. Add sky gradient and fog; add one directional and one hemisphere light.
5. Add the perf overlay.
6. Run the loop with a test anchor speed to verify recycling.

**Acceptance criteria:**

- `npm run build` and `npm test` exit 0; `npm run lint` exits 0.
- Canvas fills the window; resizing the window keeps the image correct and sharp.
- Placeholder highway scrolls smoothly for 5 minutes without gaps, seams jumping, memory
  growth or console errors; segment pool never exceeds 6 meshes (checked with the overlay).
- On the development machine at 1920 × 1080, Medium: average 60 FPS (accept 58–60) over a
  60-second sample; draw calls ≤ 30.
- Perf overlay shows FPS, frame time, resolution scale, draw calls, triangles.
- With `?debug=perf` absent, the overlay does not appear.
- No `three` import in `src/app/`.

**Not in this phase:** player car, traffic, police, audio, save, real menus.

---

## Phase 3 — Player Vehicle and Controls

**Goal.** A drivable player car with keyboard controls and a smooth chase camera, using the
real arcade motion rules.

**Deliverables:**

- `VehicleBody`, `PlayerVehicle`, `VehicleVisual` (placeholder player car: blue boxes and
  wheels), `VehicleFactory` placeholder.
- `InputManager`, `KeyboardSource`, `InputState`.
- `CameraRig` (follow, FOV by speed, interpolation).
- Nitro logic (meter drains, speed rises, FOV kick) with a temporary HUD text readout.
- Vitest tests for `VehicleBody` (acceleration, braking, lateral clamp, nitro drain).

**Tasks:**

1. Implement `VehicleBody` and tests.
2. Implement `PlayerVehicle` nitro, mercy timer placeholder, damage placeholder.
3. Implement keyboard input and blur handling.
4. Build the placeholder car visual with wheel spin and body roll.
5. Implement the camera rig and interpolation.
6. Add a temporary DOM readout (speed, nitro) updated at 15 Hz through a first bridge
   snapshot.

**Acceptance criteria:**

- `W/Up` accelerates to 240 km/h within 12 s from rest; `S/Down` brakes to crawl; `A/D` and
  arrow keys steer; `Shift`/`Space` boosts to 300 km/h while nitro lasts (4 s from full).
- Car reaches 100 km/h in about 3.5 s (±0.5 s), measured by the readout.
- Steering cannot move the car sideways below 10 km/h; car stays inside ±4.6 m.
- Releasing all keys on window blur stops throttle immediately.
- Pressing `Escape` does nothing yet (pause is Phase 7) — documented in the report.
- Unit tests for vehicle math pass (`npm test` exits 0).
- Development machine, Medium, 1920 × 1080: 60 FPS average; simulation step ≤ 1 ms
  (overlay); heap flat over a 2-minute run.
- Camera never clips into the car or ground; FOV changes smoothly with speed and nitro.

**Not in this phase:** traffic, police, collisions, score, audio.

---

## Phase 4 — Highway and Traffic

**Goal.** Replace the placeholder highway with the full placeholder segment kit (road,
barriers, guardrails, lamp posts, signs) and add the traffic system with fairness rules.

**Deliverables:**

- `HighwaySegment` with the kit of placeholder meshes (merged), scenery variations by index.
- `TrafficSystem` with a 12-vehicle pool, three placeholder vehicle types with correct
  sizes, spawn fairness rules, despawn, constant-speed movement.
- `DifficultyDirector` (traffic target formula only in this phase).
- Unit tests for spawn rules (lane window, min gap, no three-lane wall) using a mock RNG.

**Tasks:**

1. Build the segment kit and a seam check (end cross-sections match).
2. Build placeholder traffic visuals (boxes with correct sizes and neutral colors).
3. Implement the traffic pool, spawn rules and difficulty-based target.
4. Verify the "one open lane in every 60 m" debug check over long runs.
5. Add collisions as a stub (bounce ignored) — real collisions are Phase 5.
6. Measure and record in the phase report.

**Acceptance criteria:**

- A 5-minute run with no player input never creates a three-lane wall (debug check reports
  0 violations) and never spawns traffic inside the camera view.
- Active traffic stays within the profile caps (Medium ≤ 8, pool uses ≤ 12 slots).
- No seams or pop-in visible at the recycle boundary (manual check at Medium and High).
- Unit tests for fairness rules and traffic target formula pass.
- Development machine: Medium ≥ 60 FPS average with 8 traffic vehicles; Low ≥ 45 FPS with 6
  traffic vehicles at 1920 × 1080; draw calls ≤ 100 (Medium); triangles ≤ 150,000 (overlay).
- Heap flat over a 5-minute run.

**Not in this phase:** police, damage, real collisions, score, final art.

---

## Phase 5 — Police Pursuit AI and Collisions

**Goal.** Add police cars, the collision and damage system, nitro rams, takedowns, near
misses and the game-over condition. The full core game loop becomes playable with
placeholders and a temporary HUD.

**Deliverables:**

- `PoliceSystem`, `PoliceUnit` with the five-state machine, 3-slot pool, spawning and
  re-queue rules, traffic avoidance.
- `CollisionSystem` with broadphase, SAT, resolution rules, contact deduplication.
- `ScoreSystem` (score, combo, near miss, takedown, nitro gains), `DifficultyDirector`
  (full stages), `EventBus`.
- Game-over check with 0.6 s slow-motion.
- Unit tests: collision SAT, damage and mercy rules, nitro ram, scoring and combos, police
  state transitions as pure functions, difficulty thresholds.

**Tasks:**

1. Implement collision detection and resolution, with tests.
2. Implement damage, mercy timer, combo reset rules.
3. Implement police units, state machine, avoidance, spawn/re-queue, takedowns.
4. Implement near-miss tracking and score system.
5. Implement difficulty stages and profile caps.
6. Add temporary game-over overlay with Retry (reload or in-engine reset).
7. Playtest fair/unfair behavior and tune `balance.ts`. Record tuning changes.

**Acceptance criteria:**

- All unit tests pass (collision, score, police transitions, difficulty).
- Damage at 0 ends the run; Restart begins a fresh run in ≤ 1.5 s without page reload.
- Police: 1 active at start; second appears after 30 s or 1,500 m; third after 60 s or
  3,500 m on Medium/High; Low caps at 2. Takedown pays 500 × combo and a replacement is
  requested 8 s later when the stage allows.
- Police never appear in front of or beside the camera on spawn (debug check: 0 violations
  in 3 runs).
- A nitro-enabled player always outruns police (player 300 km/h vs police 255 km/h top).
- Simulation (player + traffic + police + collision + score) average ≤ 2.6 ms on the
  development machine (overlay measurement).
- Medium with 8 traffic + 3 police: 60 FPS average, 1% low ≥ 45 FPS on the development
  machine at 1920 × 1080.
- No run in 20 test runs produces an unavoidable crash (manual review by the developer).

**Not in this phase:** final art, audio, menus, save, mobile.

---

## Phase 6 — Visual Assets and Effects

**Goal.** Replace placeholders with final optimized assets, lighting, materials and particle
effects. Add audio files needed for the audio system.

**Deliverables:**

- Approved original/licensed models converted to optimized GLBs: player car, police
  interceptor, traffic sedan, van, box truck, highway segment kit, scenery props. Credits
  recorded in `public/assets/CREDITS.md`.
- `AssetLoader`, `AssetManifest`, placeholder fallback.
- Materials and lighting per `VISUAL_DESIGN.md`, sky dome, fog colors, shadow frustum.
- `ParticleSystem` with all effects in `VISUAL_DESIGN.md` §7 (within pool budgets).
- DOM speed-line overlay and handling of reduced flash and reduced motion.
- Audio files (music loops, if used) in `public/assets/audio/`; synthesized voices are
  Phase 7.

**Tasks:**

1. Produce or obtain each asset and run the gltf-transform pipeline. Check tri and texture
   budgets per asset.
2. Integrate through the manifest and loader, keeping placeholders as fallback.
3. Tune lighting, tone mapping exposure, fog and materials at Medium and High.
4. Implement pooled particles and effects.
5. Record asset sizes and counts in the phase report.

**Acceptance criteria:**

- Every asset is within its triangle and texture budget in `PERFORMANCE_PLAN.md` §7.
  Total assets ≤ 12 MB compressed transfer (measured from the build output).
- All placeholder meshes for cars and highway are replaced in the default configuration.
- Blocking a model request in DevTools shows the placeholder and the game still runs.
- Total visible triangles ≤ 220,000 (Medium) and ≤ 320,000 (High); draw calls ≤ 150 (Medium)
  and ≤ 200 (High).
- Development machine at 1920 × 1080: Medium 60 FPS average; High ≥ 50 FPS average, 1% low
  ≥ 40 FPS. Low: no shadows, blob shadows visible, ≥ 60 FPS.
- Shadow frustum follows the player with no visible popping in the first 60 m ahead.
- All effects respect the particle pools (no runtime particle creation; overlay shows
  counts at or below the profile limits).
- `public/assets/CREDITS.md` lists every non-original asset with its license.

**Not in this phase:** full UI screens, save system, audio synthesis, mobile layout.

---

## Phase 7 — Game Systems and Interface

**Goal.** The complete V1 experience: audio, scoring HUD, save data, all menus and overlays.

**Deliverables:**

- `AudioEngine` with buses and synthesized engine, nitro, siren, scrape, one-shots, UI
  clicks; music player with menu and gameplay tracks.
- `SaveManager` with schema v1, validation, corrupt fallback, reset, and tests.
- Full `GameBridge` snapshot publishing (15 Hz HUD, phase changes, run summary).
- React screens per `VISUAL_DESIGN.md`: Loading, Main Menu, Garage, Settings, How to Play,
  HUD (all widgets incl. SVG speedometer), Pause, Game Over, Rotate overlay, Context Lost.
- Countdown (3-2-1-GO) and resume countdown (1 s).
- Pause behavior: auto-pause on hidden tab, resume countdown.
- RunSummary rewards written to save; personal bests; "New Best!" badge.

**Tasks:**

1. Implement audio engine and voices; unlock on first gesture; wire events.
2. Implement save manager with tests; connect settings and run summary.
3. Build the screens and components with Tailwind tokens; add icons.
4. Wire all bridge commands and the touch input controller (touch controls appear only on
   touch devices).
5. Implement countdown, pause, game over and restart flows.
6. Manual UI pass at 1366 × 768, 1920 × 1080 and 1024 × 768.

**Acceptance criteria:**

- Full loop works from menu: Play → countdown → run → pause → resume → game over → Retry and
  Main Menu, with no console errors.
- HUD shows score, distance, combo with timer bar, nitro bar, damage bar with color states,
  pursuit stage, police count and speedometer, all updating correctly against gameplay
  values (spot checks: near miss +75 × combo, takedown +500 × combo, PP = floor(score/100)).
- Save: settings persist across reload; best score, best distance, total runs, PP persist
  after a run and reload; corrupt save falls back to defaults; Reset returns to defaults
  (unit tests cover validate, migrate, corrupt, reset).
- Audio: no sound before first gesture; engine pitch rises with speed; siren plays only with
  active police and fades with distance; volume sliders affect buses; pause ducks/suspends
  and resume restores; no audio node growth after 3 minutes (debug check).
- React does not re-render the tree every frame (React DevTools render highlight check:
  HUD widgets only, at about 15 Hz).
- Pause and Game Over overlays appear in under 100 ms.
- `npm run build`, `npm run lint`, `npm test` all exit 0.
- Performance gates from Phase 6 still pass at Medium.

**Not in this phase:** mobile layout tuning, real-device testing, hosting.

---

## Phase 8 — Mobile and Performance Optimization

**Goal.** Make the game good on phones and prove the performance targets on the development
machine and a real phone.

**Deliverables:**

- Touch controls (steering buttons, brake, nitro, pause) with Pointer Events and multi-touch.
- Landscape-first handling with rotate overlay; safe-area padding; `touch-action` fixes.
- Responsive HUD and menus at phone widths and heights.
- Auto profile defaults (Low on touch devices), settings screen profile selector including
  Auto, adaptive resolution + Auto quality ladder fully implemented.
- Performance measurement report in the phase notes and budget changes recorded in
  `PERFORMANCE_PLAN.md` §11.
- Final mobile-specific audio handling (suspend/resume, unlock).

**Tasks:**

1. Finish adaptive resolution and Auto ladder; test with forced frame load.
2. Build and tune touch controls; test on a real Android phone in Chrome.
3. Fix layout issues at 740 × 360, 360 × 640 (menu), 1024 × 768, 1366 × 768, 1920 × 1080.
4. Run the full test protocol in `PERFORMANCE_PLAN.md` §9 on desktop and phone.
5. Fix or record every metric over budget.
6. Update the README with real performance numbers.

**Acceptance criteria:**

- Real mid-range Android phone, Chrome, Low profile: average ≥ 30 FPS over a 3-minute run;
  Medium ≥ 40 FPS if the device allows. Recorded device model and numbers in the report.
- Development machine: Low ≥ 60 FPS and Medium 60 FPS at 1920 × 1080; High ≥ 50 FPS (or the
  Phase 6 measured value if higher).
- Adaptive resolution lowers the scale within 2 s of a frame-time spike and recovers only
  after ≥ 5 s (observed in the overlay with a forced load test).
- Multi-touch: steering left while holding nitro and brake works on the real phone; controls
  release correctly when a finger slides off (on-device test).
- No touch triggers page scroll, zoom or text selection; no context menu on long press.
- Portrait during a run shows the rotate overlay and pauses; landscape resumes with
  countdown.
- 5-minute memory check passes (heap flat, no audio node growth).
- Total asset transfer ≤ 12 MB; initial load to menu ≤ 5 s on desktop broadband (measured),
  ≤ 10 s on 4G phone (measured).
- All unit tests, lint and build pass.

---

## Phase 9 — Hosting and Portal Submission Preparation

**Goal.** Publish the game as a static site and prepare a clean package for browser game
portals.

**Deliverables:**

- Production build verified with `base: './'`, no source maps in the deploy artifact.
- GitHub Pages deployment (or chosen static host) with HTTPS and a working public URL.
- Portal package: a zip of `dist/` (with relative paths) plus a short description, controls
  list and credits, following the chosen portal's requirements.
- Release notes for V1.0.0 and a final README update with the live link and controls.
- Final verification checklist completed.

**Tasks:**

1. Set up the static hosting workflow (GitHub Actions or manual deploy of `dist/`).
2. Test the deployed build on desktop Chrome, Edge, Firefox and one phone browser.
3. Check that the deployed site has no console errors, no 404s and correct MIME types for
   GLB/WOFF2/audio files.
4. Prepare the portal package and description text.
5. Tag the V1.0.0 release (only with user approval).

**Acceptance criteria:**

- Public URL loads the game to the menu in ≤ 5 s on desktop broadband, with no console
  errors and no failed network requests.
- A complete run works on the deployed site on desktop and one real phone: menu → run →
  pause → game over → retry; save data persists after reload.
- Lighthouse (desktop, production URL): Performance ≥ 80 for the app shell, Best Practices
  ≥ 90, no accessibility errors that block gameplay (target: contrast and labels pass).
- The portal zip contains only `dist/` contents, loads from an arbitrary subfolder, and has
  a working `index.html`.
- `docs/`, `AGENTS.md` and `README.md` reflect the final state; the decision log has no open
  contradictions.
- The user has approved the deployment and any portal submission.

---

## Post-V1 Milestones (completed)

The V1 roadmap above is complete. These milestones were requested and approved after
V1.0.0 and are tracked here.

| Milestone | Result | Status | Details |
| --- | --- | --- | --- |
| Visual and gameplay overhaul | Time of Day (Day/Night/Dynamic), detailed coupe and interceptor, textured highway, police lead/block AI, barrier impacts, damage stages and smoke | Complete | [OVERHAUL_NOTES.md](OVERHAUL_NOTES.md) |
| Phase 1 | Licensed Pursuit GT player GLB, environment and lighting upgrade, chase camera | Complete | [PHASE1_VISUAL_FOUNDATION.md](PHASE1_VISUAL_FOUNDATION.md) |
| Phase 1.1 | Licensed police interceptor GLB, alpha-tested foliage, sharper mountains, larger facade atlas | Complete | [PHASE1_VISUAL_FOUNDATION.md](PHASE1_VISUAL_FOUNDATION.md) |
| Phase 2 | Arcade bicycle-model driving physics, handbrake drift, physics-driven visuals | Complete | [PHASE2_DRIVING_PHYSICS.md](PHASE2_DRIVING_PHYSICS.md) |
| Phase 2.1 | Solid vehicle collisions, profiling buckets, dusk light-count hitch removed | Complete | README, TECHNICAL_ARCHITECTURE.md §12.4 |
| Phase 2.2 | Visible localized body dents and scratches on player and police cars | Complete | README, TECHNICAL_ARCHITECTURE.md §12.5 |
| Phase 3 | Connected Sikar-inspired open world: road graph, regions A–J, landmarks, two flyovers, construction/broken roads, Indian traffic, graph police, streaming, tests and browser verification | Complete (awaiting approval) | [MAP_DESIGN.md](MAP_DESIGN.md) |

### Phase 3 acceptance summary

- **Deliverables:** `WorldManager` with chunk streaming and ground bounds; `roadGraph` with
  layer-aware nearest search and Dijkstra routes; `sikarMap` with 131 nodes, 181 edges,
  11 regions, 16 landmarks, 9 wind turbines and 16 destinations; two separate flyovers with
  connected ground roads; construction and broken roads; traffic and police on the graph;
  updated `GameEngine`, `VehicleBody`, `PlayerVehicle`, `CollisionSystem`, `TrafficSystem`,
  `PoliceSystem`, `TrafficFactory`, `balance`; docs and screenshots.
- **Acceptance checks:** `npm test` 20 files / 170 tests pass (20 `roadGraph.test.ts`, 9
  `worldSystems.test.ts`); `npm run lint` and `npm run build` pass; production browser
  checks A–N 14/14 pass on hardware WebGL with 0 console errors; Low/Medium/High all hold
  60 FPS at the spawn highway (Medium p99 17.3 ms, worst 18.0 ms; 99 draw calls, 536k
  triangles). Automated verification only; human playtest, touch and other browsers not run.

---

## Cross-Phase Risk Register

| Risk | Phase where it matters | Mitigation |
| --- | --- | --- |
| Tuning rabbit hole (handling, police aggression) | 3, 5 | Timebox tuning to the phase; keep constants in `balance.ts`; accept "good enough" to move on |
| Art production takes longer than planned | 6 | Placeholders are always shippable; budget per asset; do one car at a time |
| Asset pipeline (Blender/gltf-transform) learning curve | 6 | Start with a single simple GLB (traffic sedan) to prove the pipeline |
| Performance regression after adding art and UI | 6, 7, 8 | Debug overlay from Phase 2; gates in every phase; adaptive resolution |
| Mobile bugs only visible on a real device | 8 | Real Android phone required for Phase 8 acceptance; desktop emulation is only a layout check |
| Scope creep (extra modes, cars, upgrades) | All | V1 scope list in `GAME_DESIGN.md` §2.2; future features need explicit approval |
| Agent edits outside the current phase | All | `AGENTS.md` rules and phase reports |

---

## Estimated Phase Sequence for a Solo Beginner with AI Help

Estimates are rough planning aids, not commitments.

| Phase | Rough effort |
| --- | --- |
| 0 | Done |
| 1 | 0.5–1 day |
| 2 | 1–2 days |
| 3 | 2–3 days |
| 4 | 2–3 days |
| 5 | 3–5 days |
| 6 | 3–7 days (depends on asset source) |
| 7 | 3–5 days |
| 8 | 2–4 days |
| 9 | 0.5–1 day |
