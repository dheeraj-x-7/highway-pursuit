# Highway Pursuit — Game Design Document

Status: Design baseline for V1; driving model updated in Phase 2; open-world map added in Phase 3
Last updated: 2027-01-02

This document describes what Highway Pursuit is, how V1 plays, and which rules drive the game.
It agrees with `TECHNICAL_ARCHITECTURE.md`, `VISUAL_DESIGN.md`, `PERFORMANCE_PLAN.md` and
`DEVELOPMENT_ROADMAP.md`. If a rule changes, update this file and the related files together.

---

## 1. Vision

**Highway Pursuit** is a browser-based 3D arcade police chase game. The player drives a metallic
blue sports car down a three-lane highway at sunset. Police interceptors chase from behind and
try to ram the car. Civilian traffic blocks the lanes ahead. The player steers, brakes and uses
nitro to stay alive as long as possible. The run ends when the car's damage reaches zero.

| Item | V1 decision |
| --- | --- |
| Genre | 3D arcade racing / police chase (endless runner structure) |
| Platform | Desktop browsers and mobile browsers (WebGL 2 required) |
| Camera | Third-person chase camera |
| Look | Realistic-stylized 3D |
| Mode | One mode: **Endless Pursuit** |
| Session length | 1–4 minutes per run (target) |
| Input | Keyboard on desktop, touch on mobile |

### 1.1 Design pillars

1. **Easy to start, hard to master.** The car accelerates forward, steers across three lanes,
   and brakes. A new player can play in 10 seconds. Surviving past 3,000 m takes skill.
2. **Fast and readable.** The player must read traffic and police at high speed. The field of
   view is always clear, and danger is visible before it arrives.
3. **Tense but fair.** Every crash has a cause the player could see. There are no unavoidable
   walls of traffic.
4. **Runs well on normal hardware.** The game must hold 45–60 FPS on the development laptop
   with integrated Radeon graphics (see `PERFORMANCE_PLAN.md`).
5. **Small scope, high polish.** V1 ships one mode, one car, one highway and one police car type.
   It does not ship a garage economy, upgrades or extra modes.

---

## 2. V1 Scope

### 2.1 In scope for V1

- Main menu with Play, Garage, Settings and How to Play.
- One player car (metallic blue sports coupe). One player vehicle profile.
- One highway environment (sunset daytime, three lanes, endless, recycled segments).
- Basic traffic (sedans, vans, trucks) with constant-speed movement.
- Police pursuit with a small state machine, 1–3 active police cars.
- Arcade vehicle movement for the player (acceleration, braking, steering, nitro).
- Collision detection and damage. The run ends at zero damage.
- Nitro meter with gain and drain rules.
- Distance, score, combo multiplier and a soft currency (Pursuit Points).
- Pause screen, game-over screen, settings screen.
- Local save data in `localStorage` (settings, stats, currency, unlocks).
- Desktop keyboard controls and mobile touch controls.
- Responsive interface that works on desktop, tablet and phone screens.

### 2.2 Out of scope for V1

- Multiplayer (online or local) and real-time synchronization.
- Online accounts, cloud saves, leaderboards or any backend.
- Open-world or free-roam driving.
- Complex or realistic physics simulation.
- Ads, in-app purchases or any monetization.
- Additional modes (Time Attack, Career, Pursuit Survival).
- Additional cars, upgrades, paint shop or cosmetic economy.
- Day/night cycle or weather system.
- Gamepad support (planned as a future setting toggle, not V1).

Future features are listed in Section 14. They must not be started until V1 is complete and
approved.

---

## 3. Core Gameplay Loop

```mermaid
flowchart LR
    A[Main Menu] --> B[Start Run]
    B --> C[Drive: steer, brake, boost]
    C --> D[Traffic appears ahead]
    C --> E[Police chase from behind]
    D --> F[Steer around traffic / near miss]
    E --> G[Police ram or player rams police]
    F --> H[Gain score, combo, nitro]
    G --> I[Lose or deal damage]
    I -->|damage above zero| C
    I -->|damage reaches zero| J[Game Over summary]
    J --> K[Reward Pursuit Points, save stats]
    K --> A
```

Minute-to-minute rhythm:

- **0–20 s:** Learn the road. One police car closes in. Light traffic.
- **20–60 s:** Dodge traffic, build combo, spend nitro to open a gap or break past police.
- **60 s and later:** Two or three police cars. Denser traffic. The player balances nitro for
  escape against keeping nitro for ramming police.
