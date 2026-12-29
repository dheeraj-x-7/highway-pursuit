# Highway Pursuit — Performance Plan

Status: Phase 0 (Planning) — Initial budgets, to be measured and adjusted
Last updated: 2026-12-28

This document sets the performance targets for Highway Pursuit and explains how the game
stays inside them on the development machine and on mobile browsers. All numbers here are
**initial budgets**. Every phase that adds rendering or simulation work must measure against
them and adjust them with recorded evidence.

---

## 1. Target Hardware

| Platform | Target device | Notes |
| --- | --- | --- |
| Development machine (reference desktop) | Windows 11, AMD Ryzen 7 7730U, 16 GB RAM, integrated AMD Radeon Graphics, no dedicated GPU | The main performance test machine |
| Desktop minimum | Modern laptop with integrated graphics (Intel Iris Xe class or better) | Must reach 45 FPS on Low |
| Mobile target | 2021 or newer mid-range phone (for example Snapdragon 778G / Apple A14 class or similar) | Must reach 30 FPS on Low, 60 FPS on Medium/High where the device allows |

Browsers to test: current Chrome and Edge on Windows (Chromium engine, primary), Firefox,
and Safari on iOS if a device is available. The primary development browser is Chrome on
Windows.

---

## 2. Performance Targets (Initial Budgets)

### 2.1 Frame rate

| Platform | Target | Minimum acceptable | Frame budget at target |
| --- | --- | --- | --- |
| Desktop | 60 FPS | 45 FPS | 16.7 ms (60 FPS), 22.2 ms at the 45 FPS floor |
| Mobile | 60 FPS | 30 FPS | 16.7 ms (60 FPS), 33.3 ms at the 30 FPS floor |

- Desktop target range from the design brief: **45–60 FPS**.
- Mobile target range: **30–60 FPS**.
- Frame drops below the minimum for more than 2 seconds trigger automatic quality reduction
  (Section 4).

### 2.2 Per-frame CPU budget (simulation, JavaScript main thread)

| Work | Desktop budget | Mobile budget |
| --- | --- | --- |
| Input handling | 0.3 ms | 0.4 ms |
| Player physics | 0.3 ms | 0.4 ms |
| Police AI (up to 3 cars) | 0.4 ms | 0.6 ms |
| Traffic update (up to 10 cars) | 0.3 ms | 0.5 ms |
| Collision checks | 0.4 ms | 0.6 ms |
| Scoring, audio updates | 0.3 ms | 0.4 ms |
| HUD publish (throttled to 15 Hz) | 0.1 ms | 0.1 ms |
| Camera and scene updates | 0.5 ms | 0.6 ms |
| **Total simulation + scene update** | **≤ 2.6 ms** | **≤ 3.6 ms** |
| `renderer.render()` (GPU submission, main thread) | ≤ 6 ms | ≤ 12 ms |

React must not re-render the tree every frame. The HUD subscribes to a snapshot that updates
at 15 Hz, and only the components that show changed values re-render.

### 2.3 Scene budgets

| Metric | Low | Medium | High |
| --- | --- | --- | --- |
| Visible triangles (whole frame) | ≤ 120,000 | ≤ 220,000 | ≤ 320,000 |
| Draw calls per frame | ≤ 90 | ≤ 150 | ≤ 200 |
| Materials in use | ≤ 20 | ≤ 32 | ≤ 40 |
| Active traffic vehicles (max) | 6 | 8 | 10 |
| Active police vehicles (max) | 2 | 3 | 3 |
| Particle pool total | 60 | 150 | 300 |
| Real-time shadow maps | 0 | 1 (1024²) | 1 (2048²) |
| Real-time lights | 1 directional + hemisphere | 1 directional (shadows) + hemisphere | 1 directional (shadows) + hemisphere |
| Anisotropic filtering | 1× | 4× | 8× |

No point lights, no spot lights, no environment cube-map reflections, no post-processing in
V1.

### 2.4 Memory and loading

| Metric | Budget |
| --- | --- |
| Total downloaded game assets (compressed transfer) | ≤ 12 MB |
| Total GPU texture memory | ≤ 64 MB |
| Total JavaScript heap after a 5-minute run | ≤ 200 MB, and must not grow over time |
| Initial load to interactive menu (broadband, desktop) | ≤ 5 s |
| Initial load to interactive menu (4G mobile) | ≤ 10 s |
| Run restart time (from Game Over to Playing) | ≤ 1.5 s (no reload, no asset reload) |
| Crash rate from WebGL context loss | 0 unhandled; context loss must be caught and shown as a message |

