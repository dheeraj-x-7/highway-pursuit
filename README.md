# Highway Pursuit

A browser-based 3D arcade police chase game. Drive a metallic blue sports car down a
three-lane highway at sunset. Dodge traffic, outrun and ram police interceptors, and use
nitro to survive as long as possible. The run ends when the car's damage reaches zero.

Target: 45–60 FPS on desktop and 30–60 FPS on mobile browsers.

## Status

**Phase 0 — Planning and architecture: complete. Awaiting approval before Phase 1.**

This repository currently contains **documentation only**. There is no source code, no
`package.json`, no dependencies and no build yet. Phase 1 ("Environment setup and project
foundation") starts only after the plans are approved.

## Planned technology

| Area | Choice |
| --- | --- |
| UI | React + TypeScript + Vite |
| 3D | Three.js with WebGL 2 (plain Three.js, separate from React) |
| Styling | Tailwind CSS |
| Audio | Web Audio API |
| Save data | Browser `localStorage` |
| Vehicle motion | Custom arcade model, no physics library |
| Version control | Git + GitHub |

V1 has no backend, no accounts and no multiplayer.

## V1 scope in one view

- One mode: **Endless Pursuit**.
- One player car, one sunset highway, neutral traffic (sedan, van, truck), one police
  interceptor type with 1–3 active units.
- Arcade driving: accelerate, brake, steer, nitro.
- Collisions and damage; the run ends at zero damage.
- Distance, score, combo multiplier and Pursuit Points.
- Main menu, Garage, Settings, How to Play, HUD, Pause, Game Over.
- Local save data (settings, personal bests, Pursuit Points).
- Keyboard controls on desktop and touch controls on mobile. Responsive interface.

Out of scope for V1: multiplayer, online accounts, backend, open world, complex physics,
ads, extra cars, upgrades and extra modes. See `docs/GAME_DESIGN.md` §2 and §14.

## Documentation

| File | What it covers |
| --- | --- |
| [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md) | Vision, V1 scope, controls, vehicle rules, nitro, damage, traffic, police, scoring, screens, future features, risks |
| [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) | Layers, React–engine bridge, game loop, rendering, input, vehicle, police AI, traffic, highway recycling, collisions, camera, score, audio, save data, mobile input, asset loading, module map |
| [docs/VISUAL_DESIGN.md](docs/VISUAL_DESIGN.md) | Art direction, references vs approved assets, color palette, typography, environment, vehicles, effects, UI layouts, logo, responsive rules |
| [docs/PERFORMANCE_PLAN.md](docs/PERFORMANCE_PLAN.md) | Hardware targets, frame/scene/memory budgets, Low/Medium/High profiles, adaptive resolution, measurement method, phase gates |
| [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) | Phases 0–9 with deliverables and measurable acceptance criteria, risk register |
| [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) | 16 accepted architecture decision records (ADR-001 to ADR-016) |
| [AGENTS.md](AGENTS.md) | Rules for coding agents: architecture, hardware limits, one phase at a time, dependency policy, testing and honest reporting |

## Key architectural decisions (summary)

1. **Separate React UI and Three.js engine**, linked only by a typed bridge. React never
   imports Three.js; the engine never imports React.
2. **Custom arcade vehicle physics.** No physics library.
3. **Fixed 60 Hz simulation** with render interpolation. HUD updates at 15 Hz.
4. **Player-anchored scrolling world.** The player car stays near the world origin; the
   highway scrolls past. No coordinate precision problems.
5. **Pooled highway segments** (6 × 100 m) and pooled vehicles (12 traffic, 3 police).
   Nothing is created or destroyed during a run.
6. **2D collision in the road plane** with manual arcade resolution rules. No physics engine.
7. **Low-cost rendering for integrated graphics.** No post-processing, one shadow light on
   Medium/High, pooled particles, DOM speed-line overlay.
8. **Three graphics profiles plus adaptive resolution.** Low / Medium / High, with automatic
   resolution scaling to protect frame rate.
9. **Web Audio API directly.** Synthesized engine, siren, nitro and effects; no audio library.
10. **Versioned `localStorage` save.** No backend. Static build deployable to any static host.

## Development machine and performance baseline

- Windows 11, AMD Ryzen 7 7730U, 16 GB RAM, integrated AMD Radeon Graphics.
- Initial budgets: desktop 45–60 FPS, mobile 30–60 FPS; 6–10 traffic vehicles; 1–3 police
  vehicles; ≤ 12 MB total assets; ≤ 64 MB GPU texture memory.
- Budgets are initial targets and must be measured and adjusted. See
  `docs/PERFORMANCE_PLAN.md`.

## Planned project layout (created in Phase 1 onward)

```text
docs/                 Design and architecture documents
public/
  assets/models/      Optimized GLB files (Phase 6)
  assets/audio/       Audio files (Phase 6–7)
  fonts/              Self-hosted WOFF2 fonts (Phase 1)
src/
  app/                React UI: screens, components, store, theme (Phase 1, 7)
  game/               Three.js engine: core, config, render, world, vehicles, systems, save, assets
  shared/             Types shared by UI and engine (snapshot, save, bridge)
AGENTS.md             Rules for coding agents
README.md             This file
```

Planned scripts (available from Phase 1): `npm run dev`, `npm run build`, `npm run preview`,
`npm run lint`, `npm test`, `npm run format`.

## Roadmap at a glance

| Phase | Name | Status |
| --- | --- | --- |
| 0 | Planning and architecture | Complete — awaiting approval |
| 1 | Environment setup and project foundation | Not started |
| 2 | Three.js rendering foundation | Not started |
| 3 | Player vehicle and controls | Not started |
| 4 | Highway and traffic | Not started |
| 5 | Police pursuit AI | Not started |
| 6 | Visual assets and effects | Not started |
| 7 | Game systems and interface | Not started |
| 8 | Mobile and performance optimization | Not started |
| 9 | Hosting and portal submission preparation | Not started |

Details and acceptance criteria are in `docs/DEVELOPMENT_ROADMAP.md`.

## Open questions before or during development

1. Source of the final 3D models and textures: original models or licensed assets?
2. Source of the music: synthesized in the browser or royalty-free tracks?
3. Confirm the Low profile cap of 2 active police cars (Medium and High allow 3).
4. Confirm the title "Highway Pursuit" and the text logo direction before Phase 9.
5. Which hosting and portal(s) to target in Phase 9.

## Contributing and AI agents

Coding agents and contributors must follow `AGENTS.md` and the documents in `docs/`. Work
one phase at a time, report changed files and real test results, and never claim a test
passed if it was not run.

## License

Not yet chosen. Decide before the first public release (Phase 9). All third-party assets and
fonts must record their license in `public/assets/CREDITS.md`.
