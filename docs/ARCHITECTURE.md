# OZONE Landscape: architecture

How the application is put together as of 4.0. [VISION.md](VISION.md) says what it is for; [MODULES.md](MODULES.md)
lists every script by layer; [history/ARCHITECTURE-1.79.md](history/ARCHITECTURE-1.79.md) is the audit this grew from,
kept as written.

## The shape of it

Plain files served as they are: about 150 classic scripts at the root, each putting one global on `window` (and
exporting the same thing under Node for its tests), loaded in order by a page. No bundler, no framework, no 3D engine;
raw WebGL2. A page is `index.html` (the application), a game's own page under `games/`, or `windsim/`.

Until 4.0 the documents described this as an engine with an application on top, and for a while as "Studio and the
engine". Neither was true of the code: Studio's renderer is where the engine started, Island and Planet have renderers
of their own, and the games stand on two different ones. What is true is a stack of layers.

## The five layers

```mermaid
flowchart TD
    X[Experiences<br/>Studio · Island · Planet · Labs · Games · Wind Farm Simulator]
    P[Presentation<br/>three renderers and what they share]
    S[Simulation<br/>water · plants · roads · traffic · people · vehicles · sea · sky]
    E[Exchange<br/>elevation · GIS · OZONE GIS · projects · levels · exports]
    W[Worlds<br/>real square · island · planet · city and what stands in it]
    X --> P --> S --> W
    X --> E --> W
    P --> E
```

| Rank | Layer | The question it answers | Examples |
|---|---|---|---|
| 1 | **Worlds** | What is this place? | `procworld.js` `island.js` `planet.js` `city.js` `lithos.js` `places.js` `interiors.js` `cityworks.js` `sculpt.js` `road.js` |
| 2 | **Simulation** | What happens here? | `hydrology.js` `veg/` `roadnet.js` `cityactivity.js` `cityphysics.js` `islandtravel.js` `marine.js` `atmosphere.js` `controls.js` |
| 2 | **Exchange** | How does a world come in or go out? | `lidarsources.js` `gis.js` `geodata.js` `osm.js` `project.js` `sheet.js` `veg/glb.js` |
| 3 | **Presentation** | How is it drawn, heard and moved through? | `app.js` `islandflight.js` `planetview.js` `naturekit.js` `post.js` `audio.js` `drive.js` |
| 4 | **Experiences** | What is a person doing with it? | `shell.js`, Studio's panes and studios, `vegapp.js`, `games/*/`, `windsim/` |

**The rule: a script uses only its own layer or a lower one.** Worlds know nothing of how they are drawn. Simulation
knows nothing of a screen. Nothing below Experiences knows which experience it is in.

`architecture.json` is the list, script by script, and `test/architecture.test.js` holds the code to it in two ways.

**What a script requires.** A script's Node half says what it needs (`require('./x')`). Three of those reach up, each
named in the file with its reason:

- `island.js` runs `hydrology.js` and `roadgrade.js` while it makes itself: a generated world is the result of running
  some of the simulation once.
- `cityworks.js` knows the sizes of the animals of `citybeasts.js` that stand among the street furniture.

**What a script names.** Most of the application is classic scripts that use each other's globals without declaring
it, so `require` shows almost nothing. The tool therefore reads which global each script publishes
(`root.OzoneX = …`) and which globals of a higher layer each script names. There are 48 today, recorded in
`architecture.json` under `reaches` and listed in [MODULES.md](MODULES.md). The test fails on one that is not recorded,
and on one that is recorded and no longer true, so the list can be read in a diff and can only shrink without somebody
deciding otherwise (`node tools/build-architecture.mjs --accept`).

Two things the test holds outright:

- **Worlds and Simulation name nothing of Experiences.** They are what a game, a worker or another page takes without
  the application. (Until 4.0 the Island Creator's pane was the second half of `procworld.js`; it is `procworldui.js`
  now.)
- **No game names anything of Studio.**

### Worlds

What a place is, as numbers: heights, water, rock, biomes, roads, buildings, rooms. Made from a seed (`procworld.js`,
`island.js`, `planet.js`, `city.js`, `terraingen.js`, `erosion.js`) or changed by design (`sculpt.js` and the three
design engines `road.js`, `watercourse.js`, `waterbody.js`, each an Earthworks operation). The same seed always gives
the same world, which is why a saved game or a shared island is a few numbers.