- **End:** A crash chain drains the damage bar. The game-over screen shows distance, score,
  best score, Pursuit Points earned and a Retry button.

---

## 4. Controls

### 4.1 Desktop keyboard (V1)

| Action | Primary key | Alternate key |
| --- | --- | --- |
| Accelerate | `W` or `ArrowUp` | — |
| Brake / reverse | `S` or `ArrowDown` | — |
| Steer left | `A` or `ArrowLeft` | — |
| Steer right | `D` or `ArrowRight` | — |
| Handbrake / drift | `Space` | — |
| Nitro | `Shift` | — |
| Pause / resume | `Escape` | `P` |
| Confirm in menus | `Enter` | — |

Rules:

- The game reads physical key codes (`event.code`), so the layout works on different keyboards.
- Keys held down use the browser key state. The input manager clears all keys on window blur.
- Browser default actions for `ArrowUp`, `ArrowDown`, `Space` are blocked only while the game
  canvas has focus.

### 4.2 Mobile touch (V1)

Mobile is **landscape-first**. In portrait orientation during a run, the game pauses and shows
a "Rotate your device" overlay.

| Control | Position | Behavior |
| --- | --- | --- |
| Steering | Left thumb zone (two large buttons or a horizontal drag strip) | Hold left or right. Steering amount grows with hold time. |
| Accelerate | Automatic | The car accelerates without input. Touch has no throttle button in V1. |
| Brake | Right thumb, lower button | Hold to slow down. |
| Handbrake / drift | Right thumb, Drift button | Hold with steering to start a drift. |
| Nitro | Right thumb, upper button | Tap or hold to boost while nitro is available. |
| Pause | Top-right corner icon | Opens the pause screen. |

- Touch controls use Pointer Events with `pointerId` tracking so two thumbs work at the same time.
- Control zones are thumb-sized (minimum 64 × 64 CSS pixels) and avoid phone notches using
  safe-area insets.
- Touch controls are shown only when the device reports a coarse primary pointer (touch screen).

---

## 5. Game State Flow

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Menu : assets ready
    Menu --> Playing : Start Run (after short countdown)
    Playing --> Paused : Pause
    Paused --> Playing : Resume
    Paused --> Menu : Quit to Menu
    Playing --> GameOver : damage reaches zero
    GameOver --> Playing : Retry
    GameOver --> Menu : Main Menu