---

## 3. Graphics Profiles

Three fixed profiles: **Low**, **Medium**, **High**. Plus an **Auto** setting that picks a
profile by device and uses the adaptive system to step down on the quality ladder when the
frame rate is below target.

| Setting | Low | Medium (desktop default) | High |
| --- | --- | --- | --- |
| Intended devices | Phones, weak integrated graphics | Most laptops and desktops | Strong integrated (dev machine) and discrete GPUs |
| Renderer | WebGL 2 | WebGL 2 | WebGL 2 |
| Antialiasing (MSAA) | Off | Off | Off |
| Max device pixel ratio (`maxDpr`) | 1.0 | 1.5 | 2.0 |
| Resolution scale range | 0.50–1.00 | 0.60–1.00 | 0.70–1.00 |
| Shadow map | Off, blob shadows under cars | 1 directional, 1024², 60 m frustum following the player | 1 directional, 2048², 80 m frustum following the player |
| Shadow update | — | Every frame | Every frame |
| Fog (start / end) | 150 m / 320 m | 200 m / 450 m | 220 m / 480 m |
| Active traffic max | 6 | 8 | 10 |
| Active police max | 2 | 3 | 3 |
| Particles | 60 | 150 | 300 |
| Roadside scenery density | ~50% of props, far trees removed | Normal | Normal + extra far trees |
| Texture max size for road/props | 512 | 1024 | 1024 |
| Anisotropy | 1× | 4× | 8× |
| Sky | Gradient dome, lower segment count | Gradient dome | Gradient dome + sun glow billboard |
| Speed-line overlay (DOM) | Simple | Full | Full |

Rules:

- Default profile: **Low** on touch-primary devices, **Medium** on desktop, unless the user
  chooses otherwise in Settings.
- The user can force Low, Medium or High. "Auto" starts at the device default and may step
  down the quality ladder when frame time is over budget.
- Antialiasing (MSAA) is off in all profiles. Edge quality comes from resolution scale.
  Turning MSAA on is not allowed without a new measurement showing it fits the budget.
- Changing profiles at runtime is allowed only for the resolution scale and adaptive
  toggles. Changes that need a new WebGL context (none planned in V1) require a short
  "Applying settings" overlay.
- Profile choice is saved in local storage.

---

## 4. Adaptive Rendering Resolution

The game adjusts render resolution continuously to protect the frame rate. Geometry, gameplay
and the physics step do not change with resolution.

### 4.1 Algorithm

```
renderScale = 1.0 (or the profile minimum if the device already struggles)

Every frame:
  frameTime = smoothed average of the last 60 frame times (or the last 1 second)

Every 1 second:
  if frameTime > upperLimit (for example 19 ms on desktop, 36 ms on mobile):
      renderScale = max(profileMinScale, renderScale - 0.10)
  else if frameTime < lowerLimit (for example 14 ms on desktop, 20 ms on mobile)
          and renderScale < 1.0:
      renderScale = min(1.0, renderScale + 0.05)   // recover slowly
      (only after at least 5 seconds without a downgrade)

Apply:
  effectivePixelRatio = min(devicePixelRatio, profile.maxDpr) * renderScale
  renderer.setPixelRatio(effectivePixelRatio)
  (three.js then resizes the drawing buffer; the CSS canvas size stays full screen)
```

Details:

- Downgrade is fast (one step per second); upgrade is slow and cautious (one step per 5 s)
  to avoid oscillation.
- After two downgrades within 10 seconds at the same resolution (a sudden heavy moment, for
  example a burst of particles), the system stops upgrading for 20 seconds.
- Transient hitches (tab switch, garbage collection, asset decode) are ignored by using a
  smoothed average and by skipping frames after `visibilitychange`.
- The pause screen and loading screen do not drive the adaptive logic.
- Resolution scale never goes below the profile minimum. If the frame rate is still below
  the floor at the minimum scale, Auto steps down the quality ladder (Section 4.2).

### 4.2 Auto quality ladder

When "Auto" is selected and resolution scaling is already at the minimum:

1. Lower scenery density to the Low value.
2. Lower shadow map from 2048² to 1024² (High → Medium shadow), then turn shadows off
   (Medium → Low shadow).
