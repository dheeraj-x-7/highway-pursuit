# Highway Pursuit — Sikar Open World Map Design (Phase 3)

Status: Phase 3 implemented and verified (automated browser checks, local production build)
Last updated: 2027-01-02

This document describes the connected, Sikar-inspired open world added in Phase 3: the
road graph, regions, landmarks, flyovers, construction and broken roads, traffic and
police navigation, world streaming, how real-world references were used, the resulting
uncertainties, and the verification evidence. The map is an **original, compressed,
gameplay-first interpretation** of Sikar, Rajasthan. It is not a survey map and not
navigation-grade.

---

## 1. Sources, Attribution and Rules

Real-world references were used only to check **relative positions and factual names**:

- **OpenStreetMap contributors** (https://www.openstreetmap.org/copyright, data ©
  OpenStreetMap contributors, ODbL 1.0). Used to compare relative positions and
  directions of the old city, Station Road, Piprali Road, Nawalgarh Road, Fatehpur Road,
  Jaipur Road (NH-52), Harsh Parvat and Jeen Mata. **No OpenStreetMap tiles, vector data,
  geometry or derived database is shipped.** The map geometry is original.
- **Public business and institution listings** (search-result snippets and public contact
  or directory pages): Ghanta Ghar / Subhash Chowk, Sikar Junction railway station,
  Milan Restaurant (Station Road, opposite District Court), District Court, Sanjay
  Restaurant (Piprali Road), Jawaharji Pandya (CLC St / Piprali Road), Matrix Academy
  (Piprali Road), Gurukripa Career Institute (GCI, Piprali Road) and the ALLEN contact
  page ("Near Piprali Circle, Jhunjhunu Bypass, Piprali Road, Samrathpura, Sikar").
- **Public pilgrimage and travel references** for Harshnath Temple (south of Sikar on
  Harsh Parvat) and the Jeen Mata temple complex (south-east of Harsh Parvat).

Rules followed in the map:

- Only **factual place names and relative positions** are used. Sign text is plain
  lettering drawn on procedural canvas textures; no real business logo, trademark
  artwork, map tile, map screenshot or copyrighted drawing is included.
- Allahabad/ALLEN, GCI and Matrix appear as plain text labels on generic coaching
  buildings; no official logo or colour scheme is copied.
- The flyovers, the wind farm, the industrial area, village loops and the exact road
  geometry are **designed for gameplay**. There is no claim that a real Piprali Road
  flyover or Fatehpur Road flyover exists in this exact form; they are required map
  features placed at plausible corridor positions.
- No endorsement by any named institution, business or OpenStreetMap is implied.

Attribution for the map references: "Map layout inspired by public map data ©
OpenStreetMap contributors (ODbL) and public place listings for Sikar, Rajasthan. All
geometry, textures and buildings are original work."

---

## 2. Coordinates, Scale and Compression

- World units are **metres**. `+x` is east, `+s` is north. The renderer maps a world point
  `(x, s, y)` to `(x, y, -s)` inside a world group that is anchored every frame at
  `(-playerX, -playerY, +playerS)`; the player visual and camera stay at the scene origin
  (the existing player-anchored rendering design is preserved).
- The urban core is built at about **1:3 to 1:4** of real distances; Harsh Parvat and
  Jeen Mata are compressed to about **1:6** so the full map is a few minutes of driving.
  The complete drivable extent is roughly 3.2 km × 4.2 km (`x` ≈ −1400…1220, `s` ≈
  −2130…1800).
- Elevation layers: ground roads at `y = 0` or terrain height; both flyover decks at
  `y = 6.5 m`; ramps interpolate between ground and deck. Harsh Parvat roads and
  landmarks use natural terrain height (`terrainHeightAt`), up to about 120 m at
  Harshnath Temple.

### Uncertainty table

