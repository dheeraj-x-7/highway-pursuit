# Phase 2 — Driving Physics and Vehicle Feel

Status: implemented, tested and browser-verified on 2026-12-31.

## 1. Root cause of the straight-line feel

The old `VehicleBody` had no heading, angular velocity or momentum. Steering wrote
`lateralVelocity = steerAmount * maxLateralSpeed * speedRatio` directly and moved `x`
sideways. The lateral response grew with speed, so the car slid sideways instead of turning.
Visual yaw was cosmetic and did not change the path or the collision box. Acceleration and
braking were simple clamps with a low-speed crawl floor, so the car could not reverse.

## 2. Physics architecture

The new model in `src/game/vehicles/VehicleBody.ts` is a lightweight 2D bicycle model in
world and local velocity. It runs in the existing fixed 60 Hz step, allocates nothing in the
frame loop and uses no physics library.

- State: `x`, `s`, `heading`, `prevHeading`, `speed` (forward), `lateralVelocity`, `angularVelocity`, `steeringAngle`,
  `longitudinalAccel`, `lateralAccel`; getters for world velocity, ground speed, track speed
  and slip angle.
- Forward motion: tapered acceleration toward top speed, braking, coast rolling resistance
  and quadratic drag, nitro overspeed and reverse after braking. Reverse speed is 12 m/s.
- Turning: steering angle changes with speed. The bicycle formula `yawTarget = speed * tan(steerAngle) / wheelbase`
  sets the yaw target, limited by lateral acceleration (`maxLateralAccel = 9 m/s²`, drift limit 5.5).
  The limit creates natural understeer when a corner is taken too fast.
- Lateral grip: local lateral velocity decays each step with grip (10 normal, 2.2 handbrake).
  This gives momentum, controlled slide when grip is exceeded and smooth recovery.
- Handbrake: lowers grip, boosts yaw by 1.6, adds deceleration of 6 m/s² and locks rear wheels
  for visuals. Release restores grip quickly, so counter-steer recovers the car.
- Road edges: outward heading/velocity speed scrub, edge cancel, inward bounce (`edgeBounce = 0.6`),
  and the existing barrier damage, sparks and popups remain.
- Safety: non-finite states reset or clamp to finite values; speed, yaw and steering are bounded.

### Central handling configuration

All values are in `HANDLING` in `src/game/config/balance.ts`:

| Group | Values |
| --- | --- |
| Speed | max 66.7 m/s, nitro 83.3 m/s, reverse 12 m/s |
| Acceleration | 8.6 m/s², nitro 14, taper 10, minimum 1.0, overspeed decel 22 |
| Braking / coast | braking 18 m/s², reverse accel 7.5, rolling 0.4, drag 0.0008 |
| Steering | wheelbase 2.72 m, max angle 0.55 rad, speed range 25–190 km/h, high-speed factor 0.26 |
| Steering response | steer 0.18 s, return 0.10 s, angle response 0.06 s |
| Grip / yaw | lateral grip 10, drift grip 2.2, lateral accel 9 / 5.5, yaw response 0.11 / 0.08, handbrake boost 1.6, handbrake decel 6 |
| Low speed / edges | min steer speed 0.6 m/s, edge scrub 0.35, edge bounce 0.6 |

## 3. Controls and handling results

- Desktop: `W/ArrowUp` accelerate, `S/ArrowDown` brake and reverse, `A/D/ArrowLeft/ArrowRight`
  steer, `Space` handbrake/drift, `Shift` nitro, `Escape/P` pause.
- Mobile: touch gains a **Drift** button. Touch still auto-accelerates and has Brake, Steering
  and Nitro.
- Low speed: steering is responsive and tight (about 8.4 m turning radius at 31 km/h in the
  browser check).
