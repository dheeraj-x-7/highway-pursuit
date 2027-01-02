# Highway Pursuit — Technical Architecture

Status: Approved technical baseline for V1; driving update noted for Phase 2, collision and performance update for Phase 2.1, visual dent update for Phase 2.2, open-world update for Phase 3
Last updated: 2027-01-02

Phase 2 driving changes are summarized here in Sections 7, 8, 9, 12, 13, 17 and 20, and in
full in [PHASE2_DRIVING_PHYSICS.md](PHASE2_DRIVING_PHYSICS.md). Phase 2.1 collision response,
collision feedback and profiling changes are in Sections 12, 13 and 20. Phase 2.2 visible dent
deformation is in Sections 8.1, 12.5, 20, 22 and 23. Phase 3 replaces the endless
highway with the connected Sikar-inspired open world: see Section 24 and
[MAP_DESIGN.md](MAP_DESIGN.md).

This document describes how Highway Pursuit is built: the layers, the modules, the game loop,
the data flow and how modules talk to each other. It agrees with `GAME_DESIGN.md` (rules and
numbers), `PERFORMANCE_PLAN.md` (budgets) and `ARCHITECTURE_DECISIONS.md` (why these choices
were made). Code sketches in this document are design notes, not implemented source files.

---

## 1. Architecture Principles

1. **Two separate worlds: React UI and the Three.js game engine.** React handles menus, HUD
   and overlays. Plain TypeScript + Three.js handle simulation and rendering. They talk only
   through one typed bridge. React never imports `three`. The engine never imports React.
2. **One direction of data.** The UI sends commands to the engine. The engine sends state
   snapshots and events to the UI. The UI never changes game state directly.
3. **The game loop is independent of React.** React renders the HUD at a low rate (15 Hz).
   The game loop renders 3D at 45–60+ FPS. React re-renders never block the 3D frame.
4. **No physics library.** Arcade vehicle motion lives in one small, testable module.
5. **Pool everything that repeats.** Highway segments, traffic cars, police cars, particles
   and audio one-shots are created once and reused. No allocation in the frame loop.
6. **Data-driven tuning.** Gameplay numbers live in `balance.ts`. Graphics numbers live in
   `graphicsProfiles.ts`. Modules read them; they do not hard-code them.
7. **Plain modules with clear jobs.** No dependency injection framework, no heavy state library.
   A solo beginner developer with AI help must be able to read any module in a few minutes.
8. **Progressive build-up.** Phases 2–5 use placeholder primitive meshes. GLB assets arrive in
   Phase 6 through an asset loader that already exists from Phase 2.

---

## 2. Technology Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| UI framework | React | Function components and hooks only |
| Language | TypeScript (strict mode) | No `any` in new code unless documented |
| Build tool | Vite | Dev server, production build, static output in `dist/` |
| 3D engine | Three.js with WebGL 2 | Plain Three.js, no react-three-fiber (ADR-001) |
| Styling | Tailwind CSS | Utility classes plus a small theme with CSS variables for the palette |
| Audio | Web Audio API | Direct use, no audio library (ADR-007) |
| Persistence | Browser `localStorage` | Versioned JSON save (ADR-008) |
| Physics | Custom arcade code | No physics library (ADR-002) |
| Unit tests (pure logic) | Vitest | Dev dependency only (ADR-016) |
| Lint and format | ESLint + Prettier | Dev dependencies only |
| Version control | Git + GitHub | `main` branch, small focused commits |

Version policy: Phase 1 installs the current stable release of each package and pins it in
`package.json` with the exact version locked in `package-lock.json`. Do not use canary or
beta releases. Node.js 22 LTS is the development runtime. Upgrades happen on purpose, one at
a time, with a build and a quick manual check.

Runtime dependency list (small on purpose): `react`, `react-dom`, `three`. Tailwind,
TypeScript, Vite, ESLint, Prettier and Vitest are development dependencies. Nothing else is
added without an ADR.

---

## 3. System Overview

```mermaid
flowchart TB
    subgraph UI["React UI layer (DOM)"]
        Screens["Screens: Menu, Garage, Settings, HowToPlay, Loading"]
        HUD["HUD overlay: Score, Combo, Nitro, Damage, Speedometer, TouchControls"]
        Overlays["Overlays: Pause, GameOver, Rotate, ContextLost"]
        Store["UI store hook (useSyncExternalStore)"]
    end

    Bridge["GameBridge (typed API: commands in, snapshots out)"]

    subgraph Engine["Game engine (plain TypeScript + Three.js, owns canvas)"]
        Game["GameEngine (facade and phase state machine)"]
        Loop["GameLoop (RAF + fixed 60 Hz step)"]
        Input["InputManager"]
        World["HighwayManager"]
        Player["PlayerVehicle"]
        Traffic["TrafficSystem"]
        Police["PoliceSystem"]
        Collision["CollisionSystem"]
        Score["ScoreSystem"]
        Director["DifficultyDirector"]
        Camera["CameraRig"]
        Render["Renderer, Lighting, Sky, Particles"]
        Audio["AudioEngine"]
        Save["SaveManager"]
        Assets["AssetLoader"]
    end

    Storage[("localStorage")]
    AudioHW["Web Audio output"]
    GPU["WebGL 2 canvas"]

    Screens --> Store
    HUD --> Store
    Overlays --> Store
    Store --> Bridge
    Bridge --> Game
    Game --> Loop
    Loop --> Input
    Loop --> Player
    Loop --> Traffic
    Loop --> Police
    Loop --> Collision
    Loop --> Score
    Loop --> Director
    Loop --> World
    Loop --> Camera
    Loop --> Render
    Loop --> Audio
    Player --> World
    Traffic --> World
    Police --> Player
    Police --> Traffic
    Collision --> Player
    Collision --> Traffic
    Collision --> Police
    Collision --> Score
    Score --> Bridge
    Director --> Traffic
    Director --> Police
    Save --> Storage
    Game --> Save
    Game --> Assets
    Game --> Audio
    Audio --> AudioHW
    Render --> GPU
```