| Item | What the public sources say | What the game uses | Uncertainty |
| --- | --- | --- | --- |
| Ghanta Ghar | Clock Tower at Subhash Chowk, Sikar (~27.6094 N, 75.1386 E) | Old City junction at (0, 0); tower at (24, −20) facing the chowk | Sign and relative placement only; exact street geometry is invented |
| Sikar Junction station | ~27.6168 N, 75.1533 E; about 1.5 km east and 0.8 km north-east of Ghanta Ghar | Station at (468, 326), about 500 m from the city core | Compressed distance; exact orientation schematic |
| Milan Restaurant | Listing "Milan Restaurant, Opposite District Court" (~27.61786 N, 75.15102 E); another listing uses the name on Nawalgarh Road | Station Road at (355, 142), opposite District Court Chowk | Which listing is the same business is not confirmed; this placement follows the Station Road listing |
| District Court | Opposite Milan Restaurant on Station Road | District Court Chowk at (250, 120) | Approximate block |
| Sanjay Restaurant | Piprali Rd, New Janta Colony (~27.6243 N, 75.1672 E), north of Jawaharji Pandya | Piprali Road north of GCI/Matrix at (362, 848) | Distance compressed; side of road approximate |
| Jawaharji Pandya | CLC St near Gurukripa Hospital Chowk (~27.6223 N, 75.1598 E), south-west of Sanjay Restaurant | Jawaharji Pandya Chowk at (215, 470) | Compressed toward the city centre |
| Matrix Academy | Piprali Road, opposite Ganpati Plaza | Beside Matrix Chowk (290, 730) | Exact block approximate; Ganpati Plaza represented by the chowk |
| GCI | Listed on Piprali Road, between Jawaharji Pandya and Matrix | At (296, 602) | Exact block approximate |
| ALLEN | "Near Piprali Circle, Jhunjhunu Bypass, Piprali Road, Samrathpura, Sikar" | Beside Piprali Circle at (505, 1384) | Exact side approximate; label is plain text only |
| Harshnath Temple | Harsh Parvat, south of Sikar (~27.4996 N, 75.1722 E), ~12–14 km from the city | Hilltop at (−160, −2108), ~2 km south of the city core | Compressed ~6×; road bends are invented |
| Jeen Mata | Temple complex ~7 km south-east of Harshnath | At (800, −1775), about 350 m from the Harsh foothill road | Compressed ~6×; relative direction kept (south-east of Harsh) |
| Piprali Road flyover and Fatehpur Road flyover | Not placed from a source; required gameplay features | Piprali deck (385, 1065)→(410, 1175) above the Piprali ground road; Fatehpur deck (−735, 252)→(−845, 292) above the Fatehpur ground road | Design positions adapted for gameplay |
| Wind turbines | Wind farm on the Harsh Parvat ridges | 9 turbines along the Harsh ridges and high ground (−670…190, −1600…−2034) | Count, size and exact spots are original |
| Bus stand, RIICO storage, Subhash Chowk gate | General knowledge only | Bus stand next to the station forecourt; generic storage yard in the industrial area | Approximate / generic |

---

## 3. Regions (A–J and countryside)

All regions are reachable from the start; there are no region locks, level gates or
unlock conditions. The player spawns on Jaipur Road (`x = 77, s = −452`, heading 0.17,
edge `jaipur_0__jaipur_1`) facing the city, away from junctions.

