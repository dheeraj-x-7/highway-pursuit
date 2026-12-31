# Highway Pursuit — Visual Design Document

Status: Phase 0 (Planning) — Art direction for V1
Last updated: 2026-12-28

This document defines the look of Highway Pursuit: the highway, the cars, the effects and the
interface. It also separates **visual references** (ideas) from **approved assets** (files we
can ship). Right now there are no approved assets. Asset production starts in Phase 6.

---

## 1. Direction

**Realistic-stylized 3D.** Real proportions and real-world materials, simplified geometry and
clean silhouettes. Think "modern arcade racer at sunset", not "simulator" and not "cartoon".

| Element | Direction |
| --- | --- |
| Time of day | Sunset. Warm low sun, long shadows, orange horizon, deep blue upper sky. |
| Mood | Fast, cinematic, tense but bright and readable. |
| Camera | Low third-person chase camera, slightly above roof height, 60–80° FOV. |
| Geometry | Low to medium polygon counts. Clean edges. No tiny decorative details that vanish on mobile. |
| Materials | PBR metallic/roughness. Metallic clearcoat paint for cars. Rough asphalt. Painted metal barriers. |
| Lighting | One directional sun (shadow-casting on Medium/High), hemisphere fill light, emissive lights for lamps and siren. |
| UI style | Dark automotive dashboard. Condensed tech typography, amber and cyan accents, thin lines, glass panels. |

### 1.1 Readability rules (more important than realism)

1. The player car must stand out from traffic and police by color (blue vs neutral vs
   black-and-white) and by position (always center-lower screen).
2. Danger must be visible 3 or more seconds before contact at top speed.
3. Traffic must read as "slow and harmless" (neutral colors, tail lights). Police must read
   as "threat" (black-and-white, flashing red/blue lights, siren).
4. The HUD must stay readable over a bright sunset sky and over dark asphalt. Use a dark
   translucent backing behind every HUD group.

---

## 2. Visual References vs Approved Assets

### 2.1 Visual references (ideas only, not shipped)

These are directions for the art team and for AI or Blender modeling later. They are not files
in the project and must not be copied as-is.

- Modern coupe and sports-sedan silhouettes (long hood, wide rear haunches, sharp LED lights)
  as the shape language of the player car.
- Real highway police interceptors with black-and-white two-tone livery and roof light bars.
- Real sunset highway photography: long shadows, orange-to-blue sky gradient, haze on distant
  hills, reflective lane paint, concrete median barriers and metal guardrails.
- Arcade racing games with a low chase camera and a speedometer HUD as a genre reference for
  camera and HUD layout. Do not copy their logos, cars, tracks or UI layouts.

### 2.2 Approved assets (status, updated after Phase 1)

| Asset group | Status | Source |
| --- | --- | --- |
| Player car GLB | Shipped (`public/assets/models/player_pursuit_gt.glb`) | Khronos CarConcept (CC-BY-4.0), optimised by `scripts/optimize-player-model.mjs`; see `docs/ASSET_LICENSES.md` |
| Police car | Licensed GLB (Phase 1.1), based on My Garage "Crown Victoria 2008 P71", CC BY-SA 4.0; original procedural fallback | `public/assets/models/police_interceptor.glb`, `src/game/vehicles/PoliceInterceptorVisual.ts`, fallback `PoliceFactory.ts`; see `docs/ASSET_LICENSES.md` |
| Traffic GLBs (sedan, van, truck) | Original procedural | `src/game/vehicles/TrafficFactory.ts` |
| Highway segment kit (road, barriers, lights, signs) | Original procedural | `src/game/world/SceneryFactory.ts` |
| Scenery props (trees, poles, billboards, buildings, mountains) | Original procedural + canvas textures | `SceneryFactory.ts`, `mountains.ts`, `sceneryTextures.ts` |
| Sky and environment textures | Procedural shader + procedural PMREM | `src/game/render/` |
| Car paint/roughness textures | Original in-engine PBR materials and canvas decals | `PlayerConceptVisual.ts`, `vehicleTextures.ts` |
| Audio files | Original, synthesized in browser | `src/game/systems/audio/` |
| Fonts | Open-source (OFL), self-hosted | `public/fonts/` |
| Logo | Text-based logo with Chakra Petch font | UI components |