3. Lower particle count to the next profile down.
4. Lower fog end distance to hide more of the scene.
5. Lower `maxDpr` to 1.0.
6. If still below the floor, show a small non-blocking notice suggesting the Low profile.

Steps are never reversed during the same session unless the user changes the profile
manually.

---

## 5. Rendering Strategy (Integrated Radeon Graphics)

The full rendering architecture is in `TECHNICAL_ARCHITECTURE.md` (Section 4). Performance
rules:

### 5.1 Do

- One WebGL 2 renderer, one scene, one camera. Render once per animation frame.
- Merge static geometry per highway segment (road + barrier + props that share a material)
  into few draw calls.
- Reuse geometry, materials and textures across all instances. Create them at load, never
  per frame.
- Use `InstancedMesh` for repeated props (reflector posts, trees, lamps) where practical.
- Use a single directional shadow light with a tight orthographic frustum that follows the
  player, and `shadow.autoUpdate = true` only on Medium/High.
- Keep the number of shadow casters small: cars cast shadows; small props and particles do
  not.
- Use `MeshLambertMaterial` or `MeshStandardMaterial` with low-cost settings. For the road and
  barriers, prefer `MeshLambertMaterial` + a small baked gradient or emissive trick, or
  `MeshStandardMaterial` with roughness maps only if measured to be cheap. Decide per material
  in Phase 6 with a measurement.
- Use fog to hide the highway pop-in at the recycle boundary.
- Set `powerPreference: 'high-performance'` on the WebGL context and `antialias: false`.
- Clamp `renderer.setPixelRatio` as described in Section 4.
- Use `renderer.info` in the debug overlay to watch draw calls and triangles.
- Dispose of resources that are truly unused (only on profile changes that need it; in V1
  almost nothing is disposed mid-run).

### 5.2 Do not

- No ray tracing (not available in WebGL 2 in a practical way).
- No real-time planar reflections, no cube-map environment reflections on cars.
- No post-processing pipeline (`EffectComposer`, bloom, SSAO, motion blur, depth of field).
- No large texture files (no 2K/4K textures for a mobile browser game).
- No per-frame object allocation (no `new Vector3()` in update loops; use scratch vectors).
- No physics engine or rigid-body solver.
- No large open world. The visible world is about 500 m of highway plus far background.
- No more than one shadow-casting light.
- No `console.log` in hot paths or in the production build.
- No React state updates per frame.

### 5.3 Shadow strategy

- Only Medium and High use real-time shadows.
- The shadow camera is an orthographic box of about 60 m (Medium) or 80 m (High) centered
  15 m ahead of the player car, updated each frame following the player anchor.
- Map size: 1024² Medium, 2048² High. `PCFSoftShadowMap` only on High; `PCFShadowMap` on
  Medium.
- Cars cast shadows. Road, barriers and props receive shadows. Props do not cast shadows.
- Low uses a soft blob shadow quad under each car.

### 5.4 Particles

- All particles use pooled buffers (fixed count per profile).
- Sparks use `THREE.Points` with an additive material and vertex colors.
- Smoke and whoosh effects use a single `InstancedMesh` of camera-facing quads.
- No particle allocates memory after the pool is built.

---

## 6. Simulation Efficiency

- Fixed timestep of 1/60 s with an accumulator. Maximum 5 simulation steps per rendered frame
  (if the tab was hidden or stalled, drop extra time instead of catching up).
- All vehicle state is plain numbers and flat pooled arrays. Two vehicle types reuse the
  same arcade step function (`VehicleBody`).
- Collision uses a Z-interval broadphase and a 2D oriented-box test in the XZ plane. With at
  most 13 active vehicles, this is tiny work. No spatial tree is needed.
- Highway segments and vehicles are pooled. A run creates no new meshes after start.
- Score, combo, damage and nitro are updated with simple arithmetic in the fixed step.
- RNG is a small seeded generator (for example mulberry32) so runs are easy to reproduce
  during testing.

---

## 7. Asset Budgets and Pipeline