| Letter | Region id | Name | Main features | Connected by |
| --- | --- | --- | --- | --- |
| A | `oldcity` | Old Sikar City | Ghanta Ghar, Subhash Chowk, narrow market lanes, broken patched lane | Station Road, Piprali Road, Fatehpur Road, Jaipur Road |
| B | `station` | Station Road | Railway station, Milan Restaurant, District Court, bus stand | Old City, Nawalgarh Road |
| C | `piprali` | Piprali Road | Jawaharji Pandya, GCI, Matrix, Sanjay Restaurant, ALLEN, coaching hostels, Piprali Circle, Piprali flyover and ground road | Old City, Nawalgarh Road, Piprali north country road |
| D | `nawalgarh` | Nawalgarh Road | Commercial and residential corridor, drain work | Station Road, Piprali bypass, outer Nawalgarh country loop |
| E | `fatehpur` | Fatehpur Road | Fatehpur flyover and ground road, village edge to the west | Old City, west village loop, outer country road |
| F | `jaipur` | Jaipur Road | Divided NH-52 highway, service roads, dhabas, widening work | Old City, Jeen Mata Road, service loop |
| G | `harsh` | Harsh Parvat | Mountain road, Harsh Viewpoint, Harshnath Temple, wind turbines, foothill connector | Jaipur Road via Harsh base, Jeen connector |
| H | `jeen` | Jeen Mata | Country road, Jeen Mata temple complex, hill backdrop, east village link | Jaipur Road, Harsh foothill connector, east village |
| I | `village` | Villages | West and east village loops, fields, water tanks, dusty tracks, one broken link and one repair section | Fatehpur Road, Jaipur Road, Jeen Mata Road, industrial area |
| J | `industrial` | Industrial Area | Warehouse grid and service roads, RIICO storage yard | Nawalgarh Road, east village |
| — | `outer` | Rajasthan Countryside | Open dry land and long country roads on the map edges | Country loops off Jaipur, Nawalgarh, Fatehpur, Piprali north |

`regionAtPosition(x, s)` reports the region from the nearest road node (or a geometric
rule for the hills and the far edges), and the debug HUD shows the current region name.

---

## 4. Road Graph

Defined in `src/game/world/sikarMap.ts` and built by `RoadNetwork` in
`src/game/world/roadGraph.ts` (pure data, unit tested, no Three.js dependency).

- **131 nodes, 181 edges.** Nodes carry `id, x, s, y, region, name?, junction?`.
  Edges carry `id, from, to, cls, width, lanes, speed, layer, condition, divided /
  divider, noTraffic?, sidewalk, curve, constructionSide?, name?`.
- **Spline segments:** a straight edge is a line; an edge with `curve: {x, s}` is a
  quadratic Bézier whose control point is that world point. Each edge is sampled
  analytically in arc-length space, so position, heading, width and lane offsets are
  smooth and join correctly at shared nodes.
- **Junctions:** nodes flagged `junction: true` are roundabout-like or crossing nodes
  with several incident edges. Every city corridor has at least two different routes
  between neighbouring regions, and the outer loops give alternative routes around the
  city. All main corridors meet at shared nodes; the elevated decks cross the ground
  roads **without a junction at the crossing**, so the layer-aware nearest search keeps
  deck and ground traffic separate. The ramps connect each deck to the ground network at
  both ends.

### Road classes (defaults in `roadGraph.ts`)

| Class | Width (m) | Lanes | Design speed (m/s) | Sidewalk (m) | Typical use |
| --- | --- | --- | --- | --- | --- |
| `market` | 8.6 | 2 | 9 | 2.4 | Old City bazaar lanes |
| `street` | 10.5 | 2 | 12 | 3.0 | City connectors, Station Road, ground streets |
| `arterial` | 13.5 | 4 | 17 | 3.6 | Piprali Road, Nawalgarh Road, Fatehpur Road, Jeen Mata Road |
| `highway` | 15.5 | 4 | 26 | 0 | Jaipur Road / NH-52 (divided, 22–28 m/s) |
| `country` | 9.0 | 2 | 15 | 0.8 | Village loops and outer roads |
| `mountain` | 9.5 | 2 | 14 | 0 | Harsh Parvat roads (terrain-following) |
| `dirt` | 6.0 | 1 | 11 | 0 | Off-road tracks (no traffic) |
| `service` | 6.5 | 2 | 11 | 0 | Service roads, warehouse grid, dhaba access |
| `ramp` | 11.0 | 2 | 16 | 0 | Flyover approach ramps |