The Phase 1 brief allows licensed GLBs for vehicles and textures, which replaces the earlier
"all art procedural" plan for the player car only. The asset and licence record is
`docs/ASSET_LICENSES.md`. All other art remains original procedural work.

**Rule:** Every shipped file must be original, made by us, or licensed with a written record.
Before Phase 6 adds any asset, record its source and license in the asset manifest comment and
in `public/assets/CREDITS.md`. Until Phase 6, all phases use simple placeholder meshes (boxes
and cylinders in the correct colors) so gameplay can be built and tested first.

---

## 3. Color Palette

### 3.1 Core palette

| Name | Hex | Usage |
| --- | --- | --- |
| Pursuit Blue | `#1565D8` | Player car base paint |
| Deep Blue | `#0B3B8C` | Player car shadow paint, paint gradient |
| Interceptor Black | `#0E0F12` | Police car body |
| Interceptor White | `#F2F4F7` | Police car doors and roof |
| Siren Red | `#E63946` | Police light bar (emissive), danger |
| Siren Blue | `#2F80ED` | Police light bar (emissive) |

### 3.2 Environment palette (sunset)

| Name | Hex | Usage |
| --- | --- | --- |
| Sky Zenith | `#22315C` | Top of sky dome |
| Sky Mid | `#6A4C93` → `#C75B7A` | Mid sky band |
| Sky Horizon | `#FF9E6D` | Horizon glow |
| Sun Glow | `#FFD3A5` | Haze near sun |
| Sun Disc | `#FFF1D6` | Sun |
| Asphalt | `#2A2C30` | Road surface |
| Asphalt Worn | `#35373C` | Tire tracks and patches |
| Lane Paint | `#F2E9D8` | Lane dashes, edge lines |
| Concrete Barrier | `#8D8F94` | Median and edge barriers |
| Guardrail Metal | `#B8BCC2` | Guardrails, poles |
| Distant Hills | `#5B5F8A` | Far mountains and haze |
| Dry Grass | `#6B6A45` | Roadside ground |
| Tree Foliage (muted) | `#4A5D3A` | Roadside trees |
| Streetlight Emissive | `#FFC97A` | Lamp heads (unlit look, emissive only) |

### 3.3 Interface palette

| Name | Hex | Usage |
| --- | --- | --- |
| UI Background | `#0B0D10` | App background, overlays |
| UI Panel | `#12151A` at 82% opacity | HUD backing, cards |
| UI Surface | `#1A1E25` | Buttons, inputs |
| UI Border | `#2A303A` | Panel outlines, dividers |
| UI Text | `#F5F7FA` | Primary text |
| UI Text Muted | `#9AA3B2` | Labels, secondary text |
| Accent Amber | `#FFB020` | Primary CTA, score, focus |
| Nitro Cyan | `#22D3EE` | Nitro meter, nitro button, speed highlights |
| Danger Red | `#FF3B30` | Low damage, warnings |
| Health Green | `#2ECC71` | Damage bar when high |
| Health Amber | `#FFB020` | Damage bar at 40–70% |
| Success Green | `#34D399` | "New Best", takedown confirmation |

### 3.4 Color rules

- Amber is the single primary call-to-action color. Cyan is reserved for nitro and speed.
  Red is reserved for danger. Do not mix these roles.
- Neutral traffic colors: white, silver, grey, dark grey, beige, dark red, dark blue, black.
  No bright yellow or bright green (reserved for gameplay signals).
- Do not use pure `#000000` or pure `#FFFFFF` for large areas.
- All gameplay text meets WCAG AA contrast (4.5:1) against its backing panel.

---

## 4. Typography

| Role | Font | Weight | Notes |
| --- | --- | --- | --- |
| Display / headings / buttons | **Chakra Petch** | 600, 700 | Angular, technical, automotive feel |
| HUD numbers (speed, score, distance) | **Chakra Petch** | 700, with `font-variant-numeric: tabular-nums` | Numbers must not jump width as they change |
| Body / labels / settings | **Inter** | 400, 500, 600 | Highly readable at small sizes |

Rules:

