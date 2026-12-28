# Highway Pursuit — Architecture Decision Records

Status: Phase 0 (Planning)
Last updated: 2026-12-28

This file records the important technical decisions for V1. Each record states the context,
the decision, the alternatives that were rejected, and the consequences. Later phases must
follow these records. To change a decision, add a new record that supersedes the old one;
do not silently rewrite history.

| ID | Decision | Status |
| --- | --- | --- |
| ADR-001 | Plain Three.js engine, separate from React; no react-three-fiber | Accepted |
| ADR-002 | Custom arcade vehicle model; no physics library | Accepted |
| ADR-003 | Fixed 60 Hz timestep loop with render interpolation | Accepted |
| ADR-004 | Player-anchored scrolling world for the endless highway | Accepted |
| ADR-005 | Pooled highway segments (6 × 100 m) with index-based recycling | Accepted |
| ADR-006 | 2D XZ collision with Z broadphase and SAT; manual arcade resolution | Accepted |
| ADR-007 | Web Audio API directly, with a small synth engine; no audio library | Accepted |
| ADR-008 | `localStorage` versioned JSON save; no backend | Accepted |
| ADR-009 | No post-processing in V1; DOM overlays for speed lines and vignette | Accepted |
| ADR-010 | Graphics profiles (Low/Medium/High) + adaptive resolution scaling | Accepted |
| ADR-011 | No extra state library; typed bridge + `useSyncExternalStore` | Accepted |
| ADR-012 | GLB assets optimized with gltf-transform; WebP textures; placeholders first | Accepted |
| ADR-013 | Static single-page build with relative base path | Accepted |
| ADR-014 | Landscape-first mobile; digital steering buttons + auto-accelerate | Accepted |
| ADR-015 | Tailwind CSS with CSS-variable palette tokens; self-hosted OFL fonts | Accepted |
| ADR-016 | Dev tooling: Vitest for pure logic, ESLint + Prettier | Accepted |

---

## ADR-001 — Plain Three.js engine, separate from React

**Context.** The game needs React for menus and HUD, and a 3D renderer. React Three Fiber
(R3F) lets React components describe the 3D scene. That is convenient for small scenes, but
it couples rendering to React's render cycle and adds a dependency and a second way of
thinking about the game loop.

**Decision.** Use plain Three.js (WebGL 2) inside a TypeScript engine that owns its own game
loop and canvas. React only renders DOM UI. React and the engine communicate through one
typed bridge (`GameBridge`). React never imports `three`.

**Alternatives rejected.** React Three Fiber (couples 3D to React, harder to keep the fixed
step loop and pooling clean, extra dependency); Babylon.js (larger, more features than
needed); PlayCanvas (editor-centric).

**Consequences.** The engine can be read and tested without React. HUD and simulation are
independent, which protects frame rate. The bridge must be designed well, because it is the
only link between the two layers, and snapshot publishing must be throttled.

---

## ADR-002 — Custom arcade vehicle model; no physics library

**Context.** Highway Pursuit needs fast, predictable, fun car movement across three lanes.
Realistic rigid-body physics would need tire models, suspension and tuning. The hardware
target is integrated Radeon graphics and mobile, and the developer is a solo beginner.

**Decision.** One shared `VehicleBody` module with forward speed, lateral velocity and
steering smoothing. Player, police and traffic use it. Collisions are resolved with explicit
arcade rules (speed loss, push, damage), not a solver. No physics library is installed.

**Alternatives rejected.** Rapier / cannon-es / Ammo.js (download size, CPU cost, tuning
time, unpredictable arcade feel); full custom rigid-body physics (too complex for V1).

**Consequences.** Tiny CPU cost and simple unit tests. Gameplay feel depends fully on
tuning, so all constants live in `balance.ts` and are playtested in Phase 3 and Phase 5.
Adding a physics library later requires a new ADR that proves a gameplay need.

---

## ADR-003 — Fixed 60 Hz timestep loop with render interpolation

**Context.** Devices run at 30, 60, 90, 120 or 144 Hz. Simulation that scales with delta time
behaves differently at different frame rates (for example, collision penetration changes).

**Decision.** Use `requestAnimationFrame` and an accumulator. Advance the simulation in
fixed 1/60 s steps, at most 5 steps per frame, and drop extra time. Render with an
interpolation factor `alpha` between the previous and current simulation state. Clamp frame
delta to 0.1 s. Stop the loop when the tab is hidden.

