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
| 1 | **Worlds** | What is this place? | `procworld.js` `island.js` `planet.js` `city.js` `lithos.js` `places.js` `interiors.js` `sculpt.js` `road.js` |
| 2 | **Simulation** | What happens here? | `hydrology.js` `veg/` `roadnet.js` `cityactivity.js` `cityphysics.js` `islandtravel.js` `marine.js` `atmosphere.js` `controls.js` |
| 2 | **Exchange** | How does a world come in or go out? | `lidarsources.js` `gis.js` `geodata.js` `osm.js` `project.js` `games/levelkit.js` `extract.js` `sheet.js` |
| 3 | **Presentation** | How is it drawn, heard and moved through? | `app.js` `islandflight.js` `planetview.js` `naturekit.js` `post.js` `audio.js` `cityworks.js` |
| 4 | **Experiences** | What is a person doing with it? | `shell.js`, Studio's panes and studios, `vegapp.js`, `games/*/`, `windsim/` |

**The rule: a script uses only its own layer or a lower one.** Worlds know nothing of how they are drawn. Simulation
knows nothing of a screen. Nothing below Experiences knows which experience it is in.

`architecture.json` is the list, script by script. `test/architecture.test.js` fails when a script has no layer, when a
name in the list is not a script, or when a script `require`s a higher layer. Three places still reach up; each is
named in the file with its reason, and the test fails if one appears that is not named or one that is named is fixed
and not removed:

- `island.js` runs `hydrology.js` and `roadgrade.js` while it makes itself: a generated world is the result of running
  some of the simulation once.
- `indoors.js` furnishes rooms with `cityworks.js`, the street furniture's maker.

The rule is checked on what a script declares (`require('./x')` in its Node half). A classic script that "shares the
explorer's globals" declares nothing, so the test cannot see what it reaches for. See "What is not yet true" below.

### Worlds

What a place is, as numbers: heights, water, rock, biomes, roads, buildings, rooms. Made from a seed (`procworld.js`,
`island.js`, `planet.js`, `city.js`, `terraingen.js`, `erosion.js`) or changed by design (`sculpt.js` and the three
design engines `road.js`, `watercourse.js`, `waterbody.js`, each an Earthworks operation). The same seed always gives
the same world, which is why a saved game or a shared island is a few numbers.

Also here: what stands in a world as data and shapes made from a number, such as the rules of geology (`lithos.js`),
rocks (`rockgen.js`, `boulders.js`), the landmarks and the doors that open (`places.js`), what is behind them
(`interiors.js`, `underworld.js`), and what a town is made of (`buildings.js`, `cityart.js`, `citywear.js`).

### Simulation

What happens in a world, still as numbers: where water runs and stands (`hydrology.js`), what grows where and what it
looks like as a plant (`veg/`, the Procedural Vegetation Engine), where the roads go and what is on them (`roadnet.js`
and the road family, below), who is on the streets and what they do when struck (`cityactivity.js`, `citypeople.js`,
`citybeasts.js`, `cityphysics.js`), how a vehicle and a walker move (`drive.js`, `islandtravel.js`, `planetdrive.js`,
`controls.js`), the sea (`marine.js`) and the sky (`atmosphere.js`).

**Roads** are spread over three layers on purpose:

| | Scripts | Layer |
|---|---|---|
| A road designed on real ground, as an Earthworks operation | `road.js` | Worlds |
| Where the roads go, whatever made them; the ground under them; curves; junctions and corners; re-laying | `roadnet.js` `roadgrade.js` `roadfair.js` `roaddetail.js` `roadworks.js` `streetmarks.js` `tiretracks.js` | Simulation |
| What a street looks like | `cityworks.js` `freewaykit.js` `studiocity.js` | Presentation |
| The tools a person designs a road with | `design-studios.js` | Experiences (Studio) |

`roadnet.js` is the one thing every user of roads asks, over a city, an island, a game's raceway, a planet or Studio's
authored alignments. Treat it as the stable interface.

### Exchange

How a world comes in and how results go out. In: elevation from national services (`lidarsources.js`), LiDAR returns (`pointcloud.js`, `lidarground.js`), provincial GIS layers burnt into a land model (`gis.js`),
any ArcGIS, WMS, XYZ or OGC API Features source or a file (`geodata.js`), buildings (`osm.js`). Out: the project record
(`project.js`), a level a game is played on (`games/levelkit.js`), a place cut out of an island or planet as a Studio
project (`extract.js`), layout sheets (`sheet.js`), plant models (`veg/glb.js`), and a design as GIS layers for OZONE
GIS (`windsim/gisout.js`).