- Both fonts are open source (SIL Open Font License). Self-host as WOFF2 subsets (Latin) in
  `public/fonts/`. Do not load fonts from a third-party CDN (privacy, reliability, speed).
- Two fonts only. No third font for V1.
- Letter spacing: display headings use slightly wide tracking (`0.04em`); uppercase labels
  use `0.08em`. HUD numeric values use normal tracking.
- Type scale: HUD speed `clamp(2rem, 6vw, 4.5rem)`. HUD values `clamp(1rem, 2.2vw, 1.5rem)`.
  Panel titles `clamp(1.5rem, 4vw, 2.75rem)`. Body 14–16 px. Labels 11–12 px uppercase.
- Font loading: `font-display: swap`, preload only Chakra Petch 700.

---

## 5. Environment Art Direction

### 5.1 Highway layout

- Three lanes, 3.6 m each, in one direction. The camera looks forward toward the sunset.
- Left edge: concrete median barrier with a metal guardrail top. It separates the carriageway
  from a wide empty median so the player does not see oncoming traffic in V1.
- Right edge: shoulder, guardrail, then dry grass with low-poly trees, utility poles,
  distant hills, and occasional large green highway signs.
- Road surface: rough dark asphalt with subtle tire-track darkening in each lane and lighter
  worn patches. Lane dashes white and long (arcade readable), solid edge lines.
- Passing objects give the sense of speed: lane dashes, barrier posts, light poles, signs.
  Place repeating props every 25–40 m inside each highway segment.

### 5.2 Sky and lighting

- Sky: a large inverted sphere or shader dome with a vertical gradient (zenith deep blue →
  purple/rose → orange horizon) and a soft sun disc low in front of the player, slightly to
  the left of the road direction.
- Fog: linear fog matching the horizon color (`#E89B7A` tone) so far road fades into haze
  instead of a hard edge. Fog start and end depend on graphics profile (see
  `PERFORMANCE_PLAN.md`).
- Sun light: one directional light, warm white (`#FFD8B0`), low angle from the front-left so
  it creates long shadows to the right and rim-lights the cars. Backlit cars need a subtle
  rim/ambient boost so rear details stay readable.
- Fill light: hemisphere light, sky `#8FA6D8`, ground `#6B5A4A`.
- Street lamps are on but use emissive materials only (no real point lights).

### 5.3 Highway segment kit

Each recycled highway segment (100 m) contains, as merged low-poly meshes:

1. Road surface (with 3 lanes marked).
2. Left median barrier (with top guardrail).
3. Right shoulder, guardrail and grass strip.
4. Repeating props: lamp posts, reflector posts, a few trees and 0–1 overhead sign.

Scenery beyond the strip (hills, far trees) is non-repeating or has long repeat intervals so
recycling is not obvious. Segments must be seamless end to end: the road geometry, barrier
height, lane dash phase and fog hide the segment boundary. Boundary cross-sections must match
exactly.

### 5.4 Readability of the road

- No dark tunnels, no dense overhangs, no tall walls that hide what comes ahead.
- Lane dashes are bright and long so the player can judge speed and lane position.
- Traffic shows bright red tail lights (emissive) so it reads from far away.
- The drivable edge has a continuous white line plus guardrail. No visual ambiguity about
  where the road ends.

---

## 6. Vehicle Design

All vehicles are single rigid bodies with separate wheels only where needed for visual wheel
spin. Each has one low-poly LOD (no second LOD in V1) sized to the triangle budget in
`PERFORMANCE_PLAN.md`.

### 6.1 Player car — "Pursuit GT" (working name)

| Property | Direction |
| --- | --- |
| Type | Modern sports coupe, front-engine proportions |
| Color | Metallic blue (`#1565D8`) with clearcoat-looking roughness (0.25–0.35) and low metalness on paint (or metallic 0.6 with base slightly darker) |
| Accents | Dark tinted glass, black lower trim and diffuser, silver 5-spoke wheels, bright white LED headlights, red tail light bar |
| Nitro cue | Blue-orange exhaust flames from twin pipes while nitro is active |
| Size (collision box) | 1.9 m wide × 4.5 m long |
| Tri budget | ≤ 40,000 triangles |
| Texture | 1 atlas, 1024 × 1024 max (base color + roughness/metalness packed, normal optional) |

