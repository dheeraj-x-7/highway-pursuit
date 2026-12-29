# Performance Report — Phase 8

Measurement date: 2026-12-29. Machine: Windows 11, AMD Ryzen 7 7730U, 16 GB RAM, integrated
AMD Radeon Graphics. Browser: headless Google Chrome (new headless mode, `?debug=perf`
overlay), dev server build, `.cue`-free local run. All numbers below were measured, not
estimated. Values that could not be measured are listed under **Limits**.

## Desktop 1920 × 1080 (run with traffic and police, nitro burst included)

| Profile | Avg FPS | Min FPS | Avg frame ms | Sim step ms | Draw calls (avg / max) | Triangles (avg / max) | Render scale |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 59.4 | 35.3* | 17.06 | 0.14 | 67 / 73 | 11,211 / 11,914 | 1.00 |
| Medium | 60.0 | 59.9 | 16.67 | 0.14 | 82 / 95 | 16,288 / 18,598 | 1.00 |
| High | 60.0 | 59.9 | 16.67 | 0.10 | 82 / 89 | 16,777 / 17,962 | 1.00 |

\* The Low run drove straight into traffic and reached game over during sampling; the
minimum sample includes that transition. The 20 s Low-only re-check (after warm-up, until
game over) measured 59.4 FPS average, 60.1 maximum, 71 draw calls and 11,521 triangles.

All three profiles meet the gates: Low ≥ 60 FPS class, Medium 60 FPS, High ≥ 50 FPS,
simulation step far below 2.6 ms, draw calls below 100, triangles below 220,000.

## Adaptive resolution and Auto ladder (1280 × 720, Medium, forced load)

Forced load was applied with Chrome DevTools CPU throttling (`Emulation.setCPUThrottlingRate`).

| Check | Result |
| --- | --- |
| Baseline before load | 59.9 FPS, frame 16.7 ms, scale 1.00 |
| Scale drop after load starts | 0.95 s (gate: ≤ 2 s); scale 1.00 → 0.60 at 10 FPS under throttle 12 |
| Recovery after load removed | No recovery for 19 s (heavy-downgrade 20 s upgrade pause + 5 s recover delay); then 0.05 per second back to 0.95 at 60 FPS |
| Auto ladder under sustained throttle 14 | Medium scale 1.00 → 0.60 in ~4 s, then stepped to Low (`step 1`, scale 1.00) at 5.5 s; no exceptions |

Unit tests cover steady 60 FPS (no downgrade), 0.75 s warm-up, drop within 2 s of a spike,
5 s recovery delay, quality step-down at profile minimum and mobile thresholds.

## Mobile checks (Chrome mobile emulation, 740 × 360 landscape, DPR 2, touch enabled)

These are layout and input checks only; they are **not** a real-phone performance result.

- Auto profile resolves to Low on touch devices. Low profile: 60.0 FPS, 42–58 draw calls,
  7.5k–10.6k triangles, 60 FPS in play with 3 traffic and 1 police.
- Touch controls: steer left + nitro held together moved the car left with nitro active;
  releasing cleared both. Brake + steer right reduced speed from 129 to 20 km/h and moved
  the car right. Values were stable after release.
- `touch-action: none` on the game surface, `overflow: hidden` on body, `user-select: none`,
  no page scroll at 740 × 360, context menu prevented on touch buttons.
- Tap on Play unlocked audio (`AudioContext` state `running`).
- Portrait during a run: phase paused, rotate overlay shown; back to landscape: overlay
  hidden, pause menu shown, Resume starts the 1 s countdown (caption "1").
- Compact panels fit without scrolling at 740 × 360: menu (top 32, bottom 328 of 360),
  Garage (both panels with Back button visible), Pause. Settings and How to Play scroll.
- Portrait menu fits at 360 × 640 (panel 12..348 × 85..555).

## 5-minute memory and audio voice check

1920 × 1080, Medium, lane-following bot held `W` for 300 s without game over (stage 3,
4 hits, no exceptions or failed requests).

| Metric | Result |
| --- | --- |
| FPS samples (60) | 57.5 average, 52.8 minimum |
| JS heap | 19.2–45.9 MB, sawtooth from GC; first-half average 29.7 MB, second-half average 33.0 MB (+3.3 MB, no upward trend) |
| Geometries | 18 → 45, flat at 45 after ~150 s (pool warm-up only) |
| Audio continuous voices | 11 constant for the whole run |
| Audio one-shot voices | maximum 2 active; returns to 0 between events |
| Audio context state | `running` throughout |

## Asset transfer size

Production build (`dist/`): 1.14 MB total (JS 942 KB / 254 KB gzip, CSS 44 KB / 8 KB gzip,
fonts 188 KB, favicon and credits). No audio or texture downloads. Budget: ≤ 12 MB.

## Production build and Lighthouse (Phase 9)

Built with `npm run build` (`base: './'`, no source maps) and served from a subfolder
(`http://127.0.0.1:4179/game/`) using the extracted portal zip.

- Load to menu on this machine: 1.23 s. Fonts (`Chakra Petch`, `Inter`) loaded; no console
  errors; no failed requests; no source maps in `dist/`.
- Lighthouse 12.6.0 desktop preset on the local production URL: Performance **93**,
  Accessibility **92**, Best Practices **100**, SEO **100**; FCP 1.2 s, LCP 1.3 s,
  TBT 50 ms, CLS 0; contrast and button-name audits pass; no console errors.
- Live GitHub Pages site (headless Chrome, 1366×768): menu ready in 5.6–10.2 s across
  cold loads, all assets 200, no console errors. Lighthouse on the public URL was not run.
- Not measured here: Lighthouse on the deployed site, Firefox/Edge, real phone browsers.

## Limits

- **No physical Android phone was connected to this machine.** Real-device FPS, thermal
  behaviour, on-device multi-touch and 4G load time in the Phase 8 acceptance table are
  not measured. Mobile results above come from Chrome touch emulation on the desktop.
- Headless Chrome frame pacing in this session varied between 56 and 60 FPS on Medium;
  the 1920 × 1080 profile run above measured 60.0 FPS and the 5-minute run averaged 57.5 FPS.
- Audio was muted (`--mute-audio`); sounds were checked for node creation and state, not
  judged by ear on this machine.