Dijkstra routing (`RoadNetwork.findRoute`) weights edges by `length ×
CLASS_ROUTE_COST / speed` and excludes dirt and unfinished lanes, so police and test
routes use the drivable network. `nearest(x, s, yNow)` is layer-aware: it prefers edges
whose elevation `y` is close to `yNow` (a deck at 6.5 m is preferred over the ground road
below for a player or traffic unit at 6.5 m, and the reverse at ground level).

### Flyovers (two separate structures)

| Flyover | Deck edge | Deck nodes (x, s) | Deck y | Ground road underneath | Notes |
| --- | --- | --- | --- | --- | --- |
| Piprali Road Flyover | `piprali_flyover` | (385, 1065) → (410, 1175) | 6.5 m | `piprali_ground_cross`, (215, 1115) → (640, 1115), y = 0 | Ramps `piprali_fly_s__piprali_fly_up` and `piprali_fly_end__piprali_ramp_end`; deck 12 m wide, 2 lanes; parapets, piers, sign gantry and flyover sign |
| Fatehpur Road Flyover | `fatehpur_flyover` | (−735, 252) → (−845, 292) | 6.5 m | `fatehpur_ground_cross`, (−765, 60) → (−800, 520), y = 0 | Ramps `fatehpur_ramp_s__fatehpur_fly_up` and `fatehpur_fly_end__fatehpur_ramp_end`; deck 12 m wide, 2 lanes; parapets, piers and flyover sign |

The two flyovers are independent edges on different corridors; they do not share nodes.
The ground road below each flyover is a normal, fully connected road with its own
junctions, shops and traffic. The player's lateral bound on decks and ramps is tight
(half deck width plus 0.6 m) so the car cannot drive off the side; on ground roads the
bound includes a shoulder.

### Construction and broken roads

| Edge | Class | Condition | Effect |
| --- | --- | --- | --- |
| `piprali_circle__piprali_north` | country | construction, side +1 (east) | Right lane closed by barricades and cones; drivable range ≈ −6.3 m … +0.45 m (total 9.0 m) |
| `nawal_2__nawal_3` | arterial | construction, side +1 | Drain work: one side closed |
| `vill2_c__vill2_s` | country | construction, side −1 (west) | Village road repair: one side closed |
| `jaipur_5__jaipur_6` | highway | construction, side +1 | NH-52 widening work: right lane closed |
| `old_e1__old_e2` | market | broken | Patched, uneven old market lane |
| `svc_a__svc_b` | service | broken | Cracked service road |
| `vill1_w__vill1_c` | country | broken | Rough village link |
| `jeen_2__jeen_3` | country | broken | Damaged stretch on Jeen Mata Road |

Construction sections are modelled as a **narrowed drivable bound**
(`lateralRangeForEdge` in `sikarMap.ts`): the closed side loses one lane width (at least
35% of the half width), red/white barricades and orange cones are placed along the closed
side, and `VehicleBody.driveStep` bounces the car off the new bound with the normal
(1, 0) or (−1, 0) alongside the existing barrier rules. Broken sections keep their full
width, are visually patchy (dark repair slabs, edge rubble) and are still drivable.

---

## 5. Landmarks and Map Content

All buildings are original procedural geometry built in `sikarWorldStatic.ts` from the
placement data in `sikarWorldPlacements.ts`; signs are canvas textures drawn in
`sikarWorldTextures.ts`. No external models, photos, tiles or logos are used.