```

- **Loading:** Shows a progress bar while critical assets load. The menu appears when loading ends.
- **Countdown:** 3 seconds ("3, 2, 1, GO"). The car starts from rest on the center lane. Police
  and traffic spawn after the countdown.
- **Playing:** Simulation runs. The HUD shows speed, damage, nitro, distance, score and combo.
- **Paused:** The simulation stops. The renderer still draws the frozen frame. Resume continues
  with a 1-second "3, 2, 1" resume countdown so the player is not hit while reacting.
- **GameOver:** A short 0.6-second slowdown, then the summary screen. Stats and rewards are saved
  once at this point.

The game does not save a run in progress. Closing the tab during a run loses that run.

---

## 6. Player Vehicle Model (Arcade)

The player car uses a custom arcade model, not a physics engine (see ADR-002).

### 6.1 State (Phase 2)

- `x` — position across the road in meters (x = 0 is the center lane center).
- `s` — track position along the highway in meters.
- `heading` — vehicle heading in radians (0 points along the highway).
- `speed` — forward speed in the vehicle frame (m/s).
- `lateralVelocity` — sideways speed in the vehicle frame (m/s).
- `angularVelocity` — yaw rate in radians per second.
- `steeringAngle` — actual front wheel angle in radians.
- `damage` — 0 to 100. 100 means undamaged. 0 ends the run.
- `nitro` — 0 to 100.

### 6.2 Movement rules (Phase 2 arcade bicycle model)

- **Accelerate:** progressive acceleration tapers toward top speed. Nitro raises top speed and
  acceleration.
- **Coast:** rolling resistance plus quadratic drag slow the car naturally.
- **Brake / reverse:** braking is progressive. After the car stops, holding brake reverses up to
  the reverse speed. Direction changes never happen in one step.
- **Steer:** steering angle is reduced at high speed. Yaw follows `speed × tan(steerAngle) /
  wheelbase`, capped by maximum lateral acceleration. This gives responsive low-speed turns,
  larger high-speed radii and natural understeer when entering a corner too fast. Braking
  before a tight corner restores turning ability.
- **Grip and drift:** lateral grip resists sideways movement and keeps normal lane changes
  stable. Holding handbrake lowers rear grip, boosts yaw and slows the car. Slip becomes
  visible and recoverable; release handbrake and counter-steer to recover. Grip returns
  smoothly and the car does not spin during normal driving.
- **Road limits / barriers:** the car scrubs outward speed at the edge, bounces inward and
  keeps the existing barrier damage, popups, sparks and camera shake.
- **Collisions:** the player collider turns with heading. Closing speed uses world velocity.
- **Visual response:** body root follows heading; roll, pitch and suspension follow real
  acceleration; front wheels use the actual steering angle; wheel roll follows travel;
  rear wheels lock under handbrake. The chase camera follows heading and travel direction.

All tunable handling values live in `HANDLING` in `src/game/config/balance.ts`. Full values and
measured behaviour are in [PHASE2_DRIVING_PHYSICS.md](PHASE2_DRIVING_PHYSICS.md).

### 6.3 Key numbers

| Parameter | Value |
| --- | --- |
| Lane count | 3 |
| Lane width | 3.6 m |
| Lane centers (x) | −3.6 m, 0 m, +3.6 m |
| Asphalt width | 10.8 m (plus 1.5 m shoulders each side) |
| Drivable lateral limit | ±4.6 m from center |
| Normal top speed | 240 km/h (66.7 m/s) |
| Nitro top speed | 300 km/h (83.3 m/s) |
| Reverse speed | 43 km/h (12 m/s) |
| Acceleration | 8.6 m/s² (nitro 14) |
| Braking deceleration | 18 m/s² |
| Handbrake deceleration | 6 m/s² |
| Wheelbase | 2.72 m |
| Max steering angle | 0.55 rad |
| Steering reduction range | 25 km/h to 190 km/h, down to 0.26 factor |
| Lateral grip | 10 normal, 2.2 handbrake |
| Max lateral acceleration | 9 m/s² normal, 5.5 m/s² drift |
| Start damage | 100 |

---

## 7. Nitro

Nitro is the main risk-and-reward resource. It is used to escape police, to ram police, and
to earn bonus points for high-speed near misses.

| Rule | Value |
| --- | --- |
| Capacity | 100 |
| Start of run | 50 |
| Drain while active | 25 per second (a full meter burns for 4 s) |
| Minimum nitro to activate | 10 |
| Effect | Higher top speed, faster acceleration, wider FOV, exhaust flame, screen speed lines |
| Passive gain | None |
| Gain: near miss | +6 |
| Gain: police rammed (player hitting an active police car) | +10 |
| Gain: distance | +1 per 150 m travelled |
| Gain: police takedown | +10 |

Nitro stops automatically when the meter reaches 0 or the key is released. The meter cannot
go above 100; extra gain is lost, so players are encouraged to spend it.

---

## 8. Damage and Collisions

- Damage starts at 100. At 0 the run ends immediately (GameOver).
- Damage is one-way in V1. There is no repair in Endless Pursuit.
- Damage scales with the closing speed of the collision. A light touch costs less than a
  full-speed rear-end hit.

| Collision | Base damage to player | Other effect |
| --- | --- | --- |
| Player hits traffic vehicle | 18 (glancing) to 35 (high closing speed) | Speed drops to the traffic vehicle's speed or below. Combo resets. |
| Player hits police car (no nitro) | 8 to 15 | Both cars exchange momentum; player loses speed and can be deflected. Combo resets. |
| Player rams police car while nitro is active | 2 to 5 | Police takes heavy damage and is shoved away. Player keeps most speed. Combo is not reset. |
| Police rams player from behind or side | 8 to 15 | Player is pushed in the impact direction and slowed; side or angled hits also add a small heading kick. Combo resets. |
| Road edge scrape | 0 | Speed scrub. |

Collision response (Phase 2.1):

- Vehicles never pass through each other. Player and police boxes are separated every
  overlapping step (mass-weighted), and a fast encounter is also checked at the mid-step
  pose. Police are pushed out too, and their AI steers away from the player for 0.85 s after
  an impact before it resumes the chase.
- The impulse uses relative speed along the contact normal, restitution 0.22 and masses
  1250 kg (player) / 1650 kg (police). Light contact gives a small push; heavy contact gives
  a larger push, speed loss, a bounded yaw kick (up to 0.6 rad/s) and a brief body jolt.
  Impacts never send the car flying or spin it uncontrollably.
- Impact feedback scales with closing speed: sparks (4–16 particles), camera shake and a
  short directional camera punch, plus the crash sound. Light touches stay quiet.

Visible damage (Phase 2.2):

- Qualifying collisions deform the painted body mesh locally at the contact point, along the
  impact direction. The dent has a smooth central indentation and a subtle raised rim; the
  rest of the body keeps its proportions. The deformation is real geometry, not a decal.
- Dent size and depth scale with collision strength: a low-speed touch makes a small dent
  (for example about 3 cm), a medium hit a clear dent (about 8 cm), and a strong hit a larger,
  deeper dent (about 13–14 cm). Hits below strength 0.18 do not deform the body.
- Windows, wheels, lights, mirrors, police light bars and chassis are never deformed. Player
  and police cars both show damage, including the police door panels. Small paint scratch
  and scuff overlays appear only on stronger impacts (strength 0.45 or more) and support the
  geometry dent.
- Dents accumulate through the run and never erase earlier dents. Per-vertex offset is
  bounded at 0.17 m so repeated hits stay stable. A fresh run restores the original body
  geometry and clears all dents and scratches. Broken glass, detached parts and destruction
  are not part of this phase.

Rules to keep collisions fair:

- After any collision, the player gets 0.6 s of "mercy time" with no new damage. This prevents
  one touch from draining the whole bar in several frames.
- Collision damage, events and effects are applied once per contact window (0.45 s per
  player-police pair), not once per frame.

Police health: each police car has its own health (100). Player ramming while nitro is active
deals 30–40 health per solid hit. A police car that hits traffic or the road edge takes damage
too. At 0 health the police car is disabled (spins or stops and is removed). A disabled police
car is a **takedown** for the player.

---

## 9. Traffic

Traffic is the main obstacle. Traffic vehicles drive forward in one lane at a steady speed.
They do not change lanes in V1.

| Property | Value |
| --- | --- |
| Vehicle types | Sedan, van, box truck |
| Speed range | 65–110 km/h (trucks slower: 65–85 km/h) |
| Active traffic target | `min(profileMax, 6 + floor(distance / 1000))` |
| Profile max (Low / Medium / High) | 6 / 8 / 10 |
| Spawn area | Visible ahead of the camera, 320–420 m in front of the player |
| Despawn area | 60 m behind the player |
| Pool size | 12 vehicles (reused, never destroyed mid-run) |
| Lane changes | None in V1 |

Fairness rules for spawning:

1. Never spawn a traffic vehicle where the player cannot see it (no spawning inside the camera).
2. Never let traffic block all three lanes in the same 60 m stretch. At least one lane must be
   open at every point of the road.
3. Keep a minimum gap of 25 m between traffic vehicles in the same lane.
4. Spawn density rises with distance (Section 11), up to the profile maximum.
5. Traffic vehicles spawn with random color and body from a neutral palette (see `VISUAL_DESIGN.md`).

Traffic close to the police can be hit by police cars in Phase 5 (police care about traffic
too). If this causes unfair police behavior, the rule can be limited to player-only collisions.

---

## 10. Police Pursuit

Police cars are the second threat. They enter from behind the camera, catch up, line up with
the player, and try to ram.

### 10.1 Police AI state machine (summary)

The full technical description is in `TECHNICAL_ARCHITECTURE.md` (Section 7).

```mermaid
stateDiagram-v2
    [*] --> Spawning
    Spawning --> Pursuing : on the road behind player
    Pursuing --> Attacking : within 25 m and lined up
    Attacking --> Recovering : after a ram, a miss, or lost contact
    Pursuing --> Recovering : player out of range for more than 3 s
    Recovering --> Pursuing : catch-up complete
    Pursuing --> Disabled : health reaches 0
    Attacking --> Disabled : health reaches 0
    Recovering --> Disabled : health reaches 0
    Disabled --> [*] : removed, takedown awarded
