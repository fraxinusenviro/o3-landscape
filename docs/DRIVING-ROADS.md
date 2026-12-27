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
| keys, forward + side | leaves at 7.16 m/s | 7.34 m/s | end 1.13 m, 1.8° | 0 |
| stick at 45° (raw axes) | leaves at 18.38 m/s | 12.04 m/s | end 0.92 m, 0.7° | 0 |
| racer, keys | 14.9 to 15.8 m/s | 16.1 m/s | end 2.32 m, 2.0° | 0 |

The gates (0.10 m, 0.25 m, 1°) are met with nothing to justify. At other rates a frame can be one step behind; the picture is interpolated.

Read-out for tuning: add `?telemetry` to the address, or set `localStorage ozone.driveRead = 1`.

The race test now drives with `s.tune = 'race'`, as the game does. Lap times against the rivals are within 1 s of 2.20.0.

To undo: revert the stage 1 commit. Nothing is saved but the layout chosen (`pigeoncity.steer`).

## 4. What the roads mean, and the way there (stage 2)

`roadnet.js` (`OzoneRoadNet`) is one network over what the generators already make. It copies nothing back and changes no road.

- **Meeting.** Roads join where they share a point to the centimetre. A bridge joins at its two ends only. The one exception is a lane that a game ends on the middle of a street (`track.js`): the street is divided there and the node says `by: 'touch'`. Nothing is joined because it is near.
- **Ids** come of the road's own ends (or its `id`), not of its place in `g.roads`.
- **Access** comes of `kind`: street, harbour, trunk, driveway (only to end at), lane, raceway (racing only), authored. `island.js` and `track.js` now write `kind`; older worlds are told by their flags.
- **Answers.** `route()` gives `ok`, `here`, `unreachable` or `off-network`, metres, geometry, turns, the point where one gets out and the steps from there. `close(link, a, b)` shuts part of a link; `rev` goes up and every kept answer is thrown away.
- **Cost.** Made when first asked for, once a world (`of(g)`). A world with no roads, or where nobody asks, pays nothing.

| who asks | how | test |
|---|---|---|
| Pigeon City map, small map, distance, next turn | one `guide()`; thought again after 2.5 s more than 22 m off it, or at once when a road is closed | roadnet, browser check |
| Wardens, the grey pigeon | `PigeonWorld.ways(g).from`, as before, but `null` where no street leads there | roadnet, pigeonanswer |
| Island and city tours | `IslandTravel.roadRoute`, same result shape | islandtravel, city, city2 |
| City traffic | closed stretches: no car starts there, turns in there or drives through | roadnet |
| Planet tours | `OzoneRoadNet.sphere`: metres on the sphere, across any seam or pole | roadnet, navigation |
| Studio roads | `OzoneRoadNet.studio(ops, HRDEMRoad)`: read only, with stations and design heights; no screen uses it yet | roadnet |

| | 2.20.0 | now |
|---|---|---|
| U street, end to end | 40 m, straight across | 240 m |
| x = 20 to 99.99 on a 100 m street | nothing (only exact ends) | 79.99 m |
| no road between | straight line | `unreachable`, and the panel says "No road there" |

Building the network takes 14 to 24 ms (1,000 to 1,800 links). A route in the story city takes 0.6 ms (median) and 1.8 ms (p95).

At the wheel the arrow points along the road to the next turn. On foot and in the air it still points straight at the goal.

Two of the random cities tried hold a few streets (3 and 8 pairs) that cross in plan with no junction. The generator made no node there, so no route turns at them. `OzoneRoadNet.crossings(N)` lists them.

To undo: revert the stage 2 commit. No save changes.

## 5. Laying a road again (stage 3)

`roadworks.js` (`OzoneRoadWorks`) lays roads of a city again in a world that is open, with what hangs on them, or leaves everything as it was.

### Layers

| Layer | What | Changed by |
|---|---|---|
| Topology | links, junctions, access, bridges, one-way | nothing here; a rebuild that would change it is refused |
| Line and cross-section | centrelines, widths, surface | a corridor or full rebuild |
| Beside the road | lamps, parked cars, bus routes and stops, street furniture and its walls, poles | follows the line, always worked out from where it was first put |
| Paint and signs | kerbs, lane paint, crossings (and stage 4) | any of these, or `refresh()` alone |
| Passing things | traffic, people, the player, closures | carried along: same share of the way between the same junctions, same offset |

The ground (`g.H`) is never written, so there is nothing to drift.

### What can be asked

- **Replay** (`full()`): every rebuilt road again from its first line. Same hashes, always.
- **Detail only** (`refresh()`): drawn paint and signs again. No road object, route or height is touched.
- **Corridor** (`stage({roads:[id]})`, then `apply`): the ends, junctions, id and name stay; between junctions the line winds up to 14 m where there is room.
- **Whole city** (`stage({})`): the same for every street with room (495 roads of the story city).

A road that cannot be laid says why: too short, a wall, water, too steep, another road, a kept place. Bridges, the raceway's own roads and roads marked `locked` stay. Shrines, people and lying things of a game are kept clear of.

