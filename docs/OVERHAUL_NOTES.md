# Highway Pursuit — Visual and Gameplay Overhaul Notes

Date: 2026-12-30. Base: V1.0.0 (`v1.0.0` tag stays at `09e9d73`; no new tag).
All art and audio remain original and procedural (no third-party models or textures).
Note: the later Phase 1 work (licensed player GLB, new environment, camera) is documented in
`docs/PHASE1_VISUAL_FOUNDATION.md`; the measured numbers below describe the overhaul state.

## What changed

### Graphics
- Player car: lofted body and cabin, clearcoat `MeshPhysicalMaterial` paint, dark
  reflective glass, roof, spoiler, mirrors, skirts, splitter, diffuser, grille, hood
  vents, wheel arch lips, calipers, twin exhausts, detailed five-spoke wheels with brake
  discs, separate head/tail/indicator lamps.
- Police interceptor: lofted body, black and white livery, push bar, spotlights, antenna,
  detailed wheels, red/blue light bar plus white centre module, brake lamps.
- Traffic: clearer coat paint, twelve neutral colours, detailed wheels.
- Highway: canvas asphalt texture with aggregate, tyre tracks and tar seams, roughness and
  bump map, ground texture, W-beam guardrail with posts and braces, concrete median with
  expansion joints and top rail, reflector posts, lamp posts with arms, more trees
  (pine and broadleaf), bushes, rocks, overhead signs, overpass bridges, billboards,
  utility poles, far mountains, tree lines and a city skyline.
- Day/night: `TimeOfDaySetting` (`day`, `night`, `dynamic`, default `dynamic`). One
  palette drives the sky dome (sun, moon, stars), hemisphere and sun light, fog, exposure,
  the procedural PMREM environment map (rebuilt only when the palette changes enough),
  street lamp glow and road light pools, three pooled street-light `PointLight`s, vehicle
  lamps, traffic reflections and the player headlight `SpotLight`.
- Damage visuals: light scuffs, moderate dents, severe cracked windscreen and a broken
  left headlight, critical second lamp and body sag.
- Shadows: tighter shadow frustum around the player, new bias and normal bias values.

### Gameplay
- Barrier impacts: speed and steering based damage (4–11), own 0.8 s cooldown, speed loss
  (12%), bounce off the barrier, sparks, camera shake, metallic sound, `BARRIER -N%`
  popup and HUD "Barrier contact" warning. No damage below 50 km/h or without steering
  into the wall.
- Damage stages: Clean (100), Light (below 100), Moderate (≤70), Severe (≤45),
  Critical (≤20). Severe and critical damage reduce acceleration and top speed.
- Required collisions (traffic, police, nitro ram, barrier) show `HIT -N%` popups.
- Police: spawn 38–64 m behind, catch-up pace up to `catchUpBonus` capped below player
  nitro speed, lane changes with visual yaw, stage 2+ pursuit lead, stage 3+ blocking
  beside the player, stage passed from the director. HUD shows the nearest police
  distance and the active count matches active views.
- Damage smoke stages, brake and steering tyre smoke, gear-based engine pitch, tyre
  screech, brake hiss and wind, barrier hit sound.

### UI
- Settings: Time of day selector (Day / Night / Dynamic), saved in `localStorage`
  (older saves load with `dynamic`).
- HUD: damage stage label, nearest police distance (red at 25 m or less), barrier
  contact warning, red damage popups.

## Verification (this machine, headless Chrome 1366 × 768, dev server)

- `npm run build`: pass. `npm run lint`: pass. `npm test`: 15 files, 94 tests, all pass.
- New tests: time-of-day palettes and cycle, damage stages and performance loss,
  barrier impacts and cooldown (PlayerVehicle), damage popups, save time-of-day
  validation, chase speed pacing (PoliceState).
- Browser runs (headless Chrome, software WebGL, `?debug=perf`):
  - Menu day and night screenshots reviewed; engine menu shows each palette correctly.
  - Driving: 240 km/h day and night screenshots reviewed. Night shows stars, moon, lamp
    glow, road light pools, headlight cone and tail lamps; scene is dark blue, not black.
  - Settings screen: clicked Settings → Night; save value `night`, world
    `nightFactor 1`; screenshot reviewed.
  - Police: at 4 s after start one unit was attacking at 13 m. In an 82 s autopilot run
    stage 2 showed 2 police (HUD 2, views 2) and stage 3 showed 3 police (HUD 3, views 3);
    no spawn violations; nearest distance shown; run survived to 5.0 km.
  - Barrier: holding full steer into the left barrier dropped damage 100 → 67 in 1.4 s at
    145 km/h (popups `BARRIER -13%`, `-11%`, `-9%`), and 100 → 73 over 3 s after the
    cooldown change. Stage label moved Clean → Moderate → Critical in earlier runs; HUD
    warning and popups visible in screenshots.
  - Perf overlay (medium, 1366 × 768): 60 FPS, 83–104 draw calls, 71k–132k triangles,
    sim step 0.13–0.47 ms, heap 29–39 MB. High: 98–104 draw calls, ~131k triangles.
    Low: 93 draw calls, ~75k triangles. These are software-rendered headless numbers, not
    integrated-GPU measurements.
- Console errors: none in the browser runs after the geometry merge fix.

## Not yet verified

- Manual play on a real keyboard/display and on the integrated AMD GPU (FPS, heat,
  feel of acceleration, braking, camera, audio mix). Headless software rendering cannot
  judge these.
- Audio output was muted in headless checks; only the audio code paths and voice counts
  were exercised, not heard.
- Stage 3 blocking beside the player was seen in logs and state, but not yet judged by
  eye during manual play.
- Mobile touch layout after the HUD changes was not re-checked in this pass.
- Firefox, Edge and real phones were not tested.