**OZONE GIS.** `geodata.js` already reads an OGC API Features collection for a project's square, and OZONE GIS serves
its field data and project layers that way. The Wind Farm Simulator already writes a zip of GeoJSON layers in the form
an OZONE GIS layer takes. Those two are the link: OZONE GIS layers read live into a project, and designs handed back
as layers. What is not built is a catalogue entry for OZONE GIS with sign-in, and the same export from the design
studios.

### Presentation

How a world is drawn, heard and moved through. There are **three renderers in three WebGL2 contexts**:

| | Studio | Island | Planet |
|---|---|---|---|
| Renderer | `app.js` (with `post.js`, `water.js`, `night.js`) | `islandflight.js` | `planetview.js` |
| Ground | one square, chunked (`terrainlod.js`), rings beyond it (`rings.js`, `surround.js`) | planar quadtree following the camera | cube-sphere quadtree |
| Cities | drawn in the square (`studiocity.js`) | the City Explorer: streets, traffic, people, interiors | none |
| A game can be put into it | by a level (`games/levelkit.js`) | by `play` hooks (`IslandFlight.open(…, play)`) | no |

They are not being merged: a sphere and a plane keep their own meshes and streaming. What they share is modules:
plants, grass, ground photographs and sun shadows (`naturekit.js`), the atmosphere's GLSL (`atmosglsl.js`), open ground
at a distance (`midground.js`), street furniture (`cityworks.js`), figures and animals (`figure.js`, `beastmodels.js`),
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
- **Labs and the Asset Library**: the Vegetation Lab, the Terrain Lab, the asset catalogue and viewer.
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
| `stage.js` | the few globals the shared scripts expect of a page without Studio; the game's id is on the tag: `<script src="games/stage.js" data-game="deadfall">` |
| `nursery.js` | the trees' pictures and models, as `window.OzoneNursery` (a promise) |
| `levelkit.js` | the level format and its loader |
| `pause.js` `stick.js` `touch.js` `update.js` | pause and the way out, the touch stick, double-tap handling, "Update available" |

Until 4.0 `stage.js` and `nursery.js` were a copy in each game on a stage. They are one file each now.

**What a game may use of the lower layers** is, for a game on a stage, the `play` hooks of `islandflight.js` (`cast`, `vehicle`, `sky`, `at`, `lane`, `on`, `tick`, `frame`, `chart`, `map`, `key`, `near`, `tips`,
`menu`, `paused`) and what it is handed through them (`render.movers`, `render.view`, `render.hands`, `render.strike`,
`render.onHits`, `city.sights`, `life.settle`), plus the public globals of the Worlds and Simulation scripts it loads.
A game reaches into nothing else.

## What is not yet true

Stated so that nobody reads the layers as finished.

- **Studio's renderer is also Studio's start.** `app.js` draws the scene and boots the application, and many scripts
  are written "after app.js; shares the explorer's globals" (`post.js`, `perf.js`, `display.js`, `drive.js`,
  `figure.js`, `audio.js`, `water.js`, `grass.js` and most of Studio's panes). `games/stage.js` exists to stand in for
  it. The direction, already taken for `atmosglsl.js`, `glbread.js` and `vehiclelooks.js`: lift what another page needs
  out of `app.js` into a script of its own.
- **Games on a level load the whole application.** Their page is generated from `index.html`. They need a list of
  their own, as the games on a stage have.
- **Some scripts are two layers in one file.** `islandflight.js` and `planetview.js` are renderer and panes together;
  `roaddetail.js` is junction geometry (Simulation) and street props (Presentation); `indoors.js` is rooms and how
  they are lit. Each is filed under what most of it is.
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

## Adding a script

1. Open it with a comment whose first sentence says what it is. `docs/MODULES.md` is made from that sentence.
2. Add its name to one layer in `architecture.json`.
3. `node tools/build-architecture.mjs`, then `node --test test/architecture.test.js`.
4. If the page loads it, add it to `index.html` and to the list in `sw.js`, so it is there offline.
