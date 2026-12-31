# Highway Pursuit — Asset Credits

Most art and all audio are original work made for this project. Two third-party 3D models
are shipped: the player car under CC-BY-4.0 and the police interceptor under CC BY-SA 4.0.
Full licence records are in `docs/ASSET_LICENSES.md`.

## Third-party police model (CC BY-SA 4.0)

- **Police interceptor "Police Interceptor"** — `public/assets/models/police_interceptor.glb`.
  Based on "Crown Victoria 2008 P71" (distant mesh) by **My Garage**,
  https://github.com/sunoj/my-garage-models/tree/main/models/crownVic
  Licensed under Creative Commons Attribution-ShareAlike 4.0 International
  (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/legalcode
  Modifications for Highway Pursuit: rotated front to −Z, split out four rotating wheels,
  merged the body into named meshes with baked vertex colours, baked the white roof,
  re-materialled in engine, and added a red/blue roof light bar and generic "POLICE" door
  livery. The modified model is distributed under CC BY-SA 4.0. The source licence covers
  only the author's rights in the model; no manufacturer badge, name or endorsement is used
  and manufacturers have not endorsed this project. My Garage does not endorse this project.

## Third-party player model (CC-BY-4.0)

- **Player car "Pursuit GT"** — `public/assets/models/player_pursuit_gt.glb`.
  Based on "CarConcept" from the Khronos glTF-Sample-Assets project:
  https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
  Licensed under Creative Commons Attribution 4.0 International (CC-BY-4.0).
  The original concept car was created by **Unity Fan** (public domain / CC0) and was
  optimised and converted to glTF by the Khronos glTF-Sample-Assets contributors.
  Modifications for Highway Pursuit: removed interior and unseen parts, removed all
  textures and Khronos logos, straightened and grounded the wheels, rotated front to −Z,
  merged by material, and re-materialled in engine. The modified model stays under
  CC-BY-4.0. The source licence excludes Khronos logos and trademarks; none are shipped.
  Khronos does not endorse this project.

## 3D art and effects (original, procedural)

- Player car fallback "Pursuit GT": `src/game/vehicles/VehicleFactory.ts`
- Procedural police interceptor fallback: `src/game/vehicles/PoliceFactory.ts` (smooth
  lofted body, push bar, spotlights, light bar; original canvas "POLICE" door livery in
  `vehicleTextures.ts`); light bar geometry and door livery panels for the GLB model live in
  `src/game/vehicles/PoliceInterceptorVisual.ts`
- Traffic sedan, van and box truck: `src/game/vehicles/TrafficFactory.ts`
- Highway segments, lane paint, Jersey barrier, guardrails, lamps, signs, billboards,
  overpasses, buildings, trees, bushes, rocks: `src/game/world/SceneryFactory.ts`
- Smooth mountain ranges: `src/game/world/mountains.ts`
- Procedural canvas textures (asphalt map/roughness/normal, ground, facade + night-window
  atlas, sign atlas, billboard atlas, foliage atlas, light pool, scuff, crack):
  `src/game/world/sceneryTextures.ts` and `src/game/vehicles/vehicleTextures.ts`
- Sky dome shader: `src/game/render/SkyDome.ts`
- Environment map (procedural PMREM gradient sky): `src/game/render/EnvironmentMap.ts`
- Time-of-day palettes: `src/game/config/timeOfDay.ts`
- Particle effects (sparks, nitro flames, smoke, siren glow):
  `src/game/systems/ParticleSystem.ts`

No real vehicle brands, police department names or badges are used.

## Audio (original, synthesized)

All sound is synthesized in the browser with the Web Audio API
(`src/game/systems/audio/`). No audio files are bundled.

## Fonts (third-party, SIL Open Font License 1.1)

- Chakra Petch (Cadson Demak) — `public/fonts/ChakraPetch-600.woff2`,
  `public/fonts/ChakraPetch-700.woff2`; license: `public/fonts/OFL-ChakraPetch.txt`
- Inter (The Inter Project Authors) — `public/fonts/Inter-400.woff2`,
  `public/fonts/Inter-500.woff2`, `public/fonts/Inter-600.woff2`; license:
  `public/fonts/OFL-Inter.txt`