Silhouette must be recognizable from the rear (what the player sees most): wide rear fenders,
full-width tail light, low roof, visible rear window.

### 6.2 Police interceptor

Since Phase 1.1 the in-game model is a licensed detailed sedan GLB (My Garage, CC BY-SA
4.0) shown with an original black-and-white police livery, a roof light bar and a generic
"POLICE" door decal. The original procedural interceptor remains as the loading fallback.


| Property | Direction |
| --- | --- |
| Type | Full-size sedan, aggressive push bar at the front, roof light bar |
| Color | Black body, white roof and front doors (`#0E0F12` / `#F2F4F7`), "POLICE" text optional on the side (generic, not a real department) |
| Lights | Roof light bar with red and blue emissive segments that flash alternately; headlights on |
| Size (collision box) | 2.0 m wide × 4.9 m long |
| Tri budget | ≤ 35,000 triangles |
| Texture | 1 atlas, 1024 × 1024 max |

Do not use any real police department names, badges, or real-world agency trade dress.

### 6.3 Traffic vehicles

| Type | Direction | Size (W × L) | Tri budget |
| --- | --- | --- | --- |
| Sedan | Generic 4-door family car, neutral color | 1.85 m × 4.6 m | ≤ 22,000 |
| Van | Boxy minivan / delivery van | 2.0 m × 5.2 m | ≤ 22,000 |
| Box truck | Cab plus white box trailer | 2.4 m × 8.5 m | ≤ 28,000 |

- Neutral palette (see Section 3.4). Colors are applied as material tint per instance on a
  shared base, so one GLB per type can produce several colors.
- All traffic has emissive red tail lights and dark windows.
- Trucks are longer and slower; they block a lane for longer, so use them less often early.

### 6.4 Vehicle placeholders before Phase 6

| Vehicle | Placeholder geometry | Placeholder color |
| --- | --- | --- |
| Player | Low box body + cabin box + 4 cylinder wheels | Pursuit Blue `#1565D8` |
| Police | Longer box body + cabin + light bar box (emissive red/blue) | Black/white blocks |
| Traffic | Simple boxes of correct size | Neutral greys and muted colors |

Collision boxes match the final sizes from the start so gameplay tuning carries over.

---

## 7. Visual Effects

Effects are small, pooled and cheap. No full-screen post-processing in V1 (ADR-009).

| Effect | Look | Trigger | Budget |
| --- | --- | --- | --- |
| Nitro exhaust flame | Additive orange-blue cone sprites at exhausts | Nitro active | 2 sprites |
| Nitro speed lines | CSS/DOM radial streaks around screen edges, opacity tied to nitro and speed | Nitro active or speed above 220 km/h | DOM overlay, no GPU cost |
| Near-miss whoosh | Short white arc line on the side passed | Near miss | 1–2 pooled sprites |
| Collision sparks | 8–16 small additive orange points, 0.4 s life | Player or police collision | Pool 60 points |
| Road-edge sparks | 4–8 points per frame while scraping | At lateral limit | Pool 30 points |
| Tire smoke | 6–10 soft grey sprites on hard steering at high speed | Hard steering | Pool 30 sprites |
| Damage smoke | Small dark grey sprite trail from hood when damage below 35 | Damage < 35 | 12 sprites |
| Police siren glow | Emissive flashing blocks + small additive halo sprite | Police active | 2 sprites per police |
| Blob shadow | Dark soft circle/rectangle plane under each car (Low profile; also a cheap grounding cue) | Always (Low), optional on Medium/High | 1 mesh per car |
| Takedown burst | 12–20 orange sparks + "TAKEDOWN +500" popup | Police disabled | Pool |

Rules:

- All particles live in fixed-size pools created at load. No runtime creation or garbage.
- Use Points or instanced quads. No per-particle transparent meshes.
- Respect the "Reduced flash effects" setting: lower flashing rate of sirens and disable
  screen flashes.
- Speed feeling comes from FOV, camera shake, particles, and DOM overlays. It does not come
  from blur passes.

---

## 8. Interface Design

### 8.1 Style