**Alternatives rejected.** Variable-dt simulation (inconsistent behavior, tunneling risk);
setInterval/timer (no sync with display); decoupled Web Worker simulation (extra complexity,
not needed at this scale).

**Consequences.** Identical gameplay at every refresh rate. Interpolation adds a little
bookkeeping (previous and current positions for pooled vehicles). Hitches after tab switches
are dropped instead of replayed.

---

## ADR-004 — Player-anchored scrolling world

**Context.** In an endless game the player's position along the road grows without limit.
Large world coordinates lose float32 precision on the GPU, causing jitter. Keeping the
player near the world origin requires either rebasing the world or scrolling it.

**Decision.** Keep track position `s` as a double-precision number per vehicle. The player's
`s` is the anchor. In render space, the player car stays at `z = 0` and everything else is
placed at `z = -(s_object − s_player)`. Forward is −Z. Distance is `s_player` minus its value
at run start.

**Alternatives rejected.** Moving the player through an infinite world (precision issues,
larger coordinate ranges); periodic world rebasing (similar effect, more moving parts).

**Consequences.** No precision problems, no giant coordinates, simple highway recycling, and
simple collision broadphase (track intervals). The player's render-space motion is only
lateral, so the feeling of speed must come from FOV, particles, camera and roadside props.

---

## ADR-005 — Pooled highway segments with index-based recycling

**Context.** The highway is endless and the browser must not create or destroy meshes during
a run. The scene must always cover enough distance ahead at nitro speed.

**Decision.** Six segments of 100 m, indexed by integer `k` covering `[k·100, (k+1)·100)`.
Every segment is re-placed from its index and the current anchor each step. A segment
recycles when its start is more than 110 m behind the player (100 m `RECYCLE_BEHIND` plus a
10 m late margin), and is placed at `maxIndex + 1`. The margin keeps the chase camera over
road; the pool then always covers 490–590 m ahead. Scenery variants change by index and
seed, using shared geometry and materials. Fog end (320–480 m by profile) is shorter than
the covered distance.

**Alternatives rejected.** Procedural road ribbon generated per frame (complex, allocation);
single long static road (not endless); more segments (wasted draw calls).

**Consequences.** Constant memory and draw calls. Seamless geometry and lane-dash phase at
segment boundaries are a design requirement. Changing segment length or pool size requires
checking fog distance and spawn distance (320–420 m ahead must be inside the pool).

---

## ADR-006 — 2D XZ collision (Z broadphase + SAT), manual arcade resolution

**Context.** All vehicles drive on one flat plane. There are at most 16 active vehicles.

**Decision.** Collision tests happen in the XZ plane. Broadphase compares track intervals
expanded by a margin. Narrowphase is a 2D oriented-box SAT (X/Z and rotated axes when yaw
is non-zero; yaw is zero for gameplay in V1). Resolution follows the written rules in
`TECHNICAL_ARCHITECTURE.md` Section 12: separate, compute closing speed, apply arcade speed
and push rules, apply damage with a 0.6 s mercy timer, emit one event per contact.

**Alternatives rejected.** Three.js `Box3` AABB only (fine for V1 boxes but cannot handle
yaw later); `Raycaster` (point casts, not volumes); physics engine (ADR-002).

**Consequences.** Very cheap and unit-testable. Collision boxes are data (width and length
per vehicle type) and must match the visual models. Rotated OBB support is available if a
future feature adds drifting with yaw.

---

## ADR-007 — Web Audio API directly; no audio library

**Context.** The game needs an engine loop tied to speed, a two-tone siren, nitro noise, and
short impacts. Howler.js and similar libraries mainly wrap playback of files and add size.

**Decision.** Use the Web Audio API directly. Lazily create the `AudioContext` after the
first user gesture. Use three buses (sfx, music, master). Continuous sounds (engine, nitro,
siren, tire scrape) are persistent synthesized voices updated with `AudioParam` calls.
One-shots are pooled. Music loops through an `AudioBufferSourceNode`. Synthesized sounds are
the V1 default; original or royalty-free files can be added through the same buses.

**Alternatives rejected.** Howler.js (adds a dependency for little benefit, weak synth
support); ZzFX or similar micro engines (extra dependency, less control); only pre-recorded
audio (needs many files and larger downloads).

