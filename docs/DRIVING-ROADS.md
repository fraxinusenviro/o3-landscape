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

## 3. Driving (stage 1)

**One command.** `controls.js` `driveCommand(hands, latch, v, dt)` turns what the hands do into `{ steer, throttle, brake, reverse }`. The service brake (Space, B, the pedal) only slows, and holds at a standstill. The pull back (S, stick down, left trigger) brakes too, then reverses after 0.3 s in neutral; from a standstill it reverses at once. The Studio's Space stays the handbrake of `drive.js`.

**Three touch layouts** (Pigeon City: Menu ▸ Steering; on an island `localStorage ozone.driveLayout`): `stick` one thumb (default), `split` left thumb steers and right thumb works the pedals, `classic` the stick as it was in 2.20.

**Fixed steps.** `controller().tick` runs the car in steps of 1/60 s, catches up at most 0.1 s, and `present(draw)` draws a moment between the last two steps. `rest()` forgets what is owed and held; it is called on blur, on a hidden page and when a game pauses. Walking and flying step once a frame as before.

**One wheel angle.** `s.wheel` is the steering as held, eased toward what is asked. `s.steer` (the wheels drawn) and the turn both come from it. In 2.20 the turn used the unfiltered angle.

**Grip by the wheel.** `contacts()` samples the ground under the four wheels once a step. The edge of a road gives way over a verge, and a deck counts whatever lies below it. Braking and turning share what the tyres hold.

Tuning defaults (`controls.js` `DRIVE`):

| | city | explore | race |
|---|---|---|---|
| straight to full lock / back (s) | 0.20 / 0.13 | 0.22 / 0.14 | 0.15 / 0.10 |
| slower to turn in at 20 m/s | ×1.5 | ×1.6 | ×1.4 |
| full lock asks for (× grip) | 1.25 | 1.25 | 1.4 |
| corner taken for full lock (m) | 5.5 | 5.5 | 9 |
| help with corners | 1 | 1 | 0.6 |
| brake (m/s², dry pavement) | 12 | 12 | 13 |
| verge (m) | 2.4 | 3 | 1.6 |
| fastest on open ground (m/s) | 11 | 12 | 10 |

Pigeon City sets `s.tune`: race while racing, city within 40 m of a street, else explore. Deadfall and plain islands use explore.

Two seconds on the flat fixture, 15 / 30 / 60 / 120 Hz:

| | 2.20.0 | now | spread before | spread now |
|---|---|---|---|---|
| brake from 20 m/s | 16.00 / 16.33 / 16.50 / 16.58 m | 16.50 m at all | 0.58 m | 0 |
| keys, forward + side | leaves at 7.16 m/s | 9.0 m/s | end 1.13 m, 1.8° | 0 |
| stick at 45° (raw axes) | leaves at 18.38 m/s | 13.6 m/s | end 0.92 m, 0.7° | 0 |
| racer, keys | 14.9 to 15.8 m/s | 15.9 m/s | end 2.32 m, 2.0° | 0 |

The gates (0.10 m, 0.25 m, 1°) are met with nothing to justify. At other rates a frame can be one step behind; the picture is interpolated.

Read-out for tuning: add `?telemetry` to the address, or set `localStorage ozone.driveRead = 1`.

The race test now drives with `s.tune = 'race'`, as the game does. Lap times against the rivals are within 1 s of 2.20.0.

To undo: revert the stage 1 commit. Nothing is saved but the layout chosen (`pigeoncity.steer`).