- Dark automotive cockpit. Near-black background, layered panels with a thin border and a
  subtle top highlight. Angular cut corners (one corner clipped at 45°) on primary buttons
  and panels to echo the Chakra Petch letterforms.
- Amber for the primary action button (filled amber, dark text). Secondary buttons are
  dark surface with a thin border. Danger actions (Quit, Reset) are outlined red.
- Small uppercase labels with wide tracking. Large numeric values in Chakra Petch.
- Icons: a small set of simple line SVG icons made for the project (pause, play, settings
  gear, sound, rotate device, trophy, speed). No icon library dependency.
- Motion: menu panels fade/slide in over 150–250 ms. HUD values tween quickly. Button
  hover/press states use color and scale changes only. Respect `prefers-reduced-motion`.

### 8.2 HUD layout (desktop)

```
+---------------------------------------------------------------+
|  SCORE 012,450        COMBO x2.00 [====----]    NITRO [=====--]|
|  DIST  4.2 km                          PAUSE [II]  BEST 21,300 |
|                                                               |
|                                                               |
|                     * near-miss popups *                      |
|                                                               |
|                                                               |
|  DAMAGE [##########--] 44      PURSUIT  ||              ( 240 )|
|  STAGE 2   POLICE 2                     ||     km/h  [speedo] |
+---------------------------------------------------------------+
```

HUD groups:

| Group | Contents | Position |
| --- | --- | --- |
| Score group | Score (large, amber), distance below | Top-left |
| Combo group | "COMBO ×N.NN" + timer bar; hidden at ×1.00 | Top-center |
| Control group | Nitro bar (cyan, segmented), pause button, best score | Top-right |
| Damage group | Damage bar with color states, numeric value, pursuit stage and police count | Bottom-left |
| Speedometer | Circular arc gauge (SVG or DOM) with large km/h number and small "km/h" label | Bottom-right |

- All HUD groups sit on a dark translucent panel (`#12151A` at 82%) or have a soft dark
  backdrop gradient. No HUD text touches bright sky without backing.
- Damage bar colors: green above 70%, amber 40–70%, red below 40% with a slow pulse.
- Nitro bar: cyan fill, thin ticks, brighter when full; dim when below 10.

### 8.3 HUD layout (mobile landscape)

```
+----------------------------------------------+
| SCORE 12,450      COMBO x2.0      NITRO [===]|
| 4.2 km                         [II]          |
|                                              |
|                                              |
|  DMG [#####---]   PURSUIT ||          ( 240 ) |
|  [<]  [>]                   [BRAKE]  [NITRO] |
+----------------------------------------------+
```

- Touch controls: left-bottom steering pair `[<] [>]` (two 76 px buttons, or a drag strip in
  the same area), right-bottom `[BRAKE]` and `[NITRO]` (circular, 84 px nitro above/beside
  brake).
- Touch buttons are 40–50% opacity surfaces with light borders, and brighten on press.
- HUD scales down with `clamp()` and uses `env(safe-area-inset-*)` padding.
- On portrait phones during a run: pause the game and show a rotate overlay.

### 8.4 Screen designs

**Main menu**

```
+--------------------------------------------------------------+
|  HIGHWAY PURSUIT                                             |
|  ENDLESS PURSUIT                                             |
|                                                              |
|   [ PLAY ]        (amber, primary)                           |
|   [ GARAGE ]                                                 |
|   [ SETTINGS ]                                               |
|   [ HOW TO PLAY ]                                            |
|                                                              |
|  Best distance 4.2 km   Best score 21,300   PP 1,240   v0.1.0|
+--------------------------------------------------------------+
```

Menu panel is on the left third, over the live 3D highway scene (idle camera, player car
parked in the center lane, light traffic passing).

**Garage**

- Center: player car on a low circular display stand, slowly rotating, with sunset highway
  behind it in soft focus (fog and darkening, no blur pass).
- Left panel: car name "PURSUIT GT", class "SPORTS COUPE", description, Pursuit Points balance.
- Right panel: stat bars (Top Speed, Acceleration, Handling, Durability, Nitro), each 0–10.
- Bottom: Back button. A note: "More cars coming in a future update."

**Settings**