| Asset | Triangle budget | Texture budget | Notes |
| --- | --- | --- | --- |
| Player car | ≤ 40,000 | 1 × 1024² atlas | Wheels included |
| Police interceptor | ≤ 35,000 | 1 × 1024² atlas | Light bar uses emissive |
| Traffic sedan | ≤ 22,000 | 1 × 512² or shared | Color tinted per instance |
| Traffic van | ≤ 22,000 | 1 × 512² or shared | Color tinted per instance |
| Traffic box truck | ≤ 28,000 | 1 × 512² or shared | — |
| Highway segment (100 m) | ≤ 12,000 | 1 × 1024² shared road atlas | Reused 6 times |
| Scenery props (full set) | ≤ 15,000 total | 1 × 512² atlas | Instanced where possible |
| Sky dome | ≤ 1,000 | 0 (shader gradient) | — |
| Total active scene (Medium) | ≤ 220,000 visible | ≤ 64 MB GPU | See Section 2.3 |

Pipeline:

1. Model in Blender (or obtain licensed models), low-poly, clean UVs, meter scale.
2. Export GLB (glTF 2.0, +Y up, −Z forward, no cameras or lights inside).
3. Optimize with `gltf-transform` (CLI, run on the developer machine, not shipped):
   - `optimize` for mesh and material cleanup,
   - `webp` for textures (quality 80–85) or KTX2 only if a later measurement needs it,
   - `prune`, `dedup`, `resize` to the texture budget above.
4. Check file size and triangle count before committing.
5. Compress on the server: hosting must use gzip or Brotli (static hosts do this by default).

Audio budgets:

- Total audio download ≤ 3 MB (compressed).
- Short effects decoded once at load; music as a compressed file (OGG/MP3/WebM) streamed or
  decoded once, about 1–1.5 MB per loop.
- Synthesized effects (engine, siren, nitro, scrape) cost no download.

---

## 8. Mobile-Specific Plan

- Landscape-first layout. Touch controls are DOM elements, not WebGL.
- Detect touch-primary devices with `matchMedia('(pointer: coarse)')` and set the default
  profile to Low.
- `touch-action: none` on the game surface so touches do not scroll or zoom the page.
- `user-select: none` and `-webkit-tap-highlight-color: transparent` on game UI.
- Limit audio nodes on mobile: a small fixed set of persistent nodes (engine, siren, nitro)
  plus short one-shot nodes.
- Handle audio context suspend/resume on `visibilitychange` and on iOS interruption.
- Keep memory low: one decoded music loop at a time; stop and release the menu track's
  source before gameplay music.
- Test on a real mid-range Android phone in Chrome. Desktop Chrome mobile emulation is not
  a performance measurement.
- Watch for thermal throttling on long runs: the adaptive scale handles it by reducing
  resolution.

---

## 9. Measurement Method

### 9.1 Built-in performance overlay (development only)

A lightweight overlay, enabled by a URL flag (`?debug=perf`) or a keyboard shortcut in
development builds, shows:

- FPS (1-second average) and frame time (ms), plus a small frame-time graph.
- Render resolution scale and effective pixel ratio.
- Draw calls, triangles and geometries from `renderer.info`.
- Active traffic, active police, active particles.
- Simulation step time (ms) measured around the fixed update.
- Current quality ladder step and profile.
- JavaScript heap size when the browser exposes `performance.memory`.

The overlay is stripped or disabled in production builds unless `?debug=perf` is present.
It must not allocate per frame (reuse DOM nodes and update text at 4 Hz).

### 9.2 External tools

- Chrome DevTools Performance panel for CPU profiling (one-off, not continuous).
- Chrome DevTools Memory panel to check for leaks over a 5-minute run (heap should be flat
  after warm-up).
- `renderer.info.render` snapshots at fixed points.
- Spector.js (browser extension) for one-off frame capture if draw calls look wrong. Not a
  project dependency.

### 9.3 Test protocol

Run this protocol at the end of every phase that touches rendering, simulation or UI, and
record the result in the phase report:

1. Desktop: development machine (Ryzen 7 7730U, Radeon integrated), Chrome, 1920 × 1080
   window, Medium profile, then High profile. Play one run of at least 3 minutes (or until
   game over). Record average FPS, 1% low FPS (rough), frame time, draw calls, triangles.
2. Desktop: Low profile, same run length.
3. Mobile: real Android phone (mid-range), Chrome, Low profile, then Medium if the device
   allows. Record average FPS and whether the device becomes warm.
4. Memory: reload, play 5 minutes, note heap before and after; must be flat.
5. If any metric is over budget, fix it in the same phase, or record an approved budget
   change in this file with the reason.