| Landmark | Sign text | Region | Position (x, s) | Facing (rad, 0 = +s) | Notes |
| --- | --- | --- | --- | --- | --- |
| Ghanta Ghar | GHANTA GHAR | oldcity | 24, −20 | −0.876 | Clock tower with four clock faces, chhatri and plinth beside Subhash Chowk |
| Subhash Chowk gate | SUBHASH CHOWK | oldcity | −26, 22 | 1.2 | Entrance board to the old market lanes |
| Sikar Railway Station | SIKAR RAILWAY STATION | station | 468, 326 | −2.2 | Station building, platform canopy, name board, autos and bus in front |
| Milan Restaurant | MILAN RESTAURANT | station | 355, 142 | −0.728 | Opposite District Court Chowk, awnings and outdoor umbrellas |
| District Court | DISTRICT COURT | station | 250, 120 | 2.41 | Court building at District Court Chowk |
| Bus stand | SIKAR BUS STAND | station | 345, 286 | 0.96 | Bus-stand loop beside the station forecourt |
| Jawaharji Pandya | JAWAHAR JI PANDYA | piprali | 182, 478 | 1.85 | At Jawaharji Pandya Chowk on Piprali Road |
| GCI | GCI | piprali | 296, 602 | −1.29 | Gurukripa Career Institute block on Piprali Road |
| Matrix | MATRIX | piprali | 262, 738 | 1.85 | Matrix Academy block beside Matrix Chowk |
| Sanjay Restaurant | SANJAY RESTAURANT | piprali | 362, 848 | −1.25 | At Sanjay Restaurant Chowk |
| ALLEN | ALLEN | piprali | 505, 1384 | −1.25 | Near Piprali Circle; plain-text label only, no logo |
| Harshnath Temple | HARSHNATH TEMPLE | harsh | −160, −2108 | 0.62 | Hilltop temple complex at the end of the mountain road |
| Jeen Mata Temple | JEEN MATA TEMPLE | jeen | 800, −1775 | 0.876 | Temple complex with shikharas and courtyard |
| Piprali Road Flyover sign | PIPRALI ROAD FLYOVER | piprali | 345, 935 | −0.5 | South approach sign |
| Fatehpur Road Flyover sign | FATEHPUR ROAD FLYOVER | fatehpur | −548, 206 | −0.37 | West approach sign |
| RIICO Storage | RIICO STORAGE | industrial | 745, −102 | 0.7 | Generic storage yard label, not a specific company |

Other environment content: market stalls and shop fronts with signs (chai/snacks, kirana,
clothing, electronics, hospital, hostel), dhabas on Jaipur Road, generic school, temple
and mosque silhouettes, village houses with water tanks and pumps, warehouse sheds and
storage tanks, bus shelter, overhead sign gantries, flyover parapets, piers,
street lamps, trees, fields, hill terrain, and **9 wind turbines** with spinning rotors
(name prefix `turbine-rotor-`; size 60–70 m, rotor speed 0.43–0.58 rad/s).

---

## 6. World Streaming and Ground Sampling

- `WorldManager` owns the road network, materials, placements and chunk streaming.
  The map is divided into **400 m × 400 m chunks** (`worldChunks.ts`). Chunk loading
  only changes which scenery meshes are in memory and visible; the road graph is always
  complete, so every region is drivable at any time.
- Radii: visible `fogFar + 110 m`, load `fogFar + 200 m`, unload `fogFar + 420 m`
  (fog is profile-dependent). At most 2 chunk builds per update (every 0.2 s), 8 on a
  world reset. Scenery density scales with the profile: Low 0.5, Medium 0.85, High 1.
- `sampleGround(x, s, yNow)` searches nearby edges within 48 m, preferring the edge whose
  elevation is nearest to `yNow`, and returns edge id, class, region, position, heading,
  normal, lateral offset, allowed lateral range (including construction narrowing),
  width, construction/broken flags and distance. `WorldManager.toBounds(sample)` turns
  that into a `BodyBounds` for `VehicleBody.driveStep` and `CollisionSystem`.
- Rendering anchor: the world group sits at `(-playerX, -playerY, +playerS)` each frame.
  Traffic and police views subtract the interpolated player position and player height,
  so vehicles on the Harsh Parvat (~120 m) and on the flyover decks (6.5 m) draw at the
  correct height relative to the player. The player visual is always updated at lateral
  (0, 0) in the world frame.
- Time of day: the existing Day / Night / Dynamic system applies to the open world; the
  world's solid emissive lamp, sign and window materials are driven by `setNight`.

---

## 7. Traffic and Police on the Graph