- Medium speed: stable lane changes, visible weight and a larger radius (about 127 m at 118 km/h).
- High speed: steering angle is reduced and yaw is capped by lateral acceleration. A full
  steering input without braking gives a large radius (about 331 m at 198 km/h): the car
  understeers and needs braking before a tight corner. Lane changes still work (about 403 m
  radius at 216 km/h).
- Drift: holding handbrake and steering at about 87 km/h gave 73 km/h, 0.325 rad heading,
  −0.24 rad slip and 4.8 m/s lateral speed. A short drift then counter-steer recovered to
  0.017 rad slip and 0.45 m/s lateral speed while staying on the road.

## 4. Visual and camera feedback

- **Vehicle body** (`PlayerConceptVisual.ts`, `VehicleVisual.ts`): root rotation follows
  `-heading`; body roll follows lateral acceleration; pitch follows longitudinal acceleration;
  a small suspension offset compresses and rebounds; damage sag is added, not replaced.
- **Wheels:** inspected the player GLB hierarchy (root `WheelFrontL`, `WheelFrontR`,
  `WheelRearL`, `WheelRearR`). Front wheels steer by `-steeringAngle`; all wheels roll by
  distance travelled / wheel radius; rear wheels stop rolling under handbrake. The procedural
  fallback uses the same outputs. Browser check during a turn: heading 0.1043 rad, root
  rotation −0.0954 rad (render interpolation), front wheel rotation −0.4968 rad =
  `-steeringAngle`, rear steering 0, all wheel roll −37.19 rad, chassis roll 0.028 rad and
  pitch 0.026 rad.
- **Chase camera** (`CameraRig.ts`): follows a blend of heading and travel direction
  (`velocityYawBlend = 0.3`, `yawTimeConstant = 0.16 s`), keeps the orbit factor, adds restrained
  speed pull-back (`speedPullBack = 0.45`) and keeps the existing FOV, shake and menu behavior.
- **Effects and audio:** tyre smoke and screech are driven by real lateral slip and handbrake
  state, not by steering input alone. Near misses use track speed; the HUD and audio use
  ground speed.

## 5. Important files

- `src/game/config/balance.ts` — `HANDLING` configuration.
- `src/game/vehicles/VehicleBody.ts` — 2D bicycle model, grip, drift, reverse, edge handling, sanitization.
- `src/game/vehicles/PlayerVehicle.ts` — handbrake/nitro, barrier bounce, speed scaling.
- `src/game/GameEngine.ts` — input, visual, camera, particle, audio and debug wiring.
- `src/game/vehicles/PlayerConceptVisual.ts`, `VehicleVisual.ts` — physics-driven body and wheels.
- `src/game/render/CameraRig.ts` — heading and travel-direction chase camera.
- `src/game/systems/CollisionSystem.ts` — rotated player collider and world-velocity closing speed.
- `src/game/systems/PoliceSystem.ts` — `PlayerView.heading` added; pursuit unchanged.
- `src/game/systems/InputManager.ts`, `TouchSource.ts`, `TouchControls.tsx`, `HowToPlay.tsx` — Space handbrake, Shift nitro, touch Drift.
- `src/game/systems/ParticleSystem.ts`, `AudioEngine.ts`, `config/effects.ts`, `config/audio.ts` — slip-based feedback.
- Tests: `DrivingPhysics.test.ts` (new), `VehicleBody.test.ts`, `PlayerVehicle.test.ts`, `CollisionSystem.test.ts`.

## 6. Automated tests

`npm run lint` passed, `npm run build` passed, `npm test` passed: **16 files, 113 tests**.
`DrivingPhysics.test.ts` has 18 tests covering the 11 required areas: acceleration and top
speed, braking, reverse, low/medium/high steering, turning radius versus speed, lateral grip
and momentum, drift initiation, drift recovery, fixed-step stability, collisions and road
boundaries, and NaN/infinite guards.

## 7. Browser verification

