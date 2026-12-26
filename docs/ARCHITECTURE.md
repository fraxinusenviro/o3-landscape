# OZONE Landscape: application architecture

This document records the audit of the application as it stood at 1.78.1, the architecture adopted in 1.79, what 1.79
changed, and what is still to do. It is the reference for the phases that follow.

**Studio is where landscapes are authored. Island is where regional landscapes are explored. Planet is where entire
worlds are discovered. The Asset Library is where reusable resources are managed. Labs are where those resources are
created and refined.**

- [1. The audit (1.78.1)](#1-the-audit-1781)
- [2. The architecture](#2-the-architecture)
- [3. What 1.79 changed](#3-what-179-changed)
- [3b. What 1.80 changed](#3b-what-180-changed)
- [4. Outstanding work](#4-outstanding-work)
- [5. Acceptance criteria](#5-acceptance-criteria)
- [6. Regression risks](#6-regression-risks)

---

## 1. The audit (1.78.1)

### 1.1 Entry points and environment selection

| | 1.78.1 |
|---|---|
| Page | `index.html`: 95 classic `<script defer>` files in order, globals on `window`, no bundler, no framework, raw WebGL2 |
| Boot | `app.js` `finishSplash()` built the demonstration terrain, then opened the map picker with `HRDEMMapLoader.open({start:true})` |
| Start screen | `#mapPicker` (`maploader.js`) with top-level views Start, Projects, Library, Settings (`startscreen.js`); Start held three *terrain source* tabs: Real terrain, Island Creator (`procworld.js`), Small planet (`planetview.js`) |
| Environment flag | None. The active environment was implied by `body.planet-open`, `IslandFlight.active`, `S.source`, `S.proc.planet` and a dozen body classes |
| Way back | Studio: "Open area" reopened the picker. Planet: START SCREEN. Island Travel: Close |
| Games | A separate site (`games/`), each page generated from `index.html` by `tools/build-game-page.mjs`, except Pigeon City: its page is written by hand and loads only the city's part of the engine. `atmosglsl.js`, `glbread.js` and `vehiclelooks.js` were taken out of `app.js` and `drive.js` so that both can use them |

The three environments were presented as three ways of *making a Studio terrain*, which is why their boundaries read as
ambiguous: an island was a pane whose main button was "Open Studio square", and the planet was a pane that ended in
"Land here".

### 1.2 Rendering pipelines

There are **three renderers in three WebGL2 contexts**, each with its own shader programs:

| | Studio | Island | Planet |
|---|---|---|---|
| Renderer | `app.js` on `canvas#world` (plus `post.js`, `water.js`, `atmosphere-studio.js`, `night.js` on the same context) | `islandflight.js`, one uber-program in a `<dialog>`; `islandview.js` has a third, orbit-only overview | `planetview.js` on `#planetCanvas`, 17 programs |
| Ground level drawn by | `app.js` | `islandflight.js` (walk, drive and fly) | `planetview.js` (walk, drive and fly) |
| "Open in Studio" | — | `OzoneIsland.windowFor` → `OzoneProcUI.build` → `TerrainExplorer.applyDEM` | `OzonePlanet.patch` → `OzoneProcUI.build` → `applyDEM` |
| While another is up | `loop()` keeps its frame callback but skips drawing | context lost and dialog removed on close | `hide()` cancelled the frame loop and kept everything else |

Capability comparison. **Bold** marks the strongest implementation of each.

| Capability | Studio | Island Travel | Planet |
|---|---|---|---|
| Terrain LOD | `TerrainLOD`: 64² chunks, 5 levels, screen-space error ≈1.5 px, stitched, no morph; rings beyond the square | planar quadtree by distance and height above ground, hysteresis, geomorph, skirts | **cube-sphere quadtree, screen-space, hysteresis, geomorph, skirts, parent drawn until children are ready** |
| Ground material | photo array, `untiled()` anti-repeat, planar mapping, substrate raster | the planet's prepared photos (`naturekit.js`): two orientations, height-blended, normals, rock on steep land | **triplanar, stochastic sampling, height-blended photos, three scales, footprint fading** |
| City buildings, furniture and works (2.3) | the City Explorer's own: `buildings.js` materials in `layers.js` `drawBuildings`; `studiocity.js` lays the streets, `cityworks.js` the furniture, lines and plants | `osm.js` mesh dressed by `buildings.js`; `cityworks.js` | — |
| Cars and people of a city (2.3) | — | `cityactivity.js` moves them, `carpack.js` holds the scanned cars, `citypeople.js` who they are and what they say | — |
| Hero trees in a city (2.8) | `app.js` HERO, `herotrees.js` picks | `naturekit.js` `flatWorld` `pickHeroes`: the same budget and choice, grown by `veg/worker.js` (`detail: 'hero'`) | — |
| A game in a city (2.8) | — | `IslandFlight.open(…, play)`: `play` = { cast, vehicle, sky, at, lane, on, tick, menu, paused }; no settings, bookmarks or resume; `render.onHits` reports what is struck. Used by `games/pigeoncity/` | — |
| A story in a city (2.9) | — | `play` may also give `frame(dt, s, render)`, `chart(ctx, s)`, `map()`, `key(e)`, `near`, `at(surface)`, `tips(mode)`; the engine gives it `render.movers` (meshes it moves), `render.view`, `city.sights` (built when near), `life.settle` (people with a post), `s.boom`/`s.orbit` (the view about the player); a camp with a `floor` keeps plants off it. `life.sent` takes vehicles the game drives itself (2.10), `s.skyAt(hour)` shows the sky at another hour, `render.lamps(0–1)` dims the town's lamps, `steady()` and `fine` make looking and walking finer (2.19), `s.boost` lets a vehicle go faster, and a road with `track: true` is left alone by traffic, people and road paint. Used by `games/pigeoncity/play.js` and `answer.js` | — |
| Pile-ups (2.7) | — | `cityphysics.js`: `cascade` lets each loose body strike the street through `collide`, `clash` two loose bodies; `islandflight.js` `pileUp` gathers what is near them | — |
| A conversation's view and gestures (2.7) | — | `citizens.js` `act`/`cue` (sway and hands, sent as `uTalk`), `shot` (where the eye goes); `islandflight.js` `frameThem` places it and `draw()` lends it to the picture (`s.through`), the visitor's own place unchanged | — |
| A city's people as models (2.6) | — | `citizens.js`: who there is, who is cast (`cast`), the skeleton in the vertex shader (`GLSL`), faces; `cityactivity.js` casts them, `islandflight.js` `drawCrowd` draws them; data from `tools/pack-people.py` | — |
| Odd wildlife, and a city's mayhem (2.5) | the same, through `cityworks.js` | `citybeasts.js` shapes and places the animals and gives them words (`citypeople.js` `talk`); `cityphysics.js` `collide` throws things further by `zest`; `city.js` `vibe` is the dial that sets them | — |
| Boulders (2.5) | — | `boulders.js` says what a place calls for; `planetview.js` (`makeStoneTile`, far tiles) and `islandrock.js` (`boulderBlock`) lay them | — |
| An island's stream beds, banks and shores (2.5) | — | `islandrock.js`, from the Water Lab's recipes (`waterlab.js` `reach`, `site`); `islandtravel.js` `sample` cuts the ground by it | — |
| Wear of a city: litter, graffiti, empty buildings, camps (2.4) | the same, through `cityworks.js` `chunk` and `buildings.js` | `citywear.js` places it (called by `cityworks.js` `plan`), `osm.js` builds the ruins, `buildings.js` dresses them (64 or 128 added to the material) | — |
| Knocking street furniture (2.4) | — | `cityworks.js` `near`/`remove`/`pieces` give each piece its size, mass and mesh, `cityphysics.js` moves it, `islandflight.js` `collide` joins them | — |
| Water, fire, smoke and birds (2.4) | — | `cityfx.js`: its own program, drawn last | — |
| Grass and ground cover | **`grass.js` and `groundcover.js`: painted, ecological, substrate-driven** | the planet's grass rings and cover plants (`naturekit.js`), placed by `islandtravel.js` | grass rings |
| Trees near | **`VegTrees` via `veg/worker.js`, three mesh LODs, shrubs, snags** | the planet's (`naturekit.js`): 20 kinds, three variants, three LODs, within 122 m | `VegTrees` via `veg/worker.js` |
| Trees far | nothing beyond the square | the planet's three-view impostors to 1.75 km (`naturekit.js`) | **`OzoneForest` layer: screen-pixel tiers, three-view impostors, worker-built** |
| Rocks | `OzoneRockGen`; Lithos formations through the Geology Studio | `OzoneRockGen` | **boulder fields and Lithos formations streamed by `lithos-worker.js`** |
| Rivers and lakes | **depth-cut water plane, foam, mirror reflection, channels** | water kind in the uber-shader | sea and lakes in the terrain shader, mirror, Water Lab river kinds |
| Ocean waves | `OzoneMarine` (shared) | `OzoneMarine` (shared) | `OzoneMarine` (shared) |
| Sky | **artistic range: 22 skies, layered clouds, cloud shadows** | borrows Studio's sky (`AtmosphereStudio.travelSky`) | **physical: marched Rayleigh and Mie**, cloud shells |
| HDR, tone curve, bloom, AO | **`post.js`** | `post.js` (2.1 with AO) | its own re-implementation of `post.js` |
| Shadows | **cascades: the square plus up to three following maps** | one sun map within about 125 m (`naturekit.js`) | one sun map within about 140 m |
| Night | **torch, moon, night light** | moon gain only | night light, torch |
| Adaptive quality | **`perf.js`: adaptive resolution, frame caps, MSAA** | a Detail toggle and a resolution cap | Standard / Enhanced, resolution cap |
| Streaming | viewer-centred rings, horizon first | distance and altitude quadtree, built on the main thread | distance × mode priority; forest, stones and hydrology in workers |

Two findings shape the rendering phase:

1. **No renderer is strongest everywhere.** Planet leads on terrain LOD, ground material, far forest and rocks; Studio on
   near vegetation, ground cover, water, shadows, post-processing and adaptive quality; Island Travel was the
   thinnest of the three until 2.1 gave it the planet's plants, ground and shadows; it still builds on the main thread.
2. **Nothing predicts movement.** No environment uses velocity or heading in streaming. Look-ahead exists only for
   terrain clearance in flight.

Shader and code sharing that already exists and should be the model for more: `OzoneMidground.GLSL` and `.MIRROR`,
`OzoneMarine.GLSL` and `.state()`, `OzoneRockGen.finishGLSL`, `AtmosphereStudio.travelSky`, `OzoneAtmosphere`,
`VegTrees` / `VegFerns` / the foliage atlas, `OzoneLithos`, `OzoneWaterLab`. Each is a module that exports GLSL text or
pure functions and is consumed by more than one renderer.

### 1.3 Navigation

`nav.js` is pure maths for Studio's grab-orbit only. The three environments each had their own controller, keys, speeds
and vehicle model.

| Behaviour | Studio | Island | Planet |
|---|---|---|---|
| Mode keys | 1 walk, 2 fly, 3 orbit, 4 drive | none (buttons) | 1 orbit, 2 fly, 3 walk, 4 drive |
| Fly up / down | Space / Ctrl or C (Q and E turned) | E / Q | E / Q |
| Space in flight | climb | brake | brake |
| Walk / run | 4 / 10 m/s | 2.1 / 5.8 m/s | 6 / 24 m/s |
| Eye height | 2.05 m | 1.74 m | 1.7 m |
| Look | pointer lock, 0.00225 rad/px | drag, 0.004 | drag, 0.0042 |
| Flight | position stepped directly, no momentum | eased, three speeds (12 / 62 / 130 m/s), Shift 260 | the same algorithm, copied |
| Shift in a vehicle | boost | **brake** | nothing |
| Touch | `games/stick.js` and the SVG navigator | its own pad | its own stick |
| Vehicle physics | `drive.js`: four-wheel pose, surface grip, three substeps | bicycle model in `islandtravel.js` | `planetdrive.js` on a sphere |
| Mode change | instant snap | instant, pitch reset | animated `flyTo` |
| Gamepad | none | none | none |
| Bookmarks | none | none | none |
| Field of view | 70° | ≈69° | 55° |

### 1.4 Persistence and extraction

- **Studio project**: `project.js` (`VERSION = 1`, `FILE_KIND = 'ozone-landscape-project'`), stored in IndexedDB
  `ozone-projects` (`projects`, `blobs`) by `projectstore.js`, autosaved with versions by `projectsave.js`. One record per
  terrain key (`source|lat,lon|WxD`). `normalize()` keeps fields it does not know, and there is no migration code because
  none has been needed: source ids only ever gained optional trailing segments.
- **`terrain.source`** carries the whole recipe of a generated terrain: `proc:island:v1:<seed>:…:<x>:<z>:<auto>`,
  `planet:<seed>:<radius>:…:<lat>:<lon>`. A generated project stores no height grid and is regenerated on open.
- **Worlds were not records.** An island or a planet existed only as the last settings of its pane (`ozone.procPick`,
  `ozone.planetPick`) and as the entries of `ozone.aois`, one per *square opened*.
- **Extraction, island**: heights, sea level, lakes, streams with upstream inflow, biomes, buildings and roads carry over.
  Atmosphere and time of day do not. Resolution follows size (`nodesFor`), with no choice.
- **Extraction, planet**: heights, sea level, lakes and rivers with upstream inflow, biomes, climate, lithology and
  land-cover settings carry over, in an azimuthal-equidistant frame about (lat, lon). The project kept lat/lon only inside
  `source` and `origin`.
- **Per-terrain data outside the record**: `ozone.earth.`, `ozone.paint.`, `ozone.grass.`, `ozone.pins.`,
  `ozone.wcsketch.`, `ozone.groundtex.`, `veg.edits.` + terrain key, in localStorage.

### 1.5 Assets

| Registry | Module | Items | Metadata |
|---|---|---|---|
| Scanned models | `library/index.json`, `library.js` | 26 (most with a far model) | source, licence, URL, triangles, height |
| Tree, shrub, fern species | `veg/trees.js`, `veg/ferns.js` | 15 + 10 + 6 | name, Latin name, type; dimensions only once grown |
| Plant communities | `veg/ecology.js` | 9 | description, layers, species shares |
| Stones | `rockgen.js` | 7 kinds | shape parameters |
| Formations, boulders | `lithos.js` | 13 + 2 | parameters |
| Structures | `structures/index.json` | 1 | LODs with triangles, height, licence |
| Figures | `figure.js` | 6 | height, clips |
| Vehicles | `planetdrive.js` `SPECS`; `drive.js` (private table) | 3 shared | dimensions |
| Skies | `atmosphere.js` | 22 | group, hour, parameters |
| Odd objects | `wacky.js` | 154 | none |
| Imported `.glb` | `app.js` `IMPORTED` | session only, never stored | name, height, triangles |

The start screen's Library tab was a text list of `library/index.json`. The Plant Studio (`vegapp.js`) could already run
without a terrain (its preview, `veg/preview.js`, has a context of its own) but was reachable only from a project, offered
trees and ferns but not the shrub presets, and saved nothing except a JSON file. Island Travel and the Planet read
`VegTrees`, `VegFerns` and `OzoneRockGen` directly and never the scanned-model library.

### 1.6 Constraints

- No build step: a new file is a `<script>` in `index.html`, an entry in `sw.js` `ASSETS` (hand-maintained, with a cache
  suffix to bump) and a rebuild of the three game pages.
- Up to three WebGL contexts can be alive at once (Studio's is never released). Mobile Safari is the limiting case.
- Files are large and dense (`planetview.js` 430 KB, `app.js` 310 KB). Their renderers share state through closure
  variables, which is what makes "lift this out and share it" expensive.
- 443 tests (`node --test test/*.test.js`) cover pure cores and pin wiring by reading source text.

---

## 2. The architecture

```mermaid
flowchart TD
    SH[Application shell · shell.js] --> ST[Studio]
    SH --> IS[Island]
    SH --> PL[Planet]
    SH --> RES[Resources and Labs]
    ST --> DE[Design environments]
    IS --> X[Open in Studio]
    PL --> X
    X --> ST
    RES --> AL[Asset Library · assetlib.js]
    RES --> VL[Vegetation Lab · vegapp.js]
    ST --> ENG[Shared engine services]
    IS --> ENG
    PL --> ENG
    RES --> ENG
    ENG --> NAV[Controls · controls.js]
    ENG --> GEN[Generation · procworld, island, planet, hydrology]
    ENG --> AST[Assets · veg, rockgen, lithos, library]
    ENG --> ENV[Environment · atmosphere, marine, waterlab]
    ENG --> RND[Render kit · naturekit, midground, marine, rockgen GLSL]
```

The rule the shell follows: **it chooses between environments and starts them; it owns none of their panes.** The
environments keep their modules. What is shared moves into modules that are pure cores (testable under Node) plus, where
needed, GLSL text, following the pattern `marine.js` and `midground.js` already set. This is the route to parity that
does not require merging three renderers into one: a spherical terrain and a planar one keep their own meshes and
streaming, and share materials, vegetation, water, sky, post-processing and controls as modules.

| Service | Owner | State in 1.79 |
|---|---|---|
| Environment in front, Home, way back | `shell.js` (`body[data-env]`, `ozone-environment` event) | new |
| Studio design environments | `shell.js` (`body[data-denv]`, `ozone-designenv` event) | new |
| Controls: mode keys, pace, eye, look, flight speeds, key tips | `controls.js` | new, read by all three |
| Plants, grass, ground photographs and sun shadows, for the planet, the island and the city | `naturekit.js` (GLSL text, makers, and `flatWorld` for a level world) | 2.1 |
| Tyre tracks: laying, the pressed-grass field, drawing | `tiretracks.js` | 2.2 |
| Steering lock, corner speed | `controls.js` `steerLock`, `cornerSpeed` | 2.2 |
| Asset catalogue, user definitions, favourites | `assetlib.js` | new |
| Resource and lab registry | `OzoneShell.register()` | new |
| Project and world persistence | `project.js`, `projectstore.js`; worlds derived from `ozone.aois` by `OzoneShell.worlds()` | project gains `sourceWorld` |
| Terrain generation | `procworld.js`, `island.js`, `planet.js`, `gullies.js`, `bogs.js`, `hydrology.js` | already shared |
| Vegetation generation | `veg/*` | already shared |
| Ocean, water recipes, sky model | `marine.js`, `waterlab.js`, `atmosphere.js` | already shared |
| Vehicle physics | `drive.js`, `islandtravel.js`, `planetdrive.js` | **three models, not yet shared** |
| Flight step | `islandtravel.js`, `planetview.js` | **two copies of one algorithm** |
| Post-processing | `post.js`, and a copy in `planetview.js` | **two copies** |
| Adaptive quality | `perf.js` | **Studio only** |
| Terrain and asset streaming | per renderer | **no shared policy, no prediction** |

Adding a lab is one module and one call, with nothing in the shell rearranged:

```js
OzoneShell.register({ id: 'geolab', name: 'Geology Lab', about: '…', group: 'lab', icon: 'rock', open: () => … });
```

---

## 3. What 1.79 changed

### 3.1 Application shell and Home (phase 2)

- Every session opens on **OZONE Landscape Home** (`shell.js`): three environment cards (Studio: New Project / Open
  Project; Island: New Island / Resume; Planet: New Planet / Resume), a **Resources & Labs** shelf, Settings and Help,
  and a **Recent** list that merges Studio projects, areas with no project yet, and the islands and planets behind them,
  filterable by environment, with thumbnails where a project has one.
- `body[data-env]` is `home`, `studio`, `island`, `planet` or `lab`, kept by the shell from what is on screen; a change
  fires `ozone-environment`. The planet and Island Travel announce opening and closing with `ozone-env`.
- **Home is reachable from everywhere**: a Home button in Studio's top bar, in the picker, in Island Travel, in the
  planet's bar (which replaces START SCREEN), and in Explore's corner.
- The picker opens *inside* an environment (`#mapPicker[data-env]`): Studio offers its three terrain sources; Island and
  Planet show only their own pane, and Island gains **Explore island** as its primary action, with "Open Studio square"
  second.
- **Resume** goes straight into Island Travel (`IslandUI.travel`) or onto the planet, without passing through a pane.
- Going Home hides the planet and lets go of its tiles, plants, grass and stones on the graphics card
  (`OzonePlanetView.release()`); Island Travel already lost its context on close.

### 3.2 Navigation (phase 3, first part)

`controls.js` is the one place the conventions are written, and all three renderers read it:

| | Before | 1.79 |
|---|---|---|
| Mode keys | three schemes | **1 Walk · 2 Fly · 3 Orbit · 4 Drive** in Studio and on a Planet; 1, 2 and 4 on an Island (which has no orbit) |
| Planet's mode buttons | Orbit, Fly, Walk, Drive | Walk, Fly, Orbit, Drive, in key order |
| Fly up / down | Space and Ctrl in Studio, E and Q elsewhere | **E / Q everywhere** (Studio also keeps Space and C) |
| Walk / run | 4/10, 2.1/5.8, 6/24 m/s | **4 / 10 m/s everywhere** |
| Eye height | 2.05, 1.74, 1.7 m | 1.7 m on Island and Planet (Studio: see §4) |
| Drag look | 0.004 and 0.0042 rad/px | 0.004 in both |
| Flight speeds | two copies of `[12, 62, 130]` and 260 | one, in `controls.js` |
| Shift in an island vehicle | braked | no longer brakes |
| Key tips | three hand-written sets | `OzoneControls.tips(env, mode)`, each ending with that environment's mode keys |

### 3.3 Studio design environments (phase 5)

A design environment **arranges** Studio and touches nothing else, which is how the camera, project, layers, selection,
simulation and undo history survive a switch: they are never involved. The selector is the chip beside Home in the top
bar; a chooser with descriptions opens when a project is opened from Home.

| Environment | Ribbon it offers (besides Home and Project) | Opens on |
|---|---|---|
| Explore | none: the chrome is put away | the viewport |
| Terrain | Terrain, Design ▸ Earthworks | Terrain |
| Hydrology | Water, Design ▸ Watercourse and Waterbody | Water |
| Vegetation | Vegetation, Design ▸ Biomes | Vegetation |
| Geology | Design ▸ Geology | Design ▸ Geology |
| Atmosphere | Atmosphere | Atmosphere |
| Infrastructure | Design ▸ Road | Design ▸ Road |
| Objects | Vegetation (models) | Home, with the asset browser opened |
| Analysis | Analysis | Analysis |
| Presentation | View | View |
| All tools | everything | unchanged: the ribbon as it was |

- **`` ` `` (the key under Esc) enters and leaves Explore** from any environment and returns to the one that was left.
- Picking a ribbon tab or a design mode by hand moves the selector to the environment that tab belongs to.
- **Materials** is folded into Terrain: today it is one ribbon group and one panel, and an environment of its own would
  be nearly empty.
- "All tools" is the default for an existing user, so nothing is hidden until an environment is chosen.

### 3.4 Extraction (phase 6, first part)

- A project cut from an island or a planet now records **`sourceWorld`** on its record: `{ v, kind, source, params, at,
  size, frame, extracted, engine }`. `params` and `at` rebuild the source id exactly (tested), which is what returning to
  the place, refreshing, widening and comparing will need. Nothing reads it yet and nothing synchronises.
- Island Travel has **Open in Studio**: it centres the square on where you stand and builds the project.
- Existing projects are unchanged; the field is added the next time one is opened.

### 3.5 Asset Library and Vegetation Lab (phase 7)

- **Asset Library** (`assetlib.js`), opened from Home with no project, from Studio's environment menu, and by the
  picker's Library tab: one catalogue of 114 entries from eleven registries in the categories of §8.1, with search across
  names, Latin names, tags and sources, category and kind filters, thumbnail and list views, favourites, metadata
  (dimensions, triangles per level of detail, estimated size on the graphics card, source, licence, file), an interactive
  3D preview with **Near / Mid / Far** for every grown plant, and thumbnails rendered from the engine.
- It distinguishes imported models, procedural species, parametric shapes, presets, ecological assemblages and the
  user's own **definitions**. It is a catalogue, not a new store: every entry still lives where it did.
- **Vegetation Lab**: the Plant Studio with nothing behind it (`body[data-lab=veglab]`), filling the window, opened from
  Home. It gains the ten **shrub** presets, and **Save to Asset Library**: a named definition (species, stage, form,
  seed, every changed parameter) kept in this browser, listed first on its shelf, with Edit in Lab, Duplicate, Rename,
  Export, Import and Delete.
- Inside a project the same window is still the Plant Studio, where a definition opened from the library can be added to
  the terrain.

### 3.6 Files

| New | Purpose |
|---|---|
| `shell.js`, `shell.css` | Home, environment state, design environments, Explore |
| `controls.js` | shared controls |
| `assetlib.js` | Asset Library, definitions, Vegetation Lab host |
| `test/shell.test.js`, `test/controls.test.js`, `test/assetlib.test.js` | 23 tests |
| `docs/ARCHITECTURE.md` | this document |

Changed in place: `app.js` (opens on Home, shared tips, E/Q in flight), `planetview.js`, `islandflight.js`,
`islandtravel.js`, `islandview.js` (shared controls, Home, environment events, `travel`, `release`), `vegapp.js` (shrubs,
definitions, lab entry), `projectstore.js` (`sourceWorld`), `index.html`, `sw.js`, the three generated game pages.

---

## 3b. What 1.80 changed

### Navigation (phase 3)

- **One exploration HUD** (`hud.js`, `hud.css`) in Island Travel, on the planet and in Studio's Explore: the way of
  travelling, compass and heading, elevation, speed, position, biome where the environment reports one, time of day,
  bookmarks, Home, and Open in Studio (Island and Planet). Each renderer hands it a small state object; it hands back
  mode changes. It folds to a compact bar at phone size.
- **Bookmarks** (`bookmarks.js`): camera poses kept per world in `ozone.places`; recall eases the camera in all three.
- **Resume** returns to the last pose and mode on an island and a planet, not only to the world.
- **Gamepad** (`gamepad.js`, standard mapping): left stick moves, right stick looks, triggers throttle/brake or
  climb/descend, bumpers change mode, A is Space, B or L3 is Shift. Dead zone and sensitivity are in `controls.js`.
- Arrow keys and Space are decided once in `controls.js`: arrows turn (and move or tilt), Space stops in flight,
  including Studio's (E/Q, C and Ctrl still climb and descend). `L` offers pointer-lock look on Island and Planet.

### Rendering and quality (phase 4)

- **One adaptive-quality policy** (`quality.js`): a frame-time governor with hysteresis, a floor and a low-power
  profile sets the render scale in Studio (`perf.js`), Island Travel and the planet, under each one's own ceiling.
- **Screen-space LOD and predictive streaming** (`stream.js`): the planet's tile and vegetation queues are ordered by
  where the camera is going while it moves; Island Travel prefetches tiles and forest blocks ahead of travel and scales
  its split distance with the view's height in pixels; Studio's surround asks for the ring ahead in flight.
- **`post.js` is a factory over any context.** Island Travel now draws in HDR through it, with Studio's exposure, tone
  curve, bloom and vignette (Detail on). The planet keeps its own post: its shaders write linear radiance to a
  different curve and grade, and swapping it would change the picture.

### Extraction (phase 6)

- **Extract a Studio project** (`extract.js`) opens from Open in Studio and LAND HERE: a map of the place with the
  square, extent, what to bring (rivers and inflow, biomes and vegetation, roads and buildings on an island, bedrock on
  a planet, sky and time of day), a name, and estimates of memory and time. Resolution is shown, not chosen: the
  builder fixes it from the extent.
- The choices are kept in `sourceWorld.extraction`; Studio's environment menu has **Return to the island / planet**.
  Nothing is written back to the source.

### Assets (phase 7)

- `assetview.js` draws scanned models, stones, formations, structures, vehicles and figures: thumbnails made lazily
  and cached, and an orbiting preview with measured triangles, bounds and graphics-card size.
- Imported `.glb` files are kept in IndexedDB (`ozone-assets`) and come back at start. Ground materials are a shelf of
  their own, with source and licence. Tags and collections on any asset. A saved plant definition can stand in for a
  share of its species in Plant communities.

### Validation (phase 8)

- **`bench.js`**: every renderer reports frames to `OzoneBench`. `?bench` shows live numbers with **Run 10 s**,
  **Suite** (Studio, Island Travel, Planet in turn) and **Copy report**; from the console,
  `await OzoneBench.suite({seconds: 10})`. A report has frame-time percentiles, hitches, draw calls, triangles, tiles,
  queue length, render scale, heap and the device. This is the instrument for the before-and-after figures.

---

## 3c. What 1.81 changed

- **Scene objects** (`sceneobjects.js`): ids (and `hidden`, `name`) on `S.placed` items; one list over them and the
  Plant Studio's added plants; a diff history of 60 steps; a Select tool with move, turn and resize; a hierarchy in
  Contents; rules for the scatter brush and an erase brush; `window.OzoneScene` as the API. Placed instances are a
  layer of their own, so placing no longer regrows the site's forest. A flat site (`proc:flat:…`, `SITES.flat`) is the
  empty scene. Imported-model placements are saved as `imp:<record id>`; `veg.edits.` joined `LEGACY`. `VERSION` is 1.
- **Species registry**: `VegTrees.registerSpecies / registerPack`, read through `allTrees()`, `speciesMeta()`,
  `lookalike()`, `presetOf()`. `veg/species-world.js` is generated by `tools/import-treegen.mjs` from TreeGen Studio's
  recipe tables (text-parsed, not executed): 257 species, with what was skipped and why in
  `veg/species-world.report.json`. The forest layer's 5-bit archetypes are unchanged: a registered species stands in
  for a look-alike where a stand names it, and is otherwise an individual.
- The atlas was 2048 × 6400 at 1.81 (2048 × 7680 since 1.82; seven new sprays below the old regions, none of which moved); crown `shape: 'table'`;
  `palmSkeleton` / `meshPalm`.

**Outstanding from 1.81:** the offline bake of bark and leaf textures was not done; about 279 tropical and southern
species and 35 palms are translatable but outside this tranche; forms that need their own growers (baobab, banyan,
tree ferns, rosette trees) are not imported; broadleaf crowns from translated recipes are somewhat sparse; imported
species were seen in the Vegetation Lab and placed in Studio, not on islands or planets; branch junctions, bark UVs by
girth and buttress roots (the techniques, as distinct from the species) are not ported.

---

## 3d. What 1.82 changed

- **Lab UI**: `veglab.js` (pure core: library filtering and sorting, schema grouping and summaries, LOD level list,
  style and palette maths), `veglab.css` (`ozv-` prefix), the Studio section of `vegapp.js` rebuilt as a workbench.
  It reuses the Asset Library's thumbnail queue and favourites (`OzoneAssetsUI.thumbs`); there is one thumbnailer.
- **Hero tier**: `plant.hero` / `plant.heroTriangles` / `stats.leaves` from `generateTree(..., { detail: 'hero' })`;
  the three ordinary levels are bit-identical with or without it. `veg/engine.js` and `veg/worker.js` pass it through;
  `VegPreview.HERO` shows it. Single-leaf atlas rows start at y = 6912 (atlas 2048 × 7680); no earlier region moved.
- **Importer**: `branching.scaffold { limbs, lift, arch, drop, tiers }` (absent = old behaviour) and open-grown crown
  mapping in `tools/import-treegen.mjs`.
- **Textures**: bark array is 19 layers (7 painted + 12 baked); `textures/bark`, `textures/leaves`, 2.3 MB.
- **Mesher**: `limbSocket`, `collarProfile`, `barkLoops`/`barkTile`, `rootPlan`/`buttressRings`/`meshRoots`.

Known shortfalls of 1.82, judged against TreeGen Studio's own renders
(`docs/screenshots/182-trees-normal-and-hero.jpg` beside `182-treegen-reference.jpg`):

- Crowns are thinner and shallower than theirs: foliage sits toward limb ends; trunks are slimmer.
- Hero is not used for placed trees in Studio. It needs a lazy per-group hero VAO, a nearest-few bucket in
  `updateLOD`, both draw loops and eviction in `app.js`; the engine and worker side is ready.
- The preview lights leaves seen from behind; the Studio and Planet shaders do not, so placed back-lit cards are darker.
- The 16 hand-tuned Acadian species keep their forest-grown form (Sugar Maple is still a pole with a high crown).
- Pines are poor at both tiers; cedar lacks a proper scale-spray picture; the weeping habit exists only at hero.
- Render styles apply to the Lab preview only. Thumbnail speed on a real GPU was not measured.

## 3e. What 1.83 changed

- **Scene Editor**: `sceneeditor.js` / `sceneeditor.css`, `body[data-env="scene"]`; `OzoneShell.environmentOf` → `'scene'`;
  scene projects carry `meta.editor = 'scene'` (project `VERSION` stays 1). `procworld.js` `emptyScene()` waits for the
  new record to open; `projectsave.js` keeps models placed on a new terrain before its record opens.
- **Hero trees in Studio**: `herotrees.js` (`OzoneHero.budget/select/eligible/heroDesc`, pure); `app.js` `VEGPOOL`
  (shared worker pool), `HERO` (lazy per-group hero VAO, 60 MB cap, eviction after 15 s unused), a hero bucket in
  `updateLOD`, drawn in the main pass only (shadows come from the normal level). Placed instances are marked with
  `g.placedFrom`. Hero meshes are scaled by the near level's top so the swap does not pop.
- **Generator**: `preset.open`, `openGrown`, `foliage.inner`, `foliage.flat`, `foliage.heroDensity`, scaffold pines,
  `OPEN_DBH`, `LOD_CEIL`, `NEAR_WOOD`, `MID_WOOD`, `HERO_WOOD`, `skyAO`; importer `--only`. Every hand species changed.
- **Lab**: `VegPreview` handles `webglcontextlost`/`restored`, caps the drawing buffer, `atlasScale: 0.5` for
  thumbnails; the Studio loop pauses while the full-screen Lab is open.
- **Island drive**: `planetdrive.js` `PD.rig` (wheel axes, walker gait, rider placement) and `travelParts(id)`;
  `islandflight.js` `drawVehicle`; rider choice saved as `ozone.islandFigure`. Planet does not use `PD.rig` yet.

Known shortfalls of 1.83:
- Red, jack and pitch pine tufts still read as leafy sprigs (needs a needle-brush atlas picture); Blue Spruce is
  greener than silver-blue; Northern White Cedar is broader than its column.
- Scene Editor: GLB export disabled; rock and structure palette cards show icons; no Home keyboard shortcut.
- Hero trees through the Scene Designer placed layer were checked by tests only, not in the browser.
- Real iPad context loss and GPU performance were not measured (software GL only).

## 3f. What 1.84 changed

- Atlas 2048 × 8192: needle-brush rows from y = 7680 (`pinelong`, `pineshort`, `pinesoft`, `gspruce`; free
  [1280,7936,2048,8192]); `NEEDLE_BRUSHES`, `paintNeedleBrush`, `GLAUCOUS`. `veg/trees.js` `collectBrushes`/`drawBrush`,
  `CARD_BUDGET.tuft` 2700. Importer picks brushes from needle length (`NEEDLE_MM`), glaucous spruces, scale-leaved
  columns; the conifer fit drifted (width factor 0.76, base 0.10).
- Home Update button (`shell.js` `updateButton`): fetch `version.js` uncached → drop `ozone-terrain-*` caches → reload;
  offline it does nothing.

## 3g. What 1.85 changed

- Conifer pass 2: `gfir`/`gcedar` atlas regions, `CEDAR_TONE`, `CARD_BUDGET.tuft` 3800, `NEAR_WOOD_PINE`; importer fit
  frozen as `KFIX`; `ROUND_HEAD` for Scots Pine.

## 3h. What 1.86 changed

- Foliage tone: `render.tone` travels in `treeMaterial().recolor[3]` as whole hundredths above 1 (tone 0.66, strength
  0.35 → 66.35). The recolour shaders in `app.js`, `planetview.js` and `veg/preview.js` split values above 1.5; values
  below behave as before. `vegapp.js` decodes it for the CPU GLB bake. `islandflight.js` has no recolour path.
- Conifers: `foliage.core` filler, `openConifer` per-preset open-grown shape, spruce/fir hero shoots lose half their
  sag, whorled-conifer thinning only when wood would crowd foliage, conifer near-level twigs capped at 4,000 triangles,
  smaller pine mid/far filler.
- Scene Editor: `scenetree.js` (per-tree parameters; a placed model becomes a plant record on first edit),
  `sceneland.js` (sculpt, water, groundwater, relief shuffle). The relief is one earthworks operation kept under all
  sculpting (`sculpt.js` relief op and Roughen mode); groundwater and ponds live in `meta.land`; `water.js` asks the
  editor for water levels; `earthworks.js` passes Ctrl+Z/Y and Esc to the editor while it is open.
- **Wetland Scene** (`wetlandscene.js`, `.css`): settings in `project.meta.wetland` are all that is stored. From them follow the
  ground (one `wetland` earthworks operation, first in the list, evaluated on every page), the water (pond `wet` and streams
  `wet1`, `wet2` in `meta.land`), the planting (`wetlandLayer`, laid over the placed items in app.js `placedLists`, never
  stored) and the cover and grass (`wetlandLand`, under the paint in paint.js). Zones are depth ranges and species mixes in
  metres (`ZONES`). `wetland.site` lays it on any project's ground: the operation then reaches only its circle (`placeOn`), the cover is
  laid over the land model there, and `wetlandClears` leaves the forest's own plants out. `wetlandLook` (snow, dead and bare
  foliage) and `wetlandBog` reach the shaders through `commonUniforms`; `wetlandDeckAt` is the boardwalk under a walker.
  `planting`, `measure` and `section` give the figures from the same zones, in true metres.

## 3i. What 1.87 changed

- `sceneeditor.js`: tool rail (`.ozse-rail`), bottom asset shelf (`--ozse-b` = status + shelf; side panes use `--ozse-s`),
  view corner (axis widget, Top/3D, grid), scene inspector sections. `sceneobjects.js`: move gizmo (`gizmoHit`,
  `axisDelta` in `OzoneSceneCore`, `OzoneScene.gizmo()`). `app.js` terrain shader `uGridLines` (grid over any surface).
- LOD: `vegapp.js` `debugLod` is session-only (`lodBadge()`); the hero draws as lod 3. `herotrees.js` `budget({scene})`
  and `sceneLod(lim)` widen hero and near ranges in the editor. `veg/trees.js`: broadleaf mid/far sprays crossed; far keeps
  0.32 of sprays at 1.5× with a 0.72-deep core.

## 4. Outstanding work

- **Performance figures are still owed.** Everything was run on a software rasteriser, where timings mean nothing.
  Run the suite with `?bench` on desktop and iPad hardware, on 1.78.1 and on this version, to have the comparison.
- **Navigation:** Studio's eye height is still 2.05 m (the games and the walking figure are sized to it); the flight
  step and the vehicle models are still three; touch sticks and field of view differ; changing mode still snaps in
  Studio and on an island. Drag-look is FPS-style on an island and grab-style on a planet.
- **Rendering:** Island Travel has no sun shadow map, geomorphing or far-forest impostors; the planet's post is its
  own; the governor's feature tiers are not used by any renderer; the ground material kit is not shared.
- **Extraction:** resolution cannot be chosen; component choices live in this browser; a planet's structures and
  weather are not separable; Studio's sky is global, so it is set at extraction but not again when the project is
  reopened; returning to a planet frames the square from orbit rather than restoring the camera.
- **Assets:** skinned figures are drawn unposed; placed imported models are still not saved with a project (they need
  stable ids); saved definitions reach Plant communities only, not the ecological forest, islands or planets.
- **Not exercised:** a real gamepad, a real touch device, clipboard copy of the benchmark report, IndexedDB refusal
  (private windows), memory across many environment changes.

---

## 5. Acceptance criteria

| Criterion | State |
|---|---|
| A new session presents three clearly differentiated primary environments | Done |
| Existing projects and saved worlds remain accessible | Done: Recent, All projects, and the picker unchanged underneath |
| Studio provides a coherent set of context-specific design environments | Done (ten, plus All tools) |
| Switching design environments preserves the active project and camera | Done, by construction; checked in the browser |
| Island and Planet share consistent navigation controls | Mostly: keys, pace, eye, look, flight speeds, tips, one HUD, gamepad, bookmarks. Touch sticks and vehicle models still differ |
| Walking, driving and flying transitions are seamless | Partly: bookmark recall eases everywhere; changing mode still snaps in Studio and on an island |
| Comparable landscapes exhibit comparable ground-level visual quality | Partly: Island Travel now has Studio's HDR, tone curve and bloom; no shadow map on an island; the planet's post is its own |
| Terrain and vegetation LOD transitions are substantially less apparent | Partly: thresholds follow the view's size in pixels; Island Travel still has no geomorphing. Not judged in motion |
| High-speed navigation does not routinely outrun terrain generation | Predictive streaming is in all three; not confirmed at speed on real hardware |
| Island and Planet locations can be extracted into recognisable Studio landscapes | Done: the extraction dialog from both, with `sourceWorld` and a way back. Resolution is fixed by the builder |
| Asset Library is accessible independently of a project | Done |
| Vegetation Lab can create and save reusable plant definitions | Done |
| Existing functionality has been preserved or deliberately migrated | Done: All tools keeps the whole ribbon; the picker's Library tab now opens the Asset Library |
| Desktop, tablet and mobile interfaces remain functional | Home, the library, the chooser, Studio, Explore and Island Travel were checked at 390 px wide in headless Chromium; not tested on devices |
| GPU resources and workers are released when switching environments | Partly: planet GPU buffers on Home, island and library contexts on close. Workers and Studio's context are not |
| Repeated environment changes do not produce progressive memory growth | Not measured; `OzoneBench` reports the heap for this |
| Existing project formats remain compatible | Done: one optional field added; `VERSION` unchanged; the format tests pass |

---

## 6. Regression risks

- **Muscle memory on the Planet.** 1 was Orbit and 3 was Walk. The buttons are reordered to match and the key tips name
  the keys, but a returning user will press the old ones.
- **Pace.** A planet walker runs at 10 m/s, not 24, and an island walker walks at 4 m/s, not 2.1.
- **Q and E in Studio flight** climb and descend instead of turning.
- **The picker's Library tab** opens the Asset Library instead of the text list.
- **`sw.js`** lists the new files and its cache suffix is bumped; a stale cache would load a page whose scripts are
  missing.
- **Game pages** are regenerated. They load `controls.js` and skip the shell and the library by design.

---

## Screenshots

`docs/screenshots/` holds the start screen before (`before-start-screen.jpg`) and the application after: Home, the Asset
Library, the Vegetation Lab, Studio's design environments and Explore, the planet, Island Travel, and Home and the
library at phone width. They were taken in headless Chromium on a software rasteriser. (The Explore capture predates
moving its Home / Tools pill from the top left to the top right, clear of the telemetry.)
