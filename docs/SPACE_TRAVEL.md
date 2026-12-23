# Space travel: how it plays

A design for flying a ship from one generated planet to another. **Status: the rules are written and tested
(`starsystem.js`, `spaceflight.js`); nothing is drawn yet and neither file is loaded by `index.html`.** The sections
marked *built* describe code in the repository; the rest is the proposal.

## 1. What the player does

1. On a planet, a ship stands where the player left it (at first: beside where they arrive). **5** boards it. The view is
   the chase view the vehicles have, or the cockpit.
2. Throttle or lift takes off. Low down the ship flies like the present Fly mode: it rights itself, and it is slow near
   the ground and faster with height.
3. Climbing out of the air, the sky goes dark and the planet becomes a globe below, as the Orbit view shows it now.
4. **M** opens the map. In the ship it has a second page, **System**: the star, the rings and the planets, each with its
   name, size, climate and distance. Picking one and **GO** starts the autopilot. The ship can also be flown there by hand.
5. The crossing takes two to three minutes. The ship turns to the planet, speeds up as the home planet falls behind,
   flies round the star if it is in the way, and slows by itself as the new planet comes up.
6. It stops over the planet at three radii from its centre, which is where the Orbit view looks from. The planet's world
   has been made on the way in, so the player can pick a spot (the pin, as now) and come down, or fly down by hand.
7. Touching down slowly and the right way up lands the ship. The player gets out and walks, drives or opens the square
   in Studio, as on any planet. The ship stays where it landed.

## 2. The system (*built*: `starsystem.js`)

Every planet has a system worked out from its own settings, so nothing is stored and an existing planet's system is
always the same one.

| | |
|---|---|
| Star | 500 km in radius, one of four kinds (colour and brightness) |
| Planets | 3 to 6, the home planet among them unchanged |
| Rings | about 6,000 km to 85,000 km from the star, each about 1.7 times the one inside it |
| Climate | warm inside, cold outside; the home planet takes the ring its temperature setting fits |
| Neighbours | ordinary `planet.js` settings: radius from the six standard sizes, sea, relief, mountains, openness, roads (about one in three), erosion at the default |

A neighbour is named by its system and ring (`{ key, index }`), because the system made *from* a neighbour would be a
different one. The planets can move along their rings (`place(sys, index, t)`); the first version holds `t` at 0.

Sample (seed 42, 10 km home): star Gwyn, an orange star; Coragar III (25 km, warm), Uliaris II (5 km), **Fenaeth I**
(home), Halaend II (2 km, cold), Oraevon I (100 km, coldest).

## 3. Flying (*built*: `spaceflight.js`)

**Assisted flight, not orbital mechanics.** The ship goes where it points. How fast it may go depends on its height over
the nearest surface, which is the rule Fly already has on a planet.

| Where | Speed allowed |
|---|---|
| At the ground | 60 m/s |
| Top of the air (3 km over a 10 km planet, 9.5 km over a 100 km one) | 400 m/s |
| In space | 400 m/s plus the distance to the nearest surface every 5 s, to at most 3,000 km/s |

Because of the last rule a crossing of any length takes about the same time, and the ship cannot arrive at a planet too
fast to stop. Measured with the autopilot from a standstill on the ground, over three systems: 104 s to 203 s.

- **A planet's sky** reaches 12 radii from its centre. Entering and leaving it are events (`enter`, `leave`); the view
  swaps worlds on them.
- **Landing**: no faster than 8 m/s down and 15 m/s across, the right way up, throttle off. Otherwise the ship is pushed
  back up (`bump`). Nothing breaks. This is a choice: see §8.
- **Autopilot** (`s.go(index)`): aims past the edge of the star (2.5 radii) or of a planet's air if one is between the
  ship and where it is going; climbs out first if it starts on the far side. Any stick or brake input ends it.
- **Stick**: back is nose up, right is nose right, roll right is right wing down. In the air the ship levels itself when
  the roll is let go.

## 4. What has to be drawn (not built)

All of it belongs in `planetview.js`, which already draws one planet from the ground to orbit.

- **The ship.** Read like a vehicle (`vehicles/*.glb` through `parseGLB`), drawn with the vehicle shader, with a glow at
  each engine from the spec. Until a model is read, a drawn stand-in, as the City Explorer's car stands in.
