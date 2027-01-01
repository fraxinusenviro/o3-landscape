# Controls and sound

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## Controls

The editor's Properties are organised by subject — Terrain, Move, Vegetation, Water, Map, Models and Sky — reached from Contents or the ribbon ("the Move tab" below is Contents ▸ Camera and navigation, or Home ▸ Navigate ▸ Options; "the Map tab" is the Analysis tab).

*The keys that choose a way of travelling, the pace on foot and the keys of flight are the same in Studio, on an island
and on a planet since 1.79 (`controls.js`; see the top of this file). In Studio's flight `E` and `Q` climb and descend
(they turn on foot and in orbit), and `Space` and `C` still do as well.*

**Walk** (`1`)
- Click inside the landscape to capture your mouse (ESC to release); drag to look on touch screens.
- **Touch stick.** On a touch screen, walking, flying and driving move with the games' stick (`games/stick.js`) in place
  of the four-button pad: put a thumb down anywhere in the lower left of the view and slide; the further, the faster, and
  on foot the rim runs. A drag anywhere else still looks around. Orbit keeps the four buttons, so one finger still turns
  the view there, and the stick steps aside while the biome brush is out.
- `W A S D` move, `Q E` turn, `SHIFT` sprint, `SPACE` jump.
- Pace presets: Stroll (1.4 m/s), Hike (2.5), Jog (4), Run (9), or the speed slider.
- **Walking figure** (`V`): a third-person view that follows a jointed figure in field gear (hi-vis vest with reflective bands, pack with straps and a bottle, cap, boots). Its feet are placed on the terrain where they fall and roll through each step (heel strike, flat, toe-off); the pelvis turns with the stride and the shoulders against it; it leans into its speed and into the slope, breathes when standing, turns its head toward where you look, and casts a soft shadow.
- **Figure** (Move tab): the walking figure is the **Trail rider**, a rigged character read from a model file (`figure.js`;
  `figures/trail_rider.glb`: the reduced-detail version of its file, 42,000 vertices and 41 joints, in riding jacket, knee
  guards, boots and helmet). Its skeleton is posed each frame from its idle, walk and run clips, blended by what you are
  doing, and the mesh is skinned to it on the processor. Textured materials are drawn in the mean colour of their texture.
  Walk and run follow the distance covered, so the feet keep pace with the terrain. It stands on the terrain under you but
  does not yet place each foot on a slope as the surveyor does. The surveyor, modelled in code, is no longer in the menu: it
  is drawn only while the Trail rider's file is read, or if it cannot be read. **Tung Tung Tung Sahur** (`figures/tung_sahur.glb`) is the
  other choice: a carved wooden log with a beater ("Tung Tung Tung Sahur" by Eks.Art, sketchfab.com/Eks.Art, CC BY 4.0, from
  sketchfab.com/3d-models/tung-tung-tung-sahur-91ddd9079bd84019ba4a12e01d93a0d6; given a skeleton and clips, textures reduced to
  flat shades). Its file was one fused mesh, beater and all, with no skeleton: `tools/rig-rigid.py` rigs it from
  `tools/rigs/tung_sahur.json`, with the log (head and body in one) on one rigid bone, the limbs shared between bones at the
  knees, ankles and elbows so they bend without tearing, and the beater held whole in the right fist; `pack-walker.py` then
  writes its idle, walk and run, as for K-2SO below. The earlier "Adventurer" (`figures/adventurer.glb`)
  is off the menu too. `tools/pack-figure.py` packs another character (it keeps the clips the explorer plays); add it to `FIGURES`.
  The **Stormtrooper** (`figures/stormtrooper.glb`: 152 joints, 70,000 vertices, drawn 1.83 m tall) is a third choice, in the
  explorer and on the globe alike. Its file came with a skeleton (Mixamo's) standing arms out and no animation, so
  `tools/pack-walker.py` wrote its clips in code: an idle that breathes, and a walk and a run given as angles (thigh, knee,
  a foot rolled heel to toe, pelvis and chest turning against each other, arms against the legs), with the hips set key by
  key at the height that keeps the lower foot on the terrain. The same tool reads the model's textures and sorts its
  triangles into four flat shades (visor, black undersuit, grey trim, white armour), since a figure is drawn in flat colours.
  Model: "Star Wars Rigged StormTrooper Model" by Martin Fauré (sketchfab.com/beberlekhey), CC BY 4.0
  (creativecommons.org/licenses/by/4.0), from
  sketchfab.com/3d-models/star-wars-rigged-stormtrooper-model-8d7e698218174e2b9e40f8c4c1acceba; changed here as described
  (clips added, textures reduced to flat shades, nodes renamed and re-rooted). The licence covers the model; the stormtrooper
  design itself belongs to Lucasfilm.
  **Obi-Wan** (`figures/obi_wan.glb`, 1.82 m, robed) and **K-2SO** (`figures/k2so.glb`, 2.16 m, the tall droid) are two more,
  in the explorer and on the globe. Obi-Wan's file came with a 3ds Max Biped skeleton and no animation: `tools/pack-walker.py`
  now reads Biped joint names (`Bip001 L Thigh` and so on) as their Mixamo equivalents and writes the same idle, walk and run,
  and `--kmeans K` sorts a model's colours into K flat shades where its materials do not name its parts. K-2SO came with no
  skeleton at all: `tools/rig-rigid.py` gives an unrigged machine one from a short joint list (`tools/rigs/k2so.json`), each
  vertex going wholly to its nearest bone and each small loose part wholly to the bone most of it is near, so its plates move
  as rigid pieces, as a droid's should; `pack-walker.py` then writes its clips. A joint list may also measure nearness from
  each limb's surface (`metric: "surface"`, for a fat body beside thin arms), share vertices between neighbouring bones in a
  band (`blend`, for a single fused skin), keep a joint empty or above or below a height (`empty`, `ymin`, `ymax`), keep a
  bone out of any sharing (`rigid`), and hand a capsule of vertices whole to one joint (`force`, for a held tool fused to
  the hand). The **Hooded character** (`figures/hooded.glb`, 1.8 m, cloaked and hooded) came with a Mixamo skeleton and one
  baked idle clip: `pack-walker.py` writes its own idle, walk and run in place of that clip and sorts it into six shades
  (`--kmeans 6`); one turn of its walk covers 1.40 m. Model: "Male Hooded Character - IDLE [MESHY]" by Ethan Cox
  (sketchfab.com/EthanfromEngland), CC BY 4.0, from
  sketchfab.com/3d-models/male-hooded-character-idle-meshy-324bb454193f41e9b46e286a06a5a5f9 (mesh and textures generated with
  Meshy); changed here as described. Three more came with no skeleton at all and were given one the same way
  (`tools/rigs/denim_woman.json`, `adult_male.json`, `skeleton.json`): the **Woman in denim** (`figures/denim_woman.glb`,
  1.68 m; "Casual Denim and Blac" by Grauwolf, sketchfab.com/Grauwolf), the **Man in a T-shirt** (`figures/adult_male.glb`,
  1.8 m; "Mixed Adult Male" by iDuntthinkso, sketchfab.com/iduntthinkso) and the **Skeleton** (`figures/skeleton.glb`,
  1.75 m; "Skeleton" by Diego Luján García, sketchfab.com/diegoluga), all CC BY 4.0. For a fused skin a joint list may also
  count a bone the surface faces as further off (`facing`: a hand against the hip stays the hand's), hand stray patches to
  their neighbours' joint (`islands`) and leave materials out (`skip_materials`). The woman's file holds her in mid-stride:
  `pack-walker.py --stand` straightens the legs and forearms and sets the feet flat before the gait is laid on, and
  `--corners` reads each triangle's colour at its corners only. The skeleton's bones each follow one joint. Credits for these models are in **About OZONE
  and model credits** (Studio menu, and the help screen), listed in `credits.js`.
  **A looser gait** (`figure.js`, `swingMore` and `spread`): every rigged figure's walk and run are played with more swing —
  each upper arm's, forearm's, thigh's and shin's rotation away from its idle pose is enlarged (arms by 40 % walking and 30 %
  running, legs by 12–18 %) — and the arms are held 9° out from the body walking and 13° running, the thighs 2–3°, so the limbs
  no longer hang straight down the sides. Standing is not changed. The surveyor modelled in code swings its arms further and
  holds them further out in the same way.
- **Cruise control** (`R`): keeps walking forward at the travel speed; steer with the mouse or `A` and `D`; `S` stops.
- **Terrain-aware pace**: slows the walk on steep ground, uphill and down, by Tobler's hiking function.

**Fly** (`2`) and **Orbit** (`3`)
- Orbit has two styles (Move tab, **Orbit style**). **Grab**, the default, takes hold of the point of the scene under the
  cursor, picked afresh at every press (the canopy, where a canopy height model is drawn; otherwise the terrain):
  - **drag** moves: the terrain you took hold of stays under the cursor; middle-drag does the same;
  - **right-drag**, or a drag with `SHIFT`, `CTRL`, `⌘` or `SPACE` held, turns the view about the point pressed (a small ring marks it);
  - the **wheel** zooms towards the cursor — a notch closes about a quarter of the distance, with a short glide, and never
    passes through the surface; a trackpad scroll zooms smoothly;
  - a **double-click** flies to the point; the **arrow keys** (and `W A S D`) move over the terrain, faster with `SHIFT`;
    `N` faces north; `ALT`+`1`…`5` view from above, and from the south, north, west and east;
  - on a touch screen **one finger** moves the terrain, **two fingers** turn about the point between them, pinch towards it
    and twist, and a double-tap flies there; a tap is a click (place, identify, pins);
  - while a brush or a drawing tool has the left button, middle-drag moves and right-drag turns; on a touch screen one
    finger paints and two navigate.
  **Classic** is the earlier orbit: drag to turn about a target above the terrain, **Shift-drag** or middle-drag to pan, the
  **wheel** to zoom; one finger turns, two fingers pinch, pan and twist. The arithmetic of Grab is `nav.js`, tested in
  `test/nav.test.js`; its feel follows the Potree EarthControls as tuned by 3Dtrees.earth.
- Fly: `W A S D` move, `SPACE` ascend, `CTRL`/`C` descend; a two-finger pinch moves forward and back.
- The on-screen **navigator** appears in both: drag the compass ring to turn (N stays pointing north), drag the centre pad to move, and hold the round buttons to rise and descend, move in and out, and tilt. **N** faces north; **⌂** gives an overview of the whole area.

**Drive** (`4`)
- Six vehicles (`drive.js`; *Vehicle* in the Move tab): the **Raptor 4×4** (the default), a **trail 4×4**, an **ATV** with its
  rider, a **monster truck**, a **classic pickup** and an **AT-ST walker**, each with its own wheelbase, track, wheels, suspension travel, power and
  grip. The trail 4×4 and the monster truck are modelled from smooth-shaded parts (bodies with rounded, bevelled edges;
  tubes; lathed tyres with tread lugs; spoked rims) and drawn with clear-coated paint, glass and chrome that reflect the sky and
  catch the sun.
- The **Raptor 4×4** is read from a model file (`vehicles/raptor_4x4.glb`, about 335,000 triangles; under the *Battery saver*
  performance preset the reduced-detail `vehicles/raptor_4x4_mobile.glb`, about 106,000). Its 3.57 m wheelbase, 1.98 m track
  and 0.51 m wheels are its own. The file is fetched while the page is idle and read when Drive is first entered. Its parts
  are named by material, so it is sorted by material: the paint takes the truck colour, the lamps are lit, and the clear lens
  covers are left out so the lamps show. Each wheel spins, steers and rides the terrain, and the knuckles and brake calipers
  (`Steer_` nodes) steer and ride with it without turning. From the cab you look out from the driver's seat across its own
  dashboard and steering wheel. The modelled **field pickup** it replaced is no longer in the list. It stands in only while the
  Raptor's file is read, or if it cannot be read.
- The **ATV** is read from a model file the same way (`vehicles/atv_4x4.glb`, about 300,000 triangles; `vehicles/atv_4x4_mobile.glb`,
  about 87,000, under *Battery saver*), the first time it is chosen: 1.46 m wheelbase, 1.01 m track, 0.34 m wheels. Its olive
  paint takes the truck colour. Its handlebars (`Handlebar` nodes) turn with the front wheels about their pivot. It is ridden
  by the **Trail rider** (the walking figure) in its `ATV_Ride` clip, posed in the ATV's own coordinates. Each arm is bent by
  two-bone IK (`figure.js`, `reach`), so the hands stay on the grips as the bars turn. The rider is shown only while the ATV is
  being ridden: not when it is parked (you are walking beside it) and not in the cab view. Until the Trail rider's file has
  been read, a rider modelled in code (`atvRider`) stands in: hi-vis vest and helmet, hands on the bars.
  **Any figure rides it**: whoever is the walking figure (Move tab ▸ Figure) is the rider. Only the Trail rider has a riding
  clip; any other figure is seated from its own idle pose (`figure.js`, `seatPose`): its pelvis on the saddle, each thigh
  turned forward and out, each foot reached down to its footboard and each hand to its grip by two-bone IK (the hands
  turning with the bars), its back leaned forward — further for a figure whose arms are short for the grips. The globe's
  ATV seats the globe's figure the same way.
- The classic pickup is not modelled in code: it is read from a model file (`vehicles/classic_pickup.glb`, "Pickup Truck" by
  Quaternius) the first time it is chosen. Its triangles are sorted by their palette colour into the same lit, flat-coloured
  finishes as the others (its blue takes the truck colour), and each wheel is cut out and centred on its axle so it spins,
  steers and rides the terrain. Another low-poly model with separate wheel nodes is added the same way: an entry in `VEHICLES`
  with its file, scale, the palette colour that is paint, and its measured wheelbase and track. A model whose parts are named by
  material, like the Raptor, takes `mats` (each material's finish) in place of the palette colours.
- The **AT-ST walker** (`vehicles/at_st.glb`, drawn 8.6 m tall) walks rather than rolls. Its file came rigged and animated, and
  `tools/pack-skinned.py` packs such a model keeping its own clips (it folds the wrappers above the skeleton into one root turned
  to face forward, sorts its colours into flat shades and merges near vertices). It plays its own stationary pose and walking
  action, blended by speed, with the walk paced by the distance covered (about 33 m a clip) so its feet keep to the terrain. It is
  driven like the others — physically it is a slow, sure-footed vehicle with a high cab (7.3 m eye height) — and the cab view
  looks out from its head. Model: "Star Wars AT-ST [Rigged]" by smithson17, CC BY 4.0 (Sketchfab), modified. It is in the globe's Drive too.
- **Wacky physics** (`G`, or the Move tab): low gravity, a much bigger engine, bouncy everything. It flies off crests and off its
  own jump (`SPACE`), turns in the air (`W S` pitch, `A D` roll), bounces when it lands hard, ricochets off trees and can land on
  its roof — `R` puts it back on its wheels. The read-out shows the longest time in the air.
- The vehicles `W` throttle, `S` brake and then reverse, `A D` steer, `SPACE` handbrake, `SHIFT` more
  power, `V` cab or chase view; the mouse looks around. A **vehicle bar** switches vehicle on the fly: a
  button for each, or `N` for the next (`SHIFT`+`N` for the one before) while the mouse is looking around. A read-out shows speed on a **speedometer dial** (needle, lit arc, the figure and the gear in its centre; the scale runs a little past the set top speed), the slope under the wheels and the surface. The bar and the read-out sit at the **top** of the 3D view, clear of the dashboard and wheel that fill the foot of it in the cab view. In the cab the pickup, the monster truck and the 4×4 have a hooded pair of dials behind a wheel raised into view, a centre stack and a lining overhead; the 4×4's windscreen is framed by pillars and a header (its windscreen frame and hardtop, solid blocks from outside, blocked the driver's view and are left out from the seat). In every layout the dial stands alone at the top right of the view, translucent, and the slope and the surface join the small read-out box at the top left (elevation, bearing, frames a second), as on a phone.
- It reads the terrain: it climbs slowly and runs away downhill (it cannot climb much past 27°), is fastest on paved and gravel
  roads (GIS roads, the demonstration trail), slow on wet ground and peat, and very slow in water. The body rides its four
  wheel contacts on a sprung, damped pose, so it pitches and rolls over the LiDAR's own relief; each wheel follows the terrain
  within its suspension travel.
- Tree stems and snags over 3.5 m, large boulders and building footprints are solid (the truck is pushed off them); saplings,
  shrubs and ferns are driven over. *Trees, boulders and buildings are solid* (Move tab) switches that off. Top speed (15–110
  km/h) and the truck's colour are there too.
- Leaving Drive parks the truck and stands you beside it; it stays where it is, and Drive from within 18 m gets back in.
  Clicking the plan view moves the truck there. The physics is a simple arcade model, not a vehicle simulation.

**Plan view** (bottom right): click it to jump there.

**Flight paths** (Move tab): turn on *Add points by clicking the plan view* and click to lay out a path, or add the camera's current position. Each point has its own **height above ground**, editable in the list. The camera flies a smooth curve through the points, holding each height above the terrain it passes over. Choose where the camera looks (along the path, at the path's centre, or ahead and down), the speed, and whether it loops. *Circle round view* makes a ready orbit path. *Record video* saves the flight as a WebM file. Any movement key stops a flight. Paths last for the session and are cleared when new terrain is loaded.

Other: *Capture view* downloads a screenshot.

## Sound (`audio.js`)

*Move ▸ Sound* (on by default; it starts on your first click or key press, as browsers require). What is heard is **recordings**, all of them
released into the public domain (CC0), in `assets/sound`: about 6 MB, of which only what a place calls for is downloaded.

- **Nature**: wind, stronger with the sky's wind (Atmosphere), with height above the terrain and with your speed; leaves in the wind where there
  are trees; birdsong by day, most at dawn, less at midday, quieter in autumn, wind and overcast; crickets on summer and autumn nights; frogs
  on spring evenings near water; an owl now and then at night; running water, lapping and surf where they are near; rain where it rains; thunder a few seconds after
  a lightning flash and under a stormy sky. Sounds of the terrain fade as you fly up, leaving the wind.
- **Town** (Island Travel's cities and Pigeon City): beds of far hum, street traffic, voices, freeway and sparrows, from `cityscape()`; and one by one the nearest five
  vehicles (three on a phone), the flocks and the beasts, placed by `around()` and faded by `falloff()`. `ears()` in `islandflight.js` says what there is.
- **Footsteps**: one on each stride, by what is underfoot: pavement, gravel, rock, grass, forest litter, sand, mud, snow, water. Firmer when running.
- **Vehicle**: recordings of an engine at two to four speeds (`engine/truck-1` …), of which `stems()` picks the two nearest and brings them to the revs; `engine()` has the
  gears. The Raptor, pickups and monster truck share the V8, the WRX has the four and the ATV the single; the AT-ST walks. Tyres by speed and surface, a squeal when sliding,
  wind, and a knock for what is hit (`struck()`). Muffled in the cab view.

*Volume* and a switch for nature and town, footsteps and vehicle are kept in this browser (`ozone.audio`). `OZONE_AUDIO_OFF` in `audio.js` makes a build without sound.

**The recordings** come from Freesound by way of the FSD50K dataset; `assets/sound/sources.json` names each and who made it. `tools/pack-sounds.py` is the recipe: which goes into what,
where it is cut, and what is done to it (`tools/soundkit.py`: evening out a bed so that nothing in it is heard to come round, flattening the pitch of an engine, taking the
hiss from under a bird). To change a sound, change its line there and run `python3 tools/pack-sounds.py <folder of recordings> <name>`. `assets/sound/bank.mjs` plays them.

The model — what is heard for an hour, a season, a surface, a speed, a crowd — is pure and tested (`test/audio.test.js`).
