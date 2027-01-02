# Highway Pursuit — Asset Licences and Sources

Last updated: 2027-01-02 (Phase 3 — Connected Open World map references)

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

### 1.2 Police interceptor — `public/assets/models/police_interceptor.glb`

| Field | Value |
| --- | --- |
| In-game name | Police Interceptor (unnamed fictional highway patrol unit) |
| File in repo | `public/assets/models/police_interceptor.glb` (renamed from the source file) |
| Size | 1,273,468 bytes (about 1.27 MB) |
| Geometry after optimisation | 51,829 triangles, 11 meshes, 1 shared source material (remapped in engine) |
| Source asset name | Crown Victoria 2008 P71 — distant mesh `crownVic-lod.glb` (folder `models/crownVic/`) |
| Source repository | `sunoj/my-garage-models` — "My Garage vehicle library" |
| Source page | https://github.com/sunoj/my-garage-models/tree/main/models/crownVic |
| Direct source file | https://raw.githubusercontent.com/sunoj/my-garage-models/main/models/crownVic/crownVic-lod.glb |
| Source licence file | https://github.com/sunoj/my-garage-models/blob/main/LICENSE.md (the GLB header also carries the copyright notice) |
| Author / credit | **My Garage** (https://github.com/sunoj/my-garage-models) |
| Licence | **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**, SPDX `CC-BY-SA-4.0`, https://creativecommons.org/licenses/by-sa/4.0/legalcode |
| Commercial use | Allowed by CC BY-SA 4.0, with attribution and share-alike. |
| Modification | Allowed. Modified versions must be shared under the same (or a compatible) licence, with credit, a licence link and a note that changes were made. Our modified `police_interceptor.glb` is published in this public repository under CC BY-SA 4.0. |
| Restrictions | ShareAlike applies to the adapted model. The source README adds: "The license covers only the authors' rights in the original model geometry and materials. Vehicle names identify the subjects. Manufacturers have not endorsed these studies. Trademarks, designs and other third-party rights may require separate permission." The game therefore shows no manufacturer name, badge, model name or real police department marks; the model is presented as a generic fictional interceptor with original generic livery. My Garage and the vehicle manufacturer do not endorse this project. |
| Textures | None. The source has no textures or UVs; colours come from the game's own PBR materials. |

**Attribution text (required by CC BY-SA 4.0):**

> "Police Interceptor" is based on "Crown Victoria 2008 P71" by **My Garage**
> (https://github.com/sunoj/my-garage-models), licensed under CC BY-SA 4.0
> (https://creativecommons.org/licenses/by-sa/4.0/). The model was modified for Highway
> Pursuit: geometry was rotated, split into wheels and body meshes, merged and recoloured,
> the white roof was baked in, and the light bar, door livery and engine materials were
> added. The modified model is distributed under CC BY-SA 4.0.

**Changes made by us** (`scripts/optimize-police-model.mjs`, offline build step):

- Decoded the meshopt-compressed source with the Three.js `MeshoptDecoder` (already part of
  the `three` dependency) and wrote an uncompressed GLB (no decoder needed at runtime).
- Rotated the model 180° so its front faces −Z (the highway direction) and grounded the
  wheels at y = 0; kept the source's real-world metres (length 5.38 m, width 2.0 m body).
- Split the four wheels (tyres, alloys, brake discs, hubs) around the axle centres into
  separately rotating `WheelFrontL/R` and `WheelRearL/R` meshes; merged all other parts
  into seven named body meshes (Body, Livery, Metal, Glass, Headlights, Indicators,
  Taillights) with baked per-part vertex colours.
- Baked the white roof skin onto the roof triangles (source body is one colour); the white
  door panels are clean livery panels added by the engine.
- Removed the clearcoat extension and all source materials; the engine applies its own PBR
  materials, solid-black body, white livery, clearcoat, glass, glowing lamps and a new
  red/blue roof light bar plus generic "POLICE" door decals.

**Regenerate the file** (from the repository root, needs network access for the source
file):

```bash
curl -L -o crownVic-lod.glb https://raw.githubusercontent.com/sunoj/my-garage-models/main/models/crownVic/crownVic-lod.glb
node scripts/optimize-police-model.mjs crownVic-lod.glb public/assets/models/police_interceptor.glb
```

The source GLB is not stored in this repository.

## 2. Third-party candidates reviewed and not shipped

These were checked during Phase 1 and rejected. They are not in the repository.

| Candidate | Source | Licence (as stated by source) | Reason not used |
| --- | --- | --- | --- |
| CarConcept (unmodified source) | Khronos glTF-Sample-Assets | CC-BY-4.0 with trademark exclusion | 11.8 MB, 213k triangles, 97 meshes, embedded textures with Khronos logos; used only as the source for our optimised `player_pursuit_gt.glb`. |
| Ferrari 458-like `ferrari.glb` | three.js examples (`examples/models/gltf/ferrari.glb`) | No clear, verifiable licence found for the model | Licence could not be verified, so it was not shipped. |
| Low-poly police cars | Poly Pizza | CC0 or CC-BY 3.0 depending on author (for example Kay Lousberg, Quaternius) | 1.3k–6k triangles; too low detail for the Phase 1.1 standard. |
| `police-max.glb` (Polizeiwagen) | `mvb78/3dcity-assets` (Michael van Bonn, 3dcity.live) | CC BY 4.0 | Self-built station wagon, 22k triangles, no textures. Clearly licensed and usable, but it is a European estate car with simpler shape than the chosen interceptor and less detail in the front, rear and wheels. |
| Other Sketchfab car models | Sketchfab | Varies per model | Downloads need a Sketchfab account login; most licences could not be confirmed for redistribution. |

## 3. Police interceptor

Since Phase 1.1 the police interceptor uses the licensed GLB in Section 1.2
(`public/assets/models/police_interceptor.glb`), shown by `PoliceInterceptorVisual`
(`src/game/vehicles/PoliceInterceptorVisual.ts`). The original procedural interceptor in
`src/game/vehicles/PoliceFactory.ts` is kept as the **fallback**; if the GLB fails to load
or parse, every pooled unit keeps the procedural visual and the game still starts. The
procedural model also supplies the fallback livery canvas (`createPoliceLiveryTexture`),
which the GLB visual reuses for its generic "POLICE" door decal.

## 4. Original work (no third-party licence needed)

All other art is original and generated in code at runtime or in an offline script made for
this project:

- Procedural police interceptor fallback, traffic sedan/van/truck: `src/game/vehicles/*Factory.ts`
- Police interceptor light bar geometry, door panels and decal placement:
  `src/game/vehicles/PoliceInterceptorVisual.ts` (model geometry is third-party, see 1.2)
- Highway road, lane paint, Jersey barrier, guardrails, street lamps, signs, billboards,
  overpasses, foliage cards, bushes, rocks, buildings: `src/game/world/SceneryFactory.ts`
- Procedural canvas textures (asphalt, roughness, normal, ground, facades, signs,
  billboards, foliage atlas, light pool, damage decals, police livery):
  `src/game/world/sceneryTextures.ts` and `src/game/vehicles/vehicleTextures.ts`
- Mountain ranges: `src/game/world/mountains.ts`
- Sky dome shader, light-pool and environment map: `src/game/render/`
- Phase 3 open-world geometry, terrain, roads, flyovers, buildings, landmarks, barricades,
  turbines, signs and canvas textures: `src/game/world/sikarWorldStatic.ts`,
  `sikarWorldChunks.ts`, `sikarWorldPlacements.ts`, `sikarWorldGeometry.ts`,
  `sikarWorldMaterials.ts`, `sikarWorldTextures.ts`, `sikarTerrain.ts`, `sikarMap.ts`
- Auto rickshaw and motorcycle traffic geometry: `src/game/vehicles/TrafficFactory.ts`
- Fonts: Chakra Petch and Inter, SIL Open Font License 1.1 (`public/fonts/OFL-*.txt`)
- Audio: synthesized in the browser with the Web Audio API (no audio files)

No real vehicle brands, manufacturer logos, police department names or badges are used.

## 5. Where attribution appears

- This file (`docs/ASSET_LICENSES.md`)
- `public/assets/CREDITS.md`
- `README.md` and the Phase 1 / Phase 1.1 notes
- The `copyright` field inside `public/assets/models/police_interceptor.glb` and the source
  comments in `src/game/assets/AssetManifest.ts` and `scripts/optimize-police-model.mjs`

## 6. Phase 3 map references (no third-party map assets shipped)

The Sikar-inspired open world uses **facts only** from public sources: place names and
relative positions. No map tiles, map images, vector extracts, photographs, building
models, business logos or other third-party artwork are included in the repository or
the built game. All map geometry, roads, buildings, terrain, textures and sign lettering
are original work generated in code (see Section 4).

| Reference | Use in the project | Licence / terms noted |
| --- | --- | --- |
| OpenStreetMap (https://www.openstreetmap.org/copyright) | Compared relative positions and directions of Sikar districts, roads, Harsh Parvat and Jeen Mata. No OSM data or tiles are shipped or derived into the map files. | Data © OpenStreetMap contributors, ODbL 1.0 (https://opendatacommons.org/licenses/odbl/). Attribution given for reference only. |
| Public listings and contact pages (Sikar Junction station, Milan Restaurant, District Court, Sanjay Restaurant, Jawaharji Pandya, Matrix Academy, GCI, ALLEN, Harshnath Temple, Jeen Mata) | Factual names, relative locations and plain-text sign labels. | Publicly stated facts; no listing text, logo, photograph or artwork copied. |

Names shown on signs (GHANTA GHAR, SIKAR RAILWAY STATION, MILAN RESTAURANT, DISTRICT
COURT, SIKAR BUS STAND, JAWAHAR JI PANDYA, GCI, MATRIX, SANJAY RESTAURANT, ALLEN,
HARSHNATH TEMPLE, JEEN MATA TEMPLE, SUBHASH CHOWK, PIPRALI ROAD FLYOVER, FATEHPUR ROAD
FLYOVER, RIICO STORAGE, plus generic shop names such as CHAI & SNACKS, KIRANA STORE and
GIRLS HOSTEL) are used only to identify places descriptively. No endorsement by any named
institution, business, or OpenStreetMap is implied. ALLEN, GCI and Matrix are plain text
on generic buildings with no official logo or copied brand artwork. "RIICO STORAGE" is a
generic label chosen for the warehouse yard and does not represent a specific company.

The flyovers, wind farm, industrial area, village loops and exact street geometry are
designed for gameplay, not copied from any source. Sources, compression and uncertainties
are documented in [MAP_DESIGN.md](MAP_DESIGN.md).