Automated headless Chrome 1366 × 768 with real hardware WebGL (not SwiftShader):
`ANGLE (AMD, AMD Radeon (TM) Graphics (0x000015E7) Direct3D11 vs_5_0 ps_5_0, D3D11)`,
WebGL 2.0. Keyboard input was injected by Puppeteer. This is automated browser verification,
**not** human gameplay feel testing.

Dev build with debug state (`?debug=perf`) checked all 11 scenarios:

| Scenario | Result |
| --- | --- |
| Straight low speed | 22.2 km/h, forward 6.16 m/s, lateral 0, heading 0 |
| Tight low-speed turn | 30.8 km/h, heading 0.212 rad, yaw 1.024 rad/s, radius 8.4 m |
| Medium lane change | 87 → 118 km/h, x +3.0 m, heading 0.135 rad, radius 127 m, no damage |
| High-speed lane change | 180 → 216 km/h, x 4.29 m (inside 4.6 m limit), radius 403 m, no damage |
| Sharp high-speed turn, no brake | 198 km/h, heading 0.078 rad only, radius 331 m (understeer) |
| Brake before corner | 180 → 91 km/h, then turn at 109 km/h, heading 0.146 rad, radius 99 m |
| Handbrake drift | 87 → 73 km/h, heading 0.325 rad, slip −0.24 rad, lateral −4.8 m/s, handbrake true |
| Drift recovery | Mid: slip −0.145 rad; recovered: slip 0.017 rad, lateral 0.45 m/s, x 2.71 m, no barrier hit |
| Reverse | −41 km/h at s = −8.7 m; reversed steering radius 16.3 m; then forward 27.9 km/h |
| Boundary hit | HUD `BARRIER -6%` and `BARRIER CONTACT`; damage 94.3; x bounced inward from 4.13 to 3.96 m |
| Police pursuit | Active unit stayed in attacking/recovering/pursuing states; nearest dropped to 8.7 m; player damage dropped to 0 during a long sample; GLBs stayed `gltf` |

Production build (`npm run preview`, `?debug=perf`): How to Play shows `Space` handbrake/drift
and `Shift` nitro. Production runs confirmed throttle (0 → 61 km/h), steering and braking
(72 → 36 km/h), day, night and drift captures. Production FPS over 8 s of representative
driving (traffic and one police unit, Medium profile, 58 km/h in the sample): **480 frames,
59.97 FPS, 16.64 ms average frame, p95 16.8 ms, worst 17.9 ms, 0 frames over 33.4 ms**.
HUD draw calls 157, triangles 461,535, sim step 0.30 ms. Night run: 60.0 FPS, 136 draw calls,
402,128 triangles. Both GLBs loaded with HTTP 200/304; no console errors, warnings, failed
requests or 4xx/5xx responses.

Screenshots in `docs/screenshots/phase2/` (genuine browser captures):
`gameplay-low-speed-turn.jpg`, `gameplay-drift-day.jpg`, `gameplay-drift-recovery.jpg`,
`gameplay-wheel-steer.jpg`, `gameplay-barrier-hit.jpg`, `gameplay-police-chase-day.jpg`,
`gameplay-night-corner.jpg`, `production-gameplay-day.jpg`, `production-night-corner.jpg`,
`production-drift-day.jpg`.

## 8. Limits and unverified items

- No human manual gameplay test of steering feel, drift difficulty or camera comfort was
  done. All gameplay input was scripted in headless Chrome.
- No short gameplay video was recorded; verification uses browser screenshots and numeric
  state logs.
- Touch controls (including the new Drift button) were not tested on a real phone or with
  real touch input. Real-device mobile FPS was not measured.
- Firefox, Edge and Safari were not tested.
- Long-session stability, all Low/High profile browser runs and adaptive resolution behavior
  under sustained gameplay load were not re-measured in this phase.
- Police pursuit was verified by state logs and damage changes; the screenshot with police
  visible was taken after a traffic hit, so it is a chase scene, not a clean pursuit capture.