**Consequences.** Zero download for synthesized sounds, full control, small code. Audio
quality depends on synthesis tuning (Phase 7). Autoplay rules and iOS suspend behavior must
be handled carefully.

---

## ADR-008 — `localStorage` versioned JSON save; no backend

**Context.** V1 has no accounts and no server. The game only needs settings, personal bests,
Pursuit Points and unlock flags.

**Decision.** Store one JSON object under `highway-pursuit:save` with a `version` field.
Validate on load. Fall back to defaults when invalid, keeping a `.corrupt` copy. Migrate by
version in a `migrate()` function. Wrap all access in try/catch with an in-memory fallback.
Save at settings change and at run end only.

**Alternatives rejected.** IndexedDB (asynchronous, more code, not needed for a few KB);
cookies (sent to server, size limits); backend or cloud saves (out of scope).

**Consequences.** Simple and synchronous. Data is per browser and per device, and can be
cleared by the user. The schema is forward-compatible through `version` and migrations.

---

## ADR-009 — No post-processing in V1; DOM overlays for speed effects

**Context.** Bloom, motion blur, SSAO and depth of field are common in racing games, but
each is a full-screen pass that costs GPU time on integrated Radeon graphics and mobile.

**Decision.** Do not use `EffectComposer` or any post-processing pass in V1. Create the speed
feeling with FOV changes, camera shake, pooled particles, emissive lights, and CSS/DOM
overlays for speed lines and a soft vignette. Tone mapping and sRGB output are handled by
the renderer itself, which is part of the normal render pass.

**Alternatives rejected.** Bloom for lights (costly full-screen blur passes); FXAA/SMAA
(another pass; resolution scale does the job); motion blur (extra buffers and cost).

**Consequences.** Lowest GPU cost and a simpler pipeline. Some "cinematic" polish is
limited; revisiting post-processing requires measurement and a new ADR.

---

## ADR-010 — Graphics profiles + adaptive resolution

**Context.** The same game must run on a Ryzen 7 7730U with integrated Radeon graphics, on
weaker laptops, and on phones. One fixed setting cannot fit all.

**Decision.** Three profiles (Low, Medium, High) defined in `graphicsProfiles.ts`, which
control pixel ratio cap, resolution scale range, shadows, fog, traffic/police caps, particles,
scenery density, texture size and anisotropy. Default profile: Low on touch-primary devices,
Medium on desktop. Adaptive resolution scales the render resolution between the profile
minimum and 1.0 based on smoothed frame time. An "Auto" setting can step down a quality
ladder when resolution scaling is already at minimum.

**Alternatives rejected.** One fixed setting with a static quality toggle (cannot protect
frame rate on unknown devices); a single resolution scale for all devices (loses quality on
fast machines); WebGPU renderer (less mature, different API, not requested).

**Consequences.** More settings to test. `Auto` is the default so users on unknown devices
get safe behavior. Low profile caps active police at 2 and traffic at 6, a small gameplay
difference that keeps the game fair.

---

## ADR-011 — No extra state library; typed bridge + `useSyncExternalStore`

**Context.** The UI needs the current phase, HUD values, save data and run summary. Redux,
Zustand or similar libraries add a dependency for a small need, and the engine must not
depend on React state.

**Decision.** The engine owns one immutable `GameSnapshot` object and publishes a new one
only when data changes. React reads it with `useSyncExternalStore` and selector hooks.
Commands go through typed methods on the bridge. No global mutable store in React.

**Alternatives rejected.** Zustand (nice but unnecessary); Redux Toolkit (too heavy);
Context with `useState` fed by engine callbacks (easy to cause per-frame re-renders).

**Consequences.** Zero dependencies, predictable rendering. HUD publishing stays at 15 Hz and
per-frame React work stays at zero.

---

## ADR-012 — GLB assets optimized with gltf-transform; WebP textures; placeholders first

**Context.** The game needs car models, highway kit and scenery. GLB is the native Three.js
format. Large textures and unoptimized exports hurt download size and GPU memory.

**Decision.** Author or obtain models, export GLB (+Y up, −Z forward, meters), optimize with
`gltf-transform` (`optimize`, `webp`, `dedup`, `prune`, `resize`) as a local CLI step, and
commit the optimized GLB to `public/assets/models/`. Texture budgets: cars 1024² max,
road atlas 1024², props 512². Phases 2–5 use primitive placeholder meshes with the final
collision sizes. Phase 6 replaces them through the `AssetLoader`, which falls back to the
placeholder if a model fails to load.

