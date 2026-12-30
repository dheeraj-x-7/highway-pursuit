# Highway Pursuit — Asset Credits

V1 uses original art and audio made for this project. No third-party models, textures,
music tracks or sound effects are included.

## 3D art and effects (original, procedural)

All 3D visuals are generated in code at runtime with Three.js geometry and shaders:

- Player car "Pursuit GT": `src/game/vehicles/VehicleFactory.ts`
- Police interceptor: `src/game/vehicles/PoliceFactory.ts`
- Traffic sedan, van and box truck: `src/game/vehicles/TrafficFactory.ts`
- Highway segments, lane paint, barriers, guardrails, lamps, signs, trees, hills:
  `src/game/world/SceneryFactory.ts`
- Sky dome shader: `src/game/render/SkyDome.ts`
- Environment map (procedural PMREM gradient sky): `src/game/render/EnvironmentMap.ts`
- Procedural canvas textures (asphalt, roughness, ground, light pool, scuff, crack):
  `src/game/vehicles/vehicleTextures.ts`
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