- Panel with grouped rows: Graphics (profile selector Low / Medium / High / Auto), Audio
  (Master, Music, SFX sliders), Controls (Auto-accelerate toggle, shown disabled with a
  note on touch devices),
  Accessibility (reduced flash effects), Data (Reset save, red outlined).
- Changes save immediately. A small "Saved" toast confirms.

**Pause**

- Full-screen dark overlay (70% opacity) with a centered panel: "PAUSED", current distance,
  score and damage, then buttons: Resume (amber), Restart, Settings, Quit to Main Menu.

**Game over**

- Full-screen dark overlay. Center panel: "BUSTED" in large amber display type, subtitle
  "Vehicle disabled". Stats grid in two columns: Distance, Score, Best Score (with "NEW BEST!"
  badge when beaten), Max Combo, Near Misses, Takedowns. Footer row: "PURSUIT POINTS EARNED
  +124". Buttons: Retry (amber), Main Menu (secondary).

**Loading**

- Dark screen with the title and a thin amber progress bar with percentage. Tip text below:
  "Nitro outruns police. Save it for when you need it."

**Rotate overlay (mobile portrait during run)**

- Centered rotate-phone line icon and text: "Rotate your device to play."

---

## 9. Logo and Title Treatment

- Text-based logo only in V1: "HIGHWAY" in Chakra Petch 700 white, "PURSUIT" in amber, both
  uppercase with wide tracking, and a thin slanted underline or road-dash motif.
- No raster logo file needed for V1. If a logo image is added later, it must be original.
- Do not use real car manufacturer logos, badges or brand names anywhere.

---

## 10. Responsive Rules

| Breakpoint | Width | Layout |
| --- | --- | --- |
| Small (phone) | < 640 px | Mobile landscape HUD and touch controls. Menu panels fill width with 16 px margins. |
| Medium (tablet / small laptop) | 640–1024 px | Scaled HUD. Touch controls only on touch devices. |
| Large (desktop) | > 1024 px | Full desktop HUD with keyboard legend on the loading/menu screen. |

- The 3D canvas always fills the whole viewport. UI is a DOM overlay above it.
- Use `100dvh` and safe-area insets to handle mobile browser bars and notches.
- Test widths: 360 × 640 (portrait phone, menu only), 740 × 360 (landscape phone),
  1024 × 768 (tablet), 1366 × 768 and 1920 × 1080 (desktop).

---

## 11. Asset Standards and Budgets

Full budgets are in `PERFORMANCE_PLAN.md`. Visual production rules:

| Asset | Standard |
| --- | --- |
| Car GLBs | One mesh group per car, wheels named, origin at ground center, forward = −Z, real-world meter scale |
| Highway segment GLB or procedural | 100 m long, seamless ends, merged static meshes, shared material atlas per segment |
| Textures | Power-of-two, WebP (or PNG for UI icons), sRGB for color, linear for data maps |
| Texture size | Cars 1024 max, road/barrier tile 1024 (512 on Low), props 512, UI icons SVG |
| Materials | PBR metallic-roughness. Share materials between instances. Max 2–3 materials per car |
| Normals | Smooth where curved, hard where panels meet. No baked high-poly normal maps in V1 unless budget allows |
| Naming | `player_pursuit_gt.glb`, `police_interceptor.glb`, `traffic_sedan.glb`, `traffic_van.glb`, `traffic_truck.glb`, `highway_segment.glb` |

---

## 12. Accessibility

- Color is never the only signal: damage also shows a number and bar length; nitro shows a
  number/percentage; police count shows as text and icons.
- Settings include reduced flash effects and separate audio sliders.
- Minimum touch target 64 × 64 px; minimum body text 14 px.
- `prefers-reduced-motion` reduces menu transitions and disables screen shake intensity.
- WCAG AA contrast for all UI text on its panel.

---

## 13. Open Visual Questions

1. Final car body shapes and whether the player car gets a rear wing (default: small ducktail
   spoiler for a clean silhouette).
2. Whether the sun sits left, center, or right of the road (default: left of center, low).
3. Whether to add billboards with fictional brands (default: simple generic highway signs only).
4. Which exact OFL font versions to pin (decide in Phase 7).