```

| State | Behavior |
| --- | --- |
| Spawning | Appears 90–120 m behind the player, accelerating to join the chase. Not collidable for 1 s. |
| Pursuing | Drives behind the player. Aims for the player's current lane. Speed slightly above the player's normal top speed so it slowly closes the gap. |
| Attacking | When close, holds the player's lane and pushes. Sometimes pulls alongside and steers into the player (side ram). |
| Recovering | After a failed ram or heavy contact, falls back 30–50 m and re-approaches. |
| Disabled | Health is 0. Spins out, is removed after 1.5 s, pays a takedown reward. |

Police cars use the same arcade movement rules as the player car, with lower top speed but
higher acceleration. They never become faster than the player's nitro speed, so nitro always
opens a gap.

### 10.2 Heat (difficulty from police)

| Pursuit stage | Trigger | Active police target |
| --- | --- | --- |
| Stage 1 | Run start | 1 |
| Stage 2 | 30 s elapsed or 1,500 m | 2 |
| Stage 3 | 60 s elapsed or 3,500 m | 3 |

- Profile limits still apply: Low profile caps active police at 2; Medium and High allow 3
  (see `PERFORMANCE_PLAN.md`).
- When a police car is disabled, a replacement is requested after 8 s if the stage allows more.
- Police cars that fall more than 250 m behind the player are removed and re-queued, so they
  never behave strangely far off-screen.

### 10.3 Police and traffic

- Police cars avoid traffic with a simple forward check: if a traffic vehicle is in the same
  lane within 35 m, the police car changes lane or brakes.
- If a police car still hits traffic, it takes damage (15–25) and slows. This is a valid way
  for skilled players to earn takedowns indirectly.

---

## 11. Score, Combo and Rewards

### 11.1 Score events

| Event | Score | Nitro | Combo effect |
| --- | --- | --- | --- |
| Distance | 1 point per meter | +1 per 150 m | none |
| Near miss (traffic) | 75 × multiplier | +6 | +0.25 multiplier |
| Police ram (nitro active, solid hit) | 50 × multiplier | +10 | none (no reset) |
| Police takedown | 500 × multiplier | +10 | +0.25 multiplier |

Rules:

- **Near miss:** the player passes a traffic vehicle with less than 1.6 m of lateral gap
  between the car edges, at a closing speed of at least 40 km/h, without touching it. Each
  traffic vehicle counts once.
- **Combo multiplier:** starts at ×1.00, rises by ×0.25 per near miss or takedown, caps at
  ×3.00. It resets to ×1.00 after 4 seconds with no near miss or takedown, or on any collision
  that damages the player (except a nitro ram).
- **Score display:** shown as a whole number. Internally the score is a floating value.
- **Distance display:** shown in meters up to 999 m, then in km with one decimal (for example,
  `1.2 km`). The score always uses distance in meters.

### 11.2 Rewards

- **Pursuit Points (PP):** soft currency earned at the end of a run. `PP = floor(finalScore / 100)`.
  Saved to local save data. In V1 there is nothing to buy; the balance is shown in the Garage
  and on the Game Over screen, so the economy exists when V2 adds cars.
- **Personal bests:** best distance, best score, longest combo multiplier reached, total runs,
  total distance, total takedowns. Saved locally.

### 11.3 Difficulty ramp (run progression)

Difficulty rises smoothly with distance. It never jumps.

| Distance | Traffic target (Medium/High) | Pursuit stage |
| --- | --- | --- |
| 0–1,000 m | 6 | 1 |
| 1,000–2,000 m | 7 | 1 → 2 at 1,500 m |
| 2,000–3,000 m | 8 | 2 |
| 3,000–4,000 m | 9 | 2 → 3 at 3,500 m |
| 4,000–5,000 m | 10 | 3 |
| Above 5,000 m | 10 (cap) | 3 |

On the Low profile the traffic cap is 6 and the police cap is 2. The difficulty curve is the
same, so runs stay fair.

---

## 12. Screens and Interface Flows

The visual design is in `VISUAL_DESIGN.md`. This section defines what each screen contains.

### 12.1 Main menu

- Game title and logo text: **HIGHWAY PURSUIT**.
- Background: the 3D highway scene with an idle camera. The player car is visible on the road.
- Buttons: **Play**, **Garage**, **Settings**, **How to Play**.
- Footer: best distance, best score, total Pursuit Points, version number.

### 12.2 Garage

- Shows the player car (metallic blue sports coupe) on a rotating display stand with the
  highway visible behind it.
- Shows car name, class ("Sports Coupe"), and stat bars: Top Speed, Acceleration, Handling,
  Durability, Nitro.
- Shows car description: "Balanced sports coupe. Reliable handling and good nitro capacity."
- Shows Pursuit Points balance. No purchase or upgrade buttons in V1. The screen states that
  more cars are planned for a future update.
- Button: Back.

### 12.3 HUD (during a run)

- Top-left: score, distance.
- Top-center: combo multiplier when above ×1.00, with a shrinking timer bar.
- Top-right: best score for reference, pause button, nitro bar.
- Bottom-right: speedometer (large km/h number, arc gauge, gear/RPM feel optional in V1 visuals).
- Bottom-left: damage bar and pursuit stage indicator (number of active police).
- Combo popups and near-miss popups appear near the center-right, then fade.
- Mobile adds touch controls in the lower corners.

### 12.4 Pause

- Title: **PAUSED**.
- Buttons: Resume, Restart, Settings, Quit to Main Menu.
- Shows current run stats: distance, score, damage.

### 12.5 Game over

- Title: **BUSTED** ("Vehicle disabled").
- Summary: Distance, Score, Best Score (with "New Best!" badge when beaten), Max Combo,
  Near Misses, Takedowns, Pursuit Points earned.
- Buttons: **Retry** (primary), **Main Menu**.

### 12.6 Settings

- Graphics profile: Low, Medium, High, and "Auto" (default; picks by device and can step down
  automatically; see `PERFORMANCE_PLAN.md`).
- Master, Music and SFX volume sliders.
- Touch controls: "Auto-accelerate" shown as a disabled toggle with a note (touch always auto-accelerates in V1).
- Reduced flash effects: on/off.
- Reset save data (with confirmation).
- Settings are saved immediately to local storage.

### 12.7 Other overlays

- Loading screen with progress bar (Phase 7 final; simple text in early phases).
- Rotate-device overlay on mobile in portrait during a run.
- First-run "How to Play" card: short control list, shown from the menu button.

---

## 13. Audio Design (Summary)

Audio uses the Web Audio API directly. Full architecture is in `TECHNICAL_ARCHITECTURE.md`
(Section 10). Gameplay-facing rules:

| Sound | When | Notes |
| --- | --- | --- |
| Engine loop | Always during a run | Pitch and filter rise with speed and throttle; louder with nitro |
| Nitro burst / loop | While nitro is active | Filtered noise whoosh with rising pitch |
| Siren | When at least one police car is active | Two-tone loop; volume fades with distance |
| Near-miss whoosh | On a near miss | Short stereo pan based on the side of the pass |
| Collision impacts | On contact | Metal and glass hit scaled by impact strength |
| Police crash / takedown | On police disable | Crash plus short confirmation sting |
| Tire screech / road edge scrape | On edge contact and real lateral slip or handbrake at speed | Noise-based |
| UI click / hover | On buttons | Short and quiet |
| Countdown beeps | During countdown | Three low beeps and one high "GO" |
| Music | Menu and gameplay | Looping tracks on the music bus |

- Audio starts only after the first user gesture (browser autoplay rules).
- The game pauses or ducks audio in the pause screen and when the tab is hidden.
- V1 ships with synthesized and/or original royalty-free audio. No licensed commercial music.

---

## 14. Future Expansion (Not V1)

| Feature | Notes | Earliest phase |
| --- | --- | --- |
| More player cars | Uses Garage and Pursuit Points from V1. Each car is a data entry plus a GLB. | V2 |
| Upgrades and paint | Spend Pursuit Points on top speed, handling, nitro. | V2 |
| Gamepad support | Setting toggle, same InputState interface. | V1.1 or V2 |
| Time Attack mode | Fixed traffic pattern, race the clock. | V2 |
| Pursuit Survival mode | Survive waves of police, no traffic. | V2 |
| Online leaderboards | Needs a backend; not planned. | Not planned |
| Multiplayer | Out of scope. | Not planned |
| Day/night and weather | Second environment variant, needs a second lighting setup. | V3 |
| Additional highways | Desert, night city, mountain pass. | V3 |
| Vehicle customization | Body kits, decals. | Future |
| Ads / portal SDKs | Only if a portal requires them. | Phase 9 decision |
| Cloud save / accounts | Requires backend. | Not planned |

---

## 15. Risks and Design Trade-offs

| Risk | Impact | Response |
| --- | --- | --- |
| Game feel depends on tuning | High | Tuning values in one file. Playtest in Phase 3 and Phase 5. |
| Player-anchored world can feel "on rails" | Medium | Visual speed cues: FOV, particles, camera shake, roadside props, body motion. |
| Police ramming can feel unfair | Medium | Fairness rules (mercy time, visible approach, nitro outruns police). |
| Traffic spawns can create unwinnable walls | High | Spawn rules guarantee one open lane in every 60 m stretch. |
| Scope creep | High | V1 scope list is fixed. Future features need approval. |
| Mobile touch steering feel | Medium | Large zones, smoothed steering, automatic acceleration, landscape-first. |

---

## 16. Open Design Questions (to resolve before or during the named phase)

1. **Car and environment art source** — original models made for this project, or licensed
   assets? Affects Phase 6 and the total budget. (Default plan: original low-poly models,
   built with Blender or generated as placeholders, then replaced.)
2. **Music source** — in-browser synthesized music or royalty-free tracks? Affects Phase 6/7.
   (Default: simple synthesized loop for menu and gameplay.)
3. **Exact combo window** — 4 seconds is the starting value; confirm by playtest in Phase 5.
4. **Low-profile police cap of 2** — confirm this is acceptable, or keep 3 on all profiles.
5. **Final game title and logo text style** — "Highway Pursuit" is the working title; confirm
   before Phase 9 portal submission.
6. **Target portals** — itch.io, CrazyGames, Poki and similar portals have different SDK and
   packaging rules. Decide in Phase 9; V1 stays SDK-free.

---

## 17. Phase 3 — Connected Open World (Sikar, Rajasthan)

Phase 3 turns the single endless highway into a connected, Sikar-inspired open world. The
run rules, player physics, damage, nitro, score, police state machine, day/night, camera,
audio, UI and graphics profiles are unchanged; the track is now a road graph.

- **One connected map, all regions open.** Old Sikar City, Station Road, Piprali Road,
  Nawalgarh Road, Fatehpur Road, Jaipur Road (NH-52), Harsh Parvat, Jeen Mata, the villages,
  the industrial area and the outer countryside are drivable from the start. There are no
  region locks. Each region connects to its neighbours by at least two routes (city
  corridors plus outer loops). The run starts on a safe straight stretch of Jaipur Road
  facing the city.
- **Road graph.** 131 nodes and 181 edges with road classes (market, street, arterial,
  highway, country, mountain, dirt, service, ramp), widths, lanes, design speeds, elevation
  layers and conditions. City roads carry two-way traffic; Jaipur Road is a divided highway.
- **Two separate flyovers.** The Piprali Road Flyover and the Fatehpur Road Flyover each
  have a 6.5 m deck with ramps and parapets, and cross a connected ground road with its own
  junctions below (no junction between deck and ground road; ramps connect at each end).
- **Landmarks.** Ghanta Ghar at Subhash Chowk, Sikar Railway Station, Milan Restaurant and
  District Court on Station Road, Jawaharji Pandya, GCI, Matrix, Sanjay Restaurant and
  ALLEN on Piprali Road, Harshnath Temple on Harsh Parvat and the Jeen Mata temple complex,
  plus nine wind turbines on the Harsh ridges. Names and relative positions follow public
  map data (© OpenStreetMap contributors, ODbL) and public listings; distances are
  compressed and all geometry and signs are original. Details, attribution and the
  uncertainty table are in [MAP_DESIGN.md](MAP_DESIGN.md).
- **Construction and broken roads.** Four construction sections close one lane side with
  barricades and cones and narrow the drivable bound; four broken stretches stay drivable
  with rough visuals. The car bounces off barricades instead of passing through them.
- **Traffic.** Neutral traffic now drives on the road graph in the left-hand lane (Indian
  left-hand traffic) and includes auto rickshaws and motorcycles with sedans, vans and
  trucks (12 pooled slots). Traffic avoids dirt tracks, mountain roads and U-turns.
- **Police.** Interceptors spawn behind the player on the nearest road edge and follow
  routes on the graph (Dijkstra + pure-pursuit steering), respecting flyover layers,
  avoiding traffic and keeping the existing chase states, damage, dent and takedown rules.
- **Streaming.** Scenery is built in 400 m chunks around the player for Low, Medium and
  High profiles. The road graph is always present, so all routes stay open. The debug
  world readout shows the current region, edge, elevation and lateral position.
- **Verified limits.** Everything was tested by automated unit and browser checks on the
  development machine, not by a human playtest; see `MAP_DESIGN.md` §8 for results and
  measurements.