### Safety

A stage changes nothing. It is refused if it was called off, if another was begun since, if the roads have changed since, if its worker failed or was late, or if checking finds a lost junction, a cut road or a new crossing. `apply` gives the new roads to everybody who keeps some of them (survey, map, guidance, ground, picture, traffic). If one throws, all get the old ones back.

Numbers come from `draw(seed, road id, feature, side, station slot)`: no counts, no list positions.

### Saved games

- A game saved before this has no `roads` field: it is generation 1 and its roads stay as they were.
- New games are generation 2 and save `roads: { v, gen, edits: { road id: variant } }`.
- `seen` keeps its old meaning. A road laid again is cut into as many pieces as before at the same shares of its length, so older versions can still read the save.
- For streets that really are others (parted, joined, gone, listed in another order) `survey.adopt` maps by id and overlapping stations, then by place if exactly one street of that name is there. Everything else is listed in `lost` and shown to the player, never given to another street.

### Trying it

`games/pigeoncity/?roadworks` (or any city in Travel with `?roadworks`) shows buttons: lay this street again, as it was first, undo, paint and signs only, all from the start, let the worker fail, and (stage 4) shut this street, shut the bridge, works in two streets, open what is shut. In the console: `PigeonCity.game.d.roads`.

In the Studio, a road that is being drawn or edited says what it will join, part, cross or fail to join before it is applied; a selected one says what deleting it does. This only reads; undo, quantities and exports are as before.

### Measured (headless Chromium, software rendering, not a phone)

| | |
|---|---|
| One street worked out | 0.4 ms median, 6 ms at most (Node, 400 streets) |
| One street swapped in | 470 ms, once: 252 ms redrawing the city's road textures, 18 ms network, 9 ms ground, 6 ms traffic, the rest the map and checks |

Because the work is so small it runs on the page. `RW.worker` runs it in `islandworker.js` for whole cities.

**Taking it back**: revert this commit; saved games stay readable (an unknown `roads` field is ignored).


## 6. What is on a road and beside it (stage 4)

`roaddetail.js` works out everything from the road network of stage 2. **Only generation 2 has it**: new games in Pigeon City, or any city with `?roadworks`. Saved games from before, Travel, Deadfall, the Planet and the Studio have no `g.city.detail`, and every place that uses it asks for that first.

### One rule for each junction

Of the roads that meet, the pair that goes straightest on among the widest has the way. The others stop; off gravel they give way. Where nobody goes straight on, or two wide streets cross, all stop. `arms` holds the answer, and these read it:

| | |
|---|---|
| signs | stop and give way, on the driver's right, before the zebra |
| paint | stop bars, give-way teeth, zebras, arrows for the turns that exist |
| traffic (`cityactivity.js`) | halts at the same line, 12 s at the longest, so a junction can never lock |

A piece of road too short for a line and a zebra gets neither, nor a sign.

### What there is

- **Round kerbs** at junctions. `corner()` for the wheels and `arc()` for the picture are one formula, tested to 2 cm.
- **Lines** keep their beat across joints and tiles. Narrow streets have none.
- **Bends** outside the town have boards on the outer side. **Rails** stand where the land falls away more than 1.6 m, and on the ramps of a bridge. **Streams** that go under have a wall at each pipe's mouth; the stream itself is not touched.
- **Patches, damp places and grit** lie on the drawn ground. They are paint only: grip does not change.
- **Clear sight**: parked cars and street furniture in the way of somebody turning or looking are taken away, and come back with generation 1.
- **A shut street**: `roads.shut(link, { a, b, why })`, `roads.open(id)`. Refused with a reason if anything that is kept could no longer be reached. Barriers are solid, guidance and traffic go round. Kept through a relaid road and undo, not in a saved game.
- **Works in the streets**: `roads.works(n)` shuts n streets drawn from the seed that can be gone round; `roads.works(0)` ends them.

Everything is drawn from the seed, the road's id, the feature, the side and the place along it. Another road changes nothing but at its own junctions. Things knocked over stay so.

### Tuning (`TUNE` in `roaddetail.js`)

| | |
|---|---|
| `corner` 5.5 / 4.4 / 3.4 m | radius of a kerb by class of street |
| `zebra` 3, `gap` 0.6, `sight` 7 m | the crossing, its distance to the bar, the clear length |
| `bend` 0.4 rad over `bendOver` 24 m, `board` every 12 m | when a bend has boards |
| `drop` 1.6 m, `rail` 4 m a piece | when there is a rail |
| `patch` 14, `damp` 26, `apron` 7 m | how often patches and damp places, how far grit lies |

### The comparison drive

`test/fixtures/drivethrough.js`: from a narrow street through junctions, over the bridge, on to the gravel lane and back, at up to 50 km/h, in the story's city. The same hands each time.

| | way | time | |
|---|---|---|---|
| as it is | 4075 m | 355 s | nothing touched, never stuck |
| signs and paint only made anew | 4075 m | 355 s | the same at every point |
| past a missed turning | | | a new way is found and driven |
| a street on the way shut | | | goes round it |
| the bridge shut | | | refused: "there is no way round it". Forced, the guide says there is no way and shows none over the water |