Also here: what stands in a world as data and shapes made from a number, such as the rules of geology (`lithos.js`),
rocks (`rockgen.js`, `boulders.js`), the landmarks and the doors that open (`places.js`), what is behind them
(`interiors.js`, `underworld.js`), and what a town is made of and puts out on its streets (`buildings.js`, `cityart.js`, `citywear.js`, `cityworks.js`,
`freewaykit.js`).

### Simulation

What happens in a world, still as numbers: where water runs and stands (`hydrology.js`), what grows where and what it
looks like as a plant (`veg/`, the Procedural Vegetation Engine), where the roads go and what is on them (`roadnet.js`
and the road family, below), who is on the streets and what they do when struck (`cityactivity.js`, `citypeople.js`,
`citybeasts.js`, `cityphysics.js`), how a vehicle and a walker move (`islandtravel.js`, `planetdrive.js`,
`controls.js`; Studio's `drive.js` draws as well, and is Presentation), the sea (`marine.js`) and the sky (`atmosphere.js`).

**Roads** are spread over three layers on purpose:

| | Scripts | Layer |
|---|---|---|
| A road designed on real ground, as an Earthworks operation | `road.js` | Worlds |
| Where the roads go, whatever made them; the ground under them; curves; junctions and corners; re-laying | `roadnet.js` `roadgrade.js` `roadfair.js` `roaddetail.js` `roadworks.js` `streetmarks.js` `tiretracks.js` | Simulation |
| The shapes of what stands on a street and of the freeway | `cityworks.js` `freewaykit.js` | Worlds |
| Streets drawn in Studio's square | `studiocity.js` | Presentation |
| The tools a person designs a road with | `design-studios.js` | Experiences (Studio) |

`roadnet.js` is the one thing every user of roads asks, over a city, an island, a game's raceway, a planet or Studio's
authored alignments. Treat it as the stable interface.

### Exchange

How a world comes in and how results go out. In: elevation from national services (`lidarsources.js`), LiDAR returns (`pointcloud.js`, `lidarground.js`), provincial GIS layers burnt into a land model (`gis.js`),
any ArcGIS, WMS, XYZ or OGC API Features source or a file (`geodata.js`), buildings (`osm.js`). Out: the project record
(`project.js`), layout sheets (`sheet.js`), plant models (`veg/glb.js`), and a design as GIS layers for OZONE
GIS (`windsim/gisout.js`).

**OZONE GIS.** Both directions exist in part.

- *Where it runs.* OZONE GIS serves a pinned copy of this application under `landscape/` of its own address, behind
  its sign-in. That copy is where project work is done; the address this repository publishes itself (GitHub Pages)
  is the games' public site (below, "The published site").
- *In.* Studio's data layers have a **Fraxinus OZONE** source (`datalayers.js`): the site's `/ogc/v1`, then any of its
  collections (collected field data, editable project layers) read for the project's square. In the copy OZONE GIS
  serves, the address is filled in and the sign-in is the site's own, so no token is needed. From any other address a
  personal access token is asked for, and OZONE GIS refuses a browser on another site unless that site is the one
  origin it is set to allow (`ALLOWED_ORIGIN` on its Worker).
- *Opened from OZONE GIS.* `deeplink.js` reads `?at=lat,lon` (with `size`, `name` and `project`) and opens the picker
  on that square; `project` is the mapping project the work in that tab is for.
- *Projects kept with a mapping project.* `gisstore.js`, in the copy OZONE GIS serves and nowhere else. A project
  whose record carries `gis: { project }` is still kept on the device and is ALSO sent to OZONE GIS as its project
  file (the same `.ozone.json` Export writes: record, per-terrain values, named area, the layers' stored text), to
  that site's `/scenes` store, where the mapping project's own access rules decide who may read and change it. A
  project made in a tab opened from a mapping project is linked; one already on the device is linked only after
  asking. It is sent a few seconds after a save and checked once a minute for the changes the record does not see
  (paint, earthworks); every save names the stored copy it was made on top of, and one made on an older copy is refused, never merged. `?scene=<id>&project=<id>`
  (what OZONE GIS's Workspace links to) fetches a scene when OZONE GIS holds the newer copy and opens it. The terrain
  is not in the file: it is fetched or generated again from its source. Not done: deleting here does not delete the
  copy there; versions stay on the device.
- *Out.* The Wind Farm Simulator writes a design as a zip of GeoJSON layers in the form an OZONE GIS layer takes
  (`windsim/gisout.js`). The design studios do not yet.

### Presentation

How a world is drawn, heard and moved through. There are **three renderers in three WebGL2 contexts**:

| | Studio | Island | Planet |
|---|---|---|---|
| Renderer | `app.js` (with `post.js`, `water.js`, `night.js`) | `islandflight.js` | `planetview.js` |
| Ground | one square, chunked (`terrainlod.js`), rings beyond it (`rings.js`, `surround.js`) | planar quadtree following the camera | cube-sphere quadtree |
| Cities | drawn in the square (`studiocity.js`) | the City Explorer: streets, traffic, people, interiors | none |
| A game can be put into it | by a level (`games/levelkit.js`) | by `play` hooks (`IslandFlight.open(…, play)`) | no |

They are not being merged: a sphere and a plane keep their own meshes and streaming. But since 4.3 the Island's is
the one renderer for MOVING THROUGH flat ground of any origin: `explore.js` writes a Studio terrain or a wind farm site as a
region it opens (docs/guide/explore.md). Studio's stays the one for working on a place. What they share is modules:
plants, grass, ground photographs and sun shadows (`naturekit.js`), the atmosphere's GLSL (`atmosglsl.js`), open ground
at a distance (`midground.js`), figures (`figure.js`),
model reading (`glbread.js`), level of detail and streaming helpers (`stream.js`), adaptive quality (`quality.js`), the
HUD (`hud.js`), sound (`audio.js`), gamepad and orbit navigation (`gamepad.js`, `nav.js`).

### Experiences

What a person does. These are peers.

- **The application** (`shell.js`): Home, which environment is in front (`body[data-env]`, the `ozone-environment`
  event), the picker, version and offline cache. It chooses between experiences and starts them; it owns none of their
  panes. A lab or tool joins with one call, `OzoneShell.register({...})`.
- **Studio**: the workspace, plan view, view tabs, projects, the design studios (earthworks, watercourse, road,
  waterbody, water, geology, atmosphere), painting, data layers, layout sheets, the Scene Editor and Wetland Scene.
- **Island** and **Planet**: mostly their renderers, which carry their own panes; what is separable is listed.
- **Labs and the Asset Library**: the Vegetation Lab, the Terrain Lab, the Coastal Lab, the asset catalogue and viewer.
- **Games**: `games/<id>/`, one folder each, and the kit they share (below).
- **The Wind Farm Simulator**: `windsim/`, a page of its own.

## How a game stands on the layers

A game is an experience with a page of its own. There are two ways one is built today:

| | On a level | On a stage |
|---|---|---|
| Games | Botany Blast, Acorn Alley | Deadfall, Pigeon City |
| World | a square designed in Studio, packed as a `.o3level` (`games/levelkit.js`) | an island or city made from a seed |
| Renderer | Studio's (`app.js`) | Island's (`islandflight.js`), through its `play` hooks |
| Page | generated from `index.html` by `tools/build-game-page.mjs`: every script of the application | written by hand: only the scripts it needs (about half) |

**The game kit** is what games share and no one game owns (`games/*.js`):

| Script | What it gives a game |
|---|---|
| `games/stage.js` | the few globals the shared scripts expect of a page without Studio; the game's id is on the tag: `<script src="games/stage.js" data-game="deadfall">` |
| `games/nursery.js` | the trees' pictures and models, as `window.OzoneNursery` (a promise) |
| `games/levelkit.js` | the level format, its loader and its menu |
| `games/pause.js` `touch.js` `update.js` | pause and the way out, double-tap handling, "Update available" |
| `games/stick.js` | the touch stick. Studio uses it too, so it is filed under Presentation |

Until 4.0 `stage.js` and `nursery.js` were a copy in each game on a stage. They are one file each now.

**What a game uses of the lower layers** is read off its code and recorded (`games` in `architecture.json`, listed at
the foot of [MODULES.md](MODULES.md)). Today:

- Botany Blast and Acorn Alley name four or five globals: sound, the launcher, pause and the stick. The rest reaches
  them through the level.
- Deadfall names eleven and Pigeon City twenty: the island and city, the street's people, animals and physics, the
  street furniture's maker, roads, hands, and `IslandFlight`, whose `play` hooks (`cast`, `vehicle`, `sky`, `at`,
  `lane`, `on`, `tick`, `frame`, `chart`, `map`, `key`, `near`, `tips`, `menu`, `paused`) are how a game is put into
  an island.

A new global in a game shows in the diff of `architecture.json`. That list, and what those scripts need in turn, is
what a game in a repository of its own would pin.

## The published site

The address this repository publishes itself (GitHub Pages, `.github/workflows/pages.yml`) is built by
`tools/build-public-site.mjs`. With the repository variable `PUBLIC_SITE` set to `games` it is the games' site: every
file a game may load is there, the pages that open the application (`index.html`, `windsim/index.html`) are replaced
by a page that goes to the games, and the games' menu has no link to the editor. With the variable unset it is the
whole application, as it was before OZONE GIS served a copy. Set it once the copy under OZONE GIS is live: until then
the public address is the only place the application runs.

A level in `games/<game>/levels/` is public. `tools/check-levels.mjs` runs in the tests and before the site is built
and refuses a level file no `index.json` lists, a level carrying a job's details, and a level carrying the author's
own data layers without `"ownData": true` on its line (`games/levelkit.js`, WHAT IS PUBLIC).

## What is not yet true

Stated so that nobody reads the layers as finished.

- **The renderers know the application.** 41 of the 48 recorded reaches are a Presentation script naming something of
  Experiences: which environment is in front (`OzoneShell`), the project (`Project`), bookmarks, the sky's panel, the
  plan view. `app.js`, `islandflight.js` and `planetview.js` account for most. Each is a question the renderer asks
  upward; the cure is for the application to tell the renderer instead (an event or a value handed in).
- **Studio's renderer is also Studio's start.** `app.js` draws the scene and boots the application, and many scripts
  are written "after app.js; shares the explorer's globals" (`post.js`, `perf.js`, `display.js`, `drive.js`,
  `figure.js`, `audio.js`, `water.js`, `grass.js` and most of Studio's panes). `games/stage.js` exists to stand in for
  it. The direction, already taken for `atmosglsl.js`, `glbread.js` and `vehiclelooks.js`: lift what another page needs
  out of `app.js` into a script of its own.
- **Games on a level load the whole application.** Their page is generated from `index.html`. They need a list of
  their own, as the games on a stage have.
- **Some scripts are two layers in one file.** `islandflight.js` and `planetview.js` are renderer and panes together;
  `roaddetail.js` is junction geometry and street props; `indoors.js` is rooms and how
  they are lit; `planetdrive.js` is a car as numbers and its picture; `games/levelkit.js` is a format and a menu. Each is filed under what most of it is.
- **Shared in name only.** Recorded by the 1.79 to 1.87 audit and not re-measured for 4.0: three vehicle models
  (`drive.js`, `islandtravel.js`, `planetdrive.js`), two copies of the flight step, the planet's own post-processing,
  no shared terrain-streaming policy, the quality governor's feature tiers unused.
- **Games still hold things other games will want.** The map (`pigeoncity/atlas.js`, `deadfall/map.js`), saved games
  (`pigeoncity/save.js`), the compass (`pigeoncity/compass.js`). Move one into the kit when a second game needs it.

## Taking a game out to a repository of its own

Not done, and not needed until a game wants its own releases. When it is:

1. The game's repository holds its folder and nothing else, with this repository inside it as a git submodule pinned
   to a version tag. Its page loads scripts from that folder.
2. Before that, the game's page must list only what it uses (true of Deadfall and Pigeon City), and the game must
   reach only into the `play` hooks and public globals (to be checked game by game).
3. `games/index.json` lists it by address instead of by folder.

## Why the scripts are not in a folder per layer

Considered for 4.0 and left alone, for three reasons.

1. **The layers are new.** They were drawn up at 4.0 from what the scripts say and do, and eight scripts changed
   layer within a day once their globals were read. Moving a script between layers is one line of `architecture.json`
   today. In folders it would be a renamed file, a changed page, a changed offline cache and changed tests each time.
2. **A script's name is how everything refers to it.** Pages, workers (`importScripts`, relative to the worker), the
   offline cache, about 120 test files and several hundred comments say `roadnet.js`. A flat root keeps every one of
   those true.
3. **Folders are not what a game needs in order to leave.** It needs the list of what it uses, which is now recorded.

Revisit when the list of reaches is short and the layers have stopped moving.

## Adding a script

1. Open it with a comment whose first sentence says what it is. `docs/MODULES.md` is made from that sentence.
2. Add its name to one layer in `architecture.json`.
3. `node tools/build-architecture.mjs --accept`, read the diff of `architecture.json`, then
   `node --test test/architecture.test.js`.
4. If the page loads it, add it to `index.html` and to the list in `sw.js`, so it is there offline.
