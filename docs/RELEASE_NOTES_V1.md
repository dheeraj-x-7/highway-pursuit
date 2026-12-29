# Highway Pursuit — V1.0.0 Release Notes

Release date: 2026-12-29

## What is in V1.0.0

Highway Pursuit is a 3D arcade police chase that runs in the browser. Drive a blue sports
car down an endless sunset highway, dodge traffic, chain near misses, and survive police
pursuit stages for as long as you can.

### Gameplay

- **Endless Pursuit** mode: one run, one car, one highway.
- Arcade driving with acceleration, braking, steering and nitro boost.
- Pooled neutral traffic (sedans, vans, trucks) with fair lane rules.
- Police interceptors with spawning, pursuit, attack and recovery states; they get
  disabled by nitro rams and takedowns.
- Damage model: collisions and police contact reduce armour; the run ends at zero.
- Score, combo multiplier, near-miss bonuses, takedowns, distance and Pursuit Points.
- Five pursuit stages with increasing pressure.

### Interface

- Main menu with personal bests, Garage, Settings, How to Play.
- In-run HUD: score, distance, combo bar, nitro segments, damage bar, pursuit stage and
  police count, SVG speedometer, popups and countdown captions.
- Pause menu (Resume, Restart, Settings, Quit), Game Over summary with NEW BEST badge,
  Retry and Main Menu.
- Mobile landscape controls (steer, brake, nitro), portrait rotate overlay and auto-pause.
- Settings: graphics profile (Low / Medium / High / Auto), master/music/SFX sliders,
  reduced flash effects, save reset.
- Save data in `localStorage` with validation, corrupt-save backup and future-version
  protection.

### Audio

All sound is synthesized in the browser with the Web Audio API: engine, nitro hiss, two-tone
siren, scrape, impacts, near-miss whoosh, takedown, UI clicks, countdown beeps and two
crossfading music layers. Nothing is downloaded.

### Graphics

Original procedural low-poly art built in code: sunset sky, sun, hills, pine trees, road,
barriers, guardrails, streetlights, overhead signs, bridges, three traffic vehicle types, a
police interceptor and the Pursuit GT player car. Three graphics profiles plus Auto with
adaptive resolution and a quality ladder.

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Accelerate | `W` / `ArrowUp` | Automatic |
| Brake | `S` / `ArrowDown` | Brake button |
| Steer | `A` / `D` / `ArrowLeft` / `ArrowRight` | Left / Right buttons |
| Nitro | `Shift` / `Space` | Nitro button |
| Pause / resume | `Escape` / `P` | Pause button |
| Confirm | `Enter` | Tap |

## Known limits

- V1 has one car and one mode. The Garage already shows the Pursuit GT and notes that more
  cars are planned.
- Touch controls always accelerate automatically.
- Save data lives in the browser on this device. Clearing site data removes it.
- A run in progress is not saved; closing the tab during a run loses that run.

## Credits

- Fonts: Chakra Petch and Inter, self-hosted under the SIL Open Font License (see
  `public/fonts/OFL-*.txt`).
- Art, audio and code: original work for this project. See `public/assets/CREDITS.md`.