- **Traffic (`TrafficSystem`)** runs on graph edges with 12 pooled slots (4 sedan, 2 van,
  2 truck, 3 auto rickshaw, 1 motorcycle; weights in `BALANCE.traffic.types`). Each slot
  walks an edge in the left-hand lane (negative right-normal offset, Indian left-hand
  traffic), picks a random onward edge at junctions while avoiding dirt, mountain roads
  and U-turns, spawns ahead of or around the player on valid edges and despawns beyond
  540 m. Autos and bikes use new procedural geometry in `TrafficFactory` (auto: 1.4 ×
  2.75 m, 35–60 km/h; bike: 0.8 × 2.05 m, 40–80 km/h).
- **Police (`PoliceSystem`)** follows routes on the graph: Dijkstra route from the unit
  to the player, pure-pursuit steering with a lookahead point, route recompute every
  0.45–0.7 s or when the target moves more than 28 m, layer-aware elevation (`unit.y`),
  road re-snap on each step and traffic avoidance. Units spawn behind the player on the
  nearest road edge with a lane offset. The existing state machine (spawning, pursuing,
  attacking, recovering, disabled), damage, impact and push behaviour, slow zones, dents
  and takedown rules are preserved.
- **Player physics** is the existing `VehicleBody` arcade bicycle model with an optional
  `BodyBounds`; the old highway path (±`BALANCE.road.lateralLimit`) is kept when no
  bounds are supplied. No NaN or invalid state was observed in unit tests or browser runs
  at junctions, ramps, decks, hills, construction sections or broken roads.

---

## 8. Verification Evidence (Automated)

Production build served locally (`npm run build`, `npm run preview`), headless Google
Chrome 1280 × 720 with hardware WebGL: **ANGLE (AMD, AMD Radeon (TM) Graphics
(0x000015E7) Direct3D11 vs_5_0 ps_5_0, D3D11)**. Scripted browser checks A–N: **14/14
passed**, no console errors or warnings.

| Check | Result |
| --- | --- |
| A Menu boots at the safe spawn on hardware WebGL | Pass — profile medium, edge `jaipur_0__jaipur_1`, 27 chunks loaded |
| B Enter starts the run; spawn on road, no NaN | Pass — x 77, s −452, region jaipur, damage 100 |
| C Keyboard driving moves along Jaipur Road | Pass — moved 75 m, odometer 76 m, speed 26.9 m/s |
| D Graph traffic spawns on roads, moves, Indian types | Pass — active max 6; types seen across runs: sedan, van, auto (bike is in the pool but did not appear in these short samples) |
| E Police spawn behind on graph, follow routes, finite state | Pass — best gap 2.1 m; state recovering; screenshot staged facing the active unit |
| F Old City: Ghanta Ghar and market lanes | Pass — `ghanta__old_w1`, `old_e1__old_e2`, region oldcity |
| G Station Road: station, Milan, District Court | Pass — station, Milan and court edges in region station |
| H Piprali Road: coaching landmarks and elevated flyover | Pass — sweep of Jawaharji Pandya, GCI, Matrix, Sanjay, ALLEN; ramp edge `piprali_fly_s__piprali_fly_up`; deck edge `piprali_flyover` at y 6.5; ground `piprali_ground_cross` at y 0 |
| I Fatehpur Road: second flyover and ground road | Pass — ramp `fatehpur_ramp_s__fatehpur_fly_up`; deck `fatehpur_flyover` at y 6.5; ground `fatehpur_ground_cross` at y 0 |
| J Harsh Parvat: mountain road, Harshnath, turbines | Pass — region harsh, elevation 120.8 m; 9 rotors found, 9 spinning |
| K Jeen Mata: country road and temple | Pass — `jeen_mata_jn__jeen_mata`, region jeen, ground 43.9 m |
| L Construction and broken roads | Pass — lateral range −6.3…+0.45 m; driving with W+D stayed at ≤ 0.45 m (no crossing the barricade); broken edge `old_e1__old_e2` |
| M Frame time on Low / Medium / High | Pass — see table below |
| N No console exceptions or errors | Pass — 0 errors, 0 warnings |

