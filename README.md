# OZONE Landscape

Real and generated landscapes to author, explore and play in, from a surveyed site to a whole planet. It runs in a
browser as plain files: WebGL2, no framework, no 3D engine, no build step.

- **Studio** is where a landscape is authored: real LiDAR terrain anywhere a national elevation service reaches, or
  ground made from scratch, with its water, vegetation, geology, roads, earthworks, structures and sky.
- **Island** is where a region is explored: a generated island with its coast, rivers, forests, roads, towns and
  cities, walked, driven and flown through.
- **Planet** is where a whole world is discovered: a generated globe to orbit, fly over, drive and walk on.
- **Games** are played in those worlds: Botany Blast, Acorn Alley, Deadfall and Pigeon City, each a web app of its own.
- **Labs and the Asset Library** are where the plants, rock, water and terrain the rest is made of are created and kept.
- **The Wind Farm Simulator** designs a wind farm on real ground and hands it to OZONE GIS.

It began as a viewer for NRCan HRDEM terrain of Atlantic Canada with modelled hydrology and procedural vegetation, and
was called the OZONE Terrain & Vegetation Engine until 4.0. [docs/VISION.md](docs/VISION.md) says what it is now and
where it is going.

## Quick start

Open `index.html` in a current desktop browser, or (preferably) start a local HTTP server:

```bash
python3 -m http.server 8000
```

Navigate to `http://localhost:8000/`. The splash shows while the trees and ferns are grown in background workers, then
**Home** opens. `index.html?demo` opens a demonstration landscape directly, which works offline; the map, real
elevation and the fonts need a connection. The games are at `games/`, the Wind Farm Simulator at `windsim/`.

```bash
node --test test/*.test.js     # the tests (Node 22); about six minutes
```

## How it is built

Five layers, each a set of scripts, each allowed to use only its own layer and the ones below it:

| Layer | What it holds |
|---|---|
| **Worlds** | What a place is: a real-terrain square, an island, a planet, a city and what stands in it, as plain data |
| **Simulation** | What happens there: water, plants, roads, traffic, people, vehicles, sea and sky |
| **Exchange** | How worlds come in and go out: elevation services, GIS layers, OZONE GIS, projects, levels, exports |
| **Presentation** | How a world is drawn, heard and moved through: the three renderers and what they share |
| **Experiences** | What a person does with it: Studio, Island, Planet, the labs, the games. Peers of one another |

`architecture.json` says which layer every script belongs to, and `test/architecture.test.js` holds the code to it.

## Documents

| | |
|---|---|
| [docs/VISION.md](docs/VISION.md) | What OZONE Landscape is for, who it is for, and where it is going |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The five layers, the rule between them, how a game stands on them, what is not yet shared |
| [docs/MODULES.md](docs/MODULES.md) | Every script, by layer, with what it is (generated) |
| [CHANGELOG.md](CHANGELOG.md) | What each version changed, newest first |
| [docs/guide/environments.md](docs/guide/environments.md) | Home, and the three environments side by side |
| [docs/guide/application.md](docs/guide/application.md) | The start screen, versions and updates, deployment |
| [docs/guide/studio.md](docs/guide/studio.md) | Studio: the workspace, projects, view tabs, data layers, layout sheets |
| [docs/guide/studio-design.md](docs/guide/studio-design.md) | Studio's design studios: earthworks, watercourse, road, waterbody, water, atmosphere, geology |
| [docs/guide/studio-ground.md](docs/guide/studio-ground.md) | Studio: ground, standing water, painting, night, ways of looking |
| [docs/guide/vegetation-and-assets.md](docs/guide/vegetation-and-assets.md) | Vegetation, the plant library, structures |
| [docs/guide/scenes.md](docs/guide/scenes.md) | Scenes: templates and the block model |
| [docs/guide/coastal.md](docs/guide/coastal.md) | The Coastal Lab: a shore grown from its history |
| [docs/guide/explore.md](docs/guide/explore.md) | Explore: any ground in the renderer the islands and cities use |
| [docs/guide/island.md](docs/guide/island.md) | The Island Creator |
| [docs/guide/planet.md](docs/guide/planet.md) | A small planet |
| [docs/guide/games.md](docs/guide/games.md) and [games/README.md](games/README.md) | The games, their pages and their levels |
| [docs/guide/exchange.md](docs/guide/exchange.md) | Real terrain from the map or a file, GIS layers, buildings, pins |
| [docs/guide/controls-and-sound.md](docs/guide/controls-and-sound.md) | Moving about, and what is heard |
| [docs/guide/limits.md](docs/guide/limits.md) | Present limits |
| [windsim/README.md](windsim/README.md) | The Wind Farm Simulator |
| [docs/history/](docs/history/) | The 1.79 architecture audit and the original file list, kept as written |

The topic documents in `docs/` (driving and roads, geology, land cover, strata, the Watercourse Studio, art assets) are
unchanged.

## Credits

Elevation: NRCan HRDEM and the other national services listed in [docs/guide/exchange.md](docs/guide/exchange.md).
Models, textures and sounds by others are credited in the app under **About ▸ Model credits** (`credits.js`), in
`textures/README.md`, and in each game's `SOURCES.md`. The city's people are from packs by 00amza and Elbolillo
(Sketchfab, CC BY 4.0); its cars from packs by Comrade1280 (CC BY 4.0).
