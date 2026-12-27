# Driving and roads

Working notes for the driving and road-regeneration work: who owns what, what was measured, what it is tuned to and how to undo it.
Baseline: commit `f0bd385e4d0fddad70a3d0d92b4143287b5d4499` (2.20.0). `main` was at that commit when the work began, so nothing had changed since the review.

## 1. Who owns what (at the baseline)

| Concern | Where | Consumers | Notes |
|---|---|---|---|
| What the hands ask for | `controls.js` (keys, pad, `steerLock`, `cornerSpeed`); touch in `islandflight.js` `open()` | Island, Pigeon City, Deadfall; `planetview.js`; `drive.js`, `app.js` | Space is the handbrake in Studio, the service brake elsewhere |
| Island car | `islandtravel.js` `controller()` | `islandflight.js`, so Island trips, Pigeon City, Deadfall | One step a frame before this work. Collision swept every 0.36 m |
| Planet car | `planetdrive.js` `car()` | `planetview.js` | Its own fixed substeps. Not replaced |
| Studio car | `drive.js` | `app.js` | Its own solver, with a true handbrake. Not replaced |
| Vehicle dimensions | `planetdrive.js` `SPECS`, `vehiclelooks.js` | all three | |
| City streets | `city.js` `roads2()` | `island.js` → `g.roads` | Junctions share exact end points; bridges are roads of their own |
| Village and trunk roads | `island.js` `settle()`, `linkVillages()` | `g.roads` | 'Harbour N', 'Driveway', 'Island road' |
| Raceway | `games/pigeoncity/track.js` `lay()` | `g.roads` with `track: true` | Its lane meets a street part-way along it, with no shared vertex |
| Planet roads | `planet.js` `roadNet()` | `planetdrive.js` `roadRoute`, `planetview.js` | On the sphere; metres and seams are native |
| Studio alignments | `road.js` `HRDEMRoad`, `project.js` | `layout-studio.js`, `plancad.js`, `app.js` | Authored, with stationing and undo |
| Street meshes and paint | `islandtravel.js` `surface().streetChunk` | `islandflight.js` | Curbs, zebras, stop lines, centre lines |
| Street furniture and signs | `cityworks.js` `plan()` | renderer, `cityphysics.js` | Random streams follow global counts and the road's index |
| Traffic | `cityactivity.js` `create()` | renderer, Deadfall, Pigeon City | Links by exact end point |
| Breakable things | `cityphysics.js` `collide()` | `islandflight.js` `render.collide` | |
| Ways: missions, bird, wardens | `games/pigeoncity/world.js` `ways()` | `play.js`, `answer.js`, `chase.js` | Vertex to vertex; a straight line under 60 m or on failure |
| Ways: tours | `islandtravel.js` `roadRoute()` | `islandflight.js`, `ctl.tour` | The destination must be an exact node |
| Streets walked | `games/pigeoncity/world.js` `survey()` | `atlas.js`, `play.js`, `save.js` | Bits by piece index |
| Saves | `games/pigeoncity/save.js` (v 1) | `pigeon.js` | Seed and settings, not the city |
| World building in the background | `islandworker.js`, `planetworker.js`, `terrainlabworker.js` | creators | |

Other readers of `g.roads`: `islandview.js`, `layers.js`, `studiocity.js`, `gis.js`, `planview.js`, `extract.js`, `buildings.js`, `games/deadfall/{map,world}.js`, `games/acornalley/acorn.js`, `games/pigeoncity/{pigeon,quest,track}.js`. Botany Blast and the wind farm simulator use none of the shared driving (the simulator has roads of its own in `windsim/civil.js`).

Checked for each new script: `index.html` order, `games/pigeoncity/index.html`, `games/deadfall/index.html`, the two generated pages (`node tools/build-game-page.mjs`), `sw.js` ASSETS, `islandworker.js` imports.

## 2. Measuring it

```
node tools/measure-roads.js            # stopping, turning, small routes (instant)
node tools/measure-roads.js --worlds   # the story's city and one random city as well (about 7 s)
node --test test/*.test.js             # everything (island-launch.test.js alone takes about 5 minutes)
```

`test/fixtures/roads-baseline.json` is what 2.20.0 gave: driving, routes, and hashes of streets, furniture, decks, pieces and ways in both cities, with a saved survey for each. The baseline's own suite: 895 tests, all passing.