- **The other planets and the star.** From far off a planet is a lit disc. `planet.js` already has `preview()`, which
  the chooser uses to paint a planet from space; the same picture on a sphere serves until the ship is inside the
  planet's sky. The star is a disc with a halo and is where the sunlight comes from (`sunFrom`).
- **The hand-over between worlds.** `planetview.js` holds one `world`. On `leave`, its tiles, plants, grass and stones
  are let go, as going Home does now. On `enter`, the new planet is made (`open()` does this today, and takes a few
  seconds with rivers) while the ship is still far out, so it is ready before the ground can be seen. Fly's ceiling of
  six radii goes for the ship.
- **Daylight.** A planet's sun is now a time-of-day setting (`sunLon`). In a system the star's direction is fixed, so
  the setting becomes how far the planet has turned.
- **The HUD** (`hud.js`): speed, height, the planet whose sky the ship is in, the destination, distance and time to go.
  The key tips line gains the ship's keys.
- **Controls** (`controls.js`): a fifth way of travelling, `ship`, on **5**, on planets only.

## 5. A ship from Sketchfab

The simulator already uses Sketchfab models this way (the Subaru, the AT-ST, the walking figures, the city's cars and
people). A ship is the simplest kind: one rigid model, no wheels and no skeleton.

What a model needs:

- **Downloadable, under CC BY 4.0 or CC0.** Everything credited in `credits.js` now is CC BY 4.0. Models marked
  NonCommercial, NoDerivatives, Editorial or under Sketchfab's Standard licence are not usable here.
- One mesh or a few, with its textures; landing gear down, or none. A model with a separate gear part can have it
  folded later.
- Modest size: the vehicle files here are 0.3 to 8.7 MB as `.glb`; the ones made for phones are 2 to 2.6 MB.

What is then done, per ship:

1. The download goes through a pack script (as `tools/pack-wrx.py` does for the Subaru): metres, nose to +z, origin
   under the middle at the gear's foot, textures reduced, saved to `vehicles/<name>.glb`.
2. A row in `SHIPS` (`spaceflight.js`): length, gear height, pilot's eye, chase view, engine positions, turn rates.
3. A row in `credits.js` (title, author, licence, link), which About and the Asset Library show.
4. A **Spacecraft** shelf in the Asset Library, read from `SHIPS`.

**Not done: no model has been chosen or downloaded.** This build environment cannot reach sketchfab.com, and a download
needs a signed-in Sketchfab account in any case. `SHIPS` holds only the stand-in.

## 6. What is kept

In this browser, per system (`ozone.space.<system key>`): which planet the ship is at, where it stands or its position
in space, which ship, and the planets visited. Recent on Home lists a visited neighbour as a planet of its system.
A square landed on a neighbour is an ordinary planet square; its `sourceWorld` is the neighbour's own settings.

## 7. Order of work

1. *Done.* The system and the flight rules, with tests (`test/starsystem.test.js`, `test/spaceflight.test.js`).
2. The ship on one planet: mode 5, the stand-in drawn, take-off, flight to orbit, landing, the ship left where it lands.
   No other planets yet. This is playable and tests the feel of the speeds.
3. The System map page and the other planets and star drawn from afar.
4. The hand-over between worlds, the autopilot on **GO**, what is kept.
5. A Sketchfab ship in place of the stand-in; the Spacecraft shelf; credits.
6. Later, if wanted: planets moving on their rings, moons, a station, engine sound (`audio.js`), touch and gamepad.

## 8. Decisions to make

- **Assisted flight or real orbits.** Built as assisted. Real gravity would make landing and crossing a skill of its
  own and take far longer to learn and to fly.
- **Can a ship be damaged.** Built as no: a hard landing bumps.
- **How long a crossing takes.** One constant (`CLOSING`, 5 s) sets it. Measured over the same three systems: 77 to 167 s at 3 s, 104 to 203 s at 5 s, 141 to 258 s at 8 s.
- **Which ships.** One to start, or several with different speeds and sizes.
- **The other planets' settings.** Now fully random within the standard ranges. Airless or ringed worlds would need new
  drawing.