Initial targets are expected to change after the first real measurements. Each change is
dated in Section 11.

---

## 10. Performance Gates by Phase

| Phase | Gate (must pass before the phase is accepted) |
| --- | --- |
| Phase 1 | Production build succeeds; empty app loads in under 2 s on the dev machine; bundle JS (gzip) under 300 KB before Three.js |
| Phase 2 | Render loop runs at 60 FPS on the dev machine at 1920 × 1080 with the placeholder highway (no traffic, no shadows); draw calls ≤ 30; overlay works |
| Phase 3 | Player car + camera at 60 FPS (Medium), simulation step ≤ 1 ms; no per-frame allocations in the update loop (heap flat over a 2-minute run) |
| Phase 4 | 6 segments + 8 traffic + 10 traffic pool at 60 FPS Medium, 45 FPS Low on the dev machine; draw calls ≤ 100 Medium; triangles ≤ 150,000 |
| Phase 5 | 3 police + 8 traffic at 60 FPS Medium; simulation (physics + AI + collision) ≤ 2.6 ms average on the dev machine |
| Phase 6 | Final assets within the triangle and texture budgets; Medium 60 FPS and High ≥ 50 FPS on the dev machine; scene triangles ≤ 220,000 Medium / ≤ 320,000 High |
| Phase 7 | HUD updates at 15 Hz; React does not re-render per frame (React DevTools highlight check, one screenshot-based confirmation); pause and game over take under 100 ms to appear |
| Phase 8 | Low profile: 30 FPS minimum on mid-range Android; desktop Low ≥ 60 FPS at 1080p; adaptive resolution reacts within 2 s of a frame-time spike; full 5-minute memory check passes; total assets ≤ 12 MB |
| Phase 9 | Production build: initial load ≤ 5 s desktop broadband; Lighthouse performance score ≥ 80 on desktop for the shell; no console errors; no source maps in public build |

---

## 11. Budget Change Log

| Date | Change | Reason | Measured by |
| --- | --- | --- | --- |
| 2026-12-28 | Initial budgets set | Phase 0 planning | — |
| 2026-12-29 | Adaptive resolution: desktop recovery threshold 14 → 18.5 ms; EMA frame-time smoothing (0.5 s) instead of a 60-frame ring; 0.75 s run-start warm-up; 1 s minimum between drops | At 60 Hz a steady frame is 16.67 ms, so the old 14 ms lower limit could never recover; the 60-frame ring held slow history for seconds at low FPS; startup hitches caused a permanent drop to 0.90 | Phase 8 forced-load test and `AdaptiveResolution.test.ts` |
| 2026-12-29 | No budget change needed. Desktop 1920 × 1080 measured: Low 59.4 FPS avg, Medium 60.0, High 60.0; draw calls ≤ 95; triangles ≤ 18.6k; assets 1.14 MB; 5-minute heap sawtooth 19–46 MB with geometries flat at 45; audio continuous voices 11, one-shots ≤ 2 | Results are inside existing budgets | `docs/PERFORMANCE_REPORT.md` |

Only measured results may change a budget. Add a new row for each change.

---

## 12. Performance Risks and Responses

| Risk | Likelihood | Impact | Response |
| --- | --- | --- | --- |
| Integrated Radeon drops below 60 FPS with shadows + dense traffic | Medium | Medium | Adaptive resolution, Low-profile fallbacks, shadow frustum limited to 60 m, traffic split or merged meshes |
| Mobile browser thermal throttling after 2–3 minutes | Medium | Medium | Resolution scaling, Low default, fewer particles, capped pixel ratio |
| React HUD re-renders cause stutter | Medium | High | 15 Hz snapshot store, selector-based subscriptions, no per-frame state |
| Garbage collection pauses from allocations | Medium | Medium | Object pools, scratch vectors, no closures in the loop |
| Large car models or textures exceed download budget | Medium | High | gltf-transform pipeline, hard budgets per asset, check file sizes in review |
| Highway recycle seams or pop-in are visible | Medium | Low | Fog end shorter than the last segment, matched segment ends, props crossing segment boundaries placed inside segments only |
| WebGL context loss on mobile | Low | High | Listen for `webglcontextlost`, pause the game, show a "Graphics context lost — Reload" overlay |
| Audio node leak | Low | Medium | Fixed node set, stop sources on end and on pause; check `AudioContext` node count in debug overlay |