### Measured frame time (6 s window at the spawn highway, ~361 frames)

| Profile | Mean FPS | Mean frame | p95 | p99 | Worst | Draw calls | Triangles | Heap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Low | 60.0 | 16.67 ms | 17.1 ms | 17.3 ms | 18.3 ms | 68 | 263,411 | 74 MB |
| Medium | 60.0 | 16.67 ms | 17.1 ms | 17.3 ms | 18.0 ms | 99 | 536,244 | 98 MB |
| High | 60.0 | 16.67 ms | 17.0 ms | 17.2 ms | 17.5 ms | 83 | 482,393 | 90 MB |

Medium simulation buckets: physics 0.12 ms, traffic 0.07 ms, police 0.18 ms, collisions
0.08 ms, world streaming 0.06 ms, camera 0.04 ms, render 2.10 ms; 0 frames over 33.4 ms.
Values vary slightly between runs (draw calls 83–133, triangles 480k–680k depending on
traffic, chunk timing and time of day). Measurements are on the development machine
(Ryzen 7 7730U, integrated Radeon Graphics, Windows 11) with headless Chrome; other
browsers, phones, and the live GitHub Pages URL were not re-measured in this phase.

### Automated vs human testing

- **Automated:** unit tests (`npm test`: 20 files, 170 tests, including 20
  `roadGraph.test.ts` and 9 `worldSystems.test.ts` tests — graph integrity, routing,
  chunk math, traffic and police on the graph, guided driving through junctions and ramps,
  construction bounds, normal clamp), ESLint, production build, and the scripted browser
  checks A–N above with screenshots.
- **Not human-tested:** a person has not played the map for feel, pacing, route
  readability, difficulty tuning or collision fairness in real time; touch controls on
  the open world, other browsers (Firefox, Edge, Safari), a physical phone and subjective
  visual review were not checked. Screenshots were reviewed by the agent for content
  (landmark visible, daylight, HUD), not by a human.

### Screenshots (`docs/screenshots/phase3/`)

`A-menu-spawn.jpg`, `B-run-start.jpg`, `C-driving-jaipur-road.jpg`, `D-traffic-road.jpg`,
`E-police-pursuit.jpg`, `F-ghanta-ghar.jpg`, `F-old-market.jpg`,
`G-railway-station.jpg`, `G-milan-restaurant.jpg`, `G-district-court.jpg`,
`H-jawahar-pandya.jpg`, `H-gci-coaching.jpg`, `H-matrix-chowk.jpg`,
`H-sanjay-restaurant.jpg`, `H-allen-piprali-circle.jpg`,
`H-piprali-flyover-ramp.jpg`, `H-piprali-ground-street.jpg`,
`H-piprali-ground-under-flyover.jpg`, `I-fatehpur-flyover-ramp.jpg`,
`I-fatehpur-flyover-deck.jpg`, `I-fatehpur-ground-under-flyover.jpg`,
`J-harshnath-temple.jpg`, `J-harsh-wind-turbines.jpg`, `K-jeen-mata.jpg`,
`L-construction-road.jpg`, `L-broken-road.jpg`.

For screenshots F–L the script teleports the player (and suspends police spawning so the
car is not rammed mid-shot), switches to fixed Day time, waits for chunks to stream in,
then captures the live unpaused frame with the `?debug=perf` overlay visible.

---

## 9. Known Limits

- The world is a compressed, schematic game map, not a faithful replica. Distances,
  bearings, block shapes, building designs and road names that are not listed above are
  invented for gameplay.
- The map has no navigation markers or minimap in this phase; discovery is by driving and
  signboards.
- The real-world existence of the two flyovers and the wind farm at these positions is not
  claimed.
- Browser checks sampled a short traffic window; the motorcycle type is defined in the
  balance config and in the traffic pool but was not observed in the browser samples; the
  auto rickshaw appeared in one run and not another.
- Only headless Chrome on the development machine was tested; frame times on other
  hardware and browsers are unknown.