**Alternatives rejected.** FBX/OBJ (larger, less featureful); runtime decompression of
compressed mesh formats (extra decoder dependency); KTX2/Basis textures in V1 (needs a
transcoder setup; revisit if texture memory becomes a problem).

**Consequences.** Small downloads and simple loading. Art production becomes a Phase 6
activity with hard size and triangle limits. Model orientation and scale must be checked on
import.

---

## ADR-013 — Static single-page build with relative base path

**Context.** The game has no server. It will be hosted on a static host and may be packaged
for browser game portals.

**Decision.** Vite production build to `dist/` with `base: './'`. All asset URLs are relative
to the base URL. Deploy `dist/` to a static host (GitHub Pages planned for Phase 9); the same
folder can be zipped for portal upload. No SSR, no server functions, no environment secrets,
no analytics in V1.

**Alternatives rejected.** Node/Express server (pointless for a static SPA); SSR framework
(unneeded); service worker/PWA (out of scope, adds caching bugs).

**Consequences.** Simple deployment and rollback. Portals with their own SDK requirements
will be handled in Phase 9 as separate, guarded integration (not part of V1).

---

## ADR-014 — Landscape-first mobile; digital steering buttons + auto-accelerate

**Context.** Mobile browsers have no keyboard. The player needs steering, braking and nitro
using two thumbs while watching the road. Throttle is a third control that would crowd the
screen.

**Decision.** Mobile is played in landscape. Steering uses two large left-thumb buttons
(digital, smoothed in the vehicle model). Brake and nitro are right-thumb buttons. Throttle
is automatic on touch devices. In portrait during a run, pause and show a rotate overlay.
Pointer Events are tracked per `pointerId`.

**Alternatives rejected.** Tilt controls (permission prompts, unreliable, accessibility
issues); virtual analog stick (less precise for lane changes); swipe-only steering (hard to
hold a lane); manual throttle button (crowded layout, worse new-player experience).

**Consequences.** Simple, reliable controls. The save schema keeps an `autoAccelerate` flag
for a future manual option. Steering feel must be playtested on a real phone in Phase 8.

---

## ADR-015 — Tailwind CSS with CSS-variable palette tokens; self-hosted OFL fonts

**Context.** The UI must match the dark automotive visual design and stay responsive. Loading
fonts from a CDN adds a third-party dependency and can hurt privacy and load time.

**Decision.** Use Tailwind CSS utilities. Define palette colors and font families as CSS
variables in one theme stylesheet (`src/app/theme.css`) and map them into Tailwind's theme,
so `VISUAL_DESIGN.md` colors exist in exactly one place. Self-host Chakra Petch and Inter as
WOFF2 subsets (SIL OFL) in `public/fonts/`, preload only Chakra Petch 700.

**Alternatives rejected.** CSS modules or plain CSS only (more hand-written style code, easy
to drift from the palette); component libraries such as MUI (extra dependency, hard to match
the game look); Fontsource/CDN fonts (extra dependency or network dependency).

**Consequences.** Consistent styling with small custom CSS. The exact Tailwind major version
and theme syntax are fixed in Phase 1 and recorded in `package.json`.

---

## ADR-016 — Dev tooling: Vitest for pure logic, ESLint + Prettier

**Context.** Gameplay math (vehicle step, collisions, scoring, save validation, police state
transitions) benefits from fast automated checks. The developer is a beginner and needs
clear lint feedback. Heavy tooling slows a 16 GB laptop.

**Decision.** Add Vitest as a dev dependency and test only pure logic modules that run in
Node (no DOM, no WebGL). Add ESLint (with TypeScript rules) and Prettier for consistent
code. No end-to-end browser tests, no bundle analyzers or visual regression tooling in V1.
TypeScript runs in `strict` mode.

**Alternatives rejected.** Jest (slower setup with Vite/TS ESM); Playwright/Cypress (heavy,
not needed for V1's manual playtest approach); no tests at all (risky for collision and
scoring rules).

**Consequences.** Few extra dev packages, fast test runs, safe refactors of gameplay math.
Rendering and feel are still verified by the manual checklist and measurements in each
phase report.
