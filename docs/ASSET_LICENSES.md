# Highway Pursuit — Asset Licences and Sources

Last updated: 2026-12-30 (Phase 1 — Visual Foundation)

This file records the source, author, licence, allowed use, modifications and restrictions
for every third-party asset shipped in the game. If an asset is not listed as third-party
here, it is original work made for this project (see Section 4).

## 1. Shipped third-party assets

### 1.1 Player car — `public/assets/models/player_pursuit_gt.glb`

| Field | Value |
| --- | --- |
| In-game name | Pursuit GT |
| File in repo | `public/assets/models/player_pursuit_gt.glb` (renamed from the source file) |
| Size | 2,478,412 bytes (about 2.48 MB) |
| Geometry after optimisation | 130,116 triangles, 20 meshes (draw calls), 12 materials |
| Source asset name | CarConcept (file `CarConcept.glb`) |
| Source repository | Khronos Group, glTF-Sample-Assets |
| Source page | https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept |
| Direct source file | https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb |
| Source licence file | https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/CarConcept/LICENSE.md |
| Author / credit | The asset was started from a public-domain concept car 3D model by **Unity Fan** (https://sketchfab.com/3d-models/free-concept-car-004-public-domain-cc0-4cba124633eb494eadc3bb0c4660ad7e), then optimised and converted to glTF by the **Khronos glTF-Sample-Assets** contributors. |
| Licence | **Creative Commons Attribution 4.0 International (CC-BY-4.0)**, SPDX `CC-BY-4.0`, https://creativecommons.org/licenses/by/4.0/legalcode |
| Commercial use | Allowed by CC-BY-4.0, with attribution (see Section 5). |
| Modification | Allowed by CC-BY-4.0. Modifications are listed below and the modified file is distributed under the same licence. |
| Restrictions | The source licence states: "This license excludes logos and associated trademarks." The source model contains Khronos logos and trademarks. Our optimised build removes all textures (including every Khronos logo, emblem and the "KHRONOS" tyre text), so no Khronos logo or trademark is shipped. Khronos does not endorse this project. |

**Attribution text (required by CC-BY-4.0):**

> "Pursuit GT" player car is based on "CarConcept" from the Khronos glTF-Sample-Assets
> project (https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept),
> licensed under CC-BY-4.0. The original concept car model was created by Unity Fan and
> released as public domain (CC0). The model was optimised and modified for Highway Pursuit
> (see `docs/ASSET_LICENSES.md`).

**Changes made by us** (`scripts/optimize-player-model.mjs`, offline build step):

- Removed interior, engine, axles, brake pad, body underside and wiper meshes to cut
  triangles and download size for a highway chase game.
- Removed all embedded textures, images and KHR material extensions (clearcoat,
  transmission, iridescence, emissive strength, variants, texture transform) so the model
  uses the game's own PBR materials and no Khronos logo or mark is shipped.
- Straightened the steered front wheels of the showcase model and aligned the wheels to the
  ground (y = 0).
- Rotated the model 180° so its front faces −Z (the highway direction).
- Merged meshes by material and gave each material a simple logical name
  (`paint`, `trim`, `glass`, `headlight`, `brakelight`, `signallight`, `plate`, `rim`,
  `tire`, `disc`, `caliper`, `chrome`).
- The game recolours the `paint` material to Pursuit Blue at runtime, and adds its own
  lights, glass, damage decal, wheel spin/steer and blob shadow.

**Regenerate the file** (from the repository root, needs network access for the source
file):

```bash
curl -L -o CarConcept.glb https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb
node scripts/optimize-player-model.mjs CarConcept.glb public/assets/models/player_pursuit_gt.glb
```

The source GLB is not stored in this repository.

## 2. Third-party candidates reviewed and not shipped

These were checked during Phase 1 and rejected. They are not in the repository.

| Candidate | Source | Licence (as stated by source) | Reason not used |
| --- | --- | --- | --- |
| CarConcept (unmodified source) | Khronos glTF-Sample-Assets | CC-BY-4.0 with trademark exclusion | 11.8 MB, 213k triangles, 97 meshes, embedded textures with Khronos logos; used only as the source for our optimised `player_pursuit_gt.glb`. |
| Ferrari 458-like `ferrari.glb` | three.js examples (`examples/models/gltf/ferrari.glb`) | No clear, verifiable licence found for the model | Licence could not be verified, so it was not shipped. |
| Low-poly police cars | Poly Pizza | CC0 or CC-BY 3.0 depending on author (for example Kay Lousberg, Quaternius, Grzybek) | 1.3k–5k triangles; lower quality than the existing procedural interceptor. No high-quality, clearly licensed police sedan GLB with a direct download was found. |
| Other Sketchfab car models | Sketchfab | Varies per model | Downloads need a Sketchfab account login; most licences could not be confirmed for redistribution. |

## 3. Police interceptor

The police interceptor remains **original procedural art** (`src/game/vehicles/PoliceFactory.ts`
and `src/game/vehicles/vehicleTextures.ts`). The Phase 1 upgrade adds smooth body normals,
a white roof and door panels, a push bar, spotlights, a light bar prepared for animation and
an original "POLICE" door livery drawn on a canvas (generic wording, no real department,
badge or brand). No third-party police model was suitable (see Section 2).

## 4. Original work (no third-party licence needed)

All other art is original and generated in code at runtime or in an offline script made for
this project:

- Police interceptor, traffic sedan/van/truck: `src/game/vehicles/*Factory.ts`
- Highway road, lane paint, Jersey barrier, guardrails, street lamps, signs, billboards,
  overpasses, trees, bushes, rocks, buildings: `src/game/world/SceneryFactory.ts`
- Procedural canvas textures (asphalt, roughness, normal, ground, facades, signs,
  billboards, light pool, damage decals, police livery): `src/game/world/sceneryTextures.ts`
  and `src/game/vehicles/vehicleTextures.ts`
- Mountain ranges: `src/game/world/mountains.ts`
- Sky dome shader, light-pool and environment map: `src/game/render/`
- Fonts: Chakra Petch and Inter, SIL Open Font License 1.1 (`public/fonts/OFL-*.txt`)
- Audio: synthesized in the browser with the Web Audio API (no audio files)

No real vehicle brands, manufacturer logos, police department names or badges are used.

## 5. Where attribution appears

- This file (`docs/ASSET_LICENSES.md`)
- `public/assets/CREDITS.md`
- `README.md` and the Phase 1 notes
- The source comment in `src/game/assets/AssetManifest.ts`