There is one bridge in the story's city, so its closing has no detour to show; the shut street shows that.

### Cost

The story's city, Node, middle of three runs, against 2.20.0 on the same machine:

| | 2.20.0 | now |
|---|---|---|
| ground under one point | 0.9 to 1.3 µs | 0.9 to 1.3 µs |
| streets of one 64 m square | 1.7 ms | 1.7 to 2.5 ms, once for each square |
| traffic, one frame (median) | 0.27 to 0.37 ms | 0.28 to 0.44 ms |
| when a game starts | | 0.2 s once |

In headless Chromium with software rendering, about 40 frames along one path: 501 draw calls before, 503 now. Frame times there are of the software renderer and too few to compare. **Nothing has been measured on an iPhone or iPad.**

### Seen and left as it was

- Far off, pale bars lie across a street seen from above. The ground is drawn from points 16 m apart there and a street is 9 to 12 m wide. 2.20.0 has the same: 67 % of the length of the street looked at, 68 % after it was laid again.
- The bridge's deck has a strip of gravel at one edge, as in 2.20.0.

### When this is released

`sw.js` keeps its files by version, so the version was raised with it: this is 2.21.0.

### Not done

Crown, cut and fill, ditches and driveway cuts; passing bays, bus stops and parking bays; sound, dust and grip by patch and damp; verge transitions; signals and roundabouts; roadblocks by the Wardens; gates for races. Works in the streets are not used by a game yet.

**Taking it back**: `OzoneRoadWorks.open(g, { gen: 1 })`, or in `games/pigeoncity/play.js` always pass 1, turns all of it off; reverting the stage 4 commits removes it. Saved games stay readable.

## 7. Streets as curves (3.1, `roadfair.js`)

`RW.open(g, { fair: true })` redraws the city's streets once, before anything is built on them: kinked polylines become splines that keep their ends, their
junctions, their names and their index, and stay off the houses. Only Pigeon City asks for it. A road that cannot be curved without touching a house stays as it
was. In the story's city, bends sharper than 30° fall from 187 to 64 (what is left is mostly stubs a few metres long).

## 8. Cut and fill (3.1, `roadgrade.js`)

`OzoneRoadGrade.of(g, ground)` gives each street a grade line and makes the ground for it: level across for the road, its pavements and 3.3 m more, then a cut face
of 1 in 1.5 or a bank of 1 in 2 to the land as it was. `island.js` `windowFor.height` asks it, so what is drawn and what is driven on are the same. It
works on City 2.0 worlds only, in every program that opens one; `g.grading = false` turns it off.

| Story city | Before | After |
|---|---|---|
| Slope across a street, 90% / 99% | 5.8% / 9.4% | 0.4% / 2.1% |
| Slope along a street, 99% / most | 7.7% / 19.2% | 6.8% / 11.3% |

A street moves up or down by no more than 1.3 m close to houses, about 2 m in town and up to 5 m in open country; a house corner moves 0.54 m at most, and 99% not at all.

## 9. The freeway (3.1, `freeway.js`, `freewaykit.js`)

Laid by `PigeonPlay.freeway(place)` over the finished, curved streets. `g.roads` is not touched, so saves, street names and walked streets are what they were.

- **Route**: the cheapest closed way round the centre on a polar grid. Water, houses, streets it would run along and rough ground cost; tall or large buildings,
  works and shrines are walls. Low houses in its way are taken down (2 to 5% of a city), with the lamps, poles and furniture that would come through its deck.
- **Across**: `LANES` 4 of `LANE` 3.6 m each way, shoulders, a median barrier, rails; 39 m in all.
- **Up**: 6.7 m over every street it crosses, 8 m over water, grades to 4.5%. On the ground it uses `roadgrade.js` platforms (cuttings and banks); most of it is viaduct.
- **Ramps**: wherever one fits between two streets, the best 5 to 14 of them, of both kinds each way, up to 9%.
- **Heights**: `surface.sample(x, z, { from })` finds the deck only for one who says how high they stand. Everyone else (street traffic, walkers, plants) is under it.
- **Everything is in (s, w)**: metres along, metres to the right of the middle. `F.near`, `F.point`, `F.deck`, `F.rail`.

### Guardrails

`HOLDS` is 156 kJ of motion square to the rail: the crash test for this kind of rail, a 2270 kg pickup at 100 km/h and 25°. `F.breaks(kg)` = √(2 · HOLDS / kg).

| Vehicle | Mass | Gives way, square on | The same at 25° |
|---|---|---|---|
| ATV | 380 kg | 103 km/h | not at any speed it has |
| WRX STI | 1550 kg | 51 km/h | 121 km/h |
| Raptor | 2600 kg | 39 km/h | 93 km/h |
| AT-ST | 9000 kg | 21 km/h | 50 km/h |

Below that it turns the car back along it and costs little speed. Above it three or more 4 m panels go, what is left of the speed carries the car over, and it falls.
Broken rails stay broken until the city is opened again; they are not saved. The median and the piers do not break.