Key point: the arrow from `Score` to `Bridge` (and the engine's snapshot publisher) is the
only path back to React. Everything else stays inside the engine.

---

## 4. React and Engine Boundary (GameBridge)

### 4.1 Contract

```ts
// src/shared/types.ts (design sketch)

export type GamePhase =
  | 'boot' | 'loading' | 'menu' | 'countdown' | 'playing' | 'paused' | 'gameover';

export type GraphicsProfileSetting = 'auto' | 'low' | 'medium' | 'high';
export type GraphicsProfile = 'low' | 'medium' | 'high';

export interface HudSnapshot {
  speedKmh: number;
  distanceM: number;
  score: number;
  combo: number;            // 1.0 .. 3.0
  comboTimeRatio: number;   // 1 .. 0, time left on combo window
  nitro: number;            // 0 .. 100
  nitroActive: boolean;
  damage: number;           // 0 .. 100
  pursuitStage: number;     // 1 .. 3
  activePolice: number;
  bestScore: number;
  popups: Array<{ id: number; kind: 'nearmiss' | 'takedown' | 'info'; text: string }>;
}

export interface RunSummary {
  distanceM: number;
  score: number;
  bestScore: number;
  newBest: boolean;
  maxCombo: number;
  nearMisses: number;
  takedowns: number;
  pursuitPointsEarned: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  loading: { progress: number; label: string };
  hud: HudSnapshot | null;
  runSummary: RunSummary | null;
  save: SaveDataV1;              // read-only copy; replaced when save data changes
  perf: PerfSnapshot | null;     // only filled when ?debug=perf is set
}

export interface GameBridge {
  // UI -> engine commands
  startRun(): void;
  pause(): void;
  resume(): void;
  restartRun(): void;
  returnToMenu(): void;
  setGraphicsProfile(setting: GraphicsProfileSetting): void;
  setVolumes(volumes: Partial<Volumes>): void;
  setReducedFlash(enabled: boolean): void;
  resetSaveData(): void;
  // engine -> UI state
  getSnapshot(): GameSnapshot;   // returns the same object reference until something changes
  subscribe(listener: () => void): () => void;
}
```

### 4.2 How the bridge works

- `GameEngine` creates the bridge (or *is* the bridge implementation) and exposes it as
  `window.__game` only in development for debugging.
- The UI reads state with `useSyncExternalStore(bridge.subscribe, bridge.getSnapshot)` and
  selector helpers. `getSnapshot()` returns a cached immutable object. A new object is created
  only when state actually changes.
- Snapshot publish rules:
  - Phase changes: published immediately.
  - Save and settings changes: published immediately.
  - HUD: published at **15 Hz** (every fourth simulation block at 60 Hz) while playing.
  - Run summary: published once on game over.
  - Perf overlay data: published at 4 Hz only when the debug flag is on.
- Commands are ignored when they are not valid for the current phase (for example, `pause()`
  in the menu). The engine logs a warning in development only.
- React components subscribe to narrow slices (for example `s => s.hud?.speedKmh`) so a HUD
  update re-renders only the changed widget.

### 4.3 Ownership of the canvas

- `GameCanvas` is a React component that renders one `<canvas>` and one container `<div>`.
  On mount it calls `createGame(canvasContainer, bridge)` (or the engine is created once at
  app start and attached). On unmount (only in development hot reload) it calls
  `engine.dispose()`.
- The canvas fills its container with CSS (`position: absolute; inset: 0`). The engine sizes
  the drawing buffer from the container size and pixel ratio; React never sets canvas width
  or height.
- The engine listens to `ResizeObserver` on the container and to `window` resize/orientation
  events. It debounces resize handling by one frame.

### 4.4 What belongs on which side

| Concern | React UI | Engine |
| --- | --- | --- |
| Screen routing (menu, HUD, overlays) | Yes | No |
| Buttons, sliders, labels, icons | Yes | No |
| Touch and keyboard capture | No | Yes |
| Game rules, physics, AI, spawning | No | Yes |
| Score and save data | Displays it, sends change commands | Owns and writes it |
| Graphics profile selection UI | Yes (Settings screen) | Applies it |
| Speed lines, vignette overlay (DOM) | Yes, driven by HUD snapshot | Provides values |
| Countdown text, popups | Yes, driven by snapshot | Triggers them via snapshot/events |

---

## 5. Game Loop and Application State

### 5.1 Game phases

```mermaid
stateDiagram-v2
    [*] --> boot
    boot --> loading : engine created, assets requested
    loading --> menu : assets ready, scene compiled
    menu --> countdown : startRun()
    countdown --> playing : 3 s elapsed
    playing --> paused : pause() or Esc
    paused --> playing : resume() then 1 s countdown
    paused --> menu : returnToMenu()
    playing --> gameover : damage reaches 0, 0.6 s slow-motion
    gameover --> countdown : restartRun()
    gameover --> menu : returnToMenu()
```

- Phase lives in `GameEngine` (`PhaseMachine`). React only mirrors it through the snapshot.
- `menu` keeps rendering the 3D scene with an idle camera. The loop is always running after
  `loading` (also in `menu` and `gameover`).
- Assets load during `boot`/`loading`. The menu appears after critical assets load (Section 14).

### 5.2 The loop (fixed timestep with interpolation)

```mermaid
flowchart LR
    RAF["requestAnimationFrame(t)"] --> Delta["delta = clamp(t - last, 0, 0.1 s)"]
    Delta --> Acc["accumulator += delta"]
    Acc --> Check{"accumulator >= 1/60 s and steps < 5?"}
    Check -->|yes| Step["fixedUpdate(1/60): input, player, traffic, police, collision, score, director, world, save-step"]
    Step --> Check
    Check -->|no| Render["render(alpha = accumulator / (1/60))"]
    Render --> Publish["publish HUD every 4th block / perf every 0.25 s"]
    Publish --> RAF
```

Rules:

- Fixed step: `FIXED_DT = 1/60` s. The simulation always advances in equal steps, so behavior
  is the same at 30, 60 or 144 FPS.
- `accumulator` is capped: at most 5 steps per frame. Extra time (after a tab switch or a
  long hitch) is dropped. This prevents a "spiral of death" where the game tries to catch up.
- `render(alpha)` draws vehicles at `lerp(previous, current, alpha)` positions so motion is
  smooth even when the display refresh rate is not a multiple of 60 Hz.
- When `document.hidden` becomes true during `playing`, the engine auto-pauses.
- In `paused`, `gameover` (after the slow-motion finishes) and `menu` (reduced activity), the
  simulation does not step. The loop still renders the scene.
- The loop stops RAF when the tab is hidden and restarts cleanly on return (no time jump).

### 5.3 Fixed update order

The order is fixed and deterministic:

1. **InputManager.sample()** — build this step's `InputState`.
2. **PlayerVehicle.step(dt, input)** — speed, lateral position, nitro, invulnerability timer.
3. **TrafficSystem.step(dt)** — move traffic, despawn behind the player.
4. **PoliceSystem.step(dt)** — AI state machines, movement, traffic avoidance.
5. **CollisionSystem.step()** — detect contacts, resolve positions, emit collision events.
6. **ScoreSystem / damage application** — apply damage (with mercy time), add score, combo,
   nitro gains, takedowns, popups.
7. **DifficultyDirector.step(dt)** — update pursuit stage, request police/traffic spawns.
8. **TrafficSystem / PoliceSystem spawn queues** — place new vehicles from pools.
9. **HighwayManager.recycle(anchorS)** — recycle segments that fell behind.
10. **Game-over check** — if damage ≤ 0, start slow-motion and go to `gameover`.
11. **AudioEngine.update(simParams)** — smooth parameters (speed, RPM feel, siren, nitro).
12. **PerformanceMonitor.sample()** — frame timing for adaptive resolution (once per render
    frame, not per step).

`render(alpha)` then updates visual-only things: wheel spin, body roll/pitch smoothing,
siren flash phase, particle emission, camera rig, scene matrix updates and the WebGL draw.

---

## 6. Rendering Architecture

### 6.1 Scene graph

```mermaid
flowchart TB
    Scene["THREE.Scene"]
    Scene --> Sky["SkyDome (gradient shader, fog color match)"]
    Scene --> Lights["Lighting: HemisphereLight + DirectionalLight (sun, shadow on Medium/High)"]
    Scene --> Highway["HighwayManager (6 pooled segments, 100 m each)"]
    Scene --> PlayerRoot["PlayerVehicle visual root (z = 0 anchor)"]
    Scene --> TrafficRoot["Traffic pool (12 VehicleVisual instances)"]
    Scene --> PoliceRoot["Police pool (3 VehicleVisual instances)"]
    Scene --> FX["ParticleSystem (pooled Points + InstancedMesh quads)"]
    Scene --> BlobShadows["Blob shadow quads (Low, and under cars on Medium/High if needed)"]
    Scene --> Camera["PerspectiveCamera (CameraRig)"]
```

### 6.2 Coordinate system and player-anchored world

- Units: meters. Y is up. Forward along the highway is **−Z**. Right is +X.
- **Track position `s`** (meters, monotonically increasing with distance driven) is the true
  position of every vehicle along the highway. It is stored as a double-precision number, so
  there is no precision problem even after hours of driving.
- **Player anchor:** the player's track position `s_player` defines the anchor. In render
  space, everything is placed relative to the anchor:

  ```
  renderZ(object) = -(object.s - s_player)     // objects ahead have negative z (in front)
  renderX(object) = object.x                   // lateral position, lane centers at -3.6, 0, +3.6
  ```

- The player car therefore always sits at `z = 0`, `x = lateralPosition`. The world scrolls
  past it. Distance travelled is `s_player` (minus the value at run start).
- Camera is placed behind at `z = +6.5`, `y = +2.4`, looking forward at the player.
- Consequences:
  - Highway and vehicle coordinates never grow large, so float32 vertex precision is safe.
  - The player's motion is only lateral; forward motion is expressed by the world moving.
  - Traffic and police "speed" is relative: `renderDz per second = -(vehicle.speed − player.speed)`.
  - The simulation still runs in track space (`s`), so scoring, gaps and AI are natural.

This is ADR-004. Every module that places an object uses `HighwayManager.trackToRenderZ(s)`.

### 6.3 Renderer setup

| Setting | Value |
| --- | --- |
| Context | `WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false })` |
| WebGL version | WebGL 2 (Three.js default; verify `renderer.capabilities.isWebGL2`) |
| Color space | `outputColorSpace = SRGBColorSpace` |
| Tone mapping | `ACESFilmicToneMapping`, exposure tuned in Phase 6 (start 1.0) |
| Shadows | `PCFShadowMap` (Medium), `PCFSoftShadowMap` (High), off on Low |
| Pixel ratio | `min(devicePixelRatio, profile.maxDpr) * resolutionScale` |
| Clear color | Horizon haze color (also the fog color) |
| Auto clear | Yes |
| Resize | `ResizeObserver` on the container, debounced one frame |

Context loss handling: listen for `webglcontextlost` (call `preventDefault()`), pause the
run, show the `ContextLost` overlay through the bridge, and on `webglcontextrestored` reload
the page (simplest reliable recovery for V1).

### 6.4 Materials and lights

- Shared material cache (`Materials.ts`): every material is created once from the loaded
  textures. Cars use per-instance color tint on cloned materials only where needed (traffic
  colors).
- One `DirectionalLight` (sun) + one `HemisphereLight`. No other lights. Headlights, tail
  lights, sirens and lamps are emissive materials (plus additive sprites for siren glow).
- Fog: `THREE.Fog(fogColor, near, far)` with values per profile (see `PERFORMANCE_PLAN.md`).
- Shadow: one directional light with an orthographic camera whose target follows the anchor
  15 m ahead (Medium: 60 m box, 1024²; High: 80 m box, 2048²).

### 6.5 Adaptive resolution

`AdaptiveResolution.ts` samples smoothed frame time and updates `resolutionScale` once per
second, as described in `PERFORMANCE_PLAN.md` Section 4. It only calls
`renderer.setPixelRatio(...)`; it never touches gameplay.

---

## 7. Input Management

### 7.1 Design

Input is pulled (sampled) once per fixed step. Sources write into a shared raw state; the
`InputManager` merges them into one `InputState`:

```ts
// design sketch
export interface InputState {
  steer: number;      // -1 (left) .. +1 (right)
  throttle: number;   // 0 .. 1
  brake: number;      // 0 .. 1
  nitro: boolean;     // held (Shift)
  handbrake: boolean; // held (Space)
}
```

```mermaid
flowchart LR
    KB["KeyboardSource (keydown/keyup, uses event.code)"] --> IM["InputManager.merge()"]
    Touch["TouchSource (Pointer Events, per pointerId)"] --> IM
    IM --> PS["InputState for this step"]
    PS --> Player["PlayerVehicle.step()"]
    IM -->|"pause edge"| Game["GameEngine.pause() toggle"]
```

### 7.2 Rules

- Keyboard: `W/ArrowUp` throttle, `S/ArrowDown` brake and reverse, `A/ArrowLeft` and
  `D/ArrowRight` steer, `Space` handbrake/drift, `ShiftLeft/ShiftRight` nitro, `Escape/KeyP`
  pause edge. A `keydown` for pause toggles pause once (not per step). All keys are cleared
  on `window.blur` and `visibilitychange`.
- Touch: left steering zone produces steer `-1` or `+1` (with a short ramp of about 0.12 s
  for smooth lane changes). Brake, Drift (handbrake) and nitro buttons are digital. Throttle
  is always 1 on touch (auto-accelerate; see Section 17).
- Steering smoothing happens in `PlayerVehicle`, not in the input sources. Sources report raw
  intent only.
- No input is read in the UI layer. Touch buttons live in React but only because they are DOM
  elements; they call `touchSource.setSteer(-1)` etc. through a small injected controller.
- The game prevents default browser behavior only for game keys when the canvas area is
  active, and uses `touch-action: none` on the game surface.
- On `countdown` and `paused` phases, driving input is ignored (steer state is zeroed).

---

## 8. Player Vehicle System

### 8.1 Modules

| Module | Responsibility |
| --- | --- |
| `vehicles/VehicleBody.ts` | Shared 2D arcade bicycle model: heading, forward and lateral velocity, yaw rate, steering angle, grip, drift, reverse, drag, edge handling and finite-number guards. Pure logic, unit-tested. |
| `vehicles/PlayerVehicle.ts` | Player state: damage, nitro, mercy timer, combo-relevant flags. Applies `InputState` (including handbrake) to a `VehicleBody`. Emits gameplay facts (nitro started, edge hit, barrier hit). |
| `vehicles/VehicleVisual.ts` | Three.js group for procedural traffic and fallback cars. Body and wheel animation driven by physics outputs (speed, steering angle, handbrake, acceleration). |
| `vehicles/PlayerConceptVisual.ts` | Player GLB visual: root follows heading; body roll, pitch, suspension and damage sag; front wheels steer by actual steering angle; wheels roll with travel; rear wheels lock under handbrake. Owns the deformable `Body_paint` surface and scratches; applies dents and resets damage. |
| `vehicles/VehicleDent.ts` | Per-instance localized body deformation: clones body geometry, keeps original positions/normals and vertex offsets, applies Gaussian-rim dents along the contact normal, recomputes normals only around moved vertices, bounds offsets, and resets exactly. Also owns the track-to-local/contact helpers. |
| `vehicles/VehicleScars.ts` | Pooled scratch/scuff decals placed at the deepest dent vertex on strong impacts; reset and dispose with the car. |
| `vehicles/PoliceInterceptorVisual.ts` | Police GLB visual and pooled-unit damage state. Wraps the cloned `Body` mesh in `VehicleDent`; subdivided door livery panels are secondary dent surfaces in chassis space. |
| `vehicles/PlayerVehicle.ts` (visual hookup) | Owns the player visual and places it at `(x, 0, 0)` with interpolation. |

### 8.2 Arcade motion model (per fixed step, Phase 2)

All values come from `HANDLING` in `config/balance.ts`.

```
// Longitudinal, along the car heading
if nitroActive: accelerate toward HANDLING.nitroMaxSpeed; nitro -= drain * dt
else if input.brake > 0:
  if speed > 0: brake toward 0 at HANDLING.braking
  else: accelerate reverse toward -HANDLING.reverseSpeed at HANDLING.reverseAcceleration
else if input.throttle > 0: accelerate with taper toward maxSpeed
else: apply rolling resistance + quadratic drag
speed *= damage power factor when severe/critical damage applies

// Steering angle (front wheel, radians)
speedFactor = lerp(1, highSpeedSteerFactor, clamp01((kmh - 25) / 165))
steerTargetAngle = input.steer * maxSteerAngle * speedFactor
steeringAngle = moveTowards(steeringAngle, steerTargetAngle, dt / steeringAngleResponse)

// Yaw target from bicycle geometry, then lateral acceleration cap
yawTarget = speed * tan(steeringAngle) / wheelbase
latAccelLimit = handbrake ? driftLateralAccel : maxLateralAccel
yawCap = latAccelLimit / max(abs(speed), 1)
yawTarget = clamp(yawTarget, -yawCap, +yawCap) * (handbrake ? handbrakeYawBoost : 1)
angularVelocity = moveTowards(angularVelocity, yawTarget, dt / yawResponse)
heading += angularVelocity * dt

// Velocity in car frame and world
latAccel = -lateralVelocity * (handbrake ? driftGrip : lateralGrip)   // tyre grip
lateralVelocity += latAccel * dt
worldVx = cos(heading) * lateralVelocity + sin(heading) * speed
worldVs = cos(heading) * speed - sin(heading) * lateralVelocity
x += worldVx * dt;  s += worldVs * dt

// Road edge
if x outside ±lateralLimit: clamp, cancel outward world velocity, scrub speed and bounce inward
```

Details:

- Low speed gives a tight turning radius; high speed reduces steering angle and caps yaw by
  lateral acceleration. Too much speed for a corner therefore produces understeer; braking
  restores grip and turning ability.
- Normal lateral grip is high, so the car does not slide during ordinary lane changes.
  Handbrake lowers grip and boosts yaw for a controllable drift; release restores grip for
  recovery.
- Nitro has a small activation lock (0.25 s) after it empties. Holding Space does not drain
  nitro; only Shift does.
- Braking reaches zero, then reverse engages. There is no instant stop or direction reversal.
- `setWorldVelocity()` and `scaleVelocity()` update both local velocity components in world
  space after collisions; the collision system uses these values for closing speed.
- Non-finite state is sanitized to finite, bounded values.
- When damage hits 0, throttle is cut and the car coasts; slow-motion runs for 0.6 s before
  `gameover`.
- Traffic and police reuse `VehicleBody` with simpler inputs (police lane-target steering) or
  fixed lane and speed (traffic). `PlayerView` now also exposes `heading`.

---

## 9. Police AI System

### 9.1 Structure

- `systems/PoliceSystem.ts` owns a pool of 3 `PoliceUnit` objects (one per slot), the active
  count, spawn timing and the target count from `DifficultyDirector`.
- Each `PoliceUnit` has a `PoliceState` (`spawning`, `pursuing`, `attacking`, `recovering`,
  `disabled`), a `VehicleBody`, health, lane target, timers and an `aggression` value
  (randomized 0.8–1.2 at spawn).
- The player's track position, lane and heading are readable through a small `PlayerView`
  interface passed to the police system (no direct coupling to the React side). Police AI
  behavior is unchanged; it still tracks the player lane and distance.

### 9.2 State machine

```mermaid
stateDiagram-v2
    [*] --> spawning : spawn requested and slot free
    spawning --> pursuing : 1.0 s passed and visible behind player
    pursuing --> attacking : gap <= 25 m
    pursuing --> recovering : gap > 250 m (lost contact, respawn)
    attacking --> recovering : ram finished, overshoot, or 6 s timeout
    attacking --> disabled : health <= 0
    pursuing --> disabled : health <= 0
    recovering --> pursuing : gap between 30 and 60 m and 2 s elapsed
    recovering --> disabled : health <= 0
    disabled --> [*] : after 1.5 s spin-out, return to pool
```

| State | Steering target | Speed target | Exit conditions |
| --- | --- | --- | --- |
| `spawning` | Spawn lane, straight | playerSpeed + 15 m/s (capped at police top speed) | After 1.0 s invulnerable time and gap ≤ 110 m → `pursuing` |
| `pursuing` | Player's current lane center | If gap > 20 m: police top speed (255 km/h). If gap 8–20 m: playerSpeed + 4 m/s. If gap < 8 m: playerSpeed | gap ≤ 25 m → `attacking`; gap > 250 m → remove and re-queue |
| `attacking` | Offset toward player's lane (rear ram) or adjacent lane then inward (side ram, chosen by `aggression` and random roll) | Player speed ± 2 m/s to stay alongside | Contact or overshoot (police s > player s + 15 m) or 6 s → `recovering` |
| `recovering` | Adjacent lane away from player | playerSpeed − 8 m/s, minimum 25 m/s | gap ≥ 30 m and timer ≥ 2 s → `pursuing`; gap > 250 m → remove and re-queue |
| `disabled` | None (spin-out animation) | Decelerate to stop | 1.5 s timer → slot freed, takedown already awarded |

### 9.3 Traffic avoidance (inside pursuing, attacking, recovering)

Each step, look 35 m ahead in the police car's current lane:

1. If a traffic vehicle is in that lane and closer than 35 m: try to change to an adjacent
   lane that is free for 30 m behind and 45 m ahead. If no free lane: brake to traffic speed.
2. Apply the chosen lane center as the steering target (unless the state target has priority:
   in `attacking`, the player ram target has priority, but the brake rule still applies to
   avoid a crash).

Crashing into traffic: police health drops 15–25 (by closing speed), the unit enters
`recovering`. This is how skilled players get indirect takedowns.

### 9.4 Health and takedowns

- Police health: 100.
- Nitro ram by the player: 30–40 health (solid hit), plus the police car is pushed away.
- Player contact without nitro: 5–8 health to police, 8–15 damage to player.
- Traffic crash: 15–25 health.
- At health ≤ 0 → `disabled`: emit `police:disabled` once → `ScoreSystem` awards the takedown;
  after 1.5 s the slot is freed and `PoliceSystem` may request a replacement after the 8 s
  re-queue delay.

### 9.5 Spawning

- Spawn position: 90–120 m behind the player (`s = s_player − rand(90, 120)`), in a random
  lane that is free of traffic/police. This is behind the camera, so police always arrive
  from behind.
- The unit is not collidable for the first 1.0 s (also off-screen).
- Spawn is requested by `DifficultyDirector` when active police < target and the 8 s slot
  delay has passed.

---

## 10. Traffic System

### 10.1 Data and pool

- Pool size: 12 `TrafficVehicle` objects, each with a `VehicleVisual` and a `VehicleBody`.
- Vehicle types by weighted random: sedan 55%, van 25%, box truck 20%. Early in a run
  (first 500 m) trucks are 10% so the start is gentle.
- Each vehicle: `type`, `lane`, `x`, `speed`, `s`, `length`, `width`, `colorIndex`, `active`.

### 10.2 Spawning rules (implements GAME_DESIGN.md Section 9)

Spawn checks run at most every 0.35 s:

1. Only spawn ahead of the camera: `s_spawn = s_player + rand(320, 420)` (inside the fogged
   far end, never inside visible close range).
2. Pick the spawn lane at random, with these rejections:
   - Another traffic vehicle in the same lane within 25 m of `s_spawn` (also accounting for
     vehicles that will be nearby after relative motion, using a simple 60 m lane window).
   - The spawn would create a "wall": compute the set of lanes occupied within
     `[s_spawn, s_spawn + 60]` including already active traffic; if the spawn would make all
     three lanes occupied in any 60 m window, reject.
3. The resulting lane occupancy over time is approximated by simple speed classes (trucks
   slowest, sedans fastest), so relative motion does not collapse the open lane. A debug
   check in development verifies the "one open lane in every 60 m" rule each spawn (Phase 4).
4. Spawn until active traffic reaches `DifficultyDirector.trafficTarget`.

### 10.3 Update

- `s += speed * dt` for each active vehicle.
- Despawn when `s < s_player − 60` (back to pool, `active = false`).
- Traffic never changes lanes in V1.
- Visual placement uses the anchor formula: `z = -(s − s_player)`, `x = lane center`.
- Tail light emissive and brake state are visual only.

---

## 11. Highway Segment Recycling

### 11.1 Layout

- Segment length: **100 m**. Pool size: **6** segments (`HighwaySegment`).
- Each segment has an integer index `k`. Segment `k` covers track range `[k·100, (k+1)·100)`.
- With the player anchor at `s_player`, the visible pool covers roughly 500 m ahead and
  100 m behind (fog hides the far boundary, which is at 450–480 m on Medium/High).

### 11.2 Placement and recycling

```
// Initial fill at run start (with s_player = 0, player near the start of segment 0):
firstIndex = floor(s_player / 100) - 1
for i in 0..5: segment[i].index = firstIndex + i; place(segment[i])

// Every fixed step:
recycle(s_player):
  for each segment in pool:
    segStartZ = -(seg.index * 100 - s_player)            // render-space z of segment start
    segEndZ   = -(seg.index * 100 + 100 - s_player)     // render-space z of segment end (more negative = further ahead)
    if segStartZ > RECYCLE_BEHIND + RECYCLE_LATE (110 m): // segment start is 110 m behind; far edge is 10 m behind
      seg.index = maxIndex + 1                           // next index beyond the furthest segment
      place(seg)                                         // set position.z, mark world matrix dirty

// Every segment is re-placed on every update (position.z = segStartZ), so the whole road
// scrolls with the anchor. The 10 m RECYCLE_LATE margin keeps the chase camera (z = +6.5)
// over road; with 6 segments the pool then always covers 490-590 m ahead, which is beyond
// the 480 m maximum fog end.
```

- `place(seg)` sets `seg.mesh.position.z = -(seg.index * 100 - s_player)` and, for scenery
  variety, toggles optional prop variants and sign textures using `(index, seed)`. All
  variants share the same geometry and materials, so no loading happens at recycle time.
- Lane dash phase and barrier geometry are made so that segment ends join without a visible
  seam. The first segment placed at the start is behind the player, so there is never a gap
  in front.
- Recycling cost is one position update and a few flag changes. No meshes are created or
  destroyed. Segment positions are refreshed from the integer index and current anchor every
  step; recycling only changes which index a pooled segment carries.

### 11.3 Why this is safe

- Track indices are integers, so floating-point drift does not matter; positions are always
  computed from the current `s_player`.
- Police and traffic do not interact with segments at all; they only need `s`.
- Fog end is always shorter than the distance to the furthest recycled boundary (500 m ahead
  at pool end, minus the 100 m the last segment might lose when it wraps).

---

## 12. Collision System

### 12.1 Model

Every vehicle has a **2D oriented box in the XZ plane** (center, half-width, half-length,
yaw). Since Phase 2 the player collider uses the real vehicle heading (`yaw = -heading`), so
collisions follow the actual car pose. Closing speed uses the player's world velocity
(`worldVx`, `worldVs`) and the other vehicle's track velocity. Traffic and police boxes stay
aligned with the highway.

Broadphase: sort or compare track intervals `[s − length/2, s + length/2]` expanded by a
margin (for example 0.5 m). Only pairs whose intervals overlap and whose lateral boxes are
within reach are tested with the 2D Separating Axis Test (SAT) on the X and Z axes (4 axes
when yaw is non-zero).

```mermaid
flowchart LR
    A["Candidate pairs: player-traffic (12), player-police (3), police-traffic (3x12), police-police (3)"] --> B{"Z-interval overlap?"}
    B -->|no| X["Skip"]
    B -->|yes| C{"X-interval overlap (expanded by margin)?"}
    C -->|no| X
    C -->|yes| D["2D SAT: penetration depth and axis"]
    D --> E{"Penetration > 0?"}
    E -->|no| X
    E -->|yes| F["Resolve: separate along smallest axis, compute closing speed, emit CollisionEvent"]
```

### 12.2 Resolution and damage (Phase 2.1)

No physics engine. SAT runs allocation-free into a reusable result object. Lateral
penetration is compared with a 1.8 bias so a deep rear-end overlap separates along the road
instead of popping a car sideways. All values are in `BALANCE.collision`.

1. **Swept check for fast encounters:** if the current poses do not overlap but the relative
displacement in the step is above `sweepRelative` (0.7 m), the mid-step poses are tested
too. Real gameplay closing speeds (player 83 m/s, police 71 m/s) never exceed the box
length in one step, so the discrete check plus this sweep covers high-speed cases without
per-object substeps.
2. **Positional separation every overlapping step** (mass-weighted: player 1250 kg, police
   1650 kg; 95% of the penetration beyond 0.01 m is removed). The player is pushed along the
   contact normal (clamped to the road limit) and the police unit is pushed the other way
   through `PoliceSystem.push()`. This is independent of the event cooldown, so vehicles
   can never rest inside each other.
3. **Impulse response** when closing speed along the normal is above 0.5 m/s:
   `j = (1 + e) * closing / (1/mA + 1/mB)` with restitution 0.22, clamped to at most 8 m/s
   on the player and 10 m/s on the police. Tangential friction (0.3) is applied at the box
   corner facing the other car, which gives a bounded yaw kick (`maxYawKick = 0.6 rad/s`,
   yaw inertia 1400 kg·m²). The player's change is applied through
   `VehicleBody.applyCollisionImpulse(dvx, dvs, yawKick)`: it converts the world velocity
   change into the existing speed/slip state, applies the yaw kick with a short 0.22 s
   raised yaw cap, and adds a decaying visual roll/pitch jolt. An extra speed scrub of
   3–12% grows with closing speed for both cars.
   - Player vs traffic keeps the previous arcade rule: player speed becomes
     `min(player.speed, traffic.speed) * (1 − loss)` (loss grows with closing speed), the
     player separates along the normal and is nudged sideways up to 0.2 m on a rear hit.
   - Player vs police: the impulse runs for every solid contact. Damage stays as before:
     **nitro ram** (nitro active and closing > 1.5 m/s) = police health 30–40, player
     damage 2–5; otherwise player damage 8–15, police health 5–8. Police always calls
     `forceRecover()` after a contact.
   - Police vs police: separate and slow slightly; no damage.
   - Police vs traffic: police health −15 to −25, police speed drops to traffic speed.
4. **Police reaction (`PoliceSystem.impact`):** a police unit hit by the player gets a lateral
   knock velocity (decays with a 0.3 s time constant), a track speed change, a visual yaw
   kick and a `contactTimer` of 0.85 s. While that timer runs, the AI steers to its own side
   of the player (`player.x ± (half widths + 0.8 m)`) and caps its speed below the player's
   when it is behind or alongside, so it cannot drive straight back through the player.
   After the window the normal state machine (`recovering → pursuing/attacking`) resumes.
5. **Feedback and damage window:** `BALANCE.collision.contactCooldown` (0.45 s) gates
   damage, events and effects per player-police pair; the 0.6 s mercy timer still gates
   damage and combo reset. Impact strength is `0.25 + 0.75 * closing / 22`, clamped to 1
   (nitro ram at least 0.85). Sparks scale from 4 to 16 particles; camera shake and the
   directional camera punch scale with strength; the impact audio uses the same strength.
6. **Apply damage to the player** through `PlayerVehicle.applyHit(damage, 0, 1)` after the
   physical response; speed comes from the impulse, not from a multiplier.

### 12.3 Why not a physics engine

With at most 16 vehicles and a 2D box test, the work is well under 0.5 ms per step. All
motion is arcade-style anyway: no tire slip models, no body roll physics, no hinges. A physics
library would add download size, CPU cost and tuning complexity with no gameplay benefit
(ADR-002).

### 12.4 Collision and frame-cost notes (Phase 2.1)

- `CollisionRules.satOverlap(a, b, out)` writes into caller-owned objects; the collision
  pass allocates nothing per step.
- `PerfMonitor` keeps a rolling frame-time distribution (p50/p95/p99/worst and counts over
  16.7 ms and 33.4 ms) and named section timings (physics, traffic, police, collisions,
  particles, score, highway, HUD, visuals, camera, audio, render). They are active only
  with `?debug=perf` (or the dev build) and read with `window.__game.getPerfReport()`.
- Dynamic time-of-day visuals update at 10 Hz (`SIM.TIME_OF_DAY_REFRESH`) instead of every
  60 Hz step. `EnvironmentMap` no longer forces a shader rebuild on every palette refresh.
- Street lamp point lights and the player headlight stay in the scene with zero intensity
  by day, and the road lamp pools stay visible at zero opacity. A changed light count makes
  Three.js recompile every material, which caused a 1.4 s frame stall at dusk in dynamic
  mode; with a fixed light count the same run holds 60 FPS with an 18 ms worst frame.

### 12.5 Visible body dents and scratches (Phase 2.2)

- **Surfaces:** the player GLB deforms only `Body_paint`; the police GLB deforms only `Body`
  plus its subdivided door livery panels (added with `VehicleDent.addSurface`). Each visual
  clones source geometry into a `VehicleDent`; source GLB resource geometry is never
  modified, so instances cannot share damage. Glass, wheels, lamps, mirrors, trim, light bars
  and chassis are untouched.
- **Event:** `CollisionSystem` emits `vehicleDent` from existing SAT results for
  player–traffic, player–police (both cars) and police–traffic contacts. `GameEngine` emits
  barrier dents. The event carries `target`, pool `index`, model-space contact `x,y,z`, inward
  unit normal and collision `strength`.
- **Contact math:** the outward lateral/forward contact direction is converted from track
  space to model space (`trackToLocal`: `+X` right, `-Z` front), scaled to the vehicle body
  box boundary for the contact point, and the dent pushes inward. A fixed contact height
  keeps dents on the body panels.
- **Profile (`BALANCE.dent`):** strength below 0.18 is ignored. `t` is strength remapped from
  `[minStrength, 1]` to `[0, 1]`; depth = `0.018 + 0.127*t^1.15` m and radius =
  `0.34 + 0.48*t^0.85` m. Vertices inside the radius move along the normal by
  `depth * ((1-q²)² - 0.55*exp(-((q-0.68)/0.12)²)*(1-q²))` with vertical scale 0.62, giving
  a central indentation and subtle raised rim. Offsets from the original body are clamped
  to 0.17 m, so dents accumulate and remain bounded and finite.
- **Scratches:** `VehicleScars` shows a pooled 5-plane scratch/scuff card at the deepest dent
  vertex only when strength ≥ 0.45, using a transparent procedural line texture. Geometry
  deformation is the main visual; scratches are supporting detail.
- **Cost:** no per-frame work. On impact, the vertex loop is O(body vertices); normals are
  recomputed only for triangles touching moved vertices using CSR vertex→triangle adjacency
  built once per surface; `geometry.boundingBox`/`boundingSphere` are inflated once at
  construction and stay valid, so no full-mesh normal or bounds rebuild runs per hit. Mesh
  buffers, materials and shaders are not recreated. Browser-measured dent cost averaged
  1.53 ms (max 4 ms) per dent, and repeated collisions held 60 FPS (worst frame 17.1 ms).
- **Reset:** `reset()` restores original positions and normals, clears offsets and records,
  and hides scratch decals; called by each visual's `reset()` on a fresh run.

---

## 13. Camera System

`render/CameraRig.ts` owns the `PerspectiveCamera`.

| Behavior | Value (initial) |
| --- | --- |
| Position | Player anchor rotated around the car by chase yaw, plus (x offset, height 2.4 m, behind 6.5 m) |
| Chase yaw | Blend of heading and travel direction (`velocityYawBlend = 0.3`), smoothed with `yawTimeConstant = 0.16 s` |
| Look target | Anchor ahead along chase yaw (x offset, 1.0 m, 12 m ahead) |
| Follow smoothing | Exponential smoothing for lateral and vertical, time constant about 0.12 s; orbit offset uses `yawOrbitFactor = 1` |
| Speed feedback | Restrained pull-back with speed (`speedPullBack = 0.45`) plus existing FOV |
| Base FOV | 60° |
| FOV at top speed | up to 72° (linear from 100 km/h to 240 km/h) |
| FOV with nitro | up to 80°, smoothed with a 0.15 s attack and 0.4 s release |
| Collision shake | 0.25 s decaying positional/rotational noise plus a sideways camera punch, scaled by impact strength and impact direction |
| Menu camera | Idle low-angle view of the parked car and the road; gentle sway; no shake |
| Game over | Camera pulls back slightly and slows over 0.6 s |
| Aspect | Updated on resize; horizontal FOV safety: vertical FOV stays 60° base, so ultra-wide screens see more on the sides |

- The camera updates in `render(alpha)` using the interpolated player position, so camera
  motion is smooth at any refresh rate.
- `prefers-reduced-motion` and the reduced-flash setting lower the shake strength.
- Camera never clips through vehicles: it is high enough above traffic and there is nothing
  behind the player except lower lanes of traffic.

---

## 14. Score and Progression

### 14.1 Modules

- `systems/ScoreSystem.ts`: owns score, combo, combo timer, near misses, takedowns, distance
  score, Pursuit Points calculation, and builds `HudSnapshot` and `RunSummary`. Pure logic,
  unit-tested.
- `systems/DifficultyDirector.ts`: owns elapsed run time, pursuit stage (1–3), police target
  count (capped by profile), traffic target count (capped by profile), and the run distance
  tiers. It reads `s_player` and time from the loop.
- `systems/NearMissTracker.ts` (inside ScoreSystem or its own small file): when the player's
  `s` passes a traffic vehicle's `s` (vehicle moves behind the player), check the lateral gap
  between car edges, relative speed, and that no contact happened → emit near miss.

### 14.2 Data flow for a scoring event

```
CollisionSystem / NearMissTracker
        │ emits fact (typed)
        ▼
ScoreSystem.handle(fact)  ──► updates score, combo, nitro gain, popup queue
        │
        ├──► PlayerVehicle.addNitro(amount)
        └──► HUD snapshot (read at 15 Hz publish)
```

```mermaid
flowchart LR
    F["Facts: nearmiss, nitroRam, takedown, playerHit, distanceTick"] --> SS["ScoreSystem"]
    SS --> Snap["HudSnapshot (cached, replaced on change)"]
    Snap --> Bridge["GameBridge publish (15 Hz)"]
    Bridge --> HUD["React HUD"]
    SS --> Summary["RunSummary on gameover"]
    Summary --> Save["SaveManager.updateStats()"]
```

Rules for the numbers (1 point per meter, near miss 75 × combo, takedown 500 × combo, combo
step ×0.25, combo window 4 s, caps ×3.0, PP = floor(score / 100), nitro gains) are defined
once in `GAME_DESIGN.md` Section 11 and live in `balance.ts`.

### 14.3 Distance and bests

- `distanceM = s_player − s_playerAtRunStart`.
- `bestScore` in the HUD is the saved best, updated only at game over.
- `RunSummary.newBest` is true when `score > previous bestScore`.

---

## 15. Audio System

### 15.1 Graph

```mermaid
flowchart LR
    subgraph Sources
        Eng["EngineSound (2 saw oscillators + lowpass + gain)"]
        Nitro["NitroSound (noise buffer + bandpass + gain)"]
        Siren["SirenSound (oscillator + two-tone LFO + gain + panner)"]
        Scrape["TireScrapeSound (noise + bandpass, gain)"]
        OneShots["One-shot pool: hit, nearMiss whoosh, takedown, UI click, countdown beep"]
        Music["Music player (AudioBufferSourceNode loop)"]
    end
    Eng --> SfxBus["sfx bus"]
    Nitro --> SfxBus
    Siren --> SfxBus
    Scrape --> SfxBus
    OneShots --> SfxBus
    Music --> MusicBus["music bus"]
    SfxBus --> Master["master gain"]
    MusicBus --> Master
    Master --> Dest["AudioContext.destination"]
```

### 15.2 Modules

| Module | Responsibility |
| --- | --- |
| `systems/audio/AudioEngine.ts` | Creates `AudioContext` lazily after the first user gesture, owns buses and volume settings, handles suspend/resume, `dispose()` |
| `systems/audio/synth/*.ts` | Persistent synth voices: engine, nitro, siren, tire scrape. Each has `update(params)` and `stop()` |
| `systems/audio/OneShots.ts` | Pool of short buffer sources / synthesized bursts for impacts, near misses, UI |
| `systems/audio/MusicPlayer.ts` | Loads and loops a music track on the music bus; crossfades between menu and gameplay tracks (0.5 s) |

### 15.3 Rules

- All node creation for continuous sounds happens once at `AudioEngine.init()`. `update()`
  only sets `AudioParam` values with `setTargetAtTime` (no per-frame node creation).
- One-shot sounds create a temporary node chain and disconnect it in `onended`.
- Engine sound mapping: speed 0–300 km/h → fundamental 55–190 Hz, lowpass cutoff 400–3200 Hz,
  gain rises with throttle and nitro. Values are tuned by ear in Phase 7.
- Siren: two-tone (about 650 Hz and 900 Hz) alternating every 0.45 s; gain falls with the
  distance to the nearest active police car, silent when none is active; panned by the
  nearest car's lateral position.
- Volumes: master, music, sfx sliders (0–1, saved). Applied as `gain.value`.
- Pause: duck music and sfx to 30% (with a 0.1 s ramp) or suspend the context; resume on
  unpause. `visibilitychange` suspends the context.
- If `AudioContext` is not available or is blocked, the game runs silently and logs a
  warning once.
- Mobile: resume the context on `touchend`/`pointerdown` if it is suspended (iOS behavior).

---

## 16. Local Persistence

### 16.1 Module

`save/SaveManager.ts`: load, validate, migrate, write, reset. Synchronous and small.

### 16.2 Schema

```ts
// src/shared/saveTypes.ts (design sketch)
export interface SaveDataV1 {
  version: 1;
  settings: {
    graphicsProfile: 'auto' | 'low' | 'medium' | 'high';
    volumes: { master: number; music: number; sfx: number };  // 0..1
    autoAccelerate: boolean;   // reserved for V2 manual touch throttle; always true in V1
    reducedFlash: boolean;
  };
  wallet: {
    pursuitPoints: number;
  };
  stats: {
    bestDistanceM: number;
    bestScore: number;
    bestCombo: number;
    totalRuns: number;
    totalDistanceM: number;
    totalNearMisses: number;
    totalTakedowns: number;
  };
  garage: {
    selectedCarId: 'pursuit_gt';
    ownedCarIds: ['pursuit_gt'];
  };
  flags: {
    howToPlaySeen: boolean;
  };
}
```

### 16.3 Rules

- Storage key: `highway-pursuit:save`. One JSON object.
- Load sequence: read → `JSON.parse` → validate types and ranges → if `version` is missing or
  invalid, fall back to defaults. Unknown future versions are kept untouched and the game
  starts with defaults in memory (do not overwrite an unknown newer save).
- If parsing fails, copy the raw string to `highway-pursuit:save.corrupt` (best effort) and
  start with defaults.
- Migrations: `migrate(raw)` switch on `version`. V1 only has version 1. Every future schema
  change adds a migration and bumps the version.
- Writes are debounced (about 250 ms) and wrapped in try/catch. If `localStorage` is
  unavailable (private mode, quota), the game keeps working with in-memory state and shows
  a small "Progress may not be saved" note in Settings.
- When data is written: settings change (immediately, debounced), run end (stats, bests,
  wallet), how-to-play seen flag, reset (writes defaults).
- The save is not written mid-run. Closing the tab during a run loses that run.

---

## 17. Mobile Input Handling

- Detection: `matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0` →
  shows touch controls and picks the Low default profile.
- Touch controls (`TouchControls.tsx`) are DOM buttons in the HUD layer. They call a small
  `TouchInputController` created by the engine and passed to React through the bridge:
  `setSteerLeft(bool)`, `setSteerRight(bool)`, `setBrake(bool)`, `setNitro(bool)`,
  `setHandbrake(bool)` (the Drift button).
  (This is the one UI → engine input path; it writes to `TouchSource`, nothing else.)
- Pointer Events only (`pointerdown`, `pointerup`, `pointercancel`, `pointerleave`), each
  button tracks the `pointerId` that pressed it, so steering while holding nitro with the
  second thumb works. `setPointerCapture` keeps the release reliable.
- Steering: two buttons left/right (hold). Steering is digital; `PlayerVehicle` smoothing
  makes it feel analog.
- **V1 touch controls always auto-accelerate.** `TouchSource` reports `throttle = 1` at all
  times. Brake, steering, Drift (handbrake) and nitro change the other inputs only. Touch
  has no throttle button in V1, because a manual throttle would crowd the layout.
- The Settings screen shows "Auto-accelerate" as a **disabled toggle with a note** ("Touch
  controls accelerate automatically in V1"). The `autoAccelerate` field stays in the save
  schema for a future manual-throttle option (V2). Desktop keyboard always uses manual
  throttle.
- Landscape-first: a `matchMedia('(orientation: portrait)')` listener in the UI pauses the
  run and shows the rotate overlay when touch-primary and portrait.
- Safe areas: `env(safe-area-inset-*)` padding on the HUD and controls.
- `contextmenu` is prevented on the game surface (long-press menu on Android).

---

## 18. Asset Loading Architecture

### 18.1 Manifest (implemented in Phase 1)

```ts
// src/game/assets/AssetManifest.ts
export interface AssetEntry {
  id: string;
  kind: 'model' | 'texture' | 'audio';
  /** Relative URL, resolved against the page URL so sub-folder hosting works. */
  url: string;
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
export const PROCEDURAL_ASSETS = [ /* traffic_*, highway_segment_kit, ... */ ];
export const PROCEDURAL_FALLBACKS = ['player_pursuit_gt', 'police_interceptor'] as const;
```

- Source, author, licence, attribution, modifications and rejected candidates for both GLBs
  are recorded in `docs/ASSET_LICENSES.md`; `public/assets/CREDITS.md` lists all credits.
- Everything except the two vehicle GLBs is original procedural geometry or canvas textures
  built in code; fonts are handled by CSS (`public/fonts/`). No audio files exist (Web Audio
  synthesis).

### 18.2 Loader flow

```mermaid
sequenceDiagram
    participant UI as Loading screen
    participant GE as GameEngine
    participant AL as AssetLoader
    participant GM as GltfModel
    participant PV as PlayerConceptVisual
    GE->>AL: load() reads all ASSET_MANIFEST entries
    AL->>AL: fetch(url) + ReadableStream progress (player, then police)
    AL-->>GE: progress (loaded / total bytes)
    GE-->>UI: snapshot.loading = { progress, label: 'Loading vehicles...' }
    AL-->>GE: ArrayBuffers by id
    GE->>GM: parseGltfModel(player buffer)
    GM-->>GE: THREE.Group (GLTFLoader.parseAsync)
    GE->>PV: new PlayerConceptVisual(model, ...)
    GE->>GM: parseGltfModel(police buffer)
    GM-->>GE: THREE.Group
    GE->>GE: police.useGltfModel(model) swaps every pooled police visual (shared geometry)
    GE->>GE: swap visuals, keep physics bodies, phase = menu
    Note over GE,PV: On fetch/parse error: dev warning, keep the procedural vehicle
```

Files: `AssetLoader.ts` (fetch, stream progress, cache Map, `has(id)`, `failed[]`,
`dispose()`), `GltfModel.ts` (`parseGltfModel(buffer)` wrapping `GLTFLoader.parseAsync` from
`three/examples/jsm/loaders/GLTFLoader.js`), `PlayerConceptVisual.ts` (material mapping by
material name, wheels, lamps, damage decals, blob shadow, `dispose`),
`PoliceInterceptorVisual.ts` + `PoliceModelResource` (shared geometry per pooled unit,
material mapping by mesh name, rotating wheels, light bar, door livery, `dispose`).

### 18.3 Rules

- Both vehicle GLBs have procedural fallbacks (`PROCEDURAL_FALLBACKS`). If a fetch or parse
  fails, the engine logs a dev warning, keeps that procedural visual and continues to the
  menu (the loading screen never sticks). `getDebugState()` reports `player.visual` and
  `world.policeVisual` as `'gltf'` or `'procedural'`.
- Loading shows real byte progress and waits until `assetsSettled`; the menu appears after a
  short minimum display time. `getDebugState().player.visual` reports `'gltf'` or
  `'procedural'`.
- No duplicate downloads: `AssetLoader` caches parsed buffers by id and reports a monotonic
  progress value. `AssetLoader.dispose()` runs in `GameEngine.dispose()`.
- The visual model is separate from physics: collision size, speed, handling and the fixed
  60 Hz step come from `balance.ts` and `PlayerVehicle`; the GLB only drives what is drawn.
- No runtime loading during a run. Restart reuses everything already in memory.
- File paths are relative (`./assets/...`) so the build works on static hosts and portal
  packaging (`import.meta.env.BASE_URL`).
- **Adding an asset:** (1) put the file under `public/assets/...`; (2) add an `AssetEntry`
  (id, kind, relative url, credit, licence) to `ASSET_MANIFEST`; (3) record source, author,
  licence, modifications and restrictions in `docs/ASSET_LICENSES.md` and `CREDITS.md`;
  (4) load it through `AssetLoader` and parse it with the matching parser; (5) dispose all
  geometries, materials and textures in the owning visual/system; (6) add a fallback if the
  asset is needed before the menu. Player model regeneration:
  `node scripts/optimize-player-model.mjs <CarConcept.glb> public/assets/models/player_pursuit_gt.glb`.

---

## 19. Error Handling and Edge Cases

| Case | Handling |
| --- | --- |
| WebGL 2 not available | Show a static DOM message "WebGL 2 is required" with browser advice; do not start the engine |
| WebGL context lost | `preventDefault`, pause the run, show overlay with Reload button |
| Tab hidden during run | Auto-pause; suspend audio context |
| Window blur | Clear all keys |
| `localStorage` blocked | In-memory state, note in Settings |
| Corrupt save | Defaults; raw copy kept under `.corrupt` key |
| Audio blocked | Silent mode, no errors shown to the user |
| Asset load failure | Placeholder geometry; warning in dev |
| Device pixel ratio changes (moving window to another monitor) | `resize` handler re-reads `devicePixelRatio` |
| Orientation change during run (mobile) | Portrait → pause + rotate overlay; landscape → show resume countdown |

---

## 20. Testing Strategy

| Layer | Method |
| --- | --- |
| Pure logic: `VehicleBody` step, collision SAT and damage rules, `ScoreSystem`, `SaveManager` validate/migrate, `Rng`, police state transitions (as pure functions), difficulty director | Vitest unit tests (run with `npm test`) |
| Rendering, input feel, audio, layout | Manual checklist per phase in the phase report (the developer plays on desktop and, from Phase 8, on a real phone) |
| Performance | Debug overlay (`?debug=perf`) and the test protocol in `PERFORMANCE_PLAN.md` Section 9 |
| Regression | Re-run the earlier phase acceptance checks that touch changed modules |

Tests are written for logic that has clear inputs and outputs. Do not write tests for
Three.js rendering or DOM layout in V1. No end-to-end browser test suite in V1.

Phase 2: 16 test files, 113 tests. `DrivingPhysics.test.ts` adds 18 tests for acceleration
and top speed, braking, reverse, steering at low/medium/high speed, turning radius versus
speed, lateral grip and momentum, drift initiation and recovery, fixed-step stability,
collisions/road boundaries, and non-finite guards. Vehicle and collision tests cover the new
state, handbrake, rotated player collider and world-velocity closing speed.

Phase 2.1: 17 test files, 127 tests. `VehicleCollision.test.ts` adds 14 physical collision
tests: head-on, rear-end, side, diagonal/glancing yaw, maximum closing speed, separation,
velocity and momentum transfer, heading response, police movement/recovery instruction,
persistent-overlap prevention, mid-step swept detection, non-finite guards, repeated-contact
stability and damage bounds, and barrier/traffic regression checks.

Phase 2.2: 18 test files, 141 tests. `VehicleDent.test.ts` loads the real player and police
GLBs and adds 14 tests that inspect actual vertex positions, normals, bounds and dent records:
qualifying dent, dent near the contact point, depth/radius increase with strength, direction-
aligned location, accumulation, previous dents retained, exact fresh-run reset, protected
parts untouched, shared source geometry unmodified, no damage sharing between instances,
valid bounded geometry after repeated hits, no NaN/infinite vertices, weak-hit limits, and
collision-normal-to-local dent event generation.

---

## 21. Build and Deployment Architecture

- `npm run dev` — Vite dev server with HMR on `http://localhost:5173`.
- `npm run build` — type-check (`tsc -b`) + Vite production build to `dist/`.
- `npm run preview` — serves `dist/` locally.
- `npm test` — Vitest (pure logic tests).
- `npm run lint` — ESLint.
- Vite config: `base: './'` so the build can be hosted in a subfolder or zipped for a
  portal. Target: modern evergreen browsers (ES2020+). No source maps in the public deploy.
- Deployment target (Phase 9): a static host. Primary: GitHub Pages (build artifact). The
  same `dist/` folder works on Netlify, Cloudflare Pages or itch.io HTML5 upload. No server
  code, no environment variables, no secrets in the client.
- Repository: one repository for the project, `main` is always working. Commit style:
  short imperative subject. Phase work is kept in small commits.

---

## 22. Module Responsibility Summary

| Module (planned path) | Responsibility | Talks to |
| --- | --- | --- |
| `src/main.tsx`, `src/app/App.tsx` | Mount React, create the engine, show the screen for the current phase | bridge |
| `src/app/screens/*` | Menu, Garage, Settings, HowToPlay, Loading, HUD, Pause, GameOver, Rotate, ContextLost | UI store, bridge commands |
| `src/app/components/*` | Button, Panel, Slider, StatBar, Speedometer, NitroBar, DamageBar, icons | — |
| `src/app/store/useGame.ts` | `useSyncExternalStore` hooks and selectors | bridge |
| `src/shared/*` | Types shared by UI and engine: snapshot, HUD, save, profiles, bridge interface | — |
| `src/game/GameEngine.ts` | Facade: owns subsystems, phase machine, command handling, snapshot publishing, dispose | all engine modules, bridge |
| `src/game/core/GameLoop.ts` | RAF, accumulator, fixed steps, render call, visibility handling | GameEngine |
| `src/game/core/EventBus.ts` | Typed internal events for gameplay facts | Score, Audio, FX |
| `src/game/core/Rng.ts` | Seeded random numbers (mulberry32) | spawners, visuals |
| `src/game/config/balance.ts` | All gameplay constants | everything in gameplay |
| `src/game/config/graphicsProfiles.ts` | Low/Medium/High settings | Renderer, AdaptiveResolution, spawners |
| `src/game/render/Renderer.ts` | WebGLRenderer, resize, pixel ratio, context loss | GameEngine |
| `src/game/render/AdaptiveResolution.ts` | Frame-time monitor and resolution scale | Renderer, PerfSnapshot |
| `src/game/render/CameraRig.ts` | Chase camera, FOV, shake | PlayerVehicle, settings |
| `src/game/render/Lighting.ts`, `SkyDome.ts`, `Materials.ts` | Lights, sky, shared materials | Highway, vehicles |
| `src/game/render/PerfOverlay.ts` | In-canvas/DOM debug overlay when enabled | PerformanceMonitor |
| `src/game/world/HighwayManager.ts`, `HighwaySegment.ts`, `SceneryFactory.ts` | Legacy V1 endless highway (kept in the repo, no longer wired into `GameEngine`; replaced by `WorldManager`) | — |
| `src/game/world/WorldManager.ts` | Phase 3 open world: owns the graph, materials, placements, chunk streaming, ground sampling and bounds, render anchor, night state, debug info | GameEngine, Traffic, Police |
| `src/game/world/roadGraph.ts` | Pure road graph: spline edges, junctions, layer-aware nearest search, Dijkstra routes, validation | sikarMap, Traffic, Police, tests |
| `src/game/world/sikarMap.ts`, `sikarTerrain.ts` | Sikar-inspired map data: regions, 131 nodes, 181 edges, landmarks, turbines, spawn, destinations, construction narrowing, terrain height | roadGraph, WorldManager, tests |
| `src/game/world/worldChunks.ts` | Pure 400 m chunk math: coord, key, distance, active/visible/unload sets | WorldManager, tests |
| `src/game/world/sikarWorldStatic.ts`, `sikarWorldChunks.ts`, `sikarWorldPlacements.ts`, `sikarWorldGeometry.ts`, `sikarWorldMaterials.ts`, `sikarWorldTextures.ts` | Chunk visual builders: terrain, roads, buildings, landmarks, signs, barricades, turbines (rotating rotors), materials and canvas textures | WorldManager |
| `src/game/vehicles/VehicleBody.ts` | Arcade motion math; optional `BodyBounds` for road-graph lateral limits and construction barricades | Player, Traffic, Police |
| `src/game/vehicles/PlayerVehicle.ts` | Player state and rules | InputManager, Collision, Score |
| `src/game/vehicles/VehicleVisual.ts`, `VehicleFactory.ts` | Visual car instances, placeholder or GLB, animations | pools, renderer |
| `src/game/vehicles/VehicleDent.ts`, `VehicleScars.ts` | Per-instance body vertex deformation, contact-local helpers, pooled scratch detail and exact reset | PlayerConceptVisual, PoliceInterceptorVisual, CollisionSystem, GameEngine |
| `src/game/systems/TrafficSystem.ts` | Traffic pool (sedan, van, truck, auto, bike), graph edge walking in the left-hand lane, junction choice, spawning/despawning around the player | roadGraph, WorldManager, Director, Collision |
| `src/game/systems/PoliceSystem.ts`, `PoliceUnit.ts` | Police pool, state machine, graph route following (Dijkstra + pure pursuit, layer-aware, traffic avoidance), spawning behind on the graph | roadGraph, Player, Traffic, Director, Collision |
| `src/game/systems/CollisionSystem.ts` | Broadphase, SAT, resolution rules, contact events | Player, Traffic, Police, Score |
| `src/game/systems/ScoreSystem.ts` | Score, combo, near misses, takedowns, HUD snapshot, run summary | facts, Player, SaveManager |
| `src/game/systems/DifficultyDirector.ts` | Pursuit stage, traffic/police targets, tier ramp | Traffic, Police |
| `src/game/systems/InputManager.ts`, `KeyboardSource.ts`, `TouchSource.ts` | Raw input capture, merging | Player, GameEngine |
| `src/game/systems/ParticleSystem.ts` | Pooled particles and effects | Renderer, facts |
| `src/game/systems/audio/*` | AudioEngine, synth voices, one-shots, music | GameEngine, loop params |
| `src/game/save/SaveManager.ts` | Load, validate, migrate, write, reset | localStorage, GameEngine |
| `src/game/assets/AssetLoader.ts`, `AssetManifest.ts` | Load, normalize, placeholder fallback, progress | GameEngine |

Communication rules:

- Modules inside `game/` may import types from `shared/` and constants from `config/`.
- Systems do not import React or the DOM (except input, renderer, save storage, audio).
- Gameplay systems communicate through typed facts on the `EventBus` and through direct
  calls from the fixed update order. No module polls another module's private state.
- Only `GameEngine` talks to the `GameBridge`.

---

## 23. Technical Risks and Open Questions

| Risk / question | Notes | Decision point |
| --- | --- | --- |
| Three.js shader compile hitch on first frames | Mitigated with `renderer.compile` during loading; the Phase 2.1 dusk stall from toggling lights is fixed by keeping the light count constant. A first-frame HUD paint stall at run start remains browser-side (engine render is about 2 ms in that frame) | Phase 2 |
| Material choice for road (Lambert vs Standard) | Decide by measurement in Phase 6 | Phase 6 |
| Exact hand-over between Traffic and Police avoidance and the player's lane | Tune in Phase 5 | Phase 5 |
| Touch steering: two buttons vs drag strip | Default two buttons; test feel in Phase 8; the `TouchSource` interface hides the choice | Phase 8 |
| Music delivery format (OGG vs WebM/Opus vs MP3) | Safari support matters; pick after testing | Phase 6/7 |
| Whether `renderer.compile` should include the player car only or all pooled visuals | Measure in Phase 6 | Phase 6 |
| Dent normal rebuild cost on lower-end devices | Phase 2.2 limits normals to vertices touching moved triangles and inflates bounds once; measured 1.5 ms average / 4 ms max per dent on the reference integrated GPU. Low-profile dent costs and other browsers were not profiled separately | Re-check if a slow device reports collision hitches |
| Open-world chunk build cost while driving fast | Phase 3 builds at most 2 chunks per 0.2 s update (8 on reset); measured Medium 60 FPS, p99 17.3 ms, worst 18.0 ms at the spawn highway. Long cross-map drives at Low profile and on slower machines were not profiled separately | Re-check if a slow device reports streaming hitches |

---

## 24. Phase 3 Open World (Sikar) Architecture

The endless `HighwayManager` track is replaced in `GameEngine` by `WorldManager`. The
world is data-driven from a road graph, rendered in streamed chunks, and still uses the
player-anchored world group, so player physics, camera, collision, audio, UI, day/night,
profiles, save data and GLBs keep their existing contracts. Full map description, sources
and uncertainties: [MAP_DESIGN.md](MAP_DESIGN.md).

### 24.1 Road graph (`roadGraph.ts`, `sikarMap.ts`)

- `RoadNetwork` is pure data (no Three.js): nodes `{id, x, s, y, region, name?, junction?}`
  and edges `{id, from, to, cls, width, lanes, speed, layer, condition, divided, sidewalk,
  curve?, constructionSide?, noTraffic?, name?}`. Edges are straight lines or quadratic
  Bézier curves sampled analytically by arc length, so joins at shared nodes are smooth.
- `nearest(x, s, yNow)` returns the closest edge sample and is **layer-aware**: it scores
  edges by horizontal distance plus the elevation difference to `yNow`, so a flyover deck
  at 6.5 m and the ground road below are distinct surfaces for the same `(x, s)`.
- `findRoute(fromEdge, toEdge)` runs Dijkstra with cost `length × CLASS_ROUTE_COST / speed`
  and skips dirt / `noTraffic` edges. Traffic and police use it for junction choices and
  pursuit routes.
- `sikarMap.ts` defines 131 nodes, 181 edges, 11 region ids, 16 landmarks, 9 wind turbines,
  the spawn (`PLAYER_SPAWN`) and 16 destinations. `lateralRangeForEdge(edge)` gives the
  drivable lateral range: road half width plus a class-dependent shoulder, narrowed by one
  lane on the closed side for `condition: 'construction'` edges.

### 24.2 World manager (`WorldManager.ts`, `worldChunks.ts`, `sikarWorld*.ts`)

- **Static chunk streaming:** the map is split into 400 m square chunks. Each chunk has
  precomputed geometry/material groups built lazily on first need and cached. Per 0.2 s
  update at most 2 chunks are built; `reset()` builds up to 8 immediately. Radii are
  `fogFar + 110` (visible), `fogFar + 200` (load) and `fogFar + 420` (unload); density is
  0.5 / 0.85 / 1.0 for Low / Medium / High. Chunks hold scenery only; the road graph is
  always complete.
- **Ground sampling:** `sampleGround(x, s, yNow, out)` scans graph edges within 48 m,
  chooses the edge closest in elevation, and fills a reusable `GroundSample` (found,
  edgeId, roadClass, region, x, s, y, heading, nx, ns, lateral, min, max, width,
  construction, broken, distance). `toBounds(sample)` converts it to a `BodyBounds` for
  the player's physics and collision steps.
- **Render anchor:** `setAnchor(x, s, y)` sets the world group position to
  `(-x, -y, +s)` after the existing `(x, s, y) → (x, y, -s)` mapping. Traffic and police
  render positions subtract the interpolated player `(x, s, y)`. Rotor meshes named
  `turbine-rotor-*` spin in `update()`.
- **Time of day:** `setNight(factor)` switches solid emissive amber lamp/sign materials
  and dims signs for the night palette; the existing `Lighting`/`SkyDome`/env-map pipeline
  is untouched.

### 24.3 Vehicles on the road graph

- **`VehicleBody.driveStep`** accepts an optional `BodyBounds` (`x, s, nx, ns, min, max`).
  When present, lateral position is measured against the road normal and clamped/bounced
  at `min`/`max` with a normal-aware impulse (construction barricades, deck parapets).
  When absent, the legacy ±`BALANCE.road.lateralLimit` path runs unchanged, so old unit
  tests and behaviour are preserved. `PlayerVehicle.step(dt, input, bounds?)` and
  `CollisionSystem.setPlayerBounds(bounds | null)` forward the per-step ground bounds.
- **`TrafficSystem`** keeps 12 pooled slots (4 sedan, 2 van, 2 truck, 3 auto, 1 bike) with
  weights in `BALANCE.traffic.types`. A slot stores `edgeId`, arc-length progress and lane
  offset; each step it advances along the edge at its speed, steers to the lane offset
  (left-hand side, negative right-normal), and on reaching the end picks a random onward
  edge at the node (avoiding dirt, unfinished lanes and U-turns). Slots spawn ahead or
  around the player on valid edges and despawn beyond 540 m. Views expose `x, s, y,
  heading, yaw, vx, vs, edgeId` for collision and rendering. `collectNearMisses` works in
  the player-heading frame.
- **`PoliceSystem`** stores a current route (`findRoute`), a route index and a lookahead
  point for pure-pursuit steering. Routes are recomputed every 0.45–0.7 s or when the
  player moves more than 28 m from the route target. Each step re-snaps the unit to the
  road at its current elevation (`unit.y`), follows the route, avoids traffic and keeps
  the existing state machine, damage, impact, dent, push, slow and recovery APIs. Spawn
  places units behind the player on the nearest road edge with a lane offset.
- **No-NaN guarantees:** ground samples and bounds are finite by construction; a unit test
  drives the player through junctions and flyover ramps, and the browser checks assert
  finite state after construction driving and at every region.

### 24.4 Debug and test surface

- `GameEngine.getDebugState()` adds `player.odometer`, traffic `y/heading/edgeId` and
  `world { region, edgeId, groundY, lateral, lateralMin, lateralMax, construction,
  loadedChunks, visibleChunks, loadedTriangles }` (shown in the `?debug=perf` overlay).
- Unit tests: `roadGraph.test.ts` (20 tests) and `worldSystems.test.ts` (9 tests). Total
  suite: 20 files, 170 tests.
- Production browser checks A–N (hardware WebGL, headless Chrome 1280 × 720): 14/14
  passed, 60 FPS on Low/Medium/High, p99 ≤ 17.3 ms; results, measurements and screenshots
  are listed in `MAP_DESIGN.md` §8.
