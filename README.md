# OZONE Terrain & Vegetation Engine

NRCan HRDEM terrain of Atlantic Canada in 3D — modelled hydrology and wet areas, watercourses cut into the ground as real
channels, and procedural vegetation communities — as a standalone WebGL2 site with no framework or 3D engine. It opens on
**Home** — Studio, Island, Planet, and the Asset Library and labs (below) — and Studio's picker starts a project on **real terrain**, by placing an area of interest on the
map, as a generated island in the **Island Creator**, made from scratch with its own coast, water, biomes and settlements, or on a **small planet**: a whole
generated globe to orbit, fly over and walk on, any spot of which can be landed and opened as a project (below). A synthetic
demonstration landscape (inspired by the Wentworth Valley / Cobequid Hills, Nova Scotia; **not** surveyed) is one click
away and works offline. A bare-earth DTM can also be imported as a GeoTIFF or an ESRI ASCII grid.

## Quick start

Open `index.html` in a current desktop browser, or (preferably) start a local HTTP server:

```bash
python3 -m http.server 8000
```

Navigate to `http://localhost:8000/`. The OZONE splash shows while the engine starts (the foliage atlas is painted and the
trees and ferns are grown in background workers), then the start screen opens. `index.html?demo` (or `#demo`) skips the start
screen and opens the demonstration landscape directly. The demonstration landscape works offline; the map, HRDEM and the
fonts need a connection.

## OZONE Landscape: three environments and a shelf of resources (`shell.js`, 1.79)

OZONE Landscape is one application with three purpose-built environments over a common engine. **Studio is where
landscapes are authored. Island is where regional landscapes are explored. Planet is where entire worlds are discovered.
The Asset Library is where reusable resources are managed. Labs are where those resources are created and refined.**
`docs/ARCHITECTURE.md` holds the audit this arrangement came from, the capability comparison of the three renderers, what
is shared and what is not yet, and the work still to do.

**Home.** Every session opens on **OZONE Landscape Home**: three cards — **Studio** (New Project · Open Project),
**Island** (New Island · Resume) and **Planet** (New Planet · Resume) — a **Resources & Labs** shelf (Asset Library,
Vegetation Lab), Settings and Help, and a **Recent** list of Studio projects and of the islands and planets explored,
together or one environment at a time. Home is one click away from anywhere: the **Home** button in Studio's top bar, in
the picker, in Island Travel and on the planet. The page says which environment is in front in `body[data-env]` (`home`,
`studio`, `island`, `planet`, `lab`) and fires `ozone-environment` when it changes.

- **New Project** opens the picker described below on its three sources of ground; **New Island** and **New Planet** open
  it on their own pane alone. On an island the primary action is **Explore island** (Island Travel); *Open Studio square*
  is second. **Resume** goes straight into Island Travel, or onto the planet, without a pane.
- Going Home hides the planet and lets go of its tiles, plants, grass and stones on the graphics card; they are made again
  when it is opened.

**Studio's design environments.** One project, one landscape, several kinds of work. The chip beside Home in Studio's top
bar chooses a **design environment** — Explore, Terrain, Hydrology, Vegetation, Geology, Atmosphere, Infrastructure,
Objects, Analysis, Presentation, or **All tools** (the whole ribbon, as before, and what an existing user starts in). An
environment arranges Studio — which ribbon tabs are offered, which is in front, which design mode the plan view drafts in —
and touches nothing else, so the camera, the project, its layers, the selection, the simulation and the undo history are
as they were. Home and Project are offered in every environment. Picking a tab or a design mode by hand moves the selector
with it. A chooser with a line about each opens when a project is opened from Home (it can be told not to).
**`` ` `` (the key under Esc) enters and leaves Explore** from any environment: the ribbon, docks and bars are put away,
the navigator, telemetry and mini map stay, and the same key brings back the environment that was left.

**Controls are one set** (`controls.js`), read by all three renderers: **1 Walk · 2 Fly · 3 Orbit · 4 Drive** (an island
has no orbit), `W A S D` to move, `Shift` to run or go fast, `E` / `Q` to climb and descend in flight, 4 m/s on foot and
10 at a run, the same eye height on an island and a planet, the same drag to look, the same three flight speeds, and one
function for the line of key tips each HUD shows. What still differs between the three, and why, is listed in
`docs/ARCHITECTURE.md`.

**Asset Library** (`assetlib.js`). One catalogue of everything the environments draw — scanned models, tree, shrub and
fern species, plant communities, stones and formations, structures, vehicles, figures and skies — read from the
registries they already live in, with no project open. Search covers names, Latin names, tags and sources; the shelves
are the categories; a kind filter separates imported models, procedural species, parametric shapes, presets, ecological
assemblages and your own definitions; thumbnails or a list; favourites; and for each asset its dimensions, triangles,
an estimate of its size on the graphics card, source, licence and file. Grown plants are drawn from the engine, turn in a
3D preview, and show their **Near / Mid / Far** levels. It also opens from Studio (the environment chip's menu) and is
what the picker's **Library** tab now shows.

**Vegetation Lab.** The Plant Studio with nothing behind it: opened from Home, it fills the window and makes a plant —
tree, **shrub** (new: the ten shrub species) or fern — without a project. **Save to Asset Library** keeps it as a named
definition (species, stage, form, seed and every changed parameter) in this browser, listed first on its shelf, where
**Edit in Lab**, Duplicate, Rename, Export, Import and Delete act on it. Making a plant is the Lab's business; where it
grows is Studio's (Vegetation), where the same window is still the Plant Studio and adds to the terrain.

**Where a project came from.** A project cut from an island or a planet keeps `sourceWorld` on its record: the world's
settings, the place on it, the size and the frame. Nothing is synchronised; it is the way back for what comes later
(returning to the place, cutting it again, widening it, comparing). Island Travel has **Open in Studio**, which centres
the square where you stand and opens it.

### 1.80: one HUD, extraction, previews, and a benchmark

- **Exploration HUD** (`hud.js`): the same bar in Island Travel, on the planet and in Studio's Explore — way of
  travelling, compass, elevation, speed, position, time, **bookmarks**, Home and Open in Studio. Islands and planets
  are resumed where you left them. A **gamepad** works in all three (sticks move and look, triggers throttle or climb,
  bumpers change mode). `L` locks the pointer to look on an island and a planet. In Studio's flight `Space` now stops,
  and the arrow keys turn.
- **Extract a Studio project** (`extract.js`): Open in Studio and LAND HERE open a dialog with a map of the square, its
  extent, what to bring, a name and estimates. The project remembers where it came from, and Studio's environment menu
  goes back there.
- **Asset Library**: models, stones, structures, vehicles and figures have engine-drawn thumbnails and a 3D preview;
  imported `.glb` files are kept between sessions; ground materials have a shelf; tags and collections.
- **Quality and streaming** (`quality.js`, `stream.js`): one adaptive-resolution policy for all three renderers, tiles
  and plants requested ahead of travel, and Island Travel drawn in HDR through `post.js`.
- **Benchmark** (`bench.js`): add `?bench` to the address for live figures, **Run 10 s**, **Suite** and **Copy report**.

### 3.12.0: Wind Farm Simulator, a new project

- **New project.** The simulator opens on a card in three steps (also under Project). *Study area*: for a real place,
  a map with the HRDEM hillshade over a topographic or imagery base; the area is the map's extent, a rectangle dragged
  on it, an outline clicked corner by corner, or a spatial file (GeoJSON, KML, GPX, zipped shapefile). The model works
  on the square that holds the area, and ground of the square outside an outline is kept clear of turbines.
  *Terrain*: the LiDAR ground and canopy are read with the mapped constraints and drawn in three dimensions, the card
  moving aside with what was read. *How to proceed*: design it for a capacity, start from the land (parcels and
  constraints), bring turbine positions from a file, or go step by step.
- **Vertical exaggeration** (1 to 5 times) for the three-dimensional view, on the card and in the bar. It changes how
  the ground is drawn, not the design; a click still lands where it points.
- A practice terrain and opening a saved project are on the same card.

### 3.11.0: Wind Farm Simulator, mapped buildings, public roads and the entrance

- **Buildings and public roads.** Mapped buildings (NSTDB) are read with the water and each is taken as a dwelling: a
  600 m setback to begin with, and a place where noise and flicker are worked out (one for every 250 m square that
  holds any, when there are many). The map does not say which buildings are homes. Public roads (NSRN) are read as the
  road setback, and the site entrance is put on one: where a road can reach the most turbines without crossing water,
  wetland or the ground round a building. An entrance placed by hand is kept.

### 3.10.0: Wind Farm Simulator, mapped water and property parcels

- **A real site in Nova Scotia starts from its mapped water.** Watercourses, wetlands and waterbodies are read from the
  provincial Hydrographic Network when the site is read, and become the first constraints: no turbine within the buffer
  of any, no road through a wetland or a lake, a culvert where a road crosses a stream. Waterbodies are a constraint
  of their own. They can be read again, switched off, or have their buffers changed in step 4.
- **Property parcels (NSPRD).** Step 4 reads the parcel fabric for the site and draws it on the map. The Land tab lists
  the parcel numbers (PIDs) that a turbine, the circle of its blade tips, a pad or a road with its earthworks stands
  on, and what stands on each; the list downloads as a CSV, and the parcels go out with the GIS layers.

### 3.9.1

- The Wind Farm Simulator reads NRCan's HRDEM (ground and canopy) from its cloud-optimised GeoTIFFs through the STAC
  catalogue. The WCS it read before is to be withdrawn on 1 April 2027 and already refuses requests on some days; it is
  still tried if the new way fails.

### 3.9.0: Wind Farm Simulator, machines in the photograph

- **Photomontage as a picture.** On a viewpoint's photograph the machines are now solids: a tapered tower lit on the side
  the sun was, a nacelle, a hub and blades of a true plan form, paled with distance. Whatever stands against the sky in
  the photograph (trees, roofs) hides the machines behind it. **Save the photomontage (JPEG)** writes the photograph at
  its own size with nothing on it but the machines.
- **The photograph says what it knows.** Its lens, the direction the camera faced, where it was taken and when are read
  from it (EXIF): the field of view, the bearing and the sun's place are set, and on a site of real elevations the
  viewpoint is moved to where the photograph was taken. A photograph that has lost this record takes them by hand.
- Every viewpoint figure carries a plan of the layout with the viewpoint and its field of view.

### 3.8.0: Wind Farm Simulator, hand-off and photomontage

- **Photomontage.** Give a viewpoint a photograph taken from it: the frame takes the photograph's shape, the machines are
  drawn on it where they would be seen and at their size (only the parts in view), and the model's skyline is laid over
  the photograph's so that the camera can be turned, tilted and its lens set until the two agree. On the figure sheet too.
- **For CAD and road design.** Project → **Export for road design (LandXML)**: every road an alignment with its profile
  (finished grade and ground), pads and daylight lines as features. **Export for CAD (DXF)**: 3D polylines on named
  layers, with contours. Both in metres on the UTM grid of the site's zone.
- **Mass haul.** Under a road's profile: the running balance of cut over fill, where it balances, and what is left over.
- A road's profile zooms to 400 m round the chosen station, so that a control point can be dragged finely.
- From a viewpoint, the viewer's clearing has no trees standing in it; placing a viewpoint returns the pointer to Look.
- A viewpoint's frame may be upright (a photograph taken in portrait).

### 3.7.0: Wind Farm Simulator, design detail

- **Elevations by hand.** Type the finished elevation of any crane pad, or hold a road's grade line at control points:
  drag them on the profile, type them, or hold a whole length between two stations. The works are graded again on the
  same alignment at once; a road that ends at a pad, and every road that joins it, follows.
- **Daylight lines.** The top of every cut and the toe of every fill, found by running the side slope out to the ground,
  on the plan, in the 3D view and in the quantities; a cross-section at any station of any road.
- **Drawings.** A general arrangement, a plan view series at a chosen scale, plan and profile sheets for every road and a
  quantities sheet, as A3 sheets that print to PDF (Project menu).
- **Export for OZONE GIS.** The design as a zip of GeoJSON layers, one geometry type to a layer, with a manifest.
- **Viewpoints** (step 8). What one person sees from one place: a camera with an eye height, bearing, lens and frame; for
  each machine, how much of the tower and rotor is seen and whether terrain or forest hides the rest; a wireline; and the
  3D view looked through the same camera, with the forest canopy as a solid and the Earth's curvature allowed for. Each
  viewpoint has a figure sheet.
- Fixed: sight lines allowed for the Earth's curvature with the wrong sign, so a far turbine was a little more visible
  than it should have been (by a little under a metre of ground at 5 km).

### 3.6.3

- What is told of an old stone when it is found in Pigeon City stands clear of the button under it, and of **Talk**, a dare and the radar's words, on tablets and phones.

### 3.6.2

- Pigeon City fills the screen when it is opened from the home screen of an iPhone held upright: iOS left a dark band along the bottom, as tall as the status bar.

### 3.6.1

- Pigeon City's compass is along the top on a phone held upright too, in a row of its own under the scores, and no longer over the one who walks.

### 3.6.0: the way to the old stones, and a compass

- **Navigate.** Beside an old stone that has been found in Pigeon City, and for half a minute after finding one, a button (or **E**) leads to the next, where its
  shadow points; the casebook has it too, under **Old stones**. It holds until that stone is found, and is kept with the game. A **?** on the large map can be tapped for the same.
- **On the maps** one's marker, this or any other, has its bearing as a dashed line; how far it is and its bearing stand under the small map and on the line of the large one.
- **A compass** (`games/pigeoncity/compass.js`) along the top, off until it is asked for: **K**, or **Compass** in the menu. It turns with the view and shows the bearing ahead, with
  the marker (orange), the task and the lore radar's nearest stone (violet) where they lie. A small triangle shows which way one is really going, when that is not where one looks.

### 3.5.1

- Pigeon City has an icon of its own, in the browser's tab and on the home screen: a pigeon in a traffic cone (`games/pigeoncity/icon.svg`).

### 3.5.0: Pigeon City opened up

- **Doors that open.** Some thirty ordinary buildings (cafés, bookshops, hotels, flats, offices, galleries, warehouses, workshops) can be walked into, and
  so can eight landmarks: a cathedral, a city hall, a colosseum, a look-out tower, an observatory, a foundry, a container yard and a house with no
  windows. A door that opens has a green awning and two lit lamps, a mark when one is near, and a place on both maps (`places.js`, `indoors.js`,
  `interiors.js`, `games/pigeoncity/explore.js`; `test/pigeonplaces.test.js`). The street waits while one is inside; a game saved there is taken up on the doorstep.
- **The underworld** (`underworld.js`). Under the same city: sewers along its streets, five subway stations with trains between them, old galleries, a
  crypt, caves in karst, an underground river, a lake and a bunker; in by manholes, stations, a cave, a bunker's door and some of the landmarks.
- **Characters and vehicles.** A workshop off the lobby makes a figure over (height and build; the colours of clothes, hair and skin; hats, glasses, what is carried)
  and alters a vehicle (paint and patterns, wheels, glass, height, what is bolted on, how it is set up), on a smaller cast of five and one's own (`workshop.js`, `wardrobe.js`, `garage.js`). A saved game can be gone on with as somebody else, in something else.
- **Every new city is an island**; the choice of land is gone from the first screen. Older saves keep their land.
- **Traffic** goes round corners by degrees and slows for them. **Parked cars** have bays let into the kerb, one each, and their lamps are out.
- **Streets** (`streetmarks.js`): drains and catch basins with water running to them along the gutters, puddles, potholes, patches, iron covers, and people digging.
- **Buildings**: rooms behind the windows, goods in the shops, blinds, curtains, and lamps at night; walls that stain, splash and are mended. Asphalt,
  pavements, paving and ground cover have more to them close by, here and everywhere else the engine draws them.
- **Sound** starts on an iPad: at the first touch, also with the silent switch on, and again after another app has had it (`audio.js`).

### 3.4.1

- Two quick taps no longer zoom the page on an iPad, in Pigeon City, Deadfall and the list of games (`games/touch.js`); a button tapped twice still counts twice.

### 3.4.0: the lore radar, jumping, and people who really do hit back

- **Space**, or the Jump button over Sprint, jumps: 1.27 m up, walking or running, which clears a guardrail (0.76 m), the freeway's median and
  low boulders, but no wall. Off a viaduct it is a long way down. On foot on any island too (`islandtravel.js` step, `controls.js` JUMP).
- **Fights** start again. Whoever one had come near had been given a name to be talked to by, and `brawl.js` took everyone with a name for one of the
  story's own and left them alone; now only the story's own are, and a fighter goes by their name. In every kind of game, not only the story.
- **Updates arrive** (`sw.js`): a device took a new version only once all 100 MB of it had come, and one lost file threw it away. Now it needs the
  code (9 MB); pictures and models come as they are asked for, and the rest while a page is open.

- **O**, or the stone on the rim of the small map, turns it on in Pigeon City. It leads to the old stones that have not been found yet, and is remembered from one game to the next.
- **To the eye**: violet arrows on the rim of the map to the nearest three; under the map how far the nearest is, which way to turn and, from 450 m, what sort of thing it is;
  and from there a mark over the place itself.
- **To the ear**: a ping that comes sooner and higher the nearer one is, from the side on which it lies.
- It keeps quiet in a race, in talk and with the map open, and goes on to the next once a stone is found. The casebook (J) has it too, under **Old stones**.
- `radar()`, `reading()` and `beat()` in `games/pigeoncity/wilds.js`.

### 3.3.0: what the city sounds like

- **Every sound is new**: 39 MB of synthesised noises and computer voices are replaced by 6 MB cut from 144 real recordings, all in the public domain (CC0).
- **The streets are heard from where they are**: the nearest cars, buses and trams go by from left to right, rise and fall in pitch and grow dull with distance. Buses
  let off their brakes, trams ring, and somebody honks if you stand in the road. Behind them lie the hum of the town, its traffic, its people and the freeway,
  each as loud as the place and the hour make it. There is an echo between the houses, and more of it under the freeway.
- **Pigeons** coo where they sit and clatter up when they are startled. Gulls, crows, dogs, cats, goats and geese call from where they are; now and then a church bell or a
  siren far off; crickets in the parks at night, thunder under a stormy sky, chanting near the shrines.
- **Each vehicle has its own engine**, recorded at several speeds: a V8 for the Raptor, a rally four for the WRX, a single for the ATV. They rev with the throttle and change
  gear; the tyres sound of asphalt, gravel, earth or water, and squeal when they slide.
- **What is hit sounds of what it is**: metal, glass, wood, plastic, a car, a person, who says so. Footsteps on eight kinds of ground.
- **In its place**: engine and speech push the background down, the menu shuts the door on the town, and a limiter keeps a crash from distorting.
- Put right: running water was heard everywhere in every city, however far the stream was.
- `audio.js`, `assets/sound/`, `tools/pack-sounds.py`.

### 3.2.0: art and advertising in the cities, old stones in the country

- **Sculpture** in parks, squares and before large buildings: fourteen abstract families, from knots and stabiles to pierced stones, no two alike.
- **Pictures** on boards in the parks and as murals on blank walls: abstract ones in twelve manners, painted anew for each city, and among them
  mosaics, prints and murals by Codex, eight of the 24 to a city.
- **Advertisements** for goods nobody makes, on tall boards by the main roads and the freeway, on lit panels and pillars on the pavement; shop signs
  over the doors, half of them drawn by Codex; and giant doughnuts, bottles and bowling pins on roofs and poles. What stands on the pavement can be knocked over.
- **Old stones** in Pigeon City: 35 things out in the country round every city, in the story, in random cities and in free play. Fourteen great works, among them
  a ring of seven, a doorway one has been through before, a head that watches and a hill with a beak; and the seven signs cut in the turf, on boulders and in
  rings of staves. The figures in the turf can also be read from the air.
- **Lore**, a third score, for finding them: 150 to 400 each, 1,000 for a full set and 3,000 for them all. Each find says which way the next one lies. They are on
  the map once found, and in the casebook (J) under **Old stones**, each great stone with an engraving of it. Games saved before this carry on, with all of them still to find.
- Making them: `cityart.js` and `games/pigeoncity/wilds.js`. The pictures that are files are in `textures/cityart/`; how to add to them: `docs/CITY_ART_ASSETS.md`.

### 3.1.1: a power by chance

- **One button, any power** (C) in Pigeon City: it no longer asks which. A press gives one of the six, each as likely as the next and never the
  same twice running. They all take 70% of the charge now. The list of powers (T) has gone.
- **Mayhem counts quietly**: points for collisions and the like go straight to the total at the top, and no longer come up over the view.

### 3.1.0: fights, a freeway, streets cut into the hills and more trees in Pigeon City

- **People hit back**: a punch still sends some of them flying, but others punch back, taunt you, or dare you to a fight. **Accept** and the camera
  drops to a fight view with health and wind bars: punch, kick, block and dodge until one of you is down, or walk away.
- **Vehicles are solid**: you can no longer walk through them, and one that hits you throws you as it would anybody else. You get up again.
- **A freeway** (the Orbital) rings the middle of every city: four lanes and shoulders each way, a concrete median, viaducts over the streets and the
  water, ramps on and off with signs that name the street, lamps, and traffic that keeps its lanes and takes the exits. It is on the map.
- **Guardrails** hold you up to what a real one is crash-tested for: 156 kJ square to the rail. That is 39 km/h head-on in the Raptor (about 93 km/h at
  25°), 51 (121) in the WRX and 103 on the ATV. Past that the rail tears open and you go over the edge. The median does not give.
- **Streets are cut into the hill**: level across, with a grade line of their own, a cutting on the high side and a bank on the low.
  Where roads bent in kinks they now run in curves.
- **More trees**: 38 more kinds along the streets and in the parks by climate, from ginkgo and cherry to palms, jacaranda, royal poinciana and rain tree.
- Driving on it, making it: `freeway.js`, `freewaykit.js`, `roadgrade.js`, `roadfair.js`; see `docs/DRIVING-ROADS.md`, sections 7 to 9.

### 3.0.0: free play, powers, fists, pets and islands in Pigeon City

- **Free play**: a random city with no story and no jobs. You are put down in it somewhere, the powers fill about four times as fast, and
  **Another city** in the menu makes the next. It is saved beside the other games. The story, **Random city** and free play all have what follows.
- **An island or a coast** for generated cities, chosen in the lobby. An island has sea on every side, a coast road and country round the town
  (`city.js`, setting `island`; also in the City Creator). The story's own city is as it was.
- **Punch** (F): a jab, a cross and a big one; at a run, a flying kick. It works on people, things, cars (a little), wardens and the Order.
- **Powers** (C the chosen one, T all of them), from a charge that fills by itself and by mayhem: **Portal**, **The Great Loaf**, **Twister**,
  **Stampede**, **Moon gravity**, **Big Pigeon** (`games/pigeoncity/mayhem.js`, `burst` in `cityphysics.js`).
- **Thirteen kinds of animal**, all modelled anew with legs that walk (`beastmodels.js`): the goat, capybara, platypus and axolotl, and now the
  dog, cat, raccoon, goose, skunk, moose, llama, penguin and tortoise. They stand about in every generated city.
- **Pets** (P): ask an animal along. Three follow at a time and nine more can wait at home; each kind is good for something, they ride on the
  roof, and they are saved (`games/pigeoncity/pets.js`).
- **The figures**: the people's rig takes a fighting stance, blows and a kick with the feet planted (`citizens.js` `uHold`); thrown people flail
  and then lie limp; wardens and the Order reach for you, fall and get up again.

### 2.21.0: driving and roads in Pigeon City, and updates in every game

- **Update available** in every game and on the list of games (`games/update.js`): a button in the lobby or level chooser and in the pause
  menu, with a mark on the menu's button while one plays. Nothing is loaded in the middle of a game unless it is asked for; saved games are kept.
- **Driving**: the same at every frame rate, a brake that only brakes, grip by the wheel, three ways to steer by touch (Menu ▸ Steering).
- **Roads**: maps, tours, traffic and routes share one network (`roadnet.js`), so ways follow streets. New games have round kerbs, stop and
  give-way signs and lines the traffic keeps to, boards on bends and rails above drops (`roaddetail.js`); games begun before keep their streets.
- How it works, what was measured and what is left: `docs/DRIVING-ROADS.md`.

### 2.20.0: Pigeon City, a new look for what is on the screen

- **Dark plates with a white edge**, along the top and in the corners, in all three ways of going, so that nothing moves when one gets into the car.
- **What one is asked to do** is one plate: a large arrow for the way, the name, how far and the bearing. The words show for seven seconds
  when they are new, and whenever the plate is tapped. Walk, Drive and Fly are under it. It and the race's panel share one column (`.pc-left`), so none covers another.
- **The scores** are in the middle of the top edge with what a run of hits multiplies by, and under them what the last hit brought.
  **The wardens** have a siren and four lamps beside the casebook; where there is no room in that row the notice goes down beside or under the map.
- **Driving**: a dial of seven parts by a round brake, full at the most this vehicle does on a good road (`PigeonCity.lit`). The small map is
  larger, with a white edge, and the way to go on it is an unbroken line.

### 2.19.1: Pigeon City, a clear middle on a small screen

- **On a phone the middle of the screen is for the street.** The two scores are a slim strip beside the ways of going, with a picture
  each in place of the words; a run of hits shows there as its multiplier and a line that runs out. The wardens' notice stands at the
  upper right, points as they come run down the right edge by the small map, and the speed is by the stick. Messages are smaller and at the top.
- **Walk, Drive and Fly are pictures** at every size, in a narrower bar. Their names are still there for a screen reader and on hover.
- On a large screen points no longer come up behind the wardens' notice.

### 2.19.0: Pigeon City, where to stand, where to look, and a place to race

- **Where to stand.** A goal with an exact spot has a ring of light on the ground, the size of the area that counts: amber until one is
  in it, then green. The distance is to the ring, to a tenth of a metre when close, and no longer says "Here" too soon. Something
  walled all round (the Blind Observatory, the Drowned Chapel) is pointed to by its doorway first. Where finding the spot is the puzzle, there is no ring.
- **Where to look.** In the Observatory a strip shows one's own heading, the three landmarks on it, and how far to turn. The nearest
  landmark is the one that counts (the Crown and the Wing stand 4.5 degrees apart, and one used to hide the other), and a small
  wobble no longer starts the hold again.
- **Finer control.** The view turns slower close to a landmark, and on foot a gentle push on the stick is a small step.
- **A racing circuit, somewhere out of town**, in the story's city and in every random one: 1.2 km, both ways round, never an oval
  (`games/pigeoncity/track.js`). It is on no map until it has been found; a gravel lane leaves the last street for it. Drive onto it
  and **race mode** begins (`racing.js`): missions, their clocks, the wardens and those who follow all wait, and there is a lap clock,
  a map of the circuit and a racing pigeon to beat. There are three, each faster, paced to the vehicle one drives. Golden feathers give
  a tailwind; a lap across the grass does not count; **R** or the button goes back to the line. Drive off, or get out, and the city goes on.
  Best laps are kept with the saved game.
- For a game on the island engine: `play.steady` and `play.fine` (slower looking, finer steps), `s.boost`, and a road with `track: true`,
  which has no crossings, traffic or people.

### 2.18.1: Pigeon City, a sprint button

- **Sprint on a phone or tablet.** On foot in Pigeon City a round **Sprint** button stands at the lower right on a touch screen.
  Hold it while the other thumb steers: it does what **Shift** does on a keyboard. A game on the island engine asks for it with
  `play.sprint`.

### 2.18.0: Deadfall from one's own eyes

- **Deadfall is a first-person shooter.** Arms and four weapons modelled in code (`games/deadfall/viewmodel.js`), with sights that
  come to the eye, parts that move, recoil, sway, sprint, crouch, and blows that land when the arm comes round.
- **`hands.js`**, a pass for what is held before the eye (`render.hands`): its own lens and depth, the scene's sun, shadows and
  exposure. With it, `render.blast` (a shot's light on the world), `s.pace` (how fast one goes on foot) and `play.pad` (a game
  that reads a gamepad's buttons itself).

### 2.17: Wetland Scene: more places, seasons, boardwalks, and wetlands on real ground

- **Four more places:** a **string bog**, a **sedge meadow**, an **alder swamp** and a **salt marsh creek** behind a barrier
  beach. In the salt marsh the water control is the **Tide**: the plants keep to the usual high tide while the water moves.
  The plant library has no salt marsh plants, so look-alikes are drawn; the planting list names the species they stand for.
- **Season:** spring, summer, autumn or winter (bare branches, snow, ice). Studio's own season is put back afterwards.
- **Boardwalk:** tap its points. It stands clear of the ground and the water, plants are kept off it, and **Walk** goes along it.
- **On real ground** (Places → On the ground that is open): lays a marsh, bog, sedge meadow or swamp on the open Studio
  terrain, LiDAR sites included. **Shape the ground** grades it in and gives cut and fill; **Keep it as it is** floods and
  plants the ground that is there, and says when the water would run past the edge. It can be moved, resized or removed.
- **Design figures:** areas and water volume, a planting list by zone and species with your own spacings, and a section along
  a line you draw, each saved as CSV or SVG. **Growth** shows the planting at 1, 5 and 20 years.
- Zone depths, spacings and growth are typical values to check, and nothing here predicts hydrology.

### 2.16: Wetland Scene

- **Wetland Scene** (Home → Wetland Scene): start from a finished place, a **cattail marsh** or a **beaver pond**, and change
  it. **Water** raises or draws down the level, and the plants follow the shore; **Wildness** goes from neat bands to a broken
  mix; **Openness** opens the planting to clear water; **Shuffle** makes another wetland with the same settings.
- **By hand:** tap to place cattails, sedge, lilies, alder, dead trees, logs, boulders or a beaver lodge, or to clear a gap.
  What you place stays where it is when the controls move. One Undo covers both. **Scene Editor** opens the same scene with
  every asset and the ground brushes.
- **Lighter / Fuller** sets how many plants are drawn (up to about 3,600 or 8,000); Lighter is the default on touch.
- It is a picture and does not predict hydrology: the water stands where you put it. The depth range of each plant zone is a
  typical value to check (`ZONES` in `wetlandscene.js`).

### 2.15.0: Scanned ground, string bogs, and gullies on islands and cities too; trees on their own treetops

- **Scanned relief for the ground** (`textures/ground_*_n.jpg`, `naturekit.js` `SCANS`): eleven more ground photographs are lit by
  the relief measured with them, in the Studio, on islands and cities and on the globe alike. Until now it was guessed from each
  picture's light and dark, which had little to do with the real surface. Lichen keeps its own: its picture was made, not photographed.
- **Stones close by** in stony ground and gravel are looked at in depth in all three views (cobble as well in the Studio).
- **Open bogs and fens** (`bogs.js`): ridges and pools in the ground's own height, a maze on the level and strings across a slight
  fall, with dark pools, green and red sphagnum, and heath and lichen on the ridges (`mgPeat`). **Peatland** is a new slider for
  planets, **Bog ridges** for islands and cities. A new planet has a new biome, *Open peatland*, on wet, cool, level ground.
- **Gullies on islands and cities**, a slider beside *Erosion*. They stay clear of roads, buildings, streams, lakes and the coast.
- **Heath and sand near the eye** (`mgHeath`, `mgSand`): the globe's mosaic of dwarf shrubs, sedge and lichen, its frost boils and
  its wind ripples, now one piece of code for the Studio and the islands too.
- **Trees stand on the treetops** of a measured canopy (`canopy.js` `tops`), each at its own height; the canopy between is filled as
  before. This is for Studio squares with LiDAR canopy heights: a planet or an island has no measured trees to find.
- **What was saved stays as it was**: planets, islands and cities without the new settings have no peat ridges or gullies and
  keep their ids. Every place is lit by the scanned relief, and a LiDAR square's trees stand in new places.
  Not measured: the frame rate on a tablet.

### 2.14.0: Gullies that run down the slopes of a planet (`gullies.js`)

- **Gullies** is a new slider on the planet chooser (0–100, 60 on a new planet). The slopes are cut by gullies that run
  straight down them, the smaller branching from the larger, worked out once when a piece of ground is built. They are part of
  the ground's height, so the globe, a landed square, the plants and walking all have the same ones. The rivers, *Erosion*, the
  droplet rain and the slumping are as they were: the filter shapes hillsides and makes no connected rivers.
- **A planet saved with its squares keeps its ground exactly**: it has no gullies until it is given some, and only the shading of
  its slopes changes. The planet last picked in the chooser takes 60 when the chooser next opens, as it did for *Erosion*.
- **The shading follows them** (`mgGully`): the beds are darker and the ribs lighter where the gullies are, in place of the
  noise that was drawn on steep ground whichever way it faced. Studio ground whose heights are measured or already made keeps
  its heights and gets the shading only.
- `gullies.js` is under the Mozilla Public License 2.0, apart from the rest of the app: it is adapted from published work,
  named in its header and in the credits. Not measured: the frame rate on a tablet.

### 2.13.0: Deadfall on a ruined island; a quieter OZONE Games

- **Deadfall** (`games/deadfall/`) is a new game: an open, generated island two winters after it was cut off, with the dead in
  its streets, two rival groups of the living, a pack, missions, ranks and a score. It replaces the wave shooter that was played
  in the explorer. See *Deadfall* below.
- **A town let go**: `IslandFlight.open`'s `play` hooks take `ruin` (grass over the streets, moss, rust, streaked walls, no
  lamps), `render.led` (people a game moves, the dead among them), `render.emitters`, `aim`, `modes` and `can`.
- **OZONE Games** (`games/`): a new background (`games/relief.js`, ridgelines in mist) and the games as a plain list.

### 2.12.0: Wind Farm Simulator (`windsim/`)

A technical tool beside the engine, on a page of its own as the games are; Home lists it with the labs. Details, the
methods and their limits, and the phases against windPRO's modules: `windsim/README.md`.

- **A site and a capacity in, a wind farm out.** A generated site (the Terrain Lab's eroded ground, with its own streams,
  forest, wetlands, dwellings and public road) or real elevations from the sources the engine reads. Machines are placed
  for net energy with N.O. Jensen wakes, clear of hard constraints, away from soft ones, at a spacing set along and across
  the prevailing wind, within the noise limit at dwellings.
- **Roads and crane pads** to turbine transport criteria: grade, blade-trailer radius with curve widening, crest and sag
  curves, level hardstands; routed by least cost, with cut, fill, aggregate, clearing, crossings and a profile for every road.
- **Neighbours:** ISO 9613-2 noise, visibility over terrain and canopy, worst-case shadow flicker.
- **In 3D** with the engine's turbine scaled to the machine, the forest cleared where the works go, and each analysis draped
  on the ground. Projects save; the design exports as GeoJSON, CSV and a printable report.
- Constraint layers import from GeoJSON, KML, GPX and zipped shapefiles.

### 2.11.0: Pigeon City, built properly

- **Codex's models stand in the city:** the ten great places, the five ranks of the Order (who now stride, and carry their staffs), the white pigeon, the grey ones (which peck) and the goose. `tools/pack-pigeon.py` makes one small file of them, `games/pigeoncity/art/models.bin`, for `models.js` to read; if it does not load, the simpler shapes stand there as before.
- **Kerbs no longer stop a walker.** Whether one could step up a kerb depended on how fast the pictures came: at 60 a second or more, walking, it was refused. A rise is now judged over a pace, not over a frame. This was so in every city, not only this one.
- **A walker slides along** walls, benches and cars, and steps round a lamp post or a tree stem met head on.
- The water in the drowned chapel goes when its valves are solved, and shows what lies beneath.
- What moves (robes, birds, doors) is sent to the graphics card once and only placed anew each frame.

### 2.10.0: Pigeon City answers back

- **The city gets stranger** the more of the mystery is uncovered, in five stages: pigeons that come down to look at you; the light going, and lamps that cannot decide; flocks in the shape of a sign, and signs alight on the ground; doors standing by themselves, which lead somewhere else, night in the middle of the morning, and another city hanging in the sky the other way up. From the fourth stage on it stays there, over Sanctuary Island.
- **The Civic Wardens.** Too much mayhem and they come in their cars, one to four of them; on foot they get out and run after you. Get out of their sight for long enough, by speed, round corners or upward, and they give up. If they have you there is a form, a small fine and a walk. The cars are part of the traffic and can be struck like any other. *Wardens: off* in the menu calls them off.
- **The Order follows** those who are too curious: a hood at the end of the street, gone when you walk up to it. Push it further and they wait for you.
- **The photographs the story speaks of can be seen.** They are made in the game, with whoever is being played in them: held out in a conversation (tap to look closely), in the first messages, where they are found, and in the casebook.
- **Codex's art is in:** fourteen plates for the great places and the endings, and thirty painted objects for the casebook. Its models are in `games/pigeoncity/art/` and not used yet.
- **The ten who guide the story speak clearly,** whatever the dial says: what they know, why it matters, and where to go next. The people with odd jobs are as odd as ever.
- The casebook says how things stand with all three.
- The lamps never flicker faster than some two and a half times a second, and not at all where the device asks for less motion.

### 2.9.0: Pigeon City, the story

- **Two ways to play.** *The Story* is set in one city that is always the same: ten districts, streets with names, and an order of robed people who will not say what they are guarding. *Random City* is the old game, a new city every time, now with small jobs in it.
- **Missions.** People with a diamond over their heads have something for you to do: gold for the story, blue for the rest. The story has five acts, 21 missions, puzzles to work out on the spot and five endings; seven more missions stand beside it. The panel at the top left says what to do, how far it is and on what bearing. A press makes it small.
- **The map opens.** Press the small one, or M. Streets you have walked are lit and the rest is dim; every street, district and landmark has its name; it zooms and drags, and shows how much of each district you have seen. Press anywhere on it to set a way there.
- **Shrines, totems and temples**, 65 of them, from chalk marks on a wall to seven great sites. The larger ones are watched. Stand too close for too long and the watchers come after you; crumbs distract them.
- **Things to pick up**, shown in the Casebook (J) with the missions and what you have found out. Some matter.
- **Saved games.** The game saves itself on your device every twenty seconds and when you leave. There are three slots, and a file to keep or to take to another device.
- **You are closer to yourself.** On foot the view stands 2.7 m behind you; drag to look round yourself while you walk, scroll or pinch to come closer.
- **Updates arrive whole.** A phone could keep an older part of the engine beside a newer page, which could leave the player's figure out of the picture and show controls the game hides. Files of a new version now always come from the server.

### 2.8.0: Pigeon City

- **A new game, Pigeon City** (`games/pigeoncity/`): a city nobody has seen, laid out while you choose. There is one dial, from Normal to Unhinged, which sets how people talk and dress, how hard things fly and which sky you get. Nothing else is set.
- **You are one of its people.** Twelve of the city's own can be played: six ordinary ones, who are told more (intel × 1.25), and six odd ones, a bear among them, who do more damage (mayhem × 1.25). Three vehicles: Raptor, Subaru WRX STI, ATV. In the city you walk, drive or fly.
- **Mayhem points** for what you hit, more the harder you hit it, and half as much again for what it hits in turn. Hits within four seconds of each other make a chain, up to × 5. On foot you can run people over by hand.
- **Intel points** for each new person or creature you meet and each new thing they tell you. A first meeting with each kind of odd one or animal pays more. What you were told is kept in a notebook on the score card, with your rank.
- **Hero trees in every city.** The few trees nearest to you are drawn leaf by leaf, as the asset library shows them.

### 2.7.0: face to face, and pile-ups

- **Conversations are face to face.** When you talk to someone the view goes to an arm's length from them, so that they fill the picture from the hips up above the card, with a light on their face. Drag to look round them. It goes back to where you stand when the talk is over. The card is slimmer, and the buttons and maps not needed for a talk step aside.
- **They move like people in a game.** They sway from foot to foot, rock their shoulders and bob their heads, and never stand quite still. Their hands talk: a wave hello, open palms, a shrug, a pointed finger, counting on fingers, a hand on the heart, hands on hips, arms flung wide. Polite people do less of it, unhinged ones far more, and some answers get a reaction.
- **Pile-ups.** A vehicle that is knocked away now hits what is in its path: traffic, parked cars, people, lamps, benches. Each of those goes on to hit the next. Wrecks collide with each other and can end up on top of one another. Traffic that cannot stop in time runs into them, and buses and trams stop for them. A line at the bottom counts the vehicles in the pile-up.
- Raising an arm no longer pulls the side of the shirt out with it.

### 2.6.0: seventy citizens

- **New people on the streets.** The drawn person of the City Explorer gives way to seventy modelled ones: "[Citizen NPC Pack 1 Character Lowpoly Mobile](https://sketchfab.com/3d-models/citizen-npc-pack-1-character-lowpoly-mobile-711ee48bcf80426bbf98ad01e1b9da1c)" by 00amza, and "[Characters_Extras_01](https://sketchfab.com/3d-models/characters-extras-01-1811cbd6cdb744a2beecf9f3ce7a0ded)" and "[Characters_ Extras](https://sketchfab.com/3d-models/characters--extras-f2b0b976ecdd47b49254b512c7f152b3)" by Elbolillo, all CC BY 4.0 on Sketchfab. The files had no skeletons: `tools/pack-people.py` gives each one twelve bones, lets their arms down and makes three levels of detail. They walk with each foot kept on the ground, stand and look about, sit, talk with their hands, and tumble when struck (`citizens.js`). Three figures in next to nothing were left out.
- **The odd ones come with the dial.** From *A bit odd* on there are bears about; from *Unhinged* on, a few masks, a lagoon creature, a tall stranger and a sasquatch. Each has a name, a trade and something to say. At *Normal* there are none, and there are never any among those who live outdoors.
- **Faces and names.** The conversation card shows the face of whoever is being talked to, and first names suit the figure.
- Where the models cannot be read, the drawn person still stands in.
- **Sound**, from a parallel 2.4.0 on `main`, is joined with all of this: steps, wind, water, traffic and knocks (`audio.js`; its samples were replaced in 3.3.0).

### 2.5.0: a dial from Normal to Unhinged, odd wildlife, boulders, and shores from the Water Lab

- **The dial.** On the City Creator's map: one turn from *Normal* through *Neighbourly*, *A bit odd* and *Unhinged* to *Full goat*. It sets how most people talk, how far things fly when they are struck, how much odd wildlife there is, and how worn the place is (`city.js` `vibe`). A new city starts at Unhinged; each setting can still be changed by itself, and the dial says when one has been.
- **Odd wildlife.** Goats (some on roofs), capybaras, platypuses and axolotls stand about the city. They can be sent flying, and can be talked to, each in its own way (`citybeasts.js`). The models are simple ones made here, behind one function, so that better ones can take their place.
- **Boulders, on planets and islands.** Boulder fields, lone erratics, tors, the blocks rolled out below a cliff, river boulders and rocky shores, from 1.5 to 12 m across (`boulders.js`, one set of rules for both worlds), seen from about 600 m on a planet and 500 m on an island. They cast shadows, can be stood on (planet) or run into (island), and no tree grows out of one. How many is set under *Rocks and boulders* on a planet, for both.
- **Shores from the Water Lab.** An island's streams now lie in a bed cut to the lab's section, with clear water over it, banks that climb out as the recipe says, a course that wanders, and the lab's stones in the bed and at the foot of the banks (`islandrock.js`). Lakes, ponds, wetlands, beaches and rocky coasts, on islands and on planets, take the lab's stones too: the recipe in use for that kind of water, or else the kind as the lab opens it.
- **Mended:** stones were not drawn, and could not be stood on, on a planet's high ground: their tiles were looked for at the level of the sea.

### 2.4.0: A city that has been lived in, and answers when you hit it

- **Street furniture has weight** (`cityworks.js`, `cityphysics.js`). Drive into a bench, a bin, a road sign, a dumpster, a bus
  shelter, a cone or a power pole and it goes the way it was struck, by its own size and mass; what is bolted down stands up to
  a slow knock and is torn off by a fast one. A pole takes its wires down with it. On foot, light things can be kicked along.
- **Water, fire, smoke and birds** (`cityfx.js`). A sheared-off hydrant throws a jet of water and leaves a pool; power cabinets
  and transformers spark; steam rises from some manholes and from the power plant. Pigeons, gulls and crows live in the city and
  take off when you come too close.
- **Wear** (`citywear.js`). Litter, garbage bags, dumped furniture, graffiti, boarded-up buildings and ruins, billboards on the
  roofs, tent camps, and people sleeping outdoors. One setting, **Litter, graffiti and empty buildings (%)**, when a city is
  made or from the **City** panel inside it; at 0 there is none.
- **Conversation cards** redrawn, with a portrait of the person (`cityportrait.js`), icons, and distances picked out. About a
  third of people now just offer a remark or some advice and carry on. Names now come from all over the world. People living outdoors have a conversation of their own.
- **Planet:** while you walk, drive or fly low, a small label names the biome you are in.
- The BMW 1M is no longer offered as a vehicle, and the copy of its file kept in the browser is removed.
- Fixed: windows standing off the bodies of parked and passing wagons, minivans, pickups and SUVs; struck cars and people now
  slow their spin as they were meant to.

### 2.3.0: Cities to live in, and a Studio that looks like them

- **People to talk to** (`citypeople.js`). On foot in a city, step up to someone and press `E` (or the **Talk to …** button). They
  have a name, a trade and a manner, will chat, tell a short tale, or point you to a real place nearby; `1`–`9` choose what to
  say, `Esc` ends it. **Most people here are** sets the tone when you make the city: polite, chatty, gruff, eccentric, unhinged, or
  one drawn at random. Just over half the town has it; every other manner is there too.
- **Change the city from inside it.** The **City** button opens the settings in the scene: architectural style, tallest
  building, trees and parks, street furniture, people, traffic, transit and more. **Rebuild the city** puts you back where you
  stood, facing the same way; **Undo** drops changes you have not built yet.
- **Buildings** (`buildings.js`): photographed clapboard, shingle, brick, stucco, stone and roofing with their relief, windows set
  into the wall, and light that tells a wall facing the sun from one it rakes and one turned from it. Asphalt, sidewalks and a
  new gravel photograph with real depth to it.
- **Street furniture and works** (`cityworks.js`): benches, bins, dumpsters, planters, signs, hydrants, cones and road works, news
  boxes, bus shelters, billboards; power poles and lines, a power plant with smokestacks and a cooling tower, a substation,
  transmission towers and lines, and sewage lagoons.
- **Traffic** (`carpack.js`): ten passenger cars and ten service vehicles (police, ambulance, fire engine, garbage truck, buses …)
  by Comrade1280, in many colours.
- **Another vehicle to drive:** the **Subaru WRX STI**.
- **Studio.** A city opened in Studio now has its streets, sidewalks, furniture and works (`studiocity.js`), lit by the same
  light as the city and the planet. Cloud shade no longer darkens the ground under a broken sky, and the shadows that follow the
  camera hold still as it moves. A tablet starts on a new **Tablet** quality in place of Battery saver: a sharper picture, close
  shadows and no cap at 30 frames a second. One that was on Battery saver is moved over once; Settings ▸ Performance changes it back.
  Buildings and streets are drawn before the ground, so the ground hidden behind them is no longer shaded: a street in the test
  scene took about half the time. A terrain opened before the plant library had arrived kept the last terrain's trees, hanging
  in its sky; it no longer does.

### 2.2.1: Lighter trees you can see into

- The lighter tree models, which a phone or an iPad draws even beside you, carry a solid mass inside the crown to stand in for
  the leaves on its far side. Near, it showed as a smooth dark lump up the stem. It is now cut out in the shape of the foliage,
  most of it close to you and at its edges, so the stem, the boughs and the sky show through; past about 50 m it closes up and
  keeps distant crowns full. The trees cost no more triangles, and nothing is blended or sorted. One rule (`CROWN_CUT` in
  `veg/core.js`) serves the island, the city, the planet, the Studio and the plant previews. Shadows are as they were.

### 2.2.0: Driving on hills, round corners and off the road

- **Slopes.** Moving cars, buses, trams and parked cars in a city lie along the street they are on, nose up or down and leaning
  with its cross-fall. A car knocked loose starts from the same lean.
- **Corners.** Vehicles turn much more tightly at street speed, and ease off the throttle by themselves while the wheel is held
  hard over, so an ordinary street corner can be taken in one go. At high speed the wheels still turn only a little. The rule is
  `steerLock` and `cornerSpeed` in `controls.js`; islands, cities, planets and the Studio share the steering.
- **Brake.** **B** brakes in every view, and there is a hold-to-brake pedal for a thumb on an island, in a city and (on a touch
  screen) in the Studio; the planet keeps its ▼ pedal, which brakes and then backs up. Space still brakes on islands and planets,
  and is still the handbrake in the Studio.
- **ATV.** It is little slowed off the road (about 54 km/h across open ground on an island, was 28).
- **Tyre tracks** (`tiretracks.js`). Every wheeled vehicle leaves its tracks off the pavement: pressed grass, ruts in soil and
  mud, tread prints in sand, a scuffed line in gravel, a trench in snow. The blades of grass lie down in them too. Pavement, decks
  and water take none, and the walker leaves none. About 1 km of driving is kept; the oldest tracks fade first.

### 2.1.0: One nature for the island, the city and the planet

Island Travel and the City Explorer now draw their plants, grass, ground and shadows with the planet's own code. That code
moved out of `planetview.js` into **`naturekit.js`**, which both views use; the planet looks as it did.

| On an island and in a city | Before | Now |
|---|---|---|
| Trees near | 4 species (6 in a city), 2 levels of detail, flat green | 15 kinds of tree by stand (spruce, fir, pine, tamarack, maples, birches, old and young), 3 shapes of each, 3 levels, with photographed bark and leaves |
| Trees far | Cones and balls | Pictures of the same trees, out to 1.75 km |
| Between the trees | Ferns within 19 m | Saplings and shrubs by habitat (alder, witherod, hobblebush, rhodora, laurel), and forbs, heath, sedge and ferns to 42 m |
| Grass | Tufts to 27 m | Blades in three rings to 64 m, by habitat: lawn, meadow, sedge, hair-grass, dune grass |
| Ground | Photographs, two scales | The planet's ten materials, blended by height, with relief, soil showing through and bedrock on steep land |
| Shadows | None | The sun's (or moon's) shadow map to about 125 m: land, trees, buildings, bridges, vehicles, people |
| Light | Display colours | Linear, from the chosen sky, with ambient occlusion and a thin haze |
| Land up close | Faceted | Smooth normals, and tiles that ease into the next coarser one |

- Paved ground in a city centre has slabs, joints, grit and stains up close.
- **Detail** off draws the simple view of before. The simple crowns also stand in for the first seconds, while the plants grow.
- A phone or a slow machine gets a smaller shadow map, lighter models and a forest to 1.1 km.
- Not shared yet: the island's water, rocks and sky are still its own, and the Studio keeps its own renderer.

**Streets and walkers** (made alongside, and joined with the above):

- City cars have bevelled bodies, glazed cabins, wheel arches, trim and wheels that turn; buses and trams have window bays, doors
  and axles. People have shaped limbs, shoes and hair, and some wear a pack or a cap. Beyond 105 m (cars) and 64 m (people) a
  simpler mesh takes over.
- Paint, glass and rims reflect the sky and the street lamps, and a driven vehicle lights the road ahead at night. In City
  Explorer and Island Travel the paint also takes the sun's shadows.
- One gait (`controls.js` `advanceGait`, `figure.js` `poseGait`) paces the walker in the Studio, on the planet, on islands
  and in cities, so the feet keep to the ground through changes of speed.
- Loose stones on gravel roads and rock, and leaves, needles and twigs in the woods, are small meshes close to the eye.
  See [docs/LANDCOVER-DETAIL.md](docs/LANDCOVER-DETAIL.md).

### 2.0.0: Crashes, kerbs and greener streets in City Explorer; your walker on show

**Driving.** Steering is limited by grip, so a fast car slides wide and scrubs speed in a hard turn instead of pivoting.
A knock pitches and rolls the body and shakes the view. The same physics runs on islands and in cities.

**Collisions (`cityphysics.js`).** What the vehicle hits reacts by its mass and how fast it was hit:

| Hit | What happens |
|---|---|
| Building | The vehicle bounces off the wall and is pushed back out of it, swinging about the corner that hit |
| Tree | A small tree snaps and falls the way you were going. A big one stops you unless you are fast (about 29 km/h for a 14 m tree, 43 km/h for 25 m). Fallen trees stay down for the trip |
| Street light | Snaps at its foot above about 9 km/h and falls; slower, you bounce off it |
| Car (moving or parked) | Shoved and spun. Hit hard on its side, it rolls over and can land on its roof or side |
| Pedestrian | Thrown up and ahead, tumbling, then lies still |
| Bus or tram | Does not move: you bounce off |
| Wreck | Shoved again |

Up to 40 loose bodies are kept, and each is dropped once you are 600 m away. Traffic slows behind a wreck and people
stop walking into one.

**Kerb and gutter.** City roads, but not bridges or country roads, now have a 15 cm concrete kerb with a gutter pan along
the road edge. The sidewalk sits on top, and the walker and vehicles ride up onto it. Kerbs are cut down at junction
corners. Roads carry paint: a double yellow centre line on main roads, a dashed one on secondary roads, white lane lines
on wide roads, zebra crossings and stop lines at junctions, and manhole covers. The asphalt has cracks, patches, tyre
tracks and an oil line; the sidewalk flags vary in shade and some are stained.

**City vegetation.** Street trees mix three species (red maple among them) by neighbourhood. Parks have groves of mixed
trees 8 to 17 m tall, and residential and civic lots have yard trees and shrubs along the houses.

**See your walker.** On foot, the **1st person / 3rd person** button (or **V**) shows the figure you walk as, from about
4 m behind. Pick the figure from the **Figure** list (the Trail rider, Stormtrooper, Obi-Wan, K-2SO, the hooded
traveller…). It walks and runs in step with the ground covered. The camera moves in when a wall is close behind you.
The choice is kept between trips.

### 1.99.0: New islands and cities grow on Terrain Lab ground

**Island v2.** A new island is a Terrain Lab landscape made from the island's own settings, so its valleys are cut by the
same stream-power, rain and slump passes as the lab's, with glacial till on the bedrock:

| Type | Ridges | Valleys | Till |
|---|---|---|---|
| Glaciated Maritime | moderate | 1.6 | 6 m, in patches |
| Granitic coast | sharp (0.8) | 1.3 | 2 m, in hollows |
| Highland plateau | moderate | 2.2 (broad lowland, steep upland) | 5 m, in hollows |
| Sedimentary lowland | soft (0.2) | 1.1 | 12 m, on the low ground |

- The landscape is 1.8 × the diameter across, at 512, 768 or 1024 nodes by size.
- The sea is set so that land covers about a quarter of the map: the main island comes out within a few per cent of the
  diameter's area.
- The relief is the type's, as before. Coast detail drives the warp and the octaves; Erosion drives the stream power and
  the rain.
- The lab's Extent now reaches 72 km, so every island fits.

**Terrain section.** The island picker has a Terrain section with the main lab controls: Ridges, Warp, Valleys, Detail
scale, Till and Till cover. Changes are kept in the island's id (`:g2:to…`). "Type defaults" undoes them.
"Edit in Terrain Lab →" opens the whole landscape in the lab with every setting; "Island Creator →" brings it back.
The hand-off now keeps the island's forest, settlement and biome mix.

**Old islands keep their ground.** An island saved before 1.99 has no `g2` in its id and is made exactly as before
(same heights and biomes as 1.98). Its Terrain section offers "Use Terrain Lab ground" to move it over.

**Cities.** A new city takes its hills from an open lab landscape about 12 km across, drawn from the city's seed. It is
scaled to the height the city's noise used, so streets, bridges and lots behave as they did. The city's water is still
its own. Older cities are unchanged.

### 1.98.0: LiDAR worldwide, Studio's simple start, the City Creator's own tile, Terrain Lab hand-offs

**LiDAR worldwide (`lidarsources.js`).** Real terrain is no longer held to Atlantic Canada. A square is read from the
finest national service that covers it, each one a browser can reach directly:

| Where | Source | Cell |
|---|---|---|
| Canada | NRCan HRDEM (WCS, then STAC COGs), as before | 1 m (2 m where 1 m is absent) |
| United States | USGS 3DEP best available (ImageServer) | 1 m LiDAR in most places, ~10 m elsewhere |
| France | IGN RGE ALTI (Géoplateforme WMS-R, raw float) | 1 m |
| Netherlands | AHN DTM and DSM (PDOK WCS) | 0.5 m; the holes under buildings are filled from the ground round them |
| England | Environment Agency LiDAR composite DTM (WCS, read in British National Grid) | 1 m |
| Spain | IGN MDT05 from the PNOA LiDAR (WCS, ASCII grid) | 5 m |
| Norway | Kartverket national DTM (WCS) | 1 m |
| Japan | GSI DEM5A tiles | 5 m |
| Anywhere else | Terrarium tiles on AWS (SRTM and others) | ~30 m, **not LiDAR** |

The coverage is drawn on the map (finer is greener, 5 m amber), with a legend that flies to each country. The map opens
on the world when no square has been placed. A square outside LiDAR says so before it loads. The badge, the details and
the vertical datum name the source. The NS hydrography and NS layers are read only in Nova Scotia; OSM buildings anywhere.
England's service limits how often it answers, and it could not be tested from the build machine: a square there falls
back to the global terrain if it does not answer.

**Studio's simple start.** New Project (Home ▸ Studio) asks the area of interest (250 m, 500 m, 1 km, 2 km), then:

- **Real terrain** opens the LiDAR coverage map on its own (no projects, templates or other kinds of ground beside it),
  the square at that size. *Back* returns to the simple start.
- **Synthetic terrain** opens the **Terrain Lab** aimed at a square that size, or **Random**: a seed and settings drawn by
  `terraingen.js random(seed, side)` (a landscape about three squares wide, relief in proportion), made in the lab's
  worker and opened straight in Studio. It becomes the lab's own landscape, so opening the lab shows it.

Everything the full start screen offered is one link away (*All the ways in*).

**Terrain Lab hand-offs.** The lab's *Use this landscape* group opens it in Studio (as before, now from 250 m), or hands it
to the **Island Creator** or the **City Creator**. The island's settings carry the landscape's code (`lab`; `:tl<code>`
at the end of the island id):

- An island takes the whole landscape as its ground, as wide as the landscape, at its nodes (up to 1,025). With no sea
  of its own, the level that drowns the lower 60 % of its edge is the sea, and the outer tenth is taken under it, so the
  island has a coast all round. The lab's erosion stands in for the island's own.
- A city keeps its shore or river and builds on the landscape's relief, stretched over the city's map, in place of its
  own hills.

The island picker says when the ground is a lab landscape, and *Use generated ground* undoes it. The island worker is
now kept between previews, so the landscape is made once, not on every change.

**City Creator.** It has its own tile on Home (the link under Island is gone). In the island and city pane the preview
stays in view while the settings scroll (on a narrow screen it sits on top, smaller). Closing a city or island trip that
began from Home or a creator goes back to Home, not to the demonstration terrain behind it.

### 1.97.0: Glacial till in the Terrain Lab

The Terrain Lab can lay **glacial till** over its bedrock before the erosion, and wear the two as different materials:

- **Where it lies** (Glacial till group): its greatest thickness (0–40 m; 0 is none, the default, so every landscape
  made before is unchanged), and *where*: **blanket** (everywhere it can), **lowlands** (thinning out from a quarter to
  three fifths of the relief), **valleys and hollows** (thick under the ground smoothed over ~300 m, a veneer
  elsewhere) or **patchy**: patches from a noise field, cut so they cover a chosen share of the ground till can lie on,
  at a chosen size, thicker toward their middles. It does not stay on slopes past 22–38° nor under the sea, and its top
  is gently hummocky. It shows as its own stage (**+ Till**) between the base noise and the erosion.
- **Two materials** (`erosion.js`, `opts.soft`): the rivers and the rain cut the till a set number of times faster than
  the rock (default 3×); once through it, the rest of a step is the rock's, so valleys trench through the drift to a
  rocky floor and rock knobs come through. Till stands at its own angle of repose (default 30°) against the rock's.
  What the rain and slumping lay down joins the loose cover.
- **What became of it:** the map tints the till where it lies (on its stage) and where it is left (on the last), and the
  rock where it was worn through; the stats give how much of the land it covered, still covers and was stripped from;
  **Till and loose cover .asc** exports the thickness of loose ground left over the rock.

The settings are written into the lab's id after the others (`tl`, `tc`, `tp`, `tz`, `tk`, `tt`); an id made before
them reads as no till. Tests: `test/terraingen.test.js`, `test/erosion.test.js`.

### 1.96.0: Larger Terrain Lab grids; Terrain Lab on Home

- **Grids of 1536 and 2048 nodes a side** in the Terrain Lab (2.4 and 4.2 million nodes): about four times the work for
  each doubling of the side (a 2048 grid takes 10–15 s on a tablet, ~400 MB while it is made), and the lab says so while
  it works. Above 1024 the 3D preview's mesh has a vertex at every second node so it stays smooth; its heights, normals
  and colours are still read from the full grid, and the exports and Open in Studio use every node. The new sizes are
  added at the end of the list, so every lab id made before them keeps its grid. 4096 is left out: a browser tab would
  likely be stopped for memory.
- **Home:** the Terrain Lab is a card of its own beside the Vegetation Lab, the Asset Library and the Scene Editor, with a
  picture captured from the lab (`brand/home/terrainlab.webp`); the four cards are one size, the picture over the words.

### 1.95.0: Eroded planets (`planet.js`)

Planets are worn down by their rivers too, in two passes at two scales:

- **The globe.** The same implicit stream power the islands use (`erosionLayer`), run on the cube-sphere's own grid
  (cells of about 60 m, 64–256 a face's side, so 1.5–2 s in the water worker for a planet of any size), so a catchment
  runs over the cube's edges as freely as across a face. The drainage is routed afresh each step by a priority flood from
  the sea joined to the ocean; cells in a hollow are not cut; the land is lifted in proportion to its first height and
  scaled back to its highest point at the end, so the peaks and the coast stay where they were and the valleys are what
  changed. No land is cut under 8 m above the sea (or under where it was, if lower), so the finer noise drawn over the layer
  does not break the coast into pools, and a few passes of talus slump what is left steeper than 33°. The result is the planet's evolution layer:
  the tiles, the rivers (worked out over the worn ground), the trees and a landed square all stand on it. Where the
  experimental landscape evolution is also on, it is made on the worn ground on the same grid and added to it.
- **A landed square.** The globe's grid is too coarse for gullies, so a square cut from an eroded planet is worn again on
  a grid of a few metres (`erosion.js`: stream power without uplift, then rain droplets and talus), with the sea and the
  edge of a margin a tenth of the square's side held, and the change fading out across the margin, so the square still
  meets the globe round it. It is worked out the first time a height is asked for (about 1.5 s for 384²) and is the same
  for the same square every time.

**Gullies** (`gullies.js`, 2.14) are cut into the slopes on top of all this, by a filter rather than by running water: at each
place the way the ground falls sets the direction of a pattern of ribs and beds, and each finer octave follows the slope the
last one left. Being a function of the place alone, it is the same for a globe tile and a landed square, at whatever detail
each is drawn, and octaves too fine for a mesh fade out. It eases to nothing at the sea, the lakes, the rivers and ground
shaped by hand. The rivers are worked out on the ground without it, so none is moved. An island or a city (2.15, `island.js`
`windowFor`) has the same filter over its region's broad fall, finer than the region's grid, and clear of its roads, buildings
and water.

**Peatland** (`bogs.js`, 2.15) is open bog and fen: ridges and pools some 13 m from one to the next. The pattern is a sum of short
wave packets whose heading follows the fall of the land. On the level they point every way and make a maze; from a fall of a few
parts in a thousand they line up across the slope, as in string bogs; steeper still they run along it, and past some 4% there are
none. The form follows the published account of patterned wetlands by Cheng and others (Georgia Tech); it is a pattern of the
place, not a run of their growth model. Pools are dark ground with a shine, not water one can wade in.

**Erosion** is a slider on the planet chooser (0–100, step 5). New planets start at 60; a planet chosen before this
version takes 60 when the chooser next opens, while a planet saved with its squares keeps its own settings. The chooser's
preview wears the land on a coarse grid (96 a face's side) so the setting shows before the planet is opened. A square's
source id carries it as `:e60` after the geology settings, written only when it is on, so every id made before it reads
(and is made) as it was; it is not part of `paramKey`, so a planet's edits are kept whatever its erosion.

Tests: `test/planeterosion.test.js` (the setting and its id, the layer: deterministic, the sea untouched, nothing cut
under the sea; evolveData and prepareWater; a landed square's fine erosion and its margin).

### 1.94.0: Terrain Lab, an erosion-based landscape generator (`terraingen.js`, `terrainlab.js`)

**Terrain Lab** is on Home's shelf beside the Vegetation Lab and the Asset Library. It makes a square landscape from a
seed and four groups of settings, and every change makes it again (in `terrainlabworker.js`; one still running is
stopped):

- **Area.** The grid (256, 512, 768 or 1024 nodes a side), the extent (0.5–8 km), the relief (50–2,500 m), the shape
  (open terrain, a massif, a ridge line, or an island) and a sea level as a share of the relief (0 for none; an island
  starts with 22 %). With a sea, the sea (ground below the level joined to the edge) is the base level and is never
  changed; without one, the grid's edge is.
- **1 · Base noise.** Domain-warped fBm blended with a ridged multifractal: feature scale, octaves, ridged mix, warp,
  and a valley exponent that flattens the low ground.
- **2 · Stream power, 3 · Particles, 4 · Thermal.** The three passes of `erosion.js` (1.93), each with its own numbers:
  strength and iterations; droplets a cell, erosion rate and brush radius; talus angle and iterations.

The preview is the lab's own WebGL2 view (made when the lab opens, let go when it closes): drag to turn, scroll to zoom,
and step through the four stages with the buttons above it. The colours are read from the result: alluvium where sediment
was laid down, darker rock where it was cut, rock on slopes over about 33°, streams where the drained area is large,
beaches and the sea at the sea level. A shaded map sits in the corner. At 512 nodes a 3 km landscape takes about 4.5 s.

**Export** writes the stage shown as a 16-bit raw heightmap (`.r16`, row 0 north, 0 = lowest, 65535 = highest; the
range is in the message), an ESRI ASCII grid in metres (`.asc`, for QGIS or Studio's own DTM import) or the shaded
colour map (`.png`).

**Open in Studio** hands the middle of the landscape (500 m to 4 km, no larger than the landscape) to Studio through the
picker's own `build()`: the heights at full resolution, the larger streams as mapped watercourses, the sea, and biomes
laid out as for a generated world (the Coast landform's with a sea, the Acadian hills' without). Its id,
`proc:terrain:<settings>`, holds every setting, so a project made on it opens again from the Workspace by making the same
landscape again (`projectstore.js` asks `OzoneTerrainLab.openSource`).

Also fixed: in Studio's forest, a library clump (the wetland graminoids) failed with "hash is not a function", because
the forest's spatial index was named `hash` and hid the noise function of the same name.

### 1.93.0: Eroded islands (`erosion.js`)

The Island Creator wears its land down before it maps the island. Three passes, all in real units, run in the island's
worker over the island's own grid (513–1025 nodes a side, 18–70 m cells):

- **Stream power.** Rivers cut their valleys: each land cell is drawn toward the cell it drains to by f / (1 + f),
  f = K · √A / d (A the area drained in m², d the distance in m), solved implicitly downstream first (Braun and Willett
  2013). The drainage is routed afresh each step by a priority flood from the sea, so every cell reaches the sea through
  any hollow; cells in a hollow (a lake) are not cut. A gentle uplift in proportion to the first heights keeps the ridges
  standing, and the land is scaled back to its highest point at the end.
- **Particles.** Droplets with inertia run downhill, picking up sediment where they speed up and laying it down where
  they slow, carving gullies and filling valley floors.
- **Thermal.** Ground steeper than 33° slumps onto lower neighbours.

The sea is the base level and is never changed, and land is never cut below 5 cm, so the coastline, the mainland area
and the sea mask are the same as without erosion. Lakes, streams, biomes and settlements are worked out afterwards from
the worn ground, so the streams lie in the valleys the erosion carved. With erosion the drainage branches like a real
one and the many small hollows of the glaciated surface gather into fewer, larger lakes.

**Erosion** (0–100) is a new setting beside Coast detail and Forest tendency. A new island is made with 60: in the
picker, from Home's New Island and in the start screen's island examples. 0 leaves the ground as the noise makes it. The
setting is written at the end of the island's id (`:e60`) only when it is not 0, so an island saved before 1.93, which
has no erosion, keeps its id and its ground, and every Studio square cut from it opens as it was. A city's ground is not
eroded and its id never carries the setting. A 12 km island takes about 1.5 s more to make, a 20 km one about 3 s.

### 1.92.0: City buildings with shape and dressed facades

City Creator 2.0's buildings were boxes with painted windows. They now have plans, tiers and facades of their period and
style. A city's lots, colours and heights are unchanged; saved cities open with the new shapes.

- **Massing** (`city.js`): L and U plans on deep lots (apartments, civic buildings, the centre), cut corners on some
  centre buildings, towers on a podium set back from the street (the tallest stepping back again near the top), and
  top floors set back on mid-rise blocks. Upper tiers are parts of their building, as in OpenStreetMap.
- **Facade families** chosen by style, period and district: classical (string courses, lintels and sills, corner
  quoins, tall windows), Victorian (round-headed upper windows under a cornice), Art Deco (piers between the bays,
  dark spandrels), modern (ribbon windows and floor bands), Mediterranean (shutters, a deep cornice), Nordic (plain
  render, framed windows) and industrial (brick piers, many-paned windows). Windows are drawn set into the wall: the
  reveal shows as you pass, on every island's buildings.
- **Real trim** (`osm.js`): cornices, plinths and corner piers stand proud of the walls, in Travel and in Studio.
- **Facade parts near you** (`cityactivity.js`): balconies stacked on apartments, awnings over shop windows, air
  conditioners and flower boxes under some windows, on the same grid as the windows (and never on a blank bay).
  Drawn within about 280 m, so they cost nothing elsewhere.
- In a city, a large low building is now a flat-roofed block rather than a barn (barns stay in the country and at
  the port).

### 1.91.0: Urban activity: traffic, people, transit and night lighting

City Creator 2.0's sixth panel. It sets what goes on in the city; the streets and buildings stay as they are, and the
settings are kept in the source id like the rest. Cities saved with 1.90 open with their preset's activity.

- **Settings**: pedestrians, traffic, public transit, parking, commercial activity and street lighting (0–100 %), and
  whether the street life follows the time of day. Each starting city has its own: a quiet fishing village, a
  busy metropolis.
- **The plan** (`city.js`): street lamps along the sidewalks, facing the street, closer together as lighting rises;
  parked cars along the kerbs (both sides of main streets, one side of local streets, most in the centre and the
  market); surface car parks on vacant ground near the centre; bus lines (and tram lines in a European, Nordic,
  Mediterranean or metropolitan city with plenty of transit) between the city's places, preferring main roads, with
  stops every 300–450 m. The map shows the lines in their colours and the facts line counts them; the exported plan
  includes all of it.
- **In Travel** (`cityactivity.js`): cars drive in their lane, keep their distance, slow for junctions and turn onto
  the next street; people walk the sidewalks, most in the centre (more with commercial activity), and stop now and
  then; buses and trams run their lines, stopping at each stop. Only what is within a few hundred metres of you is
  moved and drawn, so a large city costs no more than a small one. With the time of day on, traffic peaks at the
  morning and evening rush, people are out most at midday and in the evening, and the streets empty at night.
- **Night**: lamps light and throw pools of light on the street, windows light up (more in homes than offices),
  shopfronts glow with commercial activity, and cars show headlights and tail lights. Choose a night look in Travel's
  sky menu, or set the Studio hour.

### 1.90.0: City Creator 2.0

The City Creator (Home ▸ Island ▸ City Creator →) now builds a city from settings instead of one fixed harbour town.
It runs in this order: terrain and water, the land fit to build on, where the city sits, how it grew period by period,
streets, land use, then buildings. Everything is kept in the island's source id (`c2-…`), so a saved city opens the same.

- **Six starting cities**: Atlantic Harbour (150,000 people, estuary, hybrid historical streets), Fishing Village
  (3,000, tight coastal grid), River Valley Town (8,000, irregular grid and farmland), Industrial Port (35,000, docks
  and works), Historic Hillside (75,000, organic streets on steep ground) and Planned Metropolitan (300,000, lakeshore
  grid and towers). Each is a procedural interpretation of a regional pattern, not a map of a real place. Change any
  setting and the city becomes **Custom**.
- **1 · Geography and placement**: setting (coastal, estuarine, river valley, lakeshore, inland, mountain valley),
  population or urban extent, which way the city faces the water, single centre, polycentric or satellite towns,
  steepest buildable slope, shore setback, relief, and whether to keep off wetlands and floodplains. Placement is
  automatic (gentle, dry ground near the water), or tick **Centre placed on the map** and tap where it should be.
- **2 · Street morphology**: orthogonal grid, irregular grid, organic, radial, concentric, curvilinear suburban, linear
  (along the shore or river) or hybrid historical, with grid regularity, curvature, block length and width, terrain
  conformity, road hierarchy (arterial, collector and local widths), connectivity, cul-de-sacs and bridges. Streets
  meet at shared junctions, so every road can be driven and every place reached. Bridges are straight spans over real
  water.
- **3 · Historical development**: the period the city was founded in. It grows outward through each
  later period. A hybrid historical city lays out each period in its own pattern: old lanes, a Victorian grid,
  streetcar suburbs, post-war curves.
- **4 · Land use and density**: downtown intensity and the tallest building, residential density, industry and port,
  civic sites, working waterfront, parks, tree canopy, vacant land, the farmland fringe around the town, and sprawl.
- **5 · Architectural character**: Atlantic maritime, New England, traditional European, contemporary North American,
  Nordic, Mediterranean, industrial port or modern metropolitan colours and street names. Lots, set-backs and heights
  follow the district and the period: terraces and close-set houses in the old town, wide suburban lots later,
  townhouse rows and apartments, warehouses by the water, towers downtown. A large city is held to about twelve
  thousand buildings by widening its lots.
- **6 · Urban activity** came in 1.91.0 (below).
- Travel, Flight and the Studio square work on any of these cities: bridges in any direction, street trees and smooth
  ground across the whole built area, the ground overlay sized to the city, and a tour of its places. Route finding
  is faster on large road networks.
- The 1.89 Atlantic Harbour is kept as **Classic Atlantic Harbour** in the starting-city list and on the start screen.
  Cities saved with it open unchanged.

### 1.89.1: Farm rows on planets, no more run-on driving, folding Scene Editor panes

- **Planets: crops in rows.** Vines stand in rows 2.6 m apart with grass in the alleys; corn and row crops stand in
  rows 0.76 m apart over bare soil. A field keeps one row direction and turns at its edge, so where the biome mix lays
  out fields the rows turn with them.
- **Planet driving: no run-on coasting.** Off the throttle a vehicle now brakes on its engine (about 1 m/s²) and feels
  the slope while it rolls. Before, a car let go at speed on a long road rolled on at nearly that speed, as if cruise
  control held it. On a touch screen, lifting every finger releases the pedals and the stick even when the browser does
  not report a release (planets, island travel, Studio's touch stick).
- **Scene Editor: fold the panes.** The outliner and the inspector each have a fold button in their heading. A folded
  pane stays as a narrow strip, which opens it again. The view takes the room, and the choice is kept.
- **The view's graphics taken back.** When the browser takes the 3D view's graphics context away (an iPad does under
  memory pressure or with many 3D views open), the view used to show only the page background, with no ground. It now
  says so and offers **Reload the view**; the project is saved first, and an open scene is reopened in the Scene Editor.

### 1.87.2: Grass painting in the Scene Editor; Studio's grass options found again

- **Scene Editor → Grass** (rail, T): the grass brush, with its options beside the rail: grass type, density, natural
  edges, amount, height, detail, brush size, hardness and shape, Undo/Redo (Ctrl+Z), Fill and Clear. A second tap, or
  Esc, puts it down. The grass is kept with the terrain, as in Studio. It is not drawn over the "Grid only" surface.
- **Studio**: with the grass brush in hand, the Tool pane now opens with its options (the type picker and the rest
  were built but hidden). Home ▸ Tools has a Grass button.

### 1.87: Scene Editor laid out like a scene designer; one tree, one look at every distance

- **Tool rail** on the view's left edge (Select, Move, Turn, Resize · Place, Scatter, Erase · Terrain, Water); the top bar
  keeps the scene's actions.
- **Move gizmo**: a red X arrow and a blue Z arrow (drag along one axis), a square for free movement; constant size on
  screen, finger-sized hit areas, the view stays still under the finger, one Undo step per drag.
- **Asset shelf** under the view: search, categories, region, picture size, grid or list, fold, drag its edge to resize.
  The Outliner has the left column, the Inspector the right.
- **Show grid** over any surface (Grid only stays). **Axis widget** in the corner (tap an axis to look along it), **Top**
  and **3D** views. Orthographic projection is not offered (the renderer assumes a perspective eye throughout).
- **Inspector with nothing selected**: Terrain (Shuffle, relief, surface, grid), Water (groundwater, ponds, streams) and
  Light (hour, presets).
- **Levels of detail**: the colour shifts between distances were the "Show level of detail" diagnostic tint, which had
  been saved and came back on every visit; it is no longer saved, and while it is on a chip says so with **Turn off**.
  The far level of broadleaves is now sprays rather than a smooth crown shell (far 823 → 1,996 triangles on average,
  mid +31 %). In the Scene Editor the near level reaches 90 m (60 m on touch) and up to 8–16 trees (3 on touch) are drawn
  at full detail within 60 m (40 m on touch).

### 1.86.3: moving objects by touch

- On a touch screen, a finger on an object (or, with Move, Turn or Resize, anywhere while something is selected) now holds
  it and the view stays still; before, the view panned under the finger at the same time, so the object hardly moved.
  On empty ground with Select, one finger still pans the view; a tap there still clears the selection.
- A fingertip picks the object whose stem is nearest the touch on screen (within about 32 px) when it misses the object itself.

### 1.86.2: Scene Editor polish

- The toolbar no longer runs over the scene's name on an iPad: it closes up (labels, then spacing) and, failing that, scrolls.
- Stones, structures and other models now have pictures in the palette (they were drawn only while the Asset Library was open).
- Clicking the tool in use a second time puts it down (back to Select), Terrain and Water included.
- While drawing a stream, its points show on the view, numbered, with the curve the channel will follow.
- **Surface** button: a picture of each ground, and **Grid only**: a neutral surface ruled every 1 m and 10 m, without the
  grass; placed objects and water still show.

### 1.86.1: smooth streams

- Scene Editor streams run on a smooth curve through the clicked points, and the water's edge follows the ground's
  contour instead of the terrain grid's square cells (no more stair-stepped banks). Ponds and groundwater edges get the
  same treatment. Streams drawn before this keep their straight runs between clicks; their edges are smooth.

### 1.86: Scene Editor ground, water and per-tree editing; a third conifer pass

- **Edit one tree** (`scenetree.js`): select a tree in the Scene Editor and the Inspector shows its seed, growth stage,
  growth form and the Lab's Trunk / Crown / Branches / Wood / Foliage / Variation rows. Edits change only that tree (it
  becomes a plant of its own); **Reset**, **Apply to all**, **Save as definition** and **Open in Vegetation Lab** round-trip.
  Each edit is one Undo step; edits are saved with the scene.
- **Terrain tool** (`sceneland.js`): Raise, Lower, Smooth, Flatten, Level (to a typed height) and Roughen brushes with
  radius, strength and falloff. Strokes are earthworks operations, saved and undoable; placed objects re-seat.
- **Water tool**: dig a pond (fills to its rim; level per pond can be overridden), draw a stream, and set a
  **groundwater** level from −6 to +2 m relative to the site's baseline surface; every hollow below it fills. Scatter
  skips submerged ground and placing a plant in water is refused.
- **Shuffle the undulation** (Ground menu): new random relief with Height and Spacing sliders and Flat / Gently rolling
  / Rolling / Hilly presets. Sculpting and placed objects are kept; a shuffle is undoable.
- One Undo/Redo covers objects, ground and water in the order they were made.
- **Conifers, third pass**: species colour can now change brightness (`render.tone`), so Eastern Redcedar and the
  arborvitae read near-black; White Fir full and silver-blue; Red Pine open-grown narrower; Red Spruce stand-grown
  wider; Hemlock feathery up close; Scots Pine's hollow head filled. A sweep of all 72 conifers fixed sparse imported
  firs and spruces, bare short-needled pines, dark spruce skirts and over-smooth far-level pines.
- Known gaps: wetter-looking ground near groundwater is not drawn; Hemlock open-grown skirt still heavy; Scots Pine
  darker and less domed than TreeGen's; Jack Pine stand-grown thin; Whitebark/Limber pine sparse; English Yew and
  Monterey Cypress wrong habit.

### 1.85: a second pass on the conifers

- Eastern White Pine is a layered cone on a clear stem; pitch, ponderosa, lodgepole, loblolly and Austrian pine are much
  denser (pine near levels spend their budget on needle brushes rather than twigs); Scots Pine grows a full head on an
  orange stem instead of an umbrella.
- Black Spruce is a full narrow spire with a club top; White Spruce has lost its dark low band; Balsam Fir and Eastern
  Hemlock are wider; Blue Spruce's far level is one even blue-grey cone.
- Silver-blue now reaches beyond spruces: White and Noble Fir, Rocky Mountain Juniper. Eastern Redcedar is darker.
- The importer's fit is frozen (`KFIX`), so tuning the hand species no longer shifts the 261 imported ones.

Still short: the Scots Pine head is boxy with gaps; Jack Pine is thinner than TreeGen's; Eastern Hemlock reads weeping
rather than feathery; Eastern Redcedar is not as dark; White Fir is sparse.

![Conifers beside TreeGen Studio's](docs/screenshots/185-conifers-vs-treegen.jpg)

### 1.84: conifers with needles, and an Update button

- **Needle brushes**: pines are built from painted needle brushes (long two-needle, short twisted, soft five-needle;
  side-on and end-on pictures in new atlas rows, 2048 × 8192), set by each species' needle length. Red Pine is a dark
  dense oval head on an orange trunk; stone pine an umbrella.
- **Silver-blue spruces**: glaucous spruces (Blue Spruce) get a silver-blue shoot picture and a full pyramid.
- **Cedars and junipers**: dense, dark, narrow columns. Eastern Redcedar and Atlantic White Cedar are now imported
  (261 species).
- **Update** on the Home bar: checks the server, then loads the newest published build (offline it keeps the current
  one). It lights up when a newer version has been published.

Still short of TreeGen Studio: Eastern White, Jack and Scots pine crowns are too open; Black Spruce is too thin;
White Fir and Rocky Mountain Juniper are not yet glaucous; Eastern Redcedar is brighter than it should be.

![Conifers beside TreeGen Studio's](docs/screenshots/184-conifers-vs-treegen.jpg)

### 1.83: a Scene Editor, a two-tier Home, and close-up trees in Studio

- **Scene Editor** (Home → Scene Editor): build a scene by hand on an empty site, as in TreeGen Studio's Scene Designer.
  Asset palette (search, categories, favourites; click or drag to place), scatter and erase brushes, move / turn / resize,
  duplicate, undo, outliner and inspector, ground and lighting presets, save and reopen from recents; "Open in Studio"
  hands the same project over. It runs on the Studio renderer and the `OzoneScene` API (`sceneeditor.js`).
- **Home**: Studio, Island and Planet stay as the large first tier; Vegetation Lab, Asset Library and Scene Editor are a
  second tier of picture tiles.
- **Trees close up in Studio**: the nearest placed trees (0–8 by quality preset, at most 2 on iPad, within 30 m) draw at
  hero detail with individual leaves (`herotrees.js`); forests keep their normal levels. Leaves seen from behind are lit
  through in Studio and Planet.
- **Fuller, more distinct crowns**: foliage along the inner limbs, thicker open-grown trunks, an open-grown form for the
  hand-tuned maples and birches (the Lab and library now show single trees open-grown), scaffold pines and a stone-pine
  umbrella, weeping only for true weepers, a new cedar spray, Blue Spruce without the dark skirt.
- **Fixes**: the Vegetation Lab view no longer stays black after the browser drops its graphics context (it is rebuilt;
  thumbnails use a half-size atlas; the terrain stops drawing under the full-screen Lab); Island drive animates the
  vehicle's rig (wheels roll and steer, the walker walks) and seats the chosen rider; Planet messages fade and can be
  tapped away instead of covering the vehicle chooser; items placed right after making an empty scene are no longer
  wiped when its project opens.

![Scene Editor](docs/screenshots/183-scene-editor.jpg)

### 1.82: a Vegetation Lab workbench, and trees with real leaves

- **Vegetation Lab** is now a three-pane workbench: an asset library on the left (search, filters by type, category,
  region and habitat, favourites, grid / list / details), the viewport in the middle (ground shadow, grid, scale figure,
  four lights, wind, Shaded / Wood only / Clay) and an Inspector on the right with Shape, Material, Scene and LODs tabs,
  collapsible structure rows with live summaries, and a status bar (triangles, leaves, branches, draw calls, build time).
  Six render styles (Realism, Anime, Blossom, Woodcut, Aurora, Ember) with an editable palette apply to the preview.
- **Hero detail.** `generateTree(id, { detail: 'hero' })` adds a close-look mesh beside the three ordinary levels:
  about 40,000–140,000 triangles, with up to ~22,000 individual leaves or needle shoots set along the twigs by the
  species' leaf arrangement. The Lab opens on it; Asset Library thumbnails and previews use it. Placed trees in Studio
  do not use it yet.
- **Species with their own structure.** Imported broadleaves grow scaffold limbs and forks from the source recipe's
  open-grown form instead of one leader with a ball on top; crown base, width, spray size and wood stiffness follow
  the recipe. The pack was regenerated (258 species).
- **Baked bark and leaf art.** Twelve bark tiles and ten leaf sheets baked offline from TreeGen Studio's procedural
  textures (MIT, © 2026 SamG-Coder and contributors) — `tools/bake-treegen-textures.mjs`, `textures/`.
- **Mesher.** Branch junction sockets and collars, bark UVs that tile by girth, buttresses and surface roots.

![The Lab at hero detail](docs/screenshots/182-lab-oak-hero.jpg)

### 1.81: a Scene Designer, and trees from beyond Nova Scotia

- **Empty scene.** *Start from an empty scene* under Home's Studio card (and in the Studio picker) makes a flat site of
  the size you choose and opens it in the Objects environment, with the **Select** tool in hand.
- **Scene objects** (`sceneobjects.js`). Everything placed has an identity. Click, Shift/Ctrl-click or drag a marquee to
  select; drag to move; **G** move, **R** turn, **K** resize (W, E and R already move the view); **H** hide, **F** frame,
  `Delete`, `Ctrl+D`, `Ctrl+A`, `Ctrl+Z` / `Ctrl+Shift+Z`. A Selection pane has the exact position, turn and size.
  Objects turn about the vertical and have one size: no tilt, no per-axis scale. While Select is in hand, orbit with
  the right or middle button or `Alt`-drag.
- **Contents lists the scene**: objects grouped by asset ("Red Spruce · 5"), each with an eye, with search.
- **Place in Studio** in the Asset Library, for plants, scanned models, rocks, structures, imported models and your own
  plant definitions.
- **Scatter with rules**: least spacing, slope and elevation limits, ranges of size and turn, a weighted mix of assets;
  and **Erase with the brush**. A stroke is one step of undo. (Placement rules after TreeGen Studio, MIT.)
- **Saved with the project**: placements of imported models, and plants added in the Plant Studio (which were kept only
  in the browser before). Restoring a version from before this clears the Plant Studio's plants, as it does paint.
- **257 more tree species** (`veg/species-world.js`): 27 of the Acadian forest and the north-east (American Beech,
  Northern Red Oak, the aspens, the ashes, Northern White Cedar…), 91 of North America, 72 of Europe, 62 of temperate
  Asia, and 5 palms. They are grown by this engine, to its budgets, and every one can be opened in the Vegetation Lab.
  Their proportions and colours are translated from the species tables of
  [TreeGen Studio](https://github.com/SamG-Coder/ProcThreeTree) (MIT, © 2026 SamG-Coder and contributors) by
  `tools/import-treegen.mjs`; none of its code or art is in the page. New leaf sprays (oak, red oak, ash, willow,
  round, palmate, cedar), a crown drawn from a table of widths, and a grower for feather and fan palms came with them.
  Imported species are placed and scattered as individuals; they do not grow in the plant communities.
- A species is registered in one place: `VegTrees.registerSpecies(id, preset, meta)`.

## Version and updates

The splash and the status bar show the running build's version (`version.js`). When a newer build has been published
— the page asks the server for `version.js`, uncached, at start, every 20 minutes and when the tab is shown again — an
**UPDATE AVAILABLE** button appears at the top; clicking it drops the app's cached files and reloads. Projects, pins, paint and
edits kept in this browser are not touched. The GitHub Pages deploy stamps each build with its date and commit, so every
deploy is a new build; raise the number in `version.js` for a release. The games have the same button (`games/update.js`).

## The start screen (`startscreen.js`)

*Since 1.79 this picker is opened from Home (above), inside an environment: Studio's New Project shows it as described
here; Island and Planet show their own pane alone; its Library tab opens the Asset Library.*

The start screen has a bar across its top: **Start · Projects · Library · Settings**. It opens on **Start**.

- **Start** is where a project begins. Down the left: **＋ NEW PROJECT**, **Open project** (the Projects view) and
  **Import** (an OZONE project file, or an elevation file: a GeoTIFF or an ESRI ASCII grid); then the **recent projects**,
  grouped as real terrain, generated worlds and planet squares, with chips to show one kind (each row's **…** opens,
  renames or removes it); then **templates** (a maritime island, a granite coast, a highland island, a lowland island, a
  dry planet, a wet planet: each sets up its pane with a new seed, to be changed and generated); and the demonstration
  terrain. On the right are the three **sources**, each with a picture: real terrain (the map), the **Island Creator** (an
  island: its type, size, coast, forest and settlement, and **OPEN STUDIO SQUARE**; see `ISLANDS.md`), and a planet (its settings in five tabs,
  **World · Geology · Climate · Hydrology · Ecology**, the Ecology tab with a ring of the land's cover by biome, and
  **GENERATE PLANET**).
- **Projects** lists every project saved in this browser, with its picture and when it was last worked on, and every area
  in the list that has no project yet, as one grid: search it by name, show one kind, open a project, save it as a file,
  rename it or delete it (a project that is open cannot be deleted).
- **Library** shows the scanned models the explorer draws in place of its own plants and stones (`library/index.json`), by role.
- **Settings** holds the switches kept in this browser: terrain detail by distance, the surrounding country, detailed
  plants on planets and high-quality planet drawing (each the same switch as the one in the app's panels), with where
  projects are kept and the version.

## Opening the app, and OZONE Games (`launch.js`, `games/`)

The app opens straight on the map: open a project or start a new one. The games have a site of their own, **OZONE Games**
(`games/`), reached from the editor's **OZONE Games ↗** button (View ▸ Game), which opens
it in a tab of its own so the work in hand stays open.

In the editor, a game can still be played on a **1 km square of Nova Scotia picked at random** (the game's levels card,
reached from a game's Play again or the pause menu's All games): it grows a procedural forest on the square, reads its
mapped water, roads, wetlands and forest stands, puts you on foot and opens the game's start card.

How the square is chosen: a point is drawn, by area, inside coarse outlines of the province's land. A small read of the
elevation data then checks that the square is on LiDAR coverage, is mostly land and is not dead flat; if not, another point
is drawn (up to ten). The load needs a connection and takes up to a minute; *Stop* cancels it. The square opens as an
ordinary project named after the game and its region, so it can be worked on afterwards. `?demo` skips the map loader
and opens the demonstration terrain.

**While playing, the editing tools are put away**: the ribbon, the Contents, Editor and Asset panels, the view tabs, the
tool bar, the phone's bottom bar, the instruments and the workspace buttons, and the tool and view keyboard shortcuts.
What stays is the view, the move pad and the game. The game's read-out carries its own Walk · Drive · Fly switch.
**Leave game** (top right, on the start card, or at the end) closes the game and brings the editing tools back.

The game's read-out is one bar at the foot of the view (full width on a phone), and the move pad and the torch and mute
buttons sit above it, so nothing covers the controls. The species card goes under whatever holds the top of the view
(instruments, a vehicle's chooser and dial), and the list stops above the pad. Finish and Play again ask once more.

## Island Creator: procedural worlds (`procworld.js`)

The start screen offers three sources side by side: **Real terrain** (a LiDAR square placed on the map, as before),
**Small planet** (the next section) and the **Island Creator** — an island that never existed, generated from a seed, with
its coast, ground, water, biomes and settlements. It needs no connection. **Islands are the only new world the pane
makes**: its island type, diameter, coast detail, forest tendency and settlement, and the square of it to open in the
Studio, are described in `ISLANDS.md`; **Open studio square** opens that square as an ordinary project. The landform
worlds below are no longer offered for a new world; a landform world saved before (in the recent list, or as a project)
still opens with its own settings.

| Setting (landform worlds) | What it does |
|---|---|
| **Landform** | *Acadian hills* (forested uplands, small valleys, a lake or two) · *Lake country* (drumlin hills, many lakes, wet margins) · *River valley* (a stream on a flat intervale between steep sides) · *Coast* (sea on one side: beaches, dunes, salt marsh, headlands) · *Highland barrens* (rocky plateau, heath, lichen, tarns) · *Bog and barrens* (flat peatland with pools) |
| **Seed** | The number the world is grown from. The same seed and settings always give the same world; *New seed* gives another of the same kind |
| **Extent** | The square that is generated and worked on: 250 m, 500 m, 1 km, 2 km, 4 km, or any side from 100 m to 4 km |
| **Relief** | 0.4× to 2× the landform's own relief |
| **Water** | Raises or lowers the lakes or the sea (not offered for the river valley, which has a stream and no lake) |
| **Forest** | Which way the forest leans where the site does not decide it: the Acadian mix, more conifer, or more hardwood |
| **Plants** | How the world is planted: *over the whole square* (the procedural forest), *around you, as you move* (plant communities, streamed), or *Auto* — the whole square up to 1.2 km, around you beyond |

**What the extent can be.** The world itself has no edge: its ground is one function of position, so any square can be cut
from it and the ground carries on beyond the square to the horizon (`surround.js`), lakes and sea included. Features are
sized in metres, so a larger square shows more country rather than the same hills stretched. What bounds the *worked*
square is the engine, exactly as for real terrain:

| Side | Ground cell | Biome, paint and hydrology cell | Plants (Auto) |
|---|---|---|---|
| 100–250 m | 0.4–1 m | 0.4–1 m | whole square, full forest |
| 500 m | 1 m | 2 m | whole square, full forest |
| 1 km | 1 m | 4 m | whole square, full forest |
| 2 km | 2 m | 8 m | around you, full forest |
| 4 km | 4 m | 16 m | around you, full forest |

The drawn surface is at most about a thousand nodes a side and the analysis and paint rasters are 257 and 256 a side. 4 km
is the limit offered: past it a biome cell is wider than a small stream's valley. A large world opens with the view
distance let out to take it in.

**Plants on a large world.** The procedural forest places its trees once, over the whole square, from a fixed budget
(24,000 trees): a full forest up to about 1 km, then thinner — about 60 trees to the hectare at 2 km and 15 at 4 km. So
a world over 1.2 km opens instead as an Ecological project on **plant communities streamed around you** (`vegapp.js`):
canopy, understorey and ferns are placed in 32 m chunks as you move, within the Vegetation tab's view distance (360 m; up
to 60,000 plants, both adjustable), reading the same biomes. The forest is then as dense as a small world's wherever you
stand, and the same plants are there when you come back. In the Orbit view the plants are grown round the point looked at,
not round the eye. Beyond the stream's reach no tree stands, so the terrain draws forest ground there as **canopy seen from
far off** — mottled crowns, darker where the stand is conifer — coming in over the last quarter of the reach. Grasses,
sedges and other small ground plants are still scattered over the whole square from their own budgets, so they are thinner
on a large world. *Plants* in the pane overrides the choice either way, and the Vegetation tab changes it afterwards.

**How it is made.** *The ground* is seeded gradient noise: broad swells, hills, ridges and incised valleys, with a metre of
pit-and-mound on top. *Standing water* has one level: ground below it is lake or sea bed, shelving from a gently graded
shore; the hydrology is given the surface flattened at that level and a mask of the water (as hydro-flattened LiDAR and a
mapped waterbody would give it), so lakes are drawn, kept clear of trees and used as water by depth-to-water and the wet
areas. The river valley's stream is handed over as a mapped watercourse and cut by the channel engine. Modelled channels,
wet areas, contours, earthworks and the studios then work as on any terrain. *The biomes* are laid out cell by cell from
the site — height above the water and distance from it, slope and aspect, how hollow or exposed the ground is, how much
ground drains through it — and from smooth fields for soil, stand history and disturbance: salt marsh, mudflat, beaches,
dunes and krummholz on a salt shore; marsh, fen, sedge meadow and alder round a lake; bog, fen and treed swamp in wet
flats; alder and floodplain forest along drains; meadow and pasture on a valley floor; heath, lichen, jack pine and
outcrop on thin exposed ground; cuts, young birch and the odd burn; and forest by site — spruce–fir where it is cold or
north-facing, hardwood on warm slopes, hemlock in ravines, pine on dry sand — in young, mature and old stands.

The biomes are **paint** (`paint.js`): the same biomes the brush paints, so they can be repainted, erased and undone, and
they are kept with the terrain like any paint. A project keeps only the world's settings (they are its terrain's source
id); the world is generated again when the project is opened, and the paint, edits and designs kept for it come back.

**Biome mix.** Under the island settings, **Biome mix…** lists the island's biomes with their share of the land. A share
can be changed (slider or number), a biome removed (×) or added from the list (farmland, desert and every other paint
biome); **Apply** regenerates the island with those shares. The biomes still go where they fit (marsh and bog in wet
hollows, krummholz high up, dunes and beaches on the coast, farmland on gentle low ground in rectangular fields) and in
patches, and their shares come out within a percent or so of the target. **As generated** returns to the island's own
mix. The mix is part of the island's settings and source id; an island without one is made as before.

It is scenery with the logic of Atlantic Canadian landscapes, not a model of one: nothing is surveyed or predicted. What
needs a real place is not offered on it: GIS and data layers, the LiDAR point cloud, DSM canopy heights, and the export of
a game level. From the console: `OzoneProcUI.generate({ seed, size, landform, relief, water, forest })`.

## A small planet (`planet.js`, `planetview.js`)

The third source on the start screen is a whole world: a sphere generated from a seed, with continents and seas, mountain
belts, a climate, biomes and air. It needs no connection. The pane shows it from space as the settings change (drag the
globe to turn it); **GENERATE PLANET** opens it. The settings are in five tabs (World, Geology, Climate, Hydrology, Ecology); the
Ecology tab shows a ring of the land's cover, the share of the land in each biome.

| Setting | What it does |
| --- | --- |
| **Seed** | The number the planet is grown from. The same seed and settings always give the same planet. |
| **Radius** | 2, 5, 10, 25, 50 or 100 km, or any radius from 1.5 to 120 km. |
| **Sea** | How much of the planet is under water: from about 60% land to scattered islands. |
| **Relief** | How high the mountains stand. Their height also grows with the root of the radius: about 320 m on a 10 km planet, about 1,000 m on a 100 km one. |
| **Mountains** | **Natural** (crested mountains in places, as every planet had before this setting), **Ranges** (long winding belts of sharp ridges, as where plates meet, over more of the land) or **Rolling** (smooth, rounded uplands). |
| **Sharpness** | 0.5× to 2×. Higher: the peaks keep their height while their lower slopes and the hills between them fall away, so ridges stand out from orbit. Lower: fuller, rounder mountains. At Natural and 1× a planet is exactly what it was; squares landed and edits made before keep their names and places. |
| **Climate** | Colder (larger ice caps, tundra, boreal forest) to warmer (desert, savanna, tropical forest). |
| **Openness** | 0 to 1: how much of the forest opens into clearings. The trees go in whole stands (a field of patches some hundreds of metres across), not one by one, so a planet at 0.5 is woods and open country in about equal parts. 0 is the forest as it grows. |
| **Forest density** | 0.25× to 1.75×: how close the trees stand where there is forest. Thinning takes trees away in a fixed order, so the trees left at 0.5× are some of the trees at 1×, not new ones. |
| **Forest** | **On**; **Off** (forests become the open country of their climate: boreal forest becomes **boreal heath**, temperate and tropical forest become grassland, cloud forest becomes alpine meadow; the biome beneath, and with it the climate and the map, stays; the scattered trees of savanna and steppe stay); or **No trees** (not one tree anywhere; shrubs and grass stay). |
| **Roads** | A road network, made with the rivers when the planet opens (see *Roads* below). Off: no roads, and the planet is exactly what it was. |

**How large can it be?** Nothing in the drawing limits the radius: the ground is made in tiles as you approach and
everything is drawn relative to the eye, so a walker is as steady on a 100 km planet as on a 2 km one. The bounds are
where it stays a *small* planet. On a 2 km world the horizon is 82 m from a walker's eye and the ground visibly curves
away; on a 10 km world it is 184 m and a run round the equator takes three hours; a 100 km world has 126,000 km² of
surface and its horizon is 583 m off.

**Travel.** Four ways, on the buttons at the top (or keys 1, 2, 3, 4):

| | Mouse / touch | Keys |
| --- | --- | --- |
| **Orbit** — hang over a point | drag turns the globe under you; wheel or pinch comes down and goes up; right-drag or Shift-drag (two fingers) tilts and turns the view; double-click goes to a spot | W A S D move over the ground, E / Q up and down, ← → turn |
| **Fly** — free flight, "up" always away from the planet | drag looks; wheel or pinch moves forward and back | W A S D, E / Q climb and sink, Shift for speed (speed grows with height) |
| **Walk** — on the ground, eye at 1.7 m | drag looks; the ▲ button walks on a touch screen | W A S D, Shift runs |
| **Drive** — a vehicle on the ground and the roads | drag looks round (the view swings back behind the vehicle as it goes); on a touch screen, ▲ throttle, ▼ brake and reverse, ◀ ▶ steer | W / ↑ throttle, S / ↓ brake then reverse, A D / ← → steer, Space handbrake, V cab or behind, R back onto the nearest road |

**Changing the way of travelling carries on from where you are.** On the ground or in the air, "where you are" is the
point under the eye (in Drive, the vehicle), and your heading is kept: Walk comes down to the ground there, Fly lifts
off from it (to at least 12 m), Drive puts a vehicle there facing your way (on a road only if one is within 30 m), and
Orbit climbs straight up over it. From orbit, where you are is the marked spot, or else the middle of the view (Drive then
looks for a road within 300 m). A vehicle left more than 25 m away is not gone back to: a new one is put where you are. Walking from Drive steps out beside
the vehicle, facing its way.

**The map** (**MAP** in the bar down the left, or M). The whole planet flat, longitude across and latitude up
(equirectangular), coloured as from orbit (the biomes and land cover, the sea by its depth, rivers and lakes) and shaded
from the north-west, with a grid of latitude and longitude, the roads and towns, where you are and which way you face,
the vehicle and the marked spot. It is drawn a few rows a frame, coarse first and then finer, at half the screen's
pixels; the globe is not drawn while it is open. Drag moves it, pinch or the wheel zooms (down to about 4 m a pixel), and
the picture is drawn again for the new view when the gesture ends. A tap puts a pin, with its latitude and longitude,
what is there and how far it is; **GO** travels there, arriving in orbit over it, flying 60 m over it, on foot or in a
vehicle (the way you travel now, to begin with); a double tap goes at once. The hop takes 1.4 to 4.6 s, by distance.
**WHOLE PLANET** and **WHERE I AM** reset the view; M or Esc closes it.

**The menus and the quick bar.** The globe's settings are in a **ribbon**, not a side panel: a row of menus under the
top bar — **LIGHT & WEATHER** (sun, sky, night light and filmic light), **EDIT** (the tools, the biome and brush, undo),
**PLANTS & GROUND** (trees and forest, land cover, rocks, the ground's quality and debug), **GEOLOGY** (the experimental
diagnostics and the planet's geology and water settings), **TRAVEL & TRACK** (the figure and vehicle, the track log and the mini map) and **LAND HERE** (the working square).
A menu opens a band across the view with its controls in captioned groups; one is open at a time, and its menu again,
the ✕, Esc or P closes it (P, or **MENU** in the bar, opens the last one again; which is kept in this browser). On a
narrow screen the menus scroll sideways and the band stacks its groups. The bar down the left holds the map, the tools
that work on the ground (Look, Paint, Raise, Lower, Level; taking up Paint opens EDIT, where its biome and brush are)
and Undo; while driving it shows only the map, Look and the menu. **UPDATE AVAILABLE** shows in the globe's top bar,
on the start screen and in a project's top bar as soon as a newer build is published.

**A pin on the globe.** In orbit or flying, a tap on the planet puts a pin there, as the map does: a bar at the bottom
says where it is (latitude, longitude, what grows there, how far), with the way to arrive (**ORBIT · FLY · WALK ·
DRIVE**, the last kept) and **GO**; ✕ or Esc takes the pin away. A tap on the sky does nothing.

**The mini map** (TRAVEL & TRACK ▸ Mini map, or ▴ at the top right when it is folded) is a small north-up map of the
ground round you, drawn from the planet itself with the track over it, at four scales (− and +). ▾ folds it to a
button; a tap on it opens the full map with a pin where you tapped. Whether it is shown and its scale are kept.

**The track log** (`planettrack.js`). While **Log my track** is ticked, where you go is recorded — a point every few
metres on foot, every 10 m driving and every 25 m flying (fewer on straight going), in pieces by the way you travelled,
and a new piece after a hop (GO, the map, LAND HERE). Walked is drawn in orange dots, driven in solid pink, flown in
blue dashes: on the full map and the mini map always (**On the map**), and over the globe itself (**On the globe**,
off at first). The log is kept per planet in this browser (`ozone.planetTrack.<planet>`, the last 40 000 points),
with its length by way of travel; **SAVE GEOJSON** writes it as a file of lines, **CLEAR** starts again.

**Driving** (`planetdrive.js`). The **Vehicle** (TRAVEL & TRACK) is the Raptor 4×4, the ATV, the **AT-ST walker** or the classic pickup, from the
engine's own model files, coloured as the Studio's driving colours them (a part coloured by a picture in the file
takes the picture's colour: the tyres, the trim and the bumpers; the glass and lamps their finish's), with their own sizes, power, grip and climbing. Choosing Drive puts it where you are (see above), on a road if
one is close, facing along it; it stays parked where it was left. It drives on the sphere itself: each wheel finds the ground under it (a bridge's deck over the
water), the body pitches and rolls to them, the slope pulls it back or on, and over a crest faster than it falls it
leaves the ground and lands. The going depends on the ground: a road grips and is fast (to about 135 km/h); grass and soil
less; rock and tundra, sand, and wet forest floor slower and looser; ice slides. Water drags it, and water deeper than its
wheels stops it (R puts it back on a road). **Drive view** is from behind it or from the driver's seat (V); the speed is
shown at the top. The **ATV** is ridden by the figure chosen under **Figure** (the Trail rider when that is None), seated
on its saddle as in the explorer (see Drive, below). The **AT-ST walker** (`vehicles/at_st.glb`, 8.6 m tall) walks
rather than rolls: its own walk, paced by the ground covered, blended from its standing pose by its speed; slow and
sure-footed, it wades water to 4 m where a car stalls.

**Roads.** A planet made with **Roads** ticked has towns joined by roads, worked out with the rivers, on the same grid:
towns stand on flat, dry ground above the sea, more often by water and where the land is green, one to about every 45 km²
of land (2 to 70); the shortest links that join them all are paved **main roads** (7 m wide, a dashed line down the
middle and a line at each edge), and a few short links more are gravel **lanes** (4.5 m, with two ruts). Each road is the
cheapest way over the ground: dearer the steeper the slope (and barred past 30 %), round lakes rather than through them,
along a river rather than across it, crossing where it is narrow; the sea is barred; roads share their corridors and meet
in junctions. The route is smoothed, and given a height: the ground's own, averaged along the way, lifted over rivers,
lakes and arms of the sea onto **bridges** (a deck on piers, ramps no steeper than 8 %), and onto viaducts where it would
stand more than 6 m over the ground. The ground is graded to the road — level across it and its shoulders, cut or filled
beside it no steeper than 0.75 — so it runs in cuttings and on embankments, and nothing grows on it. From orbit the roads
are fine lines across the land.

**Into the water.** Walking into a lake, a river or the sea, you wade while it is shallow and swim once it is deeper,
with your eyes just above the water; **Q** or **C** (or the ⤓ button on a touch screen) dives, **E** or **Space** (⤒)
comes back up, down to just over the bed. Flying, you can go straight down under the water, to a metre and a half over
the bed. Under the water there is no sky: the world is seen through the water's own light, bluer and clearer in the
sea, greener in a lake, browner and closer in a river, fading with depth; the surface overhead is the sky in a bright
window straight up (Snell's window) and the water's dark reflection round it. The readout says how far down you are.

**The air.** One scattering model draws the sky from the ground, the blue limb from space, the haze over distant
country and the colour of sunlight where it lands: a shell of thinning air, Rayleigh and Mie scattering marched along each
view ray, with the sun's own path through the air — or the planet's shadow — marched toward the sun. The **Sun** slider
moves the day round the planet; **Let the day pass** turns it once in eight minutes. Noon is blue, the terminator is
red, the night side is dark under stars. The air's depth is scaled to the planet so that the sky at sea level looks the
same on any radius.

**The atmosphere.** **Atmosphere** (LIGHT & WEATHER) brings the Atmosphere studio's looks to the globe: Clear day, Hazy
summer, Broken cumulus, Overcast, Golden hour, Winter clear, Storm front, Fundy fog bank, Wildfire smoke, Blue hour,
Starry night, Aurora, Noctilucent clouds, Aurora and meteors, Total eclipse, Twin suns, Impressionist and Synthwave.
Choosing one turns the sun to its hour over where you are, adds its cloud and haze to the weather's, and colours the
light as the studio does: the sun's colour and strength, the sky's light in the shade, the haze, the sky at the zenith
and the horizon (the imagined worlds' fixed palettes), the clouds, and the exposure. **Natural** leaves it all to the
sun. The studio's special layers (the aurora's curtains, a black sun's corona, stars by day, the synthwave grid) are
the studio's own and are not drawn on the globe. **Weather** still adds its cloud, haze, fog, rain or snow on top.

**The light.** As in the explorer, the globe is drawn into a high-dynamic-range target and finished with a filmic
tone curve, bloom round what is brighter than white (the sun, its glint on water), ambient occlusion in the creases
near the eye (the foot of a stem, the ground under a crown) and a slight vignette. The shaders' own soft curve is
undone exactly first, so nothing is lost. **Filmic light** in the panel turns it off; where the browser cannot draw to
a half-float target the picture is drawn as before, and the finished picture is given a little more colour (saturation
× 1.12).

Everything near the eye is lit by three lights, not two: the sun, the sky, and the **light thrown back up from the sunlit
ground**, warm and greenish, into whatever faces down or away from the sun (a stone's shaded side, the underside of a
crown, the figure), so a shaded side is never black. Under a **cloud's shadow** the sun is cut by up to 70 % and the
sky's light rises a little (a cloud lights what is under it), so a cloudy moment is soft, not murky. **Leaves** let the
sun through: a leaf turned away from the sun glows yellow-green with it, a crown is lit further into its depth, glossy
leaves catch a faint glint, and no two crowns are quite the same green (each a little lighter, darker or yellower).
**Grass** is lighter at its foot and its tips, varies more from blade to blade, goes golden in broad dry patches, lets
the sun through its blades and shines faintly where the sun glances off them; about one blade in a hundred near you is
a **flower** (white, yellow, violet or red), a short stem with a small head among the grass.

**Desert.** **Sand** near the eye carries **wind ripples** in irregular patches a few metres across, with smoother sand
between them: two sets, from two winds, each in its own patches, a third to half a metre apart, their crests wandering,
forking and dying out (bent by noise at three scales), so no line of them runs on across a beach or a dune; a gentle
windward slope and a steep lee that the low sun picks out. Also a warm mottling
a few metres across, and scattered small dark pebbles; each fades as it grows too fine to see, so the far sand does
not shimmer. **Stones in dry country** (desert, badlands, gold, chaparral, savanna, steppe) are warm, weathered rock,
not grey, with a dark **desert varnish** in patches on their tops; they carry no moss. The desert grows more than
grass: **dry tussocks** (straw-coloured), low scrub and a few **saltbush-like shrubs**, dusty olive; badlands a few
tussocks and scrub. **The figure casts its shadow** on the ground, as stones and plants do. **Clouds** have finer
billows and sharper edges: heaps with outlines, not smears.

**Snow and ice.** **Snow does not lie on steep rock:** faces steeper than about 35°, cliffs and the wind-scoured crests
of ridges show their dark rock through the snow, in patches at the edge, from near and far. Near the eye the snow is
**wind-cut**: low drifts some metres long lying along the wind, with **sastrugi** in them (sharp ridges a few decimetres
across), the hollows a little bluer; a grain here and there **sparkles** in the sun, changing as you move. **Lakes and
rivers as cold as the ice biome are frozen**: blue ice at the water's level, cracked in long lines and crossed by
drifts of snow, a river's ice rougher and pressed into ridges across its flow. **Stones in ice country** are fewer, set
deeper, with a **cap of snow** on their tops and the snow drifted up round their feet. The **sun's shadows** keep
further off a surface the sun only grazes, so a low sun no longer draws stripes of false shadow over flat ground.

**Tundra and heath.** Near the eye the ground of the tundra and the heath is a **mosaic** of what grows a hand high,
in patches a metre or two across: russet dwarf shrubs, dark green crowberry, golden sedge and pale grey **lichen**,
over low **hummocks**, with **frost boils** (round patches of bare gravel a metre or so across) here and there. Its
**dwarf shrubs** are russet or dark green, not bright green, and denser and lower; its sedge and grass are golden.
Where a boreal forest is opened up, the open ground grows the **heath's plants**, not the forest floor's. There are
more stones on the tundra and the heath.

**The mid-ground (`midground.js`).** Between where the blades of grass stop being drawn (64 m) and where the land is only
its broad colour (a kilometre or more), open ground used to be one flat colour with hard-edged patches of soil and gravel
on it. It is now a **mosaic of ground cover**, a few metres across: drifts of drier and greener growth, dark clumps of
low shrubs each with a shaded edge, russet patches of heath and pale ones of lichen and dead sedge, over tussocks and
tufts, in the shares of what grows there (grass, heath, lichen, forest floor; rock, sand and snow are left alone). Its
grain is that of real growth: the grass and heath photographs laid on 8 and 20 times their size. Every layer is filtered
by the ground a pixel covers and fades to its own mean, so the country is the same colour near and far. Beyond the
photographs the patches of soil and gravel have soft edges and are no longer bare: thin growth over the soil, plants
between the stones. **The studio draws the same mosaic from the same shader chunk** (`app.js` takes it from
`midground.js`, with shares from the land model: fields, brush and marsh are herb, barrens and bog shrub, lichen, and
the forest floors), so a landed square keeps the look it had on the globe. **Lakes reflect what stands over them**: with
Filmic light on, the water follows each reflected ray across the picture drawn so far (ground, trees, far slopes) and
shows what it meets in place of the sky, stretched down the waves; the wind touches a lake in patches, ruffled here and
glassy there. Trees near the eye already shade the water (the sun's shadows reach 140 m). Without Filmic light the water
reflects the sky alone, as before. **The studio's water reflects in the same way** (`water.js` follows the same ray,
`mgMirror` in `midground.js`, across the picture `post.js` copies for it mid-frame), so a flooded valley or a landed lake
mirrors its shore. **Slopes are shaded by their gullies** (`mgGully`, shared by both views; the gullies are `gullies.js`'s, carried on the
ground's vertices): darker beds between lighter ribs, running down the slope; on the planet snow lies in the beds below the snow line and is blown off the ribs above it,
and far rock faces keep their relief with fainter banding. **Trees beyond the near ones** (the simple shapes, out to
1.5 km) have rounder crowns with lighter and darker clumps, each tree its own shade and hue, and darker undersides.
**Their shadows reach past 140 m**: beyond the sun's shadow map each simple tree is laid flat at its foot along the sun
and darkens the ground or shallow water just under it, once a pixel (it needs Filmic light, for the picture's depth).
The grass drifts are a darker olive than they were. Not measured: the frame rate on a tablet. The ground's developer
switches leave out the mid-ground cover (512), the reflections (1024), and the gullies and far shadows (2048). `tools/check-midground.js` is the headless check of both views; `test/midground.test.js` the unit tests.

**The weather.** **Weather** (LIGHT & WEATHER) sets the conditions over the whole planet: Clear, Fair, Cloudy, Overcast, Hazy,
Fog, Rain or Snow. Clouds are five drifting shells round the planet, one over the other, each with less cloud in it
than the one below, so they have flat bases and heaped tops, and move against each other as you fly past; they shade
the ground and the plants beneath them. Their noise is bent by a slower noise, and a slower one still gathers them into
fields of cloud with clearer sky between, so they are not one even pattern of like blobs; the shells over the lowest rise
and fall a little, each a little offset from the one under it and with its own uneven top, so a heap's sides lean and
its tops are not all at one height. Seen from above they have form: their edges billow, the side of each heap away
from the sun is in its own shade (more so as the sun gets low), and their thin sunward edges are lit through. They are still shells, not a volume: inside the layer you see sheets. Haze and
fog are the same air with more dust and damp in it, lit from every side the thicker it is, so the sky, the distance,
the colour of sunlight and the plants all change together. Fog lies on the ground where you are, at any height, and
you can fly up out of it. Plants are hazed with distance as the ground is. Rain darkens the ground and falls as
streaks over the picture; snow whitens ground that is not steep and the tops of plants, and falls as flakes. Both are
drawn on the screen, not in the world: nothing lands, pools or drifts, and they fall everywhere under the cloud at once.

**Rivers and lakes.** A planet drains: its rivers and lakes are worked out from the ground itself, as hydrology
programs do it, on a grid of cells about 60 m across over the whole sphere (a worker, `planetworker.js`, does it in a
second or so when the planet opens; the ground is drawn without them until then). The pits are filled from the sea
inward (priority flood), each cell drains to its lowest neighbour, and the area flowing through each cell is summed
downstream. Where it passes about a third of a square kilometre, a stream begins; its **width grows with the root of
the area it drains** (0.6 m plus 2.2 m per square kilometre's root, so a stream of a few km² is about 4 m wide and a
river draining 100 km² about 22 m) and its depth with its width. Its course is a smooth curve through the cells' middles,
**meandering** where the land is flat (pushed a quarter of a cell to either side of its line) and straight where it falls
steeply, tributaries join their river, and the river runs into a lake or widens into an **estuary** at the sea. Each
river knows which way it flows and how fast (Manning's formula, from its depth and the fall of its bed: a lazy lowland
river under 1 m/s, a mountain stream several), and where it falls steeply it runs in **rapids and falls** of white water. **Lakes** fill the basins: wherever the
filled level stands more than 15 cm over the ground, the water lies at the basin's spill level, out to its rim; a pit of
a few cells is not a lake (the river runs through it), and how full a lake stands depends on its water (below). Rivers are cut
into the ground (their bed under the water, their banks a hand above it, the valley sides no steeper than 0.3 down to
them) and a lake's rim is kept above its water. **A lake's outline** is a smooth curve over its cells (a quadratic
B-spline of which cells are lake: not the cells' stair, nor a step that falls between a tile's points), and its bed
shelves down from that line, gently and then steeper, so the water deepens from nothing at the shore; outside the line
the rim rises from the water's level to a hand above it over a few metres. Shaping the ground (Raise, Lower, Level, Undo, Clear all) drains it again.
**Where a river meets standing water** it comes down to that water's level: over the last 0.6 m of ground above the sea
(or above the lake it runs into) the river's own level is eased down to the sea's, so it arrives at the shore level with
it and is the sea from there on, its bed's cut dying out as the water deepens over the next metre and a half; its low
banks stop at the shore and are not built out into the water. A lake's rim is not built across a river running into it;
where a river runs out, the rim is the lake's sill and the water spills over it in the river's bed, a hand deep. The
water's colour passes from the river's to the sea's or the lake's between the mesh's vertices, with no line where they
meet. Near the eye the shore of a river is found from the distance to its bank as well as the height above its water
(so the edge of a lowland river, whose banks are nearly level with it, does not follow the mesh in steps), the bed is
lit as level ground (not by the few facets that cross it), and a river's vertices next to dry land take much of that
land's colour and ground (darkened, as wet ground is), so the bank is mostly the land's own down to the water.
**Valleys worn by the water.** The ground is not only drained but **eroded** along its drainage, as water and time
would have worn it. Wherever more than a fiftieth of a square kilometre drains through a cell (gullies, well before a
stream begins), the ground is cut down by **stream-power incision**: deeper the more area drains there (to its 0.4
power) and the steeper the fall, at most 60 m, and never deeper than the ground round it stands, so a plain gets
shallow swales and the mountains deep valleys. The floors are worked out downstream first, so **a valley's floor never
rises downstream**: it runs down to the sea or its lake without a pit. Each valley has a **floor**, wider where a large
river wanders over gentle ground (a **floodplain**: on level ground about eight times the river's width, so it grows
with the river; up to half a cell), and **sides** up to the ground, steep and
V-shaped in the hills, gentle in the lowlands. Rivers run on these floors. Where a stream's floor runs out to the
sea within half a metre of its level, its last stretch is **drowned**: cut below the sea (by up to a metre or more at
the coast, less upstream, none past four to ten cells inland or within a few cells of a lake's outlet), so the sea comes
in over the floor as an estuary as wide as the floor. A lake whose bed dips below the sea's level keeps its own water
there (the sea is only where the ground is below 0 m and no lake stands over it). Where a steep stream or gully comes out on
gentle ground (falling more than 12 % above, under 4 % below), it lays down an **alluvial fan**: a low cone up to 6 m
high. The valleys show from closer than about six cells (fading out beyond, as the rivers' cuts do), and everything
that sits on the ground (plants, stones, roads, the vehicle) follows them.

Each cell's area is its true area on the sphere (a cube face's cells near its corners are smaller than those at its
middle, by up to a factor of about five), so a stream starts at the same drained area anywhere. A basin in a dry climate is a
salt pan only if little water reaches it: one fed by a large river stays a lake.

**A lake stands where its water balances (1.71).** Each lake is reckoned as a ledger: what its basin gathers (the rain
on it, by how wet the climate is, and what its rivers bring from lakes above) against what the sun takes from its
surface (more in a dry climate, none in a wet one). A lake that gathers more than it loses fills to its sill and spills
over it: an **open** lake, its river running on. One that loses more stands below its sill, at the level where the two
are equal: a **closed** lake, with no outlet, its water salt. A closed lake that holds little against what it could hold
is **seasonal** (wet in the wet season), and one that holds almost nothing is a **salt pan**, its basin a white floor. A
closed lake sends nothing downstream; the basin's ground below the spill is drained into it, and the order the water
is worked out in is kept downstream-first however the basins change. Each lake's ledger (`lakeLedger`: what comes in,
what is held, what is lost to the sun, what goes on) is in the planet's water; the Geology and environment panel names a
lake's kind. A wet planet has almost no closed lakes; a dry one has many, and salt pans.

**The rivers' finished profiles.** After the valleys and fans are made, every river is checked against the ground it
ends up on: **no water climbs** (each piece's level falls or holds downstream, a tributary meets its river at or above
the river's level), no valley is cut below a lake's water beside it, and no lake's rim is built across a river passing
well below the lake. A fan or flat is raised at most 6 m. Inside a lake the bed is held below the water at every level of
detail, so the same islands show near and far.

**Reach character (1.71).** Each river's reach is classed by its fall and its wetness: **bedrock** where it falls
steeply (over 4 %: steps and rapids, large stones in its bed), **gravel** on moderate falls, **meandering** on gentle
ones (a wider valley floor, small stones), and **wetland** where it is gentle and the ground wet and its drained area
small (reedy, nearly stoneless). The River Rock Lab's bed and bank stones follow it. Streams begin by **slope and area
together**: on steep ground a smaller drained area makes a channel (up to half the area on flat ground), so steep
hillsides carry their heads higher.

**The ground beside the water (1.71).** On gentle ground beside a meandering or gravel river, within a few of its widths
and a couple of metres above its water, the land is **floodplain** (grass and scattered floodplain trees); along a
wetland channel, and on the wet low shores of a lake, it is **marsh**. Both are new biomes of their own, laid out as such
in a landed square.

**Mountain surfaces.** High ground is bedded: where a mountain rises, its slopes break into **terraces** of harder
strata (steps a few metres to tens of metres high, by the planet's relief, level and a little wavy), with steep risers
between flatter treads, so ridges stand in tiers. Each point of the ground knows how steep it is, and the globe draws it
so: past about 40° a **cliff** of bare rock, banded by its beds, cut by joints and broken into blocks (lit by its own
bumps; near, the rock photograph laid over it from all three sides); between about 25° and 35° on high or bare ground a
**scree slope** of grey stones lying at their angle; and in patches across the rocky high ground, below the cliffs,
**boulder fields**, each stone lit by its own rounded top and spotted with lichen.

**The water** is drawn in two passes near you — the bed under the water first, the surface over it once all that stands
in it is drawn — and in one farther off. Its colour is what the water scatters and what comes up from the bed through
it, by how far the light goes in the water, with the sky reflected on it by the angle (Fresnel) and the sun's glint.
**Fresh and salt water differ**: the sea is clear and blue, with long swell; a lake is darker and browner, with short
wind ripples; a river is the most turbid, with quick small ripples. The waves are several trains with a drifting chop
over them, fading as they get finer than a pixel; the sea foams on the shore, and **surf** runs in lines toward the
beach, steepening and breaking as the water shoals; a **river's ripples are carried downstream** at the river's own speed
(glassy where it is slow, choppy where it is fast) with streaks of foam on its rapids; under shallow water the bed shows the
light rippled by the waves over it (caustics): thin lines bent by slow noise, in patches, fading in over the first
hand of depth and gone where a pixel is wider than the lines (from the air they would only shimmer). The water **bends the light**: the bed is drawn where it is seen to be,
raised to about three quarters of its depth straight down and shallower still at a slant (as it truly lies only from
under the water), and it wavers as the surface over it moves. The shoreline is exact from orbit and from the beach. Polar seas freeze.

**The sea bed** has its own biomes: **kelp forest** on rock in cool water down to about 25 m, its olive fronds rising
as tall as the water is deep (to 15 m) and swaying, and **eelgrass beds** on sheltered sand a few metres down, long
ribbons in meadows; both are drawn as the grass is, near you. **Mangroves** stand on hot, wet, flat coasts, from about a
metre under the sea to a couple of metres above it (a red mangrove, *Rhizophora mangle*, many-stemmed on stilt roots,
in `veg/trees.js`); they can be painted, and they grow in the streamed forest as well. Lakes, rivers, kelp and eelgrass
come from the ground and cannot be painted.

**The plants** are grown round the viewer and nowhere else: below about 500 m, the ground within 300 m is planted in
tiles about 48 m across from the biome there, a few thousand to twenty thousand plants at a time, and the tiles left
behind are dropped. There is no budget for the planet, only for what is near. Within 130 m they are the engine's own
plants: the trees and shrubs of `veg/trees.js` with the foliage atlas, at three levels of detail by distance, and
within 42 m the ground between them carries grass, sedge, forbs, heath and stones. Each biome has its list (boreal:
red and black spruce, balsam fir, tamarack, white birch; temperate: sugar and red maple, yellow birch, hemlock, white
pine; tundra and steppe: stunted spruce or jack pine over heath shrubs; and so on). One model of each kind is grown
when a planet is first opened, over a second or two; every plant of that kind is a copy of it, turned, sized and
tinted. Farther off, and until the models are grown, the same plants stand as simple shapes in the species' colours.
**Detailed plants near you** in the panel turns the engine's plants off, for a lighter picture.

**Tree variants.** As in the Studio's forest, no two neighbouring trees need be the same model: each kind of plant on the
globe (the near plants and the streamed forest alike) is drawn as three models, with the Studio's own seeds and growth
forms for that species and stage (app.js `VEG_FOREST`: the first of its variants, then ones of other forms, such as open,
spire, slender, forked or crooked; a kind given a form here, open or stunted, keeps it). A tree's variant is a draw of its
own (the forest's cells file their trees by archetype and variant, `forestlayer.js` `VARIANTS`). The first model of
each kind is grown at the start; the other two only once a plant of that kind stands near, one at a time, in the
Studio's plant worker (`veg/worker.js`, off the page, the same trees bit for bit), the first model standing in until
they come. Far off, every variant of a kind is drawn by the same picture.

**Grass** grows by itself wherever the biome has it (meadow grass on grassland and savanna, hair-grass under open
forest and on steppe, sedge on tundra and in wet forest, marram on beaches): the blades of `grass.js`, the explorer's
own, made in small tiles round the eye in three rings (every blade to 8 m, thinner and wider out to 64 m), bending in
the wind, drying where the climate is dry, and absent from steep ground. It is drawn below 45 m and only with
**Detailed plants near you** on. **Close to**, the shrubs are the engine's species models at their finest two levels
(the round stand-in bushes are gone), the understory of a streamed forest is planted from the same lists, trunks
carry the engine's bark photographs with their relief, and the ground, leaf and bark pictures are filtered so they
stay sharp at a low angle.

**The biomes.** Beside the northern ones (ice, tundra, boreal and temperate forest, steppe, grassland, desert,
savanna, tropical forest) a planet has **alpine meadow** (cold because it is high, not because it is far north), **dry
scrub**, **cloud forest** on wet tropical mountains, **red badlands**, **salt pans** and **lava fields**; and, in a
few regions of each planet, **strange country**: a **crimson forest**, a **violet veldt**, an **azure wood**, a
**golden steppe** and **glass barrens**. The **cactus desert** is the hot desert with a little summer rain (between
the bare desert and the red badlands, and the warmest of the temperate deserts): **saguaros** standing apart, young
columns and old ones with up to five arms that leave the stem near level and turn up beside it, **barrel cacti** and
**creosote** bushes between them, over gravel and sand. The cacti are not grown from a branching skeleton: each is a
ribbed column with a rounded top (`veg/trees.js` cactusSkeleton, meshCactus), and far off a saguaro stands as a simple
column with two arms. It is the last biome in the list, so saved paint and edits keep their biomes. Strange country is grown from the engine's own plants, with leaves and grass
in its colour, near and far; nothing about its plants is modelled beyond that. All of them can be painted with the
brush. A planet made before this version keeps its shape and seas, but some of its land is now one of the new biomes.

**Farmland, desert and the biome mix.** The paint brush (in the Studio, on islands and on planets) has an
**Agriculture** group — **hayfield**, **row crops**, **corn**, **grain**, **plowed field**, **fallow field**,
**orchard** (apple trees on a 6 m grid) and **vineyard** — and a **Desert** group — **desert**, **sand sea (erg)**,
**stony desert (reg)** and **desert scrub**. Crops grow from the grass layer in drills (grain in close rows, corn and
row crops 0.76 m apart, vines 2.6 m apart); plowed ground shows furrows. They are the last biomes in each list, so
saved paint keeps its biomes. On the Ecology tab, under the ring, the planet's biome shares can be edited the same way
as an island's: change a share, remove a biome or add one, then **Apply**. Seas, lakes, rivers and sea ice keep their
place; the land is shared out by niche (wet, dry, high, steep, coastal, warm), in patches, with farmland in fields.

**A walking figure.** Walking the globe, **Figure** (FIGURE & VEHICLE) puts one of the explorer's rigged characters in your
place (`figure.js` reads and poses it; the globe draws it): the **Trail rider**, **Tung Tung Tung Sahur**
(`figures/tung_sahur.glb`, a carved wooden log with a beater: 19 joints, about 36,000 triangles, drawn 2.2 m
tall), the **Stormtrooper** (`figures/stormtrooper.glb`, 1.83 m tall), **Obi-Wan** (`figures/obi_wan.glb`, 1.82 m),
**K-2SO** (`figures/k2so.glb`, 2.16 m) or the **Hooded character** (`figures/hooded.glb`, 1.8 m; see the explorer's Figure, below). The view is then from behind and above the figure, turning about its head, and is kept out of the ground behind
it; where you are — the ground loaded, the grass, the working square — is where the figure stands. It turns to face the
way it moves, and its walk is paced by the ground covered. Its materials are flat colours (a textured one is the mean
of its texture), as in the explorer. **None** is the view from your own eyes. **Figure view** chooses how far
behind it the view stands: **Far** shows the figure whole with the ground round it, **Near** brings it into the
foreground, seen over its shoulder. The explorer's Move tab has the same choice for its walking figure.

**The ground** near the eye is photographed. There are ten materials: the biome's own (grass, heath, leaf litter,
needles, rock, sand, lichen) and three the land itself calls for: **soil** (wet hollows, stream banks, the sediment
along rivers), **gravel and scree** (below cliffs) and **bedrock** (steep and convex rock, with its strata). Each has its own
scale in metres, a height map and a normal and roughness map, all made from its photograph when the globe opens (its
lighting taken out first, so a photograph's shadows do not lie across the sun's). Where two meet, the higher wins (stones
stand out of sand, grass grows through litter), with a ragged edge. The biome's colour tints the organic materials
and hardly touches rock or sand, so stone looks like stone in any biome. The photographs fade out where a pixel
covers more than about a third of a metre of ground (see *Materials across distance*, below), into their own average
colour, so the ground's colour does not change as it goes.

**The lie of the land.** Every tile vertex carries four masks, made with the tile: **convexity** (shoulders and
hollows, measured at a fixed 16 m, so it does not change as the tiles do), **wetness** (hollows, stream banks, rainfall),
**talus** (rock fallen from a cliff, carried downhill from it and gathering at the foot of the slope) and **sediment**
(along rivers). They choose the materials, darken and gloss wet ground, and take roughness from the material under
them. Under forest the ground is in the canopy's shade, with sun flecks, by how closed the canopy is.

**Land cover.** One query, `world.cover(direction, biome)`, answers for every layer: the trees grown near you, the
streamed forest, the colour of the canopy from orbit, the forest floor, its shade and the grass. Openness, Forest
density and Forest (above) change it, and can be changed in the globe's **PLANTS & GROUND** menu without remaking
the planet: the ground, the rivers and the roads stay; only the cover is drawn again. Far away, a forest's colour
darkens with how dense it is. **Trees and forest**, in the globe's **PLANTS & GROUND** menu, is a
master switch: off, not a tree anywhere (Forest at *No trees*; shrubs, cacti and grass stay); on again, the forest
comes back as it was set (*On* or *Off*).

**Detail, near and far.** The ground's detail is continuous: each finer octave of its noise fades in as you come
down, rather than switching on at a height; a tile that replaces its parent starts at the parent's shape and eases into
its own (geomorphing), so the ground does not jump; a tile once split stays split a little further out (hysteresis), so
it does not flicker between levels as you hover; the level of detail allows for the size of the screen. River beds and
road grading fade in with the detail instead of appearing at once.

**Materials across distance.** Each material is drawn at three scales that last at every distance:

| Scale | Size | What it is |
| --- | --- | --- |
| Micro | 0.02–0.5 m | the photographs' grain, laminae, cracks |
| Intermediate | 2–20 m | beds, slabs, joints, pockets of soil, the breakup of the edges between materials |
| Macro | 30–200 m | formations, weathered zones, broad changes of colour |

Each piece of detail fades by its **footprint**, the ground one pixel covers (from the screen-space change of the position,
so a slope seen edge-on counts as far): a feature of size λ is drawn in full where λ / footprint is over 6 and not at all
under 2. A faded feature becomes its own average, not black or white: noise goes to its mean, a threshold to the share of
ground it would have covered, a crack to the darkening it would have made on the whole, and its bumps go with it, so far
ground is the average of near ground, and nothing shimmers as it moves. The photographs fade between 0.25 and 0.42 m a
pixel, into their linear averages; the material shares, the biome's tint and the colour's large changes do not depend on
distance at all. The tiles' rock shares allow for the steep ground finer than their mesh (`subSteep` in `planet.js`,
fitted to three planets), so far mountains are as rocky as they are close to; the share bytes are blurred once over 3 × 3
vertices (keeping their mean), so a material's edge is not the shape of a triangle.

**Rock** (`rockFace`). A regional geology, the same on every tile: beds follow height, bent by noise of 1.7 km and 430 m,
at four sizes (formations of 22 m, ±12% at 7 m, beds of about 2.6 m, uneven, laminae of 0.45 m), with thin partings and
a few harder beds standing out; two sets of joints, 9 m and 13 m apart, each a family of great circles about an axis
chosen from the seed (so they run the same way over a whole mountain), open in groups (patches of 230 m), the blocks
between them a little lighter or darker; weathering in zones of 40 m and streaks down the face; gullies and hollows
darker; ledges (rock that faces up) holding soil and green. The colours stay close to the rock's own grey.

**Edges between materials.** The shares from the tiles are broken up by noise at 24 m, 6 m and 1.3 m, each share drawn as
patches whose area is the share (so the average is kept), sharp where they can be seen and blending into the share where
they cannot; then renormalised, and blended by the photographs' height maps near the eye. Water, roads and paint still
decide. The tiles' detail does not change any of it.

**Sun shadows near the eye.** Within about 140 m of a point ahead of you, the ground, the trees and the engine's plants
cast shadows from the sun (a depth map from the sun's direction, 1536 pixels square, 2048 at Enhanced quality, about
18 cm a pixel, moved in whole pixels with the eye, softened with four filtered samples). They fade out toward the map's
edge, from 150 m above the ground to 250 m, and at sunrise and sunset. Under the trees' shadows the ground's own
painted canopy shade gives way to them.

**Quality.** *Standard* (the default, for the iPad) draws all of the above. *Enhanced* also samples the photographs with
random rotation and offset across the ground (three samples blended), so they do not repeat, and draws a larger shadow map.

**Ground debug** (in the panel, folded): a view of the **albedo** alone, the **normals**, the material **shares** in false
colour, the **tile levels** or the **sun shadows** (white lit, black in shadow, blue-tinted where the map reaches); and switches to turn off the photographs, the normal detail, the strata and joints, the
macro colour, the edge breakup, the intermediate colour, the shadows or every plant. **Benchmark ▸ Run** flies a fixed
route and gives the frame times (median and 95th percentile), the time on the main thread, the canvas size and the GPU.

| Constant | Value | Where |
| --- | --- | --- |
| feature visible | λ / footprint from 2 (none) to 6 (all) | `vis` in TER_FS |
| photographs | full under 0.25 m a pixel, gone over 0.42 m | `texK` |
| strata | 22 m, 7 m, 2.6 m, 0.45 m; partings 0.05 m | `rockFace` |
| joints | 9 m and 13 m apart, open in 230 m patches, 0.12–0.42 m wide | `joints` |
| edge breakup | 24 m, 6 m, 1.3 m | `groundMat` |
| steep below the mesh | at most 0.3 of level ground, 0.6 in all | `subSteep` |
| shadow map | 140 m either side, 1536 / 2048 px; up to 250 m above ground | `SH` |
| river grid | about 60 m cells; 96 to 384 to a face's side | `hydrology` |

**Rock formations (`planetgeology.js`, made by `lithos.js`).** A planet's geology is part of the world as it is made: it
follows from the planet's seed alone, so the same planet has the same rock in the same places, with nothing stored.
The planet is divided into broad **provinces** — granite shield, metamorphic belt, red sandstone, sedimentary basin,
limestone platform, slate and schist, volcanic ground, quartzite — by low-frequency noise over the sphere, leaned by the
land (lava fields are volcanic, red badlands red sandstone, glass barrens quartzite, cold mountains granite or gneiss).
**Where rock shows** is decided per ~200 m tile: crags on steep slopes, outcrops and tors on knolls and shoulders, far
more in bare country (rock, badlands, lava, alpine, tundra, desert) than under forest, and never in water, on a beach,
on ice or on a road. Each is one of the Geological Studio's LITHOS recipes chosen for its province and its place — a
columnar basalt escarpment, ledged or faulted sandstone, a jointed granite tor or a roche moutonnée, a limestone
pavement, frost-shattered slate, folded gneiss — sized to what the ground shows (a crag stands 2–6 m out of the slope,
a tor 1.5–5 m), with its own seed. A crag is made in a frame tilted toward the slope's normal, so it breaks out of the
hillside rather than standing on it as an upright block; it is set into the planet's true ground (a heightfield sampled
along that frame's up, the sphere's fall included). They are made within about 650 m of the eye (420 m on a phone) by a
worker (`lithos-worker.js`), drawn in three levels of detail in their own colours (toned to the planet's ground), lit
and shadowed with the rest; walking, a low ledge is stepped onto and stood on and a face higher than a step stops you.
**Rock formations** in the panel switches them off. Not modelled: a vehicle drives through them, trees are not kept off
them, and the ground's own colour does not yet follow the province's rock.

**Geology and environment (experimental, `planetenv.js`; Panel ▸ Geology and environment).** Off by default; with it off
the planet is exactly as it was. A **Diagnostic** colours the ground by one attribute (province, bedrock lithology, bedding
dip, fracture, erodibility, regolith, surficial material, exposure, drained area, height above drainage, depth to water,
wetland potential, soil drainage), with a legend and a **point inspector** for the middle of the view. **Structural
geology** makes the rock formations follow a structural framework (provinces from the relief, not the biome; each formation
the bed it stands in). **Hybrid D∞ routing** splits hillslope flow between two neighbours on the sphere's own cells. **Geology shapes the valleys** cuts weak rock deeper and resistant rock less; **Landscape evolution** wears the
ground down for a few steps (stream power by rock, hillslope creep, a prescribed ice proxy, sediment into basins, with a
volume ledger); **Biomes follow the geology** keeps lava fields to volcanic ground. The point inspector follows a marked
spot; the map draws the chosen diagnostic and saves it as a PNG; a square landed with the environment on carries it, so a
new rock exposure there is the planet's bed. The
water and soil attributes are proxies from the planet's own ground, climate and drainage, not measurements. Adapted from
STRATA v4; see `docs/STRATA-INTEGRATION.md`.

**Geology and water on the start screen.** The planet chooser's **Geology**, **Climate** and **Hydrology** tabs hold
province size, folding, volcanism, rainfall, permeability and landscape evolution as sliders, and the four switches above
(structural geology, hybrid routing, rock shapes the valleys, biomes follow the rock). They are the planet's own settings:
kept with it, carried into any square landed on it, and the same switches as the globe's menus. **Preview** draws the disc
as the planet, the planet with its rivers, or any diagnostic layer, so the settings can be judged before the planet is
opened; water layers work the rivers (and, with evolution on, the wearing down) out coarsely first. At their defaults the
planet is made exactly as before.

**Watercourse classes** makes streams begin from small drained areas (weighted by how wet the climate is, as all the
planet's thresholds are), in three kinds, each from an area set beside it: an **ephemeral** drainage from 1 ha (a channel
cut in a valley of its own, its bed dry: it runs only after rain), an **intermittent** watercourse from 5 ha (shallow water
down the middle of its bed, half its depth below the bank-full level) and a **permanent** watercourse from 10 ha (a river,
water across its whole bed). All three can be changed (half hectares, 1–500; ephemeral ≤ intermittent ≤ permanent, and 0
leaves out an ephemeral or intermittent class). **Widths ease** from cell to cell: a stream's width at each end of a
piece is the mean of its own and its neighbour's on the main stem, so a river widens over a cell where a tributary comes
in; a valley floor's width is eased along the flow over four cells and held at both ends of a piece; and both vary along
the way by a slow noise some 150 m across (±15 % the stream, ±25 % the floodplain). A dry bed keeps its stones: the
River Rock Lab's bed stones lie dry across an ephemeral bed and the outer bed of an intermittent one, its bank stones
reckoned from the bed's bank-full level. Off, a stream begins at a third of a km² and is always permanent. No
threshold is under two of the hydrology's cells: on a planet of 10 km a cell is about 60 m, so 1 ha holds; on the largest
planets the floor is higher. A landed square takes in the intermittent and permanent streams, not the dry beds. **Dendritic drainage**
makes the streams join into branching trees. Steepest descent alone sends the paths down an even slope side by side to the
sea; with this on, (1) each cell drains to one of its lower neighbours chosen with some chance, weighted by the fall (so
the paths wander and meet, as random walks down a slope do), and (2) three times over, each channel's valley (deeper and
wider the more it drains) is taken into account, so a larger channel takes in the smaller ones running beside it as
tributaries. On a 10 km planet with streams from 1 ha, about a fifth fewer streams reach the sea or a lake on their
own, and each has half again as many tributaries. Roads still bridge only the streams as made.

**Clouds from orbit.** Seen from high orbit the cloud cover fades away (between two and four cloud heights above the
ground), so the whole planet shows; **Clouds seen from orbit** in the weather settings keeps them.

**Stones and boulders (`rockgen.js`).** Within 110 m of the eye the ground carries real stones, each a mesh made by
`OzoneRockGen` (the technique follows the MIT-licensed Rock Generator, bamyazi.github.io/RockGenerator; its notice is in
the file's header). A stone starts as a superellipsoid on an icosphere, is cut by fracture planes and chips (a soft
minimum, so the edges are rounded by the kind's roundness), then given lumps, ridged cracks, pits and, for layered
kinds, bedding grooves. Each comes at three levels of detail (1280, 320 and 80 triangles), one unit across, set partly
into the ground, with ambient occlusion in its hollows and underside. Kinds: **boulder**, **block**, **slab**,
**rubble**, **cobble** (water-worn, no cuts), **shelf** (a bedded ledge) and **spire**.

Where they lie is decided by `site()`, from the ground tile's own masks (cliff, scree, talus, boulder field), slope,
convexity, the height above the nearest water and the depth under it:

| Site | Where | Kinds | Size |
| --- | --- | --- | --- |
| talus | at the foot of cliffs | block, rubble, boulder | 0.25–3.2 m |
| ledge | on cliff edges (mask 0.3–0.75) | shelf, slab, block | 0.6–3 m |
| scree | scree slopes | rubble, block, slab | 0.15–1.2 m, dense |
| outcrop | convex ridges over 12° | shelf, slab, block | 1.2–5 m |
| riverbed, bank | in and beside rivers | cobble, boulder | 0.12–1.6 m, wet, algae below the water |
| beach | sea shores | cobble, boulder | 0.12–1.4 m, wet |
| underwater | to 6 m deep | cobble, boulder, block | 0.2–2.2 m, algae |
| scatter | open ground everywhere else | by biome (below) | by biome; in fields |

**Open country.** On open ground the stones are those of the biome, and they lie in **fields**: a slow patchiness over a
few hundred metres, so most of the land has a few and some of it a great many (up to one stone in 30 m², and the
fields' stones are larger too). Open biomes carry far more than forests:

| Biome | How many (× forest) | What lies there |
| --- | --- | --- |
| tundra, alpine | 4–5 | glacial erratics: large rounded boulders up to 3.4 m, frost-shattered blocks and rubble |
| savanna | 3 | granite tors: rounded boulders up to 3.8 m, half of them heaped together (kopjes) |
| steppe, chaparral | 2.5–3.5 | slabs and blocks of layered rock, some boulders |
| desert, badlands, gold, glass | 3 | angular blocks, slabs, rubble and a few wind-cut spires |
| volcanic | 4 | rough rubble and blocks |
| grassland, heath, violet | 1.8–2.4 | a few low boulders, half buried |
| forests and the rest | 1 | a few boulders, mossed |

No two stones are the same: each is stretched, squashed or flattened along its own axes, tipped a little, and the large
ones are **set into the ground** (up to a third of their height in grassland, less in the desert). Many lie in
**clusters**: a large stone with two to seven smaller ones of the same rock round it, its fragments or its pile. Their
tint follows a slow **lithology** field (one district's rock is paler or redder than the next), and moss varies from
stone to stone. **Rocks and boulders**, in the **PLANTS & GROUND** menu, turns them all off
(none drawn, none stood on; kept between visits). Stones are laid again wherever the ground changes (when the rivers and valleys arrive after the planet opens, or where you reshape it), so none is left in the air.

None lie on cliff faces (over 50°, or cliff mask over 0.75) or deeper than 6 m. Stones are drawn instanced (four
variants of each kind, in tiles of about 64 m), with the ground's rock photographs projected three ways, moss on
their tops in damp biomes, algae and a wet sheen at the water line, snow, and the sun's shadows (they cast them too).
Near the ring's edge they sink away rather than pop. In Walk you can stand on any stone over half a metre. The old
small rocks in the plant cover of badlands, glass and rock biomes are replaced by them. **Ground debug ▸ stones**
turns them off; `OzonePlanetView.stones(n)` lists up to n of them (latitude, longitude, size, kind).

The Studio's own *Rock* species now uses the same generator (boulder, block, rubble and slab, three levels of detail).

*Limits:* the car drives through stones; the meshes are made on the main thread, a few each frame, not in a worker.

**Work on the planet.** The panel's tools act on the globe itself, in any way of travelling, from orbit or on foot:

| Tool | What a drag does |
| --- | --- |
| **Paint** | Lays the chosen biome on the land under the brush: its ground, its plants, its colour from orbit. The brush's edge is ragged, like the planet's own. |
| **Raise / Lower** | Lifts or sinks the ground under the brush, most at its middle. Ground sunk below the sea floods. |
| **Level** | Draws the ground toward the height where the stroke began. |

The brush is 3 m to 3 km across (no more than a quarter of the radius); its outline follows the pointer on the ground.
While a tool is chosen a drag works the ground, and right-drag or Shift-drag turns the view. **Undo** takes back the
last stroke, **Clear all** everything. The strokes are kept in this browser, by planet (seed and settings), up to
6,000 of them; the planet opened again is as it was left, and a square landed on worked ground has the new ground and
biomes.

**Streamed forest (experimental, off by default)** — `forestlayer.js`, `forestworker.js`. Tick **Streamed forest** in
the planet's panel (or open the page with `?forest=1`) and the plants above are replaced by a forest built the way
large open worlds do it, so that a tree is the same tree from the ground to orbit:

- **Forest tiles** describe patches of ground, not trees: four linear bytes a texel (R density as the chance a candidate
  is kept; G and B together the two kinds of tree, five bits each, and the chance of the second kind in six; A a size factor, where a tree's height
  is its kind's nominal height × (0.35 + 0.9 × A/255) × (1 ± 0.14)), with a separate byte saying whether there is data
  at all. Species pairs are read exactly, never filtered or averaged. Coarser tiles are sampled at their own scale.
- **Seed cells** are fixed on the ground (about 192 m; 245 m on a 10 km planet, whose cube faces divide by powers of
  two), each 64 × 64 candidate *lanes*. A lane's whole-number address and the planet's seed are hashed, separately,
  for its place in the lane, whether it is kept, its kind, height, turn and tint. Tile level, eye position and loading
  order never enter, so zooming, reloading or revisiting cannot move a tree. Density is corrected for the ground a
  lane covers, so the cube's stretch does not thin the forest. Trunks stand along the planet's "up".
- **Tiers** are chosen by a tree's height on the screen in canvas pixels, `height / (2 · distance · tan(fov/2)) ×
  canvas height`: 500 px and over the full model, 200–500 the light model, 3–200 one picture on a quad, under 3 the
  ground's colour only. Each kind has three views, taken here from its light model: from the side, from 45° up and
  from overhead (each tree changing over at a slightly different angle). Each view is kept as colour and as facing, so
  a far tree is lit by the planet's sun at its hour and under its weather, as a near one is. One side view serves
  every compass direction: a far tree does not show a different side as you go round it.
- **Where it runs.** WebGL 2 has no compute shaders, so cells are made in a worker (on the page if a worker cannot
  start) and drawn instanced, 32 bytes a tree, a far cell in one draw (each tree kept or left out by its own size on
  the screen, in the shader), under fixed caps (cells in reach, trees drawn, cells being made, uploads a
  frame). Past a cap the ground's canopy colour stays. Cells left behind are freed; nothing is kept for the planet.
- **DEBUG** beside the tick shows seed-cell outlines, the texel under the eye, counts by tier, and colours by tier or
  by placement. `OzonePlanetView.route()` in the console flies a fixed ground-to-orbit journey and returns frame times.

The trees are **modelled placements, not surveyed trees**. On the planet their density and kinds come from its biomes
(painted ones included), which is also what colours the ground, so the three views agree. `forestlayer.js` also holds an
offline, formula-made Acadian fixture (stands in tenths, a lake, an open bog, a treed bog, a brook swamp, a cut, a
strip with no data) used by `test/forestlayer.test.js` to hold the rules for water, wetlands and missing data. The
planet is invented, so its forest is not meant to match any real place: it reuses the engine's existing species as
stand-ins. Grass, forbs, heath, shrubs and stones grow between the trees near you, as without it. With the streamed
forest on, the ground's canopy colour follows the same stands the trees come from (darker where conifers lead, lighter
under hardwoods), so the forest too far to draw as trees shows the stands it would have.

**Landing.** The outline on the ground is the **working square**: where the view is centred in orbit, where you are
when flying or walking, or the spot you marked by clicking the globe (Esc clears the mark). **LAND HERE** cuts that
square (250 m to 4 km a side, and no more than 0.8 of the radius) out of the planet, laid out flat with distances and
bearings from its centre kept true, and opens it as an ordinary project: hydrology and channels are modelled on it, the
sea (where the square or its surroundings reach it) is water at 0 m, and its biomes are the globe's own, laid out to
be repainted: every cell of the square's paint is the planet's biome at that spot — the climate's, or what was painted
there on the globe — as the land cover has it (`planet.js`: `patch().layout()`, with `LANDED` saying which of the
engine's biomes each of the planet's is laid out as). The ground beyond the square is the planet's own, drawn to the horizon. The square is
listed in the recent areas as *Square of a planet*; a project keeps only the planet's settings and the point, and the
square is generated again when it is opened. The **◍ GLOBE** button in the top bar goes back to the planet, over the
square.

**The same rivers and lakes in the square (1.71).** A landed square's rivers are the globe's: each keeps its reach id
(so the river named on the globe is the one in the square), its lakes keep their ids and levels, and a river that comes
into the square brings what it drains beyond it — the square's own hydrology is given that drained area where the river
enters, and carries it down. Without that, a river entering a 1 km square would drain only the square and its halo. The
hydrology panel says how many of the planet's rivers were kept by id and how many bring their area in.

Limits, plainly: what is done to a square (earthworks, paint, placed objects) is not drawn back onto the globe, and
work on the globe is kept in the browser it was done in, not in a project file. A square landed before the globe was
worked on keeps its stored biome paint until it is repainted. Nothing can be placed on the globe (objects, roads,
buildings: land a square for those). A square
landed before 1.53 keeps the northern biomes it was given then, for the same reason. The
engine has a **Desert**, a **Tundra** and a **Dry grassland** (steppe, savanna) of its own for the planet's, in the
brush's list like any other; its other biomes are the northern ones of Atlantic Canada, so the rest of a square takes
the nearest of them — spruce–fir where the planet is boreal, mixedwood for temperate forest, hardwood for the tropical
and cloud forests, meadow for grassland and alpine meadow, heath barren for dry scrub, rock outcrop for bare rock and
lava, bare ground for the ice cap (the engine has no snow to lay on a square), and the strange forests as the forests
they most resemble, in ordinary colours. From 1.54 a landed square brings the globe's
**lakes and rivers** with it: each lake stands as water at the planet's own level, and each river is traced as a mapped
stream and cut as a channel, beside the valley streams the explorer's hydrology works out for itself (a square landed
before 1.54 keeps the water it was given then until it is landed again). Its plants are the engine's northern species, which stand in for
the tropics' and the desert's as well: a tropical forest here is tall maple and birch, not palms. Colours on the
globe are per tile vertex, so biome edges are soft from orbit and sharpen as you come down.

**From orbit**, a far tile's colour at each point is the mean of five places round it, so a biome's edge is a gradient,
not a staircase of cells; and the ground carries detail at every scale down to what a pixel covers (kilometre mottling,
drier and greener country, bare rock on steep slopes, then fields and stands, then grain), each scale fading to its mean
as it gets finer than a pixel, so nothing sparkles. High up, the land is lit per pixel by relief finer than its mesh
(made of the same noise as its mottling, so ridges and their colour agree, and stronger in mountains), and its biomes'
colours are a little stronger. The sea's waves are too small to see from there, but they still roughen it: the sun's glint
spreads into a broad soft sheen, as on photographs of the Earth from space (lakes and rivers stay smoother). Seen from
space, the air round the planet's edge glows: blue on the day side, warm along the terminator, nothing at night, tinted by
the chosen atmosphere, fading in as you climb and gone near the ground. Behind it are two layers of stars, each star with
its own colour, and a faint nebula of two colours lying along a band of the sky, with dark lanes of dust in it; its colours
and the band's direction come from the planet's seed, so each planet has its own sky.

How it is made: `planet.js` is the planet as numbers (pure, tested in `test/planet.test.js`): `elev(direction, detail)`
from seeded 3D noise sampled on the sphere itself, so there is no seam or pole pinch; a climate from latitude, height and
moisture belts; the quadtree of tiles over a cube blown into a ball, with `lodTiles()` choosing them for a viewpoint and
`buildTile()` making one; and `patch()`, the flat square. `planetview.js` draws it in its own canvas and WebGL context
over the engine's, which rests meanwhile. From the console: `OzonePlanetView.open({ seed, radius, sea, relief, temp, ridge, sharp, open, dens, cover })` (ridge −1 rolling, 0 natural, 1 ranges; cover 0 forest, 1 no forest, 2 no trees),
`OzonePlanetUI.land(settings, lat, lon, size)`.

## Project modes

A project opens in one of three **modes**, chosen with the MODE cards when it is created and changeable at any time at the top
of the Vegetation tab. The panel shows only what the mode uses.

- **Procedural** — a forest grown on the site: species, structure and ground flora from slope, wetness, the DSM and the GIS
  layers. Its vegetation source is the procedural forest, the forest on DSM canopy heights or the LiDAR point cloud.
- **Ecological** — the **community forest**: the vegetation engine's ecology decides *what* grows — which plant community holds
  each place (one chosen, or *Mosaic by site*), and within it each species' share weighted by its habitat suitability there;
  the community's canopy and understorey densities and gap frequency set how full the stand is — and the procedural forest's
  structure decides *how* it stands (spacing by height, stand-age patches, gaps with regeneration, groves, growth forms,
  sapling models). Its ferns are the community's ground layer, each species drawn as itself, with the library's scanned ferns
  among them. *Community* and *Site fit* (how strongly suitability weighs) are in the Vegetation tab, and the species line
  lists the communities found. On terrain with a DSM it stands on the measured canopy. The streamed engine (editable plants,
  per-species sliders) is still there as the source *Plant communities · streamed, editable*.
- **Blank** — bare terrain to design on. Nothing grows until a biome is painted, and then only where it is painted (the
  painted ground grows as the procedural forest would); models are placed and scattered by hand. The **build toolbar** comes
  out along the bottom and the view switches to Orbit.

- **Wacky** — a modifier for any of the three, ticked when a project is created: the site is seeded with a mix from the wacky
  library (below), the same objects in the same places each time the project is opened. *Models ▸ Wacky objects over the site*
  turns them off and on, and works on the demonstration terrain too.

**The build toolbar** (`builder.js`; always out in Blank, with the brush (`B`), and from *Models ▸ Build tools* in the others) is
one bar with three tools, and shows the controls of the one in hand:
- **BIOMES** — the biome brush. The biome is a **dropdown** (grouped, with its colour beside it); with it the brush's **size**,
  **hardness** and **shape**, density, stand age, natural edges, and undo, redo, fill and clear.
- **SCATTER** — the same brush, dropping **models** as it is dragged: the chosen model, or with *Mix the whole group* any of the
  group shown, at an **amount** per 100 m² of ground covered, thinner toward a soft edge. *All at once* drops a number round
  the middle of the view (DROP) or spreads them over the whole square (SEED SITE).
- **PLACE** — click or tap the ground to place the chosen model.
- **UNDO** and **CLEAR** act on what the tool in hand makes: paint for BIOMES; placed models for the others (a scatter stroke
  is undone in one step).
- The **model picker** (SCATTER and PLACE): a group dropdown — stones, deadwood, ground plants, shrubs, trees, scanned plants,
  the wacky groups, your imported models — and that group's models as thumbnails drawn by the renderer itself, with a larger
  preview of the chosen one and its size. Choosing a model takes up PLACE unless the scatter brush is in hand.

**The wacky library** (`wacky.js`): about 150 objects that have no business in a forest, in six groups — eggs; garbage and
street furniture (dumpster, garbage can, wheelie bin, traffic cone, hydrant, phone booth, shopping cart…); household (toilet,
bathtub, couch, piano, vending machine…); food, mostly too big (donut, burger, pizza slice, toadstool…); animals (cow, moose,
elephant, giraffe, penguin, a giant rubber duck, a tyrannosaurus…); and oddities (snowman, gnome, crashed saucer, lighthouse,
disco ball, treasure chest…). None is a file: each is a few lines of solid modelling, built the first time it is wanted, in
flat colours from one shared palette texture (one draw each). They are placed, scattered and seeded like any model, are
drawn out to 1.1 km, and are solid to the vehicles. They are generated here, not surveyed, mapped or meant.


The start screen is the map picker with a **projects sidebar**:

- **Recent areas** — every area you have loaded, newest first: its name, size, how it is vegetated and when it was last
  opened. *Open* loads it; ✎ renames it; ✕ removes it from the list (nothing else is deleted). Moving a recent area's square
  makes it a new area.
- **＋ New project / AOI** — name the project, place the square on LiDAR coverage (the HRDEM hillshade shows where), choose how
  it is **vegetated** when it opens, and load it.
- **Explore the demonstration terrain** — the synthetic landscape.

Default vegetation for a new area: *Ecological plant communities* (the vegetation engine's mosaic by site), *General forest*
(species and growth form inferred from the site), *Forest on measured canopy* (trees where the DSM shows canopy, at its
height), *Open woodland and shrubs*, *Ground vegetation only*, or *Unvegetated*. It is a starting point: the Vegetation tab
changes it at any time. Areas are remembered in this browser (`localStorage`, key `ozone.aois`).

**Layers** on the start screen are read for the square once the terrain is up (so the scene is usable while they arrive):
OpenStreetMap buildings in 3D, the NS forest inventory, NS wetlands, NS roads and, optionally, NS Topographic Database building
footprints. The choice is remembered with the area; *Map ▸ GIS layers* changes and reloads them.

## The Studio workspace

The interface is arranged as the Studio mode of the core OZONE application (GPS2026felt) is: docked panels round the
viewport, a tabbed ribbon, and touch sheets on a phone (`studio.js`, `studio.css`).

- **Header** — the OZONE mark, the scene's name, the data source, **Open area** (the map of projects and HRDEM terrain),
  help, full screen and the workspace menu.
- **Ribbon** — nine tabs: **Home · Project · View · Terrain · Design · Vegetation · Water · Analysis · Atmosphere**, each a
  row of labelled groups. The Navigate group (walk · fly · orbit · drive) is on every tab. 1.70 brought sixteen tabs down
  to these: Navigate went into View; Paint and Models into Vegetation; Hydrology into Water; and Watercourse, Road,
  Waterbody, Geology and Earthworks into **Design**, which shows the tools of one design mode at a time (below). A tab
  kept from before opens its new home. A ribbon button presses the control it stands for and reads its
  lit state back from it, so the ribbon, Contents and the editor cannot disagree. Double-click a tab, or the chevron at the
  right, folds the ribbon to its tab row. Choosing a tab also shows that subject in the editor.
- **Contents** (left) — what the scene holds, as the engine holds it: terrain (surface, ground photographs, land cover,
  contours), vegetation (forest, ground vegetation, deadwood, painted biomes, the LiDAR point cloud once read), water, the
  GIS layers read for the square with buildings and pins, models, sky and light, camera and navigation. **Selecting** a row
  shows its settings in the editor and never changes what is drawn; the **eye** is the same switch the editor has. A group's
  eye switches everything in it (Vegetation's is the bare-earth view). Search filters the tree; **Add data** loads terrain,
  layers, a point cloud or a model.
- **Viewport** (centre) — the canvas, with the plan view (it folds), the navigator, the pins and one strip of field
  telemetry. The docks take their room beside it, so the canvas is exactly the ground you see and a click lands where it looks.
- **Editor** (right) — **Properties** for what is selected in Contents or on the ribbon (the former side panel's sections),
  and **Tool** for the tool in hand: the brush's size, hardness, shape, biome, density and edges; the scatter amount; the
  chosen model with its size.
- **Asset browser** (beside the viewport, between it and the editor; **View ▸ Workspace ▸ Assets at side** puts it back along
  the bottom) — biomes, and every model group (stones, deadwood, ground plants, shrubs, trees,
  scanned plants, the wacky library, your imported models) as rendered thumbnails, with a search of the category shown.
  Choosing a biome takes up the brush; choosing a model takes up Place (or keeps Scatter).
- **Status bar** — engine state, the movement keys, the terrain kind and the build.

Each dock closes from its header and comes back from the tab on the viewport's edge, the View tab or the workspace menu, and
is resized by the bar between it and the viewport (drag, arrow keys, double-click to reset). Sizes, which docks are open, the
ribbon's tab and fold, the plan view and the tree's folds are kept in this browser (`ozone.workspace`); **View ▸ Reset**
puts them back. They apply at a desk only, and are fitted to the window they are restored into.

**Smaller windows.** The arrangement follows the room the app has, not the device: under 1180 px wide Contents becomes a
drawer over the viewport; under 760 px wide (or 500 px tall — a phone on its side) the viewport takes the screen, with a
strip saying how you are moving and what is in hand (tool and asset, undo, put away) and a bar of four panels —
**Contents** (a drawer), **Tools** (the ribbon, as a sheet), **Editor** and **Assets** (sheets; the editor's also stands
tall) — one at a time, each closed by its handle, its close button, a tap outside or Esc. A phone on its side stands the
sheets at the right. The panels are the same ones at every size, so the tool, its settings and the selection survive a
resize or a turn of the phone.

### The ribbon's tools

Each button drives the same control as the editor, so the two always agree.

- **Move** — walk · fly · orbit · drive (keys 1 2 3 4).
- **View** — the view mode, exactly one at a time (keys 5–8): **Natural**; **X-ray** (X) — foliage thinned by an ordered
  dither so the ground, stems and stand structure read through the crowns, and every plant drawn in its species' colour, with a
  legend counting the plants of each species and a slider for how much foliage is kept; **Stands** — the forest inventory draped
  on the ground: forest stands in their leading species' x-ray colour, other land by class, stand boundaries darker, mapped
  wetland tinted (it reads the inventory for the square first if needed); **Relief** — bare earth.
- **Tools** — one click tool at a time: **Identify** (I) — click the ground to read latitude/longitude, UTM, elevation, canopy
  height and what each loaded layer says there (land class, stand species with shares, inventory codes, stand height, crown
  closure, wetland, road name and surface); **Drop pins** (P); **Place a model**; **Paint biomes** (B); **Paint grass** (T; the
  build toolbar's GRASS, and Vegetation ▸ Paint ▸ Grass).
- **Show** — buildings, contours, shadows, haze.
- **Settings** (Home and View) — compact sliders for solar hour, view distance, vertical exaggeration, forest density and
  travel speed; each moves the editor's own slider.
- **Windows** (Home and View) — **Plan view** (M): the full-size plan view over the viewport; **Plan out**: the plan view in a
  window of its own; **3D out**: the viewport in a window of its own. Press either again to put it back.
- Open an area, import an elevation file, the Plant Studio and capture view (Home ▸ Scene).

### Design modes and drafting (`plancad.js`)

The plan view works in one **design mode** at a time, chosen by the tabs across its header or, while the plan is closed, the
**Mode** group of the Design tab (the two agree, and the choice is kept): **Biomes** (painting and editing biome boundaries; the paint tools
below), **Earthworks** (grade, slope, platform, channel, berm, pond, breakline, smooth, brush, section, pour),
**Watercourse**, **Road**, **Waterbody** and **Geology**. Each mode has its own column of tools at the left of the plan
and its own groups on the Design tab; the other modes' tools are out of the way. Choosing a mode opens the plan view.

**One layout while designing.** With the plan view open in the Studio, the screen keeps one arrangement: Contents at the
left, the plan (its mode tabs, its tools down the side, the map) in the middle, and the **editor at the right showing the
panel of the mode in hand** — the brush's options (Biomes), Earthworks, the Watercourse, Road or Waterbody Studio, the
Geological Studio. Changing mode changes that one pane and closes the other modes' studios. Nothing floats over the map: the
Earthworks panel is a pane of the editor like the others. While the plan view is open the rest of the Studio makes room:

- the **asset browser** (models to place in 3D) folds away, and comes back as it was when the plan closes;
- the **ribbon** folds to its tabs; a tab opens its groups over the plan until one is used, the plan is touched or Esc. The
  Mode and Drafting groups are left out (the plan's header tabs, its tool column and its drafting bar carry them);
- **Contents** folds to a rail of its groups' icons (on a wide screen); its button or a group's icon opens it over the plan,
  and choosing something in it folds it again;
- the plan's **header is one row** — the mode tabs, the biome brush in Biomes, Layers, pop-out and close — and the zoom
  (+, the scale, −, Fit) is a column at the map's lower right;
- a studio's **charts** (profile, cross-section, mass haul, stage, hydraulics) are a strip along the bottom of the viewport,
  under the map rather than over it: drag its top edge to make the charts taller or shorter (double-click: as they were;
  the height is kept with the workspace);
- a studio's own head buttons (undo, redo, its charts, close) stand in the **editor's head**, so the pane has no second
  title row; the editor's own button at the far right hides the editor.

**One inspector.** The editor on the right shows one pane at a time and has no tabs: it follows what is in hand — the
studio opened last, else the options of the tool in hand (the biome brush, scatter, place; Identify and Pin say what they
do), else the Properties of what is chosen in Contents. Choosing something in Contents shows its Properties, and a small
button in the editor's head (‹ Road, ‹ Biome brush…) returns to the studio or tool in hand. Closing a studio shows the one
beneath it, if any.

**Seeing the design as built.** The Watercourse (Design), Road and Waterbody Studios open Earthworks to do their
grading; opened that way, Earthworks closes again with the last of them, so closing the studio (× in the editor's head)
leaves the ordinary view: the applied design stays in the ground and a waterbody's water stays at its level, without the
cut and fill colours, outlines, drainage lines or charts. Earthworks opened by hand (its ribbon button, the Earthworks
mode) stays open until it is closed. **Clean view** (the eye in the editor's head while Earthworks is open, or Design ▸
Display ▸ Clean view) hides the cut and fill colours and every design and drainage line at once with the panels still
open, and shows them again; closing Earthworks puts them back for next time.

**Draw.** While a tool takes points (a design tool, a geology line or outline, the Polygon paint tool, Measure) a bar along
the top of the map chooses how they are drawn, and finishes, takes back or cancels for a mouse or a finger:

- **Polyline** — click point by point (the tool's own way; a drag draws freehand).
- **Rectangle** — two opposite corners, square to north. **3-pt rectangle** — both ends of one side, then a point on the
  opposite side: a rectangle at any bearing.
- **Circle** — the centre, then a point on it (or type the radius: `12`).
- **Arc** — its start, a point it passes through, its end; on a line already begun it starts from the last point, so lines
  can mix straight and curved runs.
- **Undo point** (Backspace), **Finish** (Enter; **Apply** once a design is previewed) and **Cancel** (Esc).

A rectangle or a circle is handed to the tool whole — an outline for the area tools (grade, slope, platform, pond, smooth,
waterbody, outcrop, paint), a closed loop for the line tools (a berm round a pad). Curves are broken into sides within
0.1 m of the true curve. Snapping and typed points work for every click of a shape.

**Edit.** With **Select** in hand, click a design: the bar shows it and offers **Edit points** (drag them; click the **+** on
a side to add one; Alt-click one to take it away; then Apply), **Move** (a base point, then where it goes, or `@east,north`),
**Rotate** (the pivot, then the bearing to turn from and to, or a typed angle in degrees clockwise), **Copy** (as Move, a
new design) and **Delete**. Each is one Undo step.

**Drafting.** In every mode, a bar along the bottom of the map draws with precision:

- **POINTS** snaps to points already drawn — the designs' vertices, the draft so far, the square's corners and middle.
- **GRID** snaps to a grid (auto, by the zoom, or 0.1 to 100 m).
- **ANGLE** snaps the bearing from the last point to steps (5° to 90°); hold Shift for it at any time.
- **Typed points**: type the next point and press Enter (typing a digit, @ or # on the map starts it). `25<40` is 25 m
  at a bearing of 40° (from north, clockwise); `25` is 25 m toward the pointer; `@10,-5` is 10 m east and 5 m south of
  the last point; `#120,80` is a point east and north of the square's middle. The draft shows each segment's length and
  bearing as it is drawn.

**Measure** (U, or the ruler under the tools) measures in any mode: click along a line (or type points) for each length
and bearing and the total; click the first point to close it into an outline, with its area. Double-click or Enter ends
it, Backspace takes back a point, Esc clears it.

### The plan view and windows of their own

The **plan view** (`planview.js`) is a full-size map of the square, north up, over the viewport. Its layers are listed in a
**table of contents**, a drawer over the right of the map (LAYERS in the header opens and closes it, and shows how many layers
are shown; it starts closed), in groups that stack as they do on the map — what is
higher in the list is drawn over what is lower. Drag a row by its grip (or Alt + ↑/↓) to reorder it within its group; the order,
what is shown and each opacity are remembered (`ozone.planview`). Rows with a ▸ open a legend built from what is in the square
(the biomes painted and their share of it, the species in the canopy, the stand types, the height or slope ramp). A layer with
nothing to show here is dimmed and marked *none here*.

| Group | Layers |
|---|---|
| Project | **Models** · **Data layers** (the project's GIS sources; SOURCES ▾ shows, hides, orders and adds them) |
| Reference | **Contours** (automatic interval or 0.5–20 m, every fifth heavier and labelled) · **Buildings** (footprints, OSM and NSTDB) · **Roads** (at their carriageway width, paved grey and unpaved tan, named when zoomed in) |
| Vegetation | **Canopy plan** — every tree and shrub as a crown seen from above, sized from its height, coloured by species, the tall over the short, conifers with their leader · **Rendered view** — the 3D scene drawn straight down by the renderer itself (every plant at its finest model, buildings, and the ground unless *ground* is off, which leaves the plants alone over the layers below); *RENDER* draws it again, and the row says when the vegetation has changed since · **Grass** · **Biomes** (the paint, with an opacity) |
| GIS layers | **Wetlands** (hatched) · **Forest & land cover** (inventory stands by leading species, other land by class) · **Canopy height** (the LiDAR DSM − DTM) |
| Water | **Water** (lakes, ponds, flooding and streams) |
| Base | **Imagery** (Esri World Imagery, with an opacity; on the demonstration terrain it is the real place, which the made-up relief does not match) · **Terrain**, as shaded relief, elevation tint, grey hillshade or slope |

The layout sheets can use the new layers too (`PlanView.parts()`). The header has the biome and brush size, the zoom (wheel, pinch, − +, or the percentage, which fits the square)
and the window buttons. Its tools, in the column at the left: **Brush** (B), **Eraser** (E), **Line** (L), **Rectangle** (R),
**Ellipse** (O), **Lasso** (A), **Polygon** (G: click the corners; double-click, Enter or the first corner closes it), **Fill**
(F: the patch painted alike that you click), **Picker** (K: takes up the biome, density and age painted there) and **Pan** (H);
**Erase** (X) turns any of them into an eraser. Right- or middle-drag, Space-drag or two fingers move the map. The brush's
size, hardness, shape and natural edges apply to every tool, and each shape is one Undo step. **Paint over** in the brush
options limits strokes and fills to unpainted ground, painted ground or one biome (so the eraser can lift one biome alone).
While the grass brush is in hand, every tool paints (or erases) grass instead, and the picker takes up a grass type and density.

**Windows of their own** (`popout.js`, after GPS2026felt's *Move to new window*). **Plan out** moves the plan view into a new
window; **3D out** moves the viewport — the 3D view with its mini map, navigator, pins and read-outs — into a new window
under a navigation ribbon of its own (Navigate, View, the Settings sliders, DOCK), and the plan view takes the viewport's
place in the main window. Nothing is loaded twice: the window is a blank page of the same site and the elements are moved
into it, so one explorer drives both and a stroke in one shows in the other at once. Keys typed in the 3D window reach the
explorer; its frames come from its own window, so it keeps drawing when the main window is behind it. Closing the window, or
DOCK, puts everything back; the window's size and place are remembered (`ozone.popout.plan`, `ozone.popout.scene`).
Browsers open these windows only from a click, and only if pop-ups are allowed for the site.

## Projects, view tabs, data layers and layout sheets (1.4)

Four things added together, after the way Fraxinus OZONE (the field app) does them.

### The project and the Workspace (`project.js`, `projectstore.js`, `workspace.js`)

Every terrain you open is a **project**: a record kept in the browser (IndexedDB `ozone-projects`) keyed by the terrain's
source, centre and size. It holds the name, the title-block details (client, project number, location, prepared by,
company, notes), the **data layers**, the **saved views** and the **layout sheets**. Open the same area again and they
are all there. Designs, paint, grass, pins and sketches stay where they always were (per terrain, in local storage) and
belong to the same project.

**Workspace** (header button, the folder name at the right of the tab strip, or ＋ ▸ Workspace) is a tab with one page per
kind of thing: Overview, Designs, Data layers, Saved views, Layout sheets, Pins and models, and **All projects** — every
project on this device with its picture, opened with one click.

**Saving** (`projectsave.js`). Everything is saved as it changes, the **placed models** and the **flight path** too
(kept in the record's `state`, so they come back when the terrain is opened again and travel in the project file).
**Ctrl+S** (or **Project ▸ Save**) writes it all at once and says so. **Versions** (Project ▸ Versions, or Workspace ▸
Saving and versions) keep the whole project as it is at a moment, on this device: keep one with a name at any time
(Ctrl+Shift+S), and one is kept by itself at the start of a session and every twenty minutes of changes (the last five
of those). **Restore** brings one back — designs, paint, grass, pins, sketches, layers, views, sheets, geology, models,
the flight path and where the camera was — after keeping the project as it is now as a version, so a restore can be
undone. A version can be renamed (which keeps it for good) or deleted; deleting a project deletes its versions and its
per-terrain values.

*Where it is kept.* The store reads and writes through one **storage adapter** (`projectstore.js`): today the device's
(IndexedDB, or memory where the browser has none); a cloud store is another adapter with the same nine calls, set with
`Project.useAdapter`, and nothing else changes. Any module can save state with the project by
`Project.section(name, { save, load })`.

*Export project file* writes one `.ozone.json` holding the record, the designs and the files you added as layers;
*Import* reads it back on another device. An access token for an OZONE connection is never written to the file. The
terrain itself is not in the file: it is read again from HRDEM for the same area.

### View tabs (`viewtabs.js`)

The strip above the viewport: **3D**, **Plan** (the plan view, full pane, as a map: pan, zoom, click to read what is
there, LAYERS ▾ for the data layers), **Split** (3D and plan side by side — one plan view moved beside the scene, so a
layer switched or a line drawn in one shows in the other), then **document tabs**: the Workspace, each layout sheet,
Profile, an attribute table. A document tab takes the whole row and is only hidden, not closed, behind another tab.
The 3D view is not drawn while it cannot be seen.

### Data layers, added after the project exists (`geodata.js`, `datalayers.js`)

Map ▸ **Data layers** ▸ Add, Project ▸ Add data, or ＋ ▸ Add a data layer:

- **Catalogue** — imagery and topographic basemaps, NRCan HRDEM hillshade, Nova Scotia parcels, hydrography, forest
  inventory, roads and buildings, New Brunswick parcels, and the two provincial service directories.
- **ArcGIS REST** — paste any directory, service or layer address and browse to a layer. A layer that answers queries
  comes in as features; anything else as a picture.
- **WMS and tiles** — a WMS (its layers are read from the service) or an XYZ tile address.
- **File** — GeoJSON, KML, GPX, or a CSV with latitude and longitude columns. Kept in the project.
- **Fraxinus OZONE** — a collection of the field app's OGC API, with a personal access token (kept on this device only).

Every layer is read **for the terrain's square** and drawn in both views from one description: on the plan view, on
layout sheets, and **draped on the ground in 3D** (labels of point features stand in the scene). Each has a switch,
opacity, colour or colour-by-field, a label field, a drape switch, an order, an attribute table and Zoom to. A click on
the plan view (Pan tool) or with Identify in 3D reads the features there. **Use as** hands a feature to a design tool:
a line as a road, watercourse, channel, berm or breakline; a polygon as a platform, graded area, pond or waterbody.

Limits, stated: a service that does not allow cross-origin reads is refused with the reason (its picture cannot be put
on the ground). Features are capped per layer and the list says when the cap was reached. Coordinates are WGS 84
longitude/latitude; a shapefile, GeoPackage or DXF is not read here — convert it in OZONE or QGIS first. The drape
shares a texture slot with the Stands view and the paint overlay, which take it while they are on.

### Layout sheets (`sheet.js`, `layout-studio.js`)

Workspace ▸ Layout sheets ▸ New sheet, or ＋ ▸ New layout sheet. A sheet is a page in millimetres (Letter to ARCH D,
A4 to A1) with a Fraxinus title block and **frames** you drag and resize:

| Frame | What it draws |
|---|---|
| Plan | The terrain at a stated scale (1:N): relief or imagery, contours with labels, water, cut and fill, the designs with stations, the data layers, coordinate ticks, north arrow and scale bar. It can follow a line, turned to it. |
| Profile | Existing ground and design along a line, cut and fill shaded, stations, a data band (station, existing, design, cut/fill), horizontal and vertical scales. |
| Cross-sections | Sections across the line at a chosen spacing, existing against design, with the water level of a designed pond or watercourse where it stands, and a key (existing ground, design surface, cut, fill, water level). |
| Quantities | The earthworks report: cut, fill and net per operation and in total. |
| Legend, Notes | What the plan shows; free text. |
| 3D view | A capture of the 3D scene as it stands. |

Templates: **Plan and profile**, **Grading plan**, **Cross-sections**, **3D rendering**, **Site plan**, **Blank**.
**Strip set** cuts a long road or watercourse into a run of plan-and-profile sheets end to end at one scale, each turned
to the line and numbered. Export is **PDF** (text and linework as vectors, one file for one sheet or all of them),
**PNG** or **SVG**. The same drawing makes the screen, the PDF and the picture.

**Pan and zoom a plan on the sheet.** Select a plan frame and press **Pan & zoom** on it (or double-click / double-tap
the frame, or the button in the frame's settings): drag in the frame to slide the map, and zoom with the wheel, a pinch
or the frame's − and + buttons, which step through the standard scales (a pinch settles on the nearest). The picture
follows the finger at once and the sheet is drawn again, exactly, when you let go. **Done**, Esc or a tap off the frame
ends it. The frame then shows *a centre you set* (East, South) at that scale, which its settings also edit.

**Lock a frame.** **Lock** in a selected frame's settings keeps it where it is: it cannot be dragged or resized, and its
X, Y, W and H are greyed, until it is unlocked (a lock on its tab and in the list of frames). A locked plan's map can still be
panned and zoomed with Pan & zoom.

**Stations on the plan.** A plan that follows a line ticks its stations — the cross-sections' own stations where the
sheet has them, otherwise every 20 m (10 m or 5 m on a line shorter than 150 m or 60 m) — and labels them with their chainage (0+000, 0+050 …) as vector type. Labels are
thinned to one round interval at which none touch, keep clear of the north arrow and scale bar, and stand outside a
closed outline such as a pond's. *Station labels* on the plan frame turns them off. A Legend frame on a sheet with a
profile or sections lists the same key. `tools/check-sheet.js` is the headless check.

**Sections as wide as the design.** A Cross-sections frame draws every section to one half width (*Width ▸ The same for
every section*, the default) or each section as wide as the design changes the ground at its station, with a margin of
existing ground beyond each toe (*Width ▸ As wide as the design at each station*; *Widest reach* limits how far a section
may go). A berm across a valley is then drawn wide where it is tall and narrow at the valley sides. All the sections of a
frame still share one scale; each writes how far it reaches left and right of the centreline. `tools/check-berm.js` is the
headless check: it builds a berm across the demonstration terrain's valley and makes its plan-and-profile and
cross-section sheets. `node tools/check-berm.js balanced` borrows the berm's fill from a bench cut into the valley side beside it
at the crest's level, run into the hillside until the design's cut matches its fill, and draws the bench in the same sheets.

**Profile** (＋ ▸ Profile and sections) is the same profile and sections full pane for the line in hand, with *Make a sheet*.

Limits, stated: plan frames and 3D captures are pictures inside the PDF (the 3D capture at screen resolution); the PDF
writer is fetched from a CDN the first time, so the first PDF export needs a connection; sheets are conceptual design
drawings from LiDAR terrain and say so in the title block.

## Earthworks: sculpting a design surface (Design ▸ Earthworks)

A **design surface** laid over the terrain: cuts, fills, grades, channels, berms and basins drawn in the 3D view or on the plan
view, each previewed with its volumes before it is applied, and the drainage routed again on the result. The cut/fill model is
Fraxinus OZONE's (`lib/cutFillEngine.ts`: a footprint brought to a target and tied back to existing grade by H : V side slopes
that daylight), restated for this engine and extended to a family of operations (`sculpt.js`).

**Three surfaces, kept apart**

- **Source** — the terrain as delivered (the LiDAR grid at its own resolution, smoothed as the Terrain tab says). Never written.
- **Design** — the source plus the committed operations, applied in order. The mesh, walking, the watercourse channels, standing
  water and the hydrology all read it. **Design | Source** in the panel switches which is drawn; the cut/fill colouring shows
  where they differ.
- **Conditioned** — the analytical surface flow is routed on (depressions filled, breached then filled, or left as they are).
  Made per run, never drawn as terrain, its method and parameters recorded.

**Working.** *Terrain ▸ Earthworks* opens the panel (it is a sheet along the bottom on a narrow viewport, and folds to its tool
row). Take up a tool, then draw: click corners or points on the ground in 3D or on the plan view (the panel's map button opens
it), or drag a freehand outline or line on the plan; double-click, Enter or the first corner finishes a shape. The operation is
then **previewed** in both views — affected area, deepest cut and fill, cut, fill and net volume, and everything it could not do
as asked — and follows the settings as you change them and the corners as you drag them on the plan. **Apply** commits it;
**Cancel** drops it. Ctrl+Z / Ctrl+Y undo and redo a commit; **History** lists the operations (select, edit, delete; *Reset to
source* removes them all and can itself be undone). Editing or deleting an operation replays the ones after it.

**Tools**

| Tool | What it does | Settings |
|---|---|---|
| Brush | Raise · lower · smooth · flatten, dragged in either view. One stroke is one operation. | diameter, depth per pass, strength, edge falloff, smoothing, target elevation |
| Grade | An area to an elevation, or by an offset from the ground | cut and fill / cut only / fill only, tie-in slope, tie-in limit |
| Slope | An area to a plane along a grade line (two points, or the outline's first edge) | a slope and direction, or start and end elevations; tie-in |
| Platform | A level or cross-falling pad | elevation (or *Balance cut and fill*), crossfall and bearing, separate cut and fill slopes |
| Channel | A channel or trench along a centreline | trapezoid · V · parabolic · rectangular; bed width at start and end; depth, a constant grade, or between two elevations; continuous fall; left and right bank slopes |
| Berm | A berm or ridge along a centreline | crest height or elevation, crest width, left and right slopes, tapered · rounded · blunt ends |
| Pond | A basin that is real terrain | floor and overflow elevations, inside slopes, a rim embankment with freeboard and an outer slope, a spillway (placed, or at the lowest ground) |
| Breakline | A line the surface is held to | divide · crest (only raise), drain (only lowers), channel edge · road edge · generic; follow the ground or run between two elevations; blend width; protected from smoothing |
| Smooth | Smooth an area · **blend** it (interpolated from its edges and any protected breakline inside it) · restore the source | radius, strength, feather |
| Section | A line across the terrain: source and design, with cut, fill and the display layers | — |
| Catchment | A point: what drains to it on the source and on the design | — |
| Select | A committed feature, in either view | edit, go to, delete |

Side slopes are **horizontal : vertical** (2 = 2 m across per 1 m up). Left and right of a channel or berm are as you look from
the start of the line to its end. A line feature shows its profile and a cross-section at any station.

**Nothing is clipped quietly.** A result says, in plain words, where a side slope does not meet existing grade inside the tie-in
limit or the terrain's edge; where a basin's slopes meet above its floor or its ground stands above its rim; where a channel bed
is at or above the ground or rises in the direction of flow; where a bed is narrower than a terrain cell; where an edit lies on
NoData that was filled at a level; where it would leave a closed depression that did not exist; where a berm or fill crosses a
drainage path. A self-crossing outline, geometry outside the square and a slope of zero or less are refused.

**Layers.** Cut and fill are coloured on the terrain and the plan (warm cut, cool fill, darker with depth), with a line every
**lift** — a display band thickness you set. **Conceptual material layers** (a name, a thickness, a colour) are counted down
from the finished surface within fill, are drawn in the sections, and get a volume each; fill and cut are also summed by lift
from the existing ground. These are a way to read the earthwork in slices — **not a geotechnical or construction
specification**: nothing here knows the soil, how it bulks, shrinks or compacts, or how the work is built.

**Volumes** are the prism method on the surface grid: Σ |design − source| × cell area (1 m² for a 500 m HRDEM square). Elevations
are metres; HRDEM is CGVD2013, an imported file is taken as metres with its datum unstated, and the panel and every export say
which. Horizontal positions are metres on the square's local plane.

**Drainage** (the Drainage tab; also *Analysis ▸ Drainage*). After each commit the explorer's own hydrology (channels, the wet
index, open water, the channel cut) runs on the **design**, and a comparison is routed on the source and the design alike:
drainage paths, divides, closed depressions with their area, deepest point, **storage to spill**, spill elevation and overflow
path, the largest flow leaving the square, mean slope, the wet-index area, and the catchment of a chosen point — drawn on the
plan and in 3D, source dashed, design solid. **How depressions are treated is your choice and is recorded**: *breach, then fill*
(OZONE's standard conditioning), *fill*, or *preserve* (the surface routed as it is — a pond, a wetland basin or a closed hollow
keeps its water). Nothing is filled or breached on the terrain itself.

- A result marked **FULL SQUARE RUN** covers the whole square and its analysis halo on the ~2 m analysis grid. An edit reaches
  that grid by its largest change within each cell, so a ditch or a berm narrower than a cell still acts as one.
- The **LOCAL DRAINAGE PREVIEW** of an operation not yet applied routes only a window round it, at the surface's resolution and
  with nothing filled. It shows where water goes inside the window and circles where a path ends in a hollow; it cannot see
  water arriving from outside. The full square is routed again on Apply.
- Effects downstream of the square are beyond any run here: load a wider area.

**This is terrain-based flow routing, not a hydrologic or hydraulic model.** It says where water would run, collect and spill
over a surface by its shape alone. Rainfall, runoff volumes and peaks, infiltration, discharge, water levels, flood depths and
extents, erosion, culverts and pipes are **not computed and not shown**; "storage to spill" is a geometric capacity, not a
predicted water level. Those need a model and inputs this app does not hold.

**Kept and exported.** The operations are kept per terrain in this browser (`ozone.earth.<terrain>`) and replayed when the
terrain is opened. Export: the **design surface** and the **cut/fill depth** as ESRI ASCII grids on the surface grid; an
**operation log** (JSON: the terrain's origin, cell size and vertical datum, every operation with its settings, geometry, volumes
and notes, the layer volumes, and the drainage comparison with its conditioning) — which *Open an operation log…* replays to the
same design on the same source; and the features as GeoJSON (WGS 84) where the terrain is georeferenced.

**Limits.** The surface is a regular grid, not a TIN: a breakline is held by fixing the cells on it, not by re-triangulating
round it. One square at a time, so nothing crosses a tile seam, and an edit cannot extend past the square. Trees are regrown
after an edit (it can be switched off) but are not cleared from a footprint. A flow-routing change is not a flood assessment.

## Watercourse Studio (Design ▸ Watercourse)

Design a watercourse as a **system**: a centreline, a cross-section that can change along it, a longitudinal profile,
pools, riffles, runs, glides and step–pools, a substrate mixture and indicative hydraulics. All of it is kept as one
**Earthworks operation**, so it is previewed with its volumes, applied, undone, replayed, kept with the terrain and
exported exactly as a pad or a berm is, and the drainage is routed again on Apply (`watercourse.js`,
`watercourse-studio.js`). The review of the brief, the architecture and the plan for later phases are in
[`docs/WATERCOURSE-STUDIO.md`](docs/WATERCOURSE-STUDIO.md).

**Two modes.**

- **Design** — analytical. **Paint** the centreline (drag in 3D or on the plan), click it point by point, **import** a
  GeoJSON line, or take up an **existing** mapped or modelled watercourse, which keeps its bed. The line is smoothed and
  turned to run downstream; *left* and *right* banks are as you look downstream, and stations are metres from the
  upstream end. The inspector (right) has tabs for the **Reach** (template — trapezoid, U, V, rectangular, compound,
  user-defined points — with bankfull width and depth, bank slopes, thalweg offset, bed curvature, a low-flow channel,
  benches, section stops along the reach, the profile mode and the tie-in), **Morphology** (pick a unit and click the
  channel, or add it at the station; each is edited and removed on its own; residual pool depths; generate a pool–riffle,
  step–pool, plane-bed or glide–pool sequence from a seed), **Substrate** (bed, bank, per-unit and patch mixtures by
  class, normalised to 100 %, with derived D16/D50/D84), **Flow**, **Checks** and **Export**. The **dock** (bottom) shows
  the longitudinal profile — source, existing, bank tops, thalweg, bankfull, water, units and cut/fill — with control
  points to drag (double-click adds one, right-click removes one), *Fit to terrain*, *Set grade*, *Smooth* and *Inverts*;
  a cross-section at any station; depth, velocity and Froude number along the reach; and cut/fill by zone and by unit.
  The station is shared by the dock, the 3D view and the plan.
- **Sketch** — **visual only**, for rapid prototyping. Paint a stream and the channel renderer draws it at once (bed and
  bank materials, water, stones, wood, bankside planting), with width, depth, meander, water level, bed material and
  character (from the slope, lowland, pool–riffle, step–pool, cascade). Sketches are not volumed and are not read by the
  drainage or the hydrology. They are kept with the terrain, have their own undo, and can be **promoted** to a design.

**Where it sits.** The inspector is the **Watercourse** pane of the editor on the right (on a phone,
in the editor sheet); the profile, cross-section, hydraulics and cut/fill charts are a panel along the bottom of the view.

**Locking the view and moving a line.** The **lock** (the padlock in the panel's head, or *Watercourse ▸ View ▸ Lock view*)
stops drags, one or two fingers and the wheel from turning, panning or zooming the 3D view; the navigator and the keys
still move it. While the view is locked, or while painting is armed, a press **on** a line drawn here moves it: in Design
the watercourse being previewed or the one selected (it is taken into editing and previewed again), in Sketch any sketch.
The line moves fully where it is grabbed and less and less along it, so its ends stay put unless grabbed near them. A
press off a line paints (if painting is armed) or does nothing to the view. On touch, one finger never turns the view
while painting is armed, a line is being moved, or the view is locked.

**Replace, not accumulate.** Inside bankfull the ground is *set* to the section (cut or fill); benches and the banks above
bankfull only cut, back to the ground at the tie-in slope, inside a limit, with a rounded crease where they meet it.
Applying the same design to its own result changes nothing.

**Hydraulics are Level 2 and indicative.** Normal depth by Manning's equation at each station on the section the
design leaves; the energy slope is the reach-averaged bed slope; pools are held level behind the next control
downstream. Flows are fractions of the computed bankfull capacity (low, normal, bankfull, high) or a discharge you give
— **not a hydrologic estimate**. Velocity, Froude number, shear stress (ρgRS) and a Shields check on the bed's D50 are
given with every assumption listed. There is no step-backwater, structure or unsteady-flow solution: the drawn water is
this estimate, not a simulation.

**Checks** are split into **geometry** (what the surface or the routing cannot do as drawn: a bed rising downstream outside
a pool or step, a blocked outlet, a closed depression outside a pool, banks that do not meet the ground within the limit,
excavation mostly in the banks above bankfull, features narrower than a cell, bends tighter than the channel) and
**advisory** (gradient against the morphology placed, riffle spacing, width : depth, steep banks, flow above bankfull,
supercritical flow, a mobile bed). Tick **Deliberate** for an intended exception: it stays, marked accepted.

**Kept and exported.** Designs are kept as Earthworks operations (per terrain, in the operation log) and sketches per
terrain in this browser (`ozone.wcsketch.<terrain>`). The **watercourse design file** (.json) holds both and opens
again. Exports: GeoJSON (centreline with its design attributes, bankfull and wetted extents, units), the longitudinal
profile (CSV), cross-sections every 10 m (CSV), substrate and units (CSV); the design surface and the cut/fill depth come
from Earthworks ▸ Export.

**Limits.** One square; reaches do not join (they overlap where they cross); one Manning's n per section; a flat-pool
approximation instead of backwater; designed pools appear as depressions in the drainage comparison; undercut banks
are in the drawn channel only, never in the analytical surface. Presets and generated sequences are starting points,
not design standards.

## Road Studio (Design ▸ Road)

A road drawn along a centreline and built into the design surface with its cut, fill, ditches and shoulders (`road.js`,
`design-studios.js`). Like a watercourse it is one **Earthworks operation**: previewed with its volumes, applied, undone,
replayed, kept with the terrain, and the drainage is routed again on Apply.

- **Alignment and stationing.** Paint the centreline from its **start** (drag in 3D or on the plan), click it point by point,
  or import a GeoJSON line. Corners are rounded and the line thinned; stationing runs from the start, written 0+000, and
  *left* is left of the direction of stationing. The plan view shows the travelled way, the roadway, station ticks every
  20 m and labels every 100 m.
- **From map roads (NSRN).** On a real square, *From map roads* reads the Nova Scotia Road Network for it (loading the
  roads layer if it is not on) and lists every mapped road by class — expressway, arterial, collector, local, local
  connector, ramp, service lane, lane, driveway, trail, resource and dry-weather road — with its length and the top width
  the elevation shows. The travelled way is the NSRN **lane count** ("2 Lanes", "4 Lanes") × a lane width for the class
  (3.4 m on a local road, 3.7 m on an expressway, 3.0 m unpaved); shoulders, ditches, slopes and grades are the class's
  typical values; unpaved roads get gravel. Pieces of one road are joined where nothing else meets them and split at
  junctions; lines are clipped 4 m inside the square, stubs under 20 m dropped, a loop designed as two roads. Each ticked
  road becomes an ordinary road design (edit, delete or export it as a drawn one); the current settings can stand for all
  instead, and *Street edge* gives paved local, collector and arterial streets curb, grass strip and sidewalks in place of
  shoulders. One undo takes them all back. Dry-weather roads start unticked. Typical values for a class, not a standard and
  not what was built.
- **Junctions.** Where three or more mapped pieces meet, the through road is joined across (the two sharing a name, else
  the straightest pair); a lesser road crossing a bigger one is split there. A road that ends on another is cut back to the
  other's curb line (or shoulder edge) and widens into **curb returns** — quarter circles tangent to its own edge and to the
  other road's (6 m on a local street, 7.5 m on a collector, 9 m on an arterial or ramp, 4 m unpaved, 3 m on a driveway; the
  radii are in its template and can be changed). The bigger road is laid last and sets the junction; its curb, gutter, grass
  strip, sidewalk, ditches and side slopes are left out across the side road's mouth, in the ground and as drawn (each road
  records its carriageway, and a later road keeps everything but its own travelled way off it). Edge lines break at the
  mouth and round the returns; the side road's centre line stops before them.
- **Fitted to the road already in the ground** (on by default). Most mapped roads are built, and LiDAR shows their prism,
  so the design never exceeds it. Every 10 m along the line the ground is read across it, ±20 m: the **top** is the flat
  band nearest the line (cross-slope within 8 %, a crown or crossfall rather than the hillside it is cut into), so a road
  across a slope reads as wide as it is; a **ditch** is a low beyond an edge that rises again on its far side (a fill slope
  does not), measured below its lower rim. Medians over the stations, so junctions, bridges, driveways and culverts do not
  decide it. Where the band sits off the mapped line (the NSRN line is not survey-accurate), the centreline is **moved onto
  it** (a running median of the offsets, at most 5 m, and only where they agree). The design is then held within it: travelled
  way and shoulders **no wider than the measured top** (a narrower template is not widened; values rounded down), a ditch only
  where one shows and **no deeper**, side slopes tied off just beyond the ditches, and the grade line on the existing surface
  (follow the ground, no raise, light smoothing, no maximum grade imposed). Where no prism shows (flat ground, a road at
  grade), the width stands but **no ditch is dug**. The reading is as fine as the surface grid (about 1.4 m on a 1 km
  square) and errs narrow: a top can read up to a cell short at each edge, never wider. Untick it to lay the templates as
  they are.
- **Template.** Surface (gravel, paved, chip seal, earth), surface width, crowned or one-way crossfall, and the **edge**:
  *shoulders* (width and slope, then ditches or slopes) or *curb and gutter* — a gutter pan (0.45 m, falling 8 % to the curb),
  a curb (0.15 m high, its top width set), a **grass strip** (boulevard) and a **sidewalk** (on both sides, either side or
  none), both at a slope toward the road, then side slopes from the back of the walk; a street drains by its gutters, so
  no ditches. Each part is laid exactly, and drawn at its designed height, sharper than the terrain grid. Curb returns at
  junctions are in the template too (radius at the start and at the end). Beyond the shoulder edge, on each side and at each station: in **cut**, a ditch (depth below the shoulder
  edge, foreslope, flat bottom) and a backslope up to the ground; in **fill**, a fill slope down to the ground. Which applies
  is read from the ground just past where a ditch would end, so the same answer comes back when a road is applied again.
  The roadway is set exactly; ditches and cut slopes only cut; fill slopes only fill.
- **Vertical alignment.** Follow the ground (smoothed, raised, held within a maximum grade), a constant grade, or **PVIs**
  joined by grades with symmetric **parabolic vertical curves** of length K × |A|. In the dock's **Profile**, PVIs are
  dragged, added (double-click) and removed (right-click); grades and each curve's K and length are labelled.
  *Edit as PVIs* turns the present grade line into PVIs.
- **Quantities.** Cut and fill by the prism method, split into the roadway, ditches and cut slopes, and fill slopes; a
  **mass-haul** ordinate every 20 m (dock ▸ Mass haul); surfacing, shoulder and base volumes from the template (width ×
  thickness × length).
- **Checks.** Grade above the maximum set, or above what is often used for the surface; curves tighter than an indicative
  minimum radius for the design speed (R = V²/127(e + f), no superelevation, a simple side-friction value — said so);
  curves tighter than the roadway itself; vertical curves too short for their K; flat ditches; high fills and deep cuts;
  side slopes that do not meet the ground; closed depressions behind the road. A road crossing a drainage path needs a
  culvert, which is **not modelled**.
- **Drawn.** Each part in a photograph laid along the road at its real size (asphalt, chip seal, gravel, earth; concrete curb
  and gutter with joints every 3 m; broom-finished sidewalk slabs every 1.5 m; grass; Poly Haven, CC0 — `textures/README.md`),
  with painted lines: white edge lines, a dashed yellow centre line, and on four lanes or more a double yellow centre and
  dashed white lane lines; ruts on gravel and earth. Lit and shadowed with the scene. Trees and plants keep off the roadway
  and its sidewalks.
- **Exports.** Alignment, travelled way, roadway and station points (GeoJSON); the profile every 2 m with grades; cross-sections
  every 20 m; quantities and the mass haul (CSV).

Presets (forest/resource road, rural gravel road, two-lane paved road, driveway, multi-use trail) are starting points with
typical values, **not standards**: local road design guidance governs. Pavement structure, bearing capacity, sight distance,
culvert sizing and barrier warrants are not assessed.

## Waterbody Studio (Design ▸ Waterbody)

Water held at a level **the ground can hold** (`waterbody.js`, `design-studios.js`). Painted water takes the median ground it
covers as its level, so on a slope it can stand above the ground at its upper edge. A designed waterbody cannot:

- **Spill.** The surface (after any digging) is filled by Priority-Flood over the whole square; the lowest point inside the
  outline fills to its depression's **spill elevation** and no higher. A level asked for above it is held at the spill, and
  the **pour point** where the water would leave is marked on the plan.
- **Shore.** The water is every cell connected to that lowest point that lies below the level: the shoreline is the level's
  contour on the ground, not the outline drawn. Water reaching beyond the outline is reported with its area.
- **Natural or excavated.** *Fill the hollow as it is* digs nothing. *Excavate a basin* digs inside the outline: a bank from
  the rim (the water level plus a freeboard) down to a **littoral shelf**, the shelf, an inside slope to the floor; outside
  the outline the bank keeps rising at its slope until it meets the ground, so a basin on a slope has no vertical wall. The
  level then is checked against the spill of the dug surface like any other. How much of the dig is above the water is
  reported.
- **Storage.** Water area, storage to the level, deepest and mean depth, the shallow (under 0.5 m) share, the area draining
  to the spill point (from the last drainage run), and a **stage–area–storage** table and chart.
- **Drawn** in the standing-water surface (`water.js`) at its level, so plants keep out of it and grow emergent in its
  shallows; open or shallow-vegetated.
- **Exports.** The shoreline at the level and the outline (GeoJSON); the stage–area–storage table (CSV).

**What this is not.** Storage to a level is geometry. Whether a pond fills, how it rises in a storm and what leaves it need a
water balance (inflow, evaporation, seepage, outlet), which is not computed.

## Water Lab (Design ▸ Watercourse and Waterbody, and the Water tab)

The rocks of a piece of water, to a **recipe** (`waterlab.js`, `waterlab-studio.js`, `waterlab.css`). It began as the
River Rock Lab prototype (a river's bed and bank stones on a channel's cross-section) and covers eight kinds of water:

| | Kind | Its specimen |
|---|---|---|
| Fresh | **River**, **Stream** | a meandering channel: width, incision, meander, bank slope, water level |
| Fresh | **Lake**, **Pond** | a shore falling into still water: a lake's wave-washed cobble, a pond's soft margin |
| Fresh | **Wetland** | a shallow basin, nearly flat, with scattered stones standing in it |
| Coast | **Beach** | a shore with a storm berm, the swash running up and back |
| Coast | **Rocky shore** | a stepped shore of ledges and blocks |
| Coast | **Estuary** | a broad tidal channel between flats, the water rising and falling |

**Water Lab** on any of the three tabs opens the pane. Choose a kind, then a preset or the sliders: the profile (width,
depth, bend, slope, water level), the bed's stones and the bank's (size, spread, density, shape: rounded, angular or
slab), the rock type and finish, and a seed. The specimen is drawn as you change it (Reach, Close-up and Plan views, with
or without its water). **Save recipe** writes a JSON file (`ozone.water-lab/v1`) and **Load recipe** reads one back,
including the prototype's own (`ozone.river-rock-lab/v1`, read as a river); a file that is not a recipe, or holds a
value out of range, is refused with the reason. **Export GLB** saves the specimen as a model.

**In use.** *Use for every …* gives the recipe to every piece of water of that kind, in three places from the one
record, so they cannot disagree:

- **the Studio's scene**: the stones in channels (rivers and streams, told apart by width at 5 m), and those laid along
  the shore of standing water and the sea (a lake from a pond at one hectare; a wetland where the water is painted
  shallow; a rocky shore from a beach where the shore is steeper than 11°);
- **the globe**: the stones laid round the eye on a planet, by the water they lie in or beside. A planet's **rivers and
  streams are always laid as the lab lays a reach**, on the river's own cross-section along its course: the bed's stones
  across the bed (some large enough to stand out of the shallows), the bank's on both banks, gathered at the toe and
  thinning up the bank over the recipe's band. With no recipe in use a stream takes the *Woodland brook*, a river the
  *Cobble brook* and an estuary the *Mudflat channel* (each kind as the lab opens it); put a recipe in use and every
  river of that kind takes it instead;
- **squares landed from a planet**, which ask the planet what kind each piece of water is (so a lake on the globe is a
  lake in the studio whatever its share of the square).

A kind with no recipe in use keeps the engine's own stones (all but a planet's rivers and streams, above). What is in
use is kept with the browser (`ozone.waterlab`).

**Limits.** In the scene and on the globe a recipe steers the stones' size, spread, density, shape and tone; the rock
type and finish show in full only in the specimen and its GLB. A planet's rivers are held to 1.2 bed stones a square
metre (4.5 a metre of river in a wide one) and 0.8 bank stones a metre of each bank, drawn from the larger of the
recipe's stones; and it is the stones that follow the recipe there: the river's width, depth and course stay the planet's. The scene lays at most 5,000 channel stones and 6,000
shore stones (the smallest are dropped first, and the pane says how many were asked for). A planet's lakes are a hectare
or more, so nothing on a planet is a pond yet, and a planet's wetlands are its shallow lakes in wet climates: small
ponds and wetland pools made by the planet itself are not there yet. `tools/check-water.js` is the headless check of
all this (recipes in use, a lake square landed).

## Atmosphere Studio (Atmosphere tab)

A choice of skies, each a **look that lights the scene**, not only a backdrop: the sun's or moon's direction, colour and
strength, the sky's light in the shade, the haze colour, its glow toward the sun and how far you see all come from the same
description the sky is drawn from (`atmosphere.js`, `atmosphere-studio.js`). Terrain, vegetation, channels and models are lit
by it, and the sun's shadows follow the key light. **The skies are artistic and illustrative, not weather data**: only the
sun's arc, the moon's phase and the order of twilight colours follow nature.

**Where it sits.** *Atmosphere* on the ribbon has every sky as a button showing a swatch of it, the studio, *Animate*,
*Time-lapse*, and compact sliders for the solar hour, exposure and haze. The studio is the **Atmosphere** pane of the editor
(on a phone, in the editor sheet) with each sky as a rendered thumbnail — drawn by the sky
shader, with two ridges in front lit by that sky's own light — and the chosen sky's parameters. *Properties ▸ Sky* has a
button to the studio. **Every sky is a studio sky, and Broken cumulus is the default** in Design and in Play (since 1.13.2,
the old Simple and Simulated engine skies are gone; a browser that had one selected opens on Broken cumulus). A change of sky cross-fades its light and
colours, and moves the hour, over a second and a half (at once with reduced motion).

**The skies.**

- *Day* — **Clear day** (13:00; the classic daylight, with the sun's colour and the sky's light following the hour);
  **Hazy summer** (a pale milky sky, a wide glow round the sun, softer light, a short view); **Broken cumulus** (fair-weather
  clouds drifting on the wind, whose shadows cross the ground beneath them); **Overcast** (an unbroken low deck: no sun, flat
  grey light, almost no shadow); **Golden hour** (19:30: low warm sun, glowing horizon, blue shade); **Winter clear** (08:00:
  dry cold air, a deep blue sky, pale low light, the longest view).
- *Weather* — **Storm front** (a dark deck with a layered shelf cloud low on the side the wind comes from, bright sky under
  it, cool dim light, and distant lightning that lights the clouds and, briefly, the ground); **Fundy fog bank** (sea fog:
  the sun a pale silver disc, the view closed to about 110 m at the default view distance); **Wildfire smoke** (a sepia sky, a small red sun, orange light
  and haze, about a third of the usual view).
- *Twilight and night* — **Blue hour** (the sun 5° down: deep blue overhead, a last warm band in the west, cool shadowless
  light); **Starry night** (stars hashed from the view direction, twinkling, the Milky Way with its dust lane, and the moon
  drawn with its phase; the moon is the key light, so a new moon leaves only the sky's faint light); **Aurora borealis**
  (curtains of green rising to violet in the northern sky, as seen from Atlantic Canada on an active night; they tint the
  ground); **Noctilucent clouds** (rippled electric-blue ice clouds low on the sun's side, deep in a summer twilight).
- *Imagined* — **Aurora and meteors** (a moonless aurora with a meteor shower streaking through it); **Total eclipse**
  (the moon's black disc in a streaming corona with prominences, stars by day, a sunset glow round the whole horizon and
  twilight light on the ground); **Twin suns** (another world: a second, orange sun, a ringed gas giant lit by the first and
  a violet sky); **Impressionist** (the sky in brush strokes and soft pastel bands, soft painted light on the land);
  **Synthwave** (a striped neon sun sinking into a magenta haze, a glowing grid laid over the terrain, violet light);
  **Flooded world** (the land under clear sea: the surface overhead with Snell's window, sun shafts, drifting motes,
  teal haze, and caustics rippling over the ground and the plants).

**Parameters.** Every studio sky has **cloud cover**, **cloud height**, **cloud drift** (m/s) and the **wind direction** it
comes from, **haze density** (0.3 is the classic view distance; it scales *View distance*) and a **haze tint**, and
**exposure** (scales the sky and all the light together). The solar hour moves the sun and moon. Skies that use them add
**stars**, **moon phase** (with *Tonight*, the real phase), **aurora** strength and its low and high colours, **noctilucent**
strength, **meteors** per minute and **lightning** per minute. *Reset* puts the sky's own values and hour back.

**Light on the ground.** The key light is the sun, or the moon once the sun is down and the moon up, with its colour and a
strength relative to the classic noon light; the sky's light in the shade has its own colour (blue at twilight, grey under
cloud, green under aurora, teal under water). Clouds are one layer of fbm noise at the cloud height, moving with the wind:
the same field is drawn in the sky and cast on the ground along the sun's direction, so a shadow lies under its cloud.
Haze is brighter toward the sun and along the horizon on the sun's side, in the sky and on the ground alike, so the two meet
without a seam. Library thumbnails keep a neutral afternoon light whatever the sky.

**Motion.** Drifting clouds and their shadows, moving aurora, twinkling stars, meteors, caustics and lightning run while
**Animate** is on; it starts off when the system asks for reduced motion. Lightning is a few gentle pulses at a time, can
be switched off (*Show lightning flashes*), and is never shown with reduced motion. **Time-lapse** runs the hour on (a day
in a minute) with the clouds racing; moving the hour stops it.

**Kept.** The chosen sky, each sky's changed parameters, the hour and Animate are kept in this browser
(`ozone.atmosphere`). With nothing kept, the sky is Broken cumulus at its own hour (14:00).

**Cost.** The sky is one full-screen pass with a few fbm octaves (five for the clouds, sixteen cheap layers for an aurora),
no ray marching. Cloud shadows add three noise octaves to each lit pixel of the ground and plants while there are clouds;
under water the caustics take their place.

## Geological Studio (Design ▸ Geology)

Bedrock outcrops, cliffs, escarpments, boulders and glacial erratics made by **LITHOS**, a procedural geology engine
(`lithos.js`, run in workers by `lithos-worker.js`), placed on the terrain and drawn with the rest of the scene
(`geology.js`, `geology-studio.js`). **Procedural approximations, not surveyed geology.** The design notes and stated
limits are in `docs/GEOLOGY.md`.

**Where it sits.** *Geology* on the ribbon has the studio, the tools (*Select*, *Point*, *Line*, *Polygon*, *Move*,
*Rotate*), *New seed*, *Delete*, *Undo* / *Redo*, the exports and *Show*. The studio is the **Geology** pane of the editor
(on a phone, in the editor sheet). *Contents* has a Geology group listing each exposure
with its eye, and the plan view a *Geology* layer.

**Drawing.** *Point* places a boulder, an erratic or a small outcrop at a click; *Line* draws a cliff, escarpment or ridge
along its crest; *Polygon* draws the outline of an outcrop or a limestone pavement. Double-click or Enter finishes; Esc
clears. All three work in the 3D view and on the plan view. A polygon's rock is cut to the outline exactly, holes
included; a long line or a large polygon is made in pieces whose beds run straight across their joints.

**The studio** edits the selected exposure, or — with nothing selected — the recipe the next one of that kind is drawn
with. It has the thirteen scenarios as cards (bedded, carbonate, metamorphic, crystalline, glacial and volcanic, each
saying which kind of feature it suits) and two boulder recipes; the nine lithologies (granite, sandstone, limestone,
slate, gneiss, basalt, conglomerate, quartzite and schist); placement (name, *Strike follows* the compass or the rock,
scale, heading, form, erosion process); and every parameter by section — form, material, structure (bedding, dip,
strike, folds, joints, veins), stratigraphy and faulting, process and weathering, terrain (burial, *Terrain conformance*,
soil cover), surface material and mesh resolution. A changed value is marked, and its dot puts it back to the preset's.
Each slider is one step of Undo when it is released.

**On the ground.** Rock is sunk into the true elevation (never the exaggerated display) and its top can follow the
ground; talus lies on it. The walker stands on outcrops and cannot step up a cliff; the vehicle drives round rock; new
trees avoid rock when the forest is next grown. Rock casts and takes the sun's shadows and fades into the haze. Up close
it carries the full procedural material — beds, folds, joints, veins, crystals, weathering, lichen and a photographic
rock face — and three levels of detail switch by distance; on a phone, coarser meshes and a shorter distance for the
full material.

**Kept and shared.** An exposure is a recipe and a place, never a mesh: it is kept with the project (or in this browser
per terrain), placed again by its longitude and latitude, and made again from its recipe — the same rock every time.
*Recipes* exports them as GeoJSON (WGS 84) and *Import* reads them back; *Export .glb* writes the selected exposure, or all
shown ones, as a glTF anchored by longitude, latitude and elevation.

## Ways of looking: hillshade, elevation colours, depth to water (`display.js`)

None of these changes an elevation or a model result.

- **3D hillshade** (*Terrain ▸ Display ▸ Hillshade*, also on Home and View; Contents ▸ Terrain ▸ 3D hillshade). A crisp analytical
  hillshade of the surface alone: each facet of the terrain mesh lit by one light, with no texture, no haze and nothing standing
  on the ground. Light azimuth and altitude, a z-factor (for the shading only) and contrast are in the Terrain editor; *Keep the
  ground colours* shades the elevation colours or the depth to water instead of drawing in grey.
- **Elevation colours** (Contents ▸ Terrain ▸ Elevation colours, or *Terrain ▸ Display ▸ Elevation*). The elevation surface in a
  colour ramp over its true range — terrain, viridis, spectral, earth, grey or magma — continuous or in 5 to 20 bands, with an
  opacity and a legend.
- **Depth to water** (Contents ▸ Water ▸ Depth to water, or *Water ▸ Depth to water*). The cartographic depth to water the
  hydrology models, from the **first run on the source surface** — it stays the site as surveyed, whatever is sculpted since —
  draped on the ground from 0 m to a depth you set, in a choice of ramps, continuous or in classes with a line at each class
  edge. It is a terrain index of how near the ground is to water, not a measured water table. Real terrain only.
- **The forest's trees** have their own eye in Contents (and *Vegetation ▸ Forest ▸ Trees*): ground plants and deadwood stay.

**Ribbons.** *Navigate* (how you move, the walking figure, cruise, hiking pace, speed, view distance, flight path, camera),
*Paint* (biomes · vegetation · models · water · terrain) and *Hydrology* (watercourses and channel initiation, channel shape,
depth to water, wet areas, the design's drainage) join the others.

**Free sculpting** (*Terrain ▸ Shape ▸ Sculpt*). The brush alone — raise, lower, smooth, flatten — for shaping what is
seen, outside the earthworks workflow. Its strokes are **visual only**: the surface you see and walk on changes, but the
hydrology (channels, wet areas, depth to water, the drainage comparison) keeps reading the terrain without them. They are kept
with the terrain, undone stroke by stroke, cleared together, and marked `visual` in the operation log. For cuts and fills the
drainage should follow, use Earthworks.

## GIS layers, buildings and pins (Map tab)

**GIS layers** (`gis.js`, `layers.js`) are read from NS GeoNOVA (ArcGIS REST) for the square and burnt into a 256² *land model*
over it. What each is used for, and why:

| Layer | Source | Used for |
|---|---|---|
| Forest inventory (stands) | NS DNRR Forest Inventory (`FOR_Forest`) | Each stand's species composition in tenths (SP1–SP4), crown closure and height set the **species mix, density and height** of the trees; its land class (`FORNON`) decides whether trees grow at all |
| Wetlands | NSHN wet features | Peat and moss ground; black spruce and tamarack where there are trees |
| Roads | NS Road Network | A cleared strip, paved (asphalt) or gravel by class and surface; trees, shrubs and boulders kept off |
| Buildings | NSTDB 1:10 000 (optional) | Footprints at a nominal storey count; OSM is preferred where it has heights |

**Ground by land class.** Where the layers are loaded, each class has its own ground surface: **forest** floors are needle
litter under conifers (dark, red-brown, mossy where damp) and leaf litter under hardwoods, split by the stand's conifer share
(from its species, or its softwood/mixedwood/hardwood cover type when none are listed); **agriculture, meadows, old fields,
corridors** are field grass and lawn; **brush** shrubby regrowth; **barrens** red-brown heath over rock; **harvests** slash;
**bogs** peat and sphagnum; **urban land** cool grey hardstanding with lawn patches; **unpaved roads, shores and beaches**
gravel; **paved roads** asphalt. Building footprints keep trees off but are not painted (with buildings hidden, the ground
shows). The six land-class photographs are listed and replaceable in *Terrain ▸ Ground textures* like the rest.

Land classes from the forest inventory, and what they do to vegetation (trees · shrubs · ground plants, relative to forest) and
ground: **forest** (stand species, density from crown closure) · **harvest** (few trees, many shrubs; litter and slash) ·
**brush** (regeneration and shrubs; grass and litter) · **windthrow/dead** · **treated stand** · **moose meadow** (grass) ·
**barren/blueberry** (heath; rock and moss) · **bog/wetland** (black spruce and tamarack; peat and moss) · **old field** (grass,
scattered young trees) · **agriculture** (no trees; grass) · **coastal** (rock) · **urban, quarry, transport** (no trees;
lawn and stony ground) · **utility corridor** (shrubs, no trees). NS species codes without a model in the engine go to the
nearest equivalent (beech and tolerant hardwoods → sugar maple, poplar and intolerant hardwoods → white birch, red and jack pine
→ white pine); the stand keeps its codes. With a DSM, the measured canopy still decides *where* trees stand (but never over a
road or a roof) and the stand decides *which*. In plant-community mode the stand's composition replaces 85 % of the community's
for trees and the habitat model only nudges it; ferns keep the community's. *Vegetation follows the layers* and *Ground
textures follow the layers* switch each half off; the panel lists the land classes found and the stands' species.

**Buildings** come from **OpenStreetMap** through OpenFreeMap's vector tiles (OpenMapTiles schema; `osm.js` decodes them):
footprints with `render_height` — OSM's height, or its building levels × ~3.7 m, or a nominal height. Each stands on the lowest
ground under its outline and rises to the mean ground plus its height, lit and shadowed with the scene.

**Roofs and materials** (on by default; off gives the plain boxes). Each footprint gets a form from its size, shape (how nearly
it fills its oriented rectangle) and height, with a seed from its outline so the same building is drawn the same way every time:
*sheds* (a mono-pitch or low gable) for the smallest; *houses* (hip, gable or gambrel roofs, eaves that overhang, chimneys) up to
about 420 m² and 12 m; *complex* outlines (L, T and the like) a hipped roof over an inset of the outline; *barns* (gambrel or a
low gable, with a ventilator) for long, narrow footprints to 1600 m²; and *blocks* — anything larger or taller — a flat roof
with a parapet and rooftop units. Walls are clapboard, shakes, brick, stucco or metal siding, with windows by storey, white
trim on houses and a lit window here and there after dusk; roofs are asphalt shingle, standing-seam metal or (flat) membrane.
A concrete foundation shows where the ground falls away. The panel lists how many of each form were made.
*Extrude in 3D* off lays the footprints flat; *Height scale* multiplies every height.

**Pins**: turn on *Drop pins*, click the terrain. A pin shows its **latitude/longitude** (decimal and DMS), **UTM** (zone, easting,
northing) and ground **elevation**; the datum is NAD83(CSRS) and heights are CGVD2013, as HRDEM is (on the demonstration
terrain the coordinates are illustrative). Pins can be renamed, walked to, copied and exported as CSV or GeoJSON; they are kept
per terrain in this browser.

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
- **Walking figure** (`V`): a third-person view that follows a jointed figure in field gear (hi-vis vest with reflective bands, pack with straps and a bottle, cap, boots). Its feet are placed on the ground where they fall and roll through each step (heel strike, flat, toe-off); the pelvis turns with the stride and the shoulders against it; it leans into its speed and into the slope, breathes when standing, turns its head toward where you look, and casts a soft shadow.
- **Figure** (Move tab): the walking figure is the **Trail rider**, a rigged character read from a model file (`figure.js`;
  `figures/trail_rider.glb`: the reduced-detail version of its file, 42,000 vertices and 41 joints, in riding jacket, knee
  guards, boots and helmet). Its skeleton is posed each frame from its idle, walk and run clips, blended by what you are
  doing, and the mesh is skinned to it on the processor. Textured materials are drawn in the mean colour of their texture.
  Walk and run follow the distance covered, so the feet keep pace with the ground. It stands on the terrain under you but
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
  key at the height that keeps the lower foot on the ground. The same tool reads the model's textures and sorts its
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
  Meshy); changed here as described. Credits for these models are in **About OZONE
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
  cursor, picked afresh at every press (the canopy, where a canopy height model is drawn; otherwise the ground):
  - **drag** moves: the ground you took hold of stays under the cursor; middle-drag does the same;
  - **right-drag**, or a drag with `SHIFT`, `CTRL`, `⌘` or `SPACE` held, turns the view about the point pressed (a small ring marks it);
  - the **wheel** zooms towards the cursor — a notch closes about a quarter of the distance, with a short glide, and never
    passes through the surface; a trackpad scroll zooms smoothly;
  - a **double-click** flies to the point; the **arrow keys** (and `W A S D`) move over the ground, faster with `SHIFT`;
    `N` faces north; `ALT`+`1`…`5` view from above, and from the south, north, west and east;
  - on a touch screen **one finger** moves the ground, **two fingers** turn about the point between them, pinch towards it
    and twist, and a double-tap flies there; a tap is a click (place, identify, pins);
  - while a brush or a drawing tool has the left button, middle-drag moves and right-drag turns; on a touch screen one
    finger paints and two navigate.
  **Classic** is the earlier orbit: drag to turn about a target above the ground, **Shift-drag** or middle-drag to pan, the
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
  covers are left out so the lamps show. Each wheel spins, steers and rides the ground, and the knuckles and brake calipers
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
  steers and rides the ground. Another low-poly model with separate wheel nodes is added the same way: an entry in `VEHICLES`
  with its file, scale, the palette colour that is paint, and its measured wheelbase and track. A model whose parts are named by
  material, like the Raptor, takes `mats` (each material's finish) in place of the palette colours.
- The **AT-ST walker** (`vehicles/at_st.glb`, drawn 8.6 m tall) walks rather than rolls. Its file came rigged and animated, and
  `tools/pack-skinned.py` packs such a model keeping its own clips (it folds the wrappers above the skeleton into one root turned
  to face forward, sorts its colours into flat shades and merges near vertices). It plays its own stationary pose and walking
  action, blended by speed, with the walk paced by the distance covered (about 33 m a clip) so its feet keep to the ground. It is
  driven like the others — physically it is a slow, sure-footed vehicle with a high cab (7.3 m eye height) — and the cab view
  looks out from its head. Model: "Star Wars AT-ST [Rigged]" by smithson17, CC BY 4.0 (Sketchfab), modified. It is in the globe's Drive too.
- **Wacky physics** (`G`, or the Move tab): low gravity, a much bigger engine, bouncy everything. It flies off crests and off its
  own jump (`SPACE`), turns in the air (`W S` pitch, `A D` roll), bounces when it lands hard, ricochets off trees and can land on
  its roof — `R` puts it back on its wheels. The read-out shows the longest time in the air.
- The vehicles `W` throttle, `S` brake and then reverse, `A D` steer, `SPACE` handbrake, `SHIFT` more
  power, `V` cab or chase view; the mouse looks around. A **vehicle bar** switches vehicle on the fly: a
  button for each, or `N` for the next (`SHIFT`+`N` for the one before) while the mouse is looking around. A read-out shows speed on a **speedometer dial** (needle, lit arc, the figure and the gear in its centre; the scale runs a little past the set top speed), the slope under the wheels and the surface. The bar and the read-out sit at the **top** of the 3D view, clear of the dashboard and wheel that fill the foot of it in the cab view. In the cab the pickup, the monster truck and the 4×4 have a hooded pair of dials behind a wheel raised into view, a centre stack and a lining overhead; the 4×4's windscreen is framed by pillars and a header (its windscreen frame and hardtop, solid blocks from outside, blocked the driver's view and are left out from the seat). In every layout the dial stands alone at the top right of the view, translucent, and the slope and the surface join the small read-out box at the top left (elevation, bearing, frames a second), as on a phone.
- It reads the ground: it climbs slowly and runs away downhill (it cannot climb much past 27°), is fastest on paved and gravel
  roads (GIS roads, the demonstration trail), slow on wet ground and peat, and very slow in water. The body rides its four
  wheel contacts on a sprung, damped pose, so it pitches and rolls over the LiDAR's own relief; each wheel follows the ground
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

- **Nature**: wind, stronger with the sky's wind (Atmosphere), with height above the ground and with your speed; leaves in the wind where there
  are trees; birdsong by day, most at dawn, less at midday, quieter in autumn, wind and overcast; crickets on summer and autumn nights; frogs
  on spring evenings near water; an owl now and then at night; running water, lapping and surf where they are near; rain where it rains; thunder a few seconds after
  a lightning flash and under a stormy sky. Sounds of the ground fade as you fly up, leaving the wind.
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

## Games: the game browser, each game's own page, and levels (`games/`)

The landscape editor makes the levels; each game runs as a web app of its own.

- **OZONE Games**, `games/` — the OZONE Games logo (`games/ozone-games-logo.webp`: put another picture in its place and it is
  shown) over high ground in mist, drawn by one fragment shader, `games/relief.js`: seven ridgelines going back into a pale
  haze, mist drifting in the valleys, contour lines on the nearest slopes; nearly without colour, so the logo is what is
  looked at; one still frame for reduced motion, the page's own gradient with no WebGL. Under it every game in
  `games/index.json`, as a plain list: a small mark, a name, a line, each opening on its own page.
- **A game's own page**, e.g. `games/botanyblast/` or `games/acornalley/` — the same engine, nothing copied (the page is generated from
  `index.html` by `tools/build-game-page.mjs`, with a `<base>` back to the site), installable with its own manifest, and
  the game alone: no ribbon, docks, Workspace or editing panels, ever. Its splash, level menu and start card show the
  game's logo; the splash says, in small print at its foot, that it is powered by the OZONE Terrain & Vegetation Engine. It opens on the game's published levels (for now, Level 1 alone); a finished game's
  *Another level* and the *Levels* button come back to them, never to the editor.
- **Pause and the way out.** While a game is played the top bar has a pause button beside *Levels*; **P** or **Esc**
  pause too, and so does switching away from the tab.
  Paused, the clock stops and nothing moves; the panel offers Resume, Restart, Levels (this game's) and All games (the
  game browser). `games/pause.js` is shared by every game.
- **Quiet dialogs.** Every game's start, end and pause card and its banners share one calm look (`games/games.css`):
  a dark, see-through card, small type, muted titles and outlined buttons.
- **Touch movement** in every game is one stick (`games/stick.js`): put a thumb down anywhere in the lower left of
  the view and slide; the further, the faster, and on foot the rim runs. It replaces the four-button pad while a game
  is played (the editor uses the same stick in walk, fly and drive). A drag anywhere else still looks around.
- **Levels** are made here, in the editor: **View ▸ Game ▸ Export as game level…** downloads a `.o3level` holding
  the terrain, layers, design, sky, vegetation and the game's settings; it plays with no service calls. Publish it by
  adding the file to `games/<game>/levels/` and its line to that folder's `index.json`. `games/README.md` has the details.

## Botany Blast: a plant-finding game (`games/botanyblast/`)

**Move ▸ Game ▸ Botany Blast** (Studio: View ▸ Game). Plants of Nova Scotia are placed across the current
landscape, each on ground that suits it. Each shows as a floating badge on a beam of light. Go to one and it is
collected: a species card appears (photo, names, family, rank, origin, habitat, the points and why) and the species
joins your list.

- **Modes.** *Blitz* is 10 minutes. *Survey* has no clock and ends when every plant is found or you press Finish.
- **Where plants go.** Each spot is read from the scene: water and its depth, the shore, channels, wetness, tree cover
  and the conifers' share of it, roads and built ground, the painted biome. That gives the spot habitats (peatland,
  marsh, swamp, shore, floodplain, salt marsh, aquatic, hardwood forest, coniferous forest, disturbed ground). A
  species is drawn for the spot from those whose habitat tags fit, commoner species more often. Between 60 and 260
  plants, by the size of the terrain. A species may stand in more than one place.
- **Reach.** 4 m on foot, 7 m in a vehicle, 9 m flying (and within 14 m of the badge's height, so a high pass does
  not collect).
- **Points.** By how seldom the species is photographed in the province (10 to 60). Conservation concern adds 60
  (S3), 120 (S2) or 200 (S1). The first of a family adds 20, the first from a habitat 30. Introduced plants score
  half. A repeat of a species already listed scores 5. Finds within 25 s of each other build a streak, up to ×1.5.
- **Read-out.** One bar along the foot of the view: score with the clock and any streak, an arrow with the distance to
  the nearest plant still standing and what kind it is, and the counts. Its **^** opens the rest above it: Walk · Drive ·
  Fly, the list, the heat map, **Play again** (the same map, new placements, score back to 0) and Finish.
- **L** opens the list (by plant group; click a row for its card). **H** shows the heat map: for each place, how
  many different plants not yet on your list are near it. It fades as you collect.
- **The end** gives the score, species of how many, families, habitats, best streak, the best find, the plants of
  conservation concern, and your best score on this terrain.

The plant data is an extract of the Fraxinus NS Flora Explorer (`botany/species.json`, 1,482 species with a licensed
photograph; rebuilt by `tools/build-botany.mjs`). Photographs are not stored here: the card loads them from
iNaturalist's open-data store, names the observer and the licence, and links to the observation and to the species'
NS Flora page. See `botany/SOURCES.md` for sources and terms.

**The placements are generated for the game. They are not records**: no real locality of any plant is used, and the
photo-frequency score is not a rarity measure. The rules (suitability, placement, scoring, heat map) are a pure core
tested in `test/botany.test.js`.

## Acorn Alley: a maze chase on the roads (`games/acornalley/`)

Play it at `games/acornalley/`, or choose it from the launcher's games. The level's mapped roads (Nova Scotia Road
Network) are the maze, seen from above. Acorns lie along every road. You are a squirrel gathering them while four
raccoons hunt you along the same roads.

- **Controls.** Arrow keys or WASD point the way, as the screen shows it. On a touch screen, slide a thumb on the lower left of the view. The squirrel
  keeps running and takes your turn at the next junction that has one. Pointing back the way you came turns it round at
  once. Q and E turn the view; the wheel zooms.
- **The raccoons.** *Bandit* goes straight for you. *Sly* heads for where you are going. *Patch* works with Bandit to
  cut you off. *Dozy* chases when far away and wanders off when close. They leave the den one by one, and every so often
  all four break off to their own corners of the maze for a few seconds.
- **Golden acorns** (four, at the far corners) make the raccoons run for a few seconds, a little less each round.
  Catch one then and it goes back to its den: 200, 400, 800, 1,600 points in a row.
- **Points.** 10 an acorn, 50 a golden acorn. Clearing a round scores 1,000 × the round, and every second round gives
  a life back (up to five). You start with three lives. The next round is faster.
- **The maze** is the roads nearest the middle of the square, up to about 3.6 km of them, so a round takes minutes
  rather than an hour. Crossing roads become junctions. A road that connects to nothing, and short stubs left by the
  map, are left out. A faint glow along the roads marks the maze.
- **Levels.** It plays any level with mapped roads. Level 1 is Botany Blast's first level, shared from its folder
  rather than copied.

The rules (the road graph, acorn placement, moving along the graph, how each raccoon chooses its way, points) are a pure
core tested in `test/acorn.test.js`.

## Deadfall: an island two winters after it was cut off (`games/deadfall/`)

*(A wave shooter in the explorer until 2.13.0, and Zombie Ridge before that; `games/zombieridge/` still sends you on.)*
Deadfall is now an open island on a page of its own, on the same path as Pigeon City: a generated island with a town on
it (`island.js`, `city.js`), which nobody has kept for two winters.

- **The story.** A freighter brought salvage timber ashore with something living in the wood. The town went; the mainland
  cut the cable and scuttled the ferry. What is left has sorted itself into three: the Cannery (yours: forty people and a
  harbourmaster, Ostrander, who keeps a log and talks to you on the radio), **the Cordon** (the quarantine garrison that was
  left behind and still enforces it) and **the Tallymen** (wreckers who count everything they take). Seven missions, one
  after another, end at a boat: a supply drop, food from the market, antibiotics from the Cordon's dispensary, a battery
  and fuel for the truck, the transmitter on the high ground and what walks round it, two minutes of carrier while
  everything on the hill comes, and the long pier.
- **The island gone to ruin.** A game's `ruin` (0 to 1) in `IslandFlight.open`'s `play` hooks: grass and low plants take the
  streets from the kerb inward and up through their cracks (`islandtravel.js` `wild`), moss lies on paving and on whatever
  is flat, rain has streaked the walls and ivy holds them, the cars are rust without shine, and no lamp is lit. City wear
  is at its most (`citywear.js`: shut and ruined buildings, litter, graffiti); nobody walks or drives; wrecks stand in the
  road where they stopped. Camps, the Cannery's door, the transmitter and the pier's signal are built in `shapes.js`.
- **The dead** are the town's own citizens (`citizens.js`), drawn with their arms out and their heads gone to one side,
  greyer and stained: the fallen, runners, callers (who bring the rest) and the Foreman, who is large. They stand about
  until they know of you, go to noise and to light, are quicker and more numerous after dark and as the days go, and gather
  in nests. `actors.js` moves them; `render.led` draws them with the street's people.
- **The other two groups** keep camps with a gate. Wary, they warn anyone past the gate and then turn on them; hostile,
  they shoot on sight; friendly, they let you in. Both trade at the gate for rations, take presents, remember theft and
  shooting, and put down the dead who come near. Parties of either go about the town.
- **What you carry.** A pry bar (quiet), then a pistol, a shotgun and a rifle as the missions hand them over; ammunition
  apart from the pack; eight pockets (more with rank) of bandages, kits, rations, cloth, spirits, scrap, flares, firebombs
  and fuel; two things can be made (a bandage, a firebomb). A flare draws the dead to it; a gun is heard a long way.
- **Scoring.** Points for the dead (more for a head, for the bar, for an unbroken run), for nests, salvage, survivors sent
  home, days lived and missions; a difficulty scales the score; dying costs an eighth of it and some of the pack. Ranks
  bring pockets, health, a steadier hand. The journal keeps the count and the end gives a grade.
- **Day and night** pass (an hour is 55 s); you can sleep at the Cannery after seven. The truck needs a battery and fuel,
  drinks, and runs the dead down. **M** is the map of the whole island; the corner chart shows what is close.
- **From one's own eyes.** Arms and weapons are rigid parts built in `viewmodel.js` and drawn by `hands.js` after the world, so they
  neither go through a wall nor swell with the rifle's glass. Each frame's pose is a hold (at the hip, at the eye, running,
  lowered at a wall or at a friend), what is being done, and springs for weight and kick. The right button (or **X**) aims: a pistol
  or shotgun along its own sights; the rifle through its glass, at 2.5 to 8 times (the wheel, `s.zoom`), which moves with the
  breath until **Shift** holds it. A shot kicks the view, and most of it comes back; it lights what is near, throws its case, and
  chips brick, ground or car. The shotgun is loaded a shell at a time and can be fired between two. **V** strikes with what is held.
- **On foot.** **Shift** runs (one cannot fire, and the dead notice sooner); **C** crouches (steadier, quieter, harder to hit).
- **What one is told.** The mark says struck, head or killed; a red arc shows where harm came from, a pale one where one of the
  dead comes on out of sight; the edges close in and the heart is heard when little is left. The dead gather themselves for a
  moment before they lunge. What is under the cross is named, red for what is hostile and blue for those who have not turned.
- **The picture.** Each day has its sky, most with a sun in them (`play.js` `WX`). The menu's **Picture** chooses Sharp, Balanced
  or Fast (`play.quality`: the width drawn, the rate held and the floor under it), and says what is being drawn, how fast, on what.
- **Controls.** WASD, the mouse to look (click takes the pointer; the menu sets its speed) and to fire, or **F**; **R** reload, **Q**, the
  wheel or **1–4** the weapon, **E** use, **H** bind a wound, **G** a flare, **B** a firebomb, **Tab** the pack, **J** the
  journal, **Esc** the menu; on a touch screen, buttons, and the stick pushed right forward runs. A gamepad: triggers aim and fire, X
  reload, Y weapon, RB strike, LB flare, right stick crouch, A use, the cross bind, pack and firebomb. The game saves itself; the lobby offers to continue.
- **The same number is always the same island** (`world.js` `params`, `plan`): who you are, how hard, and which island
  are chosen in the lobby.

The rules (`rules.js`), the island's plan (`world.js`) and those who move (`actors.js`) are pure and tested in
`test/deadfall.test.js`; the words are `story.js`; the island itself is `play.js`, and the page `deadfall.js`.

## Night: torch and moon (`night.js`)

**Sky ▸ Night**, and two buttons on the right edge of the view (bottom right on a phone).

- **Torch** (**F**, or the torch button — always there on foot, and in the other modes once it is dark or while the torch is on): a cone of warm light from
  just below your eye. It lights whatever is in front of you — ground, trees, grass, water, placed models — brightest near
  you and fading by its *reach* (15–90 m, default 45 m), with a *brightness* control. It is added in the picture's final
  pass from the depth of each pixel, so it needs **high dynamic range** (Sky ▸ Rendering, on by default). It casts no shadows
  of its own. In a vehicle it serves as headlights.
- **Moon**: *As the sky has it*, *Tonight's moon* (the real phase for today's date), *Choose a phase* (new to full and back)
  or *No moon*, and **Moonlight** (25–300 %). At night the moon is the key light, so its phase and this setting decide how
  bright the ground is; it also sets the disc drawn in the sky. It applies to the Atmosphere Studio's skies (Blue hour,
  Starry night, Aurora and the rest); every sky has the moon once it is night.
- **Night light** (0–100 %): a soft, even, cool light added to the sky's as it gets dark (none by day), up to about a
  bright moonlit night's, so the ground, the trees and the grass can be seen without the torch. The same setting is in
  the globe's **LIGHT & WEATHER** menu, for the planet.

**Mute**: the speaker button on the view silences every sound at once and keeps the sound settings as they were.

**Keep walking on a phone**: in Walk, double-tap ▲ to walk on without holding it; steer with ◀ ▶, and ▼ (or double-tap ▲
again) stops. On a keyboard it is **R**, and it is also *Cruise* in Move (Navigate in the Studio).

## Ground colour, shrubs and scatter

- **Ground cover greenness** (Terrain tab, default 70%) draws open ground, and to a lesser degree the forest floor, towards living grass-and-groundcover green. At 0% the ground photographs show as they are (leaf litter and soil tones).
- **Shrubs are grown by the tree engine** (`veg/trees.js`, `SHRUB_PRESETS`), with the trees' own wood model, leaf clusters, bark, levels of detail and season colour: a short stock dividing low into many stems. Eight species fill four roles, chosen by the height asked for: **speckled alder** clumps on wet and open ground; **witherod** and **mountain holly** as tall shrubs; **hobblebush** (with young witherod and holly) under the canopy; and as low **heath** lowbush blueberry to about half a metre, black huckleberry, sheep laurel and rhodora above that. In autumn the blueberry and huckleberry turn red. Tall-shrub cover also carries young trees, and low cover carries conifer seedlings.
- **Small trees are young or stunted trees, not mature ones scaled down.** Each species has three saplings (to about 3.4 m: crowned to the ground) and two poles (to about 10 m: the engine's juvenile stage). On **barrens, bogs, lichen barrens, outcrops and burns** a tree under 9 m takes the **stunted** growth form instead — a thick, crooked stem, a crown wide for its height and green to the ground, lopsided — for the spruces, fir, tamarack, white and jack pine, red maple and white birch.
- **Foliage** is painted at life size (a sugar maple leaf about 12 cm, a few hundred leaves to a spray) and lit leaf by leaf: the
  atlas carries a relief texture — each leaf's tilt and depth — so a flat card catches the sun unevenly and shows a sheen. It varies in brightness and hue within a crown, is darker and bluer inside than on its sunlit surface, glows when backlit, and no two crowns have the same outline.
- **Scatter** (Vegetation ▸ Paint) places any number from 1 to 500 of the chosen item; larger numbers spread over a wider area.

## Plant library

`library/` holds scanned plant models drawn **as vegetation**: instanced with the generated plants through the same shader (sun,
sky light, shadows, wind, distance thinning) and placed by the same rules. Each model has a **role** — the generated plant it
stands in for — and takes a **share** of that plant's places (shares of one role add up; 1 replaces it outright), so it follows
wetness, shade, the land model, painted biomes and the community forest exactly as the plant it replaces.

**All ferns and ground vegetation are now scans:**

| Role | Model | Source |
|---|---|---|
| fern | Fern | Poly Haven `fern_02` (four plants) |
| tallfern (cinnamon, ostrich, interrupted) | the same fern, drawn taller and darker | Poly Haven `fern_02` |
| grass | Grass tufts, green (70 %) and dry (30 %) | Poly Haven `grass_medium_02` and its dry colour map (five tufts) |
| moss | Moss cushions on the shaded, moist forest floor and wet ground | Poly Haven `moss_01` sprigs packed into cushions by `tools/build-clump.py` |
| sedge | the same tufts, darker and bluer | Poly Haven `grass_medium_02` |
| forb | Wood sorrel (60 %), celandine (40 %) | Poly Haven `shrub_sorrel_01`, `celandine_01` |
| rush | Blade scans on curved cards | ambientCG `Foliage001`, built by `tools/build-card-plant.py` |
| cattail | Leaf scans on curved cards, with spikes | ambientCG `Foliage008`, built by `tools/build-card-plant.py` |

All CC0. The scans are of the plants' **forms**: they are not Acadian species (one fern stands for all six ferns; celandine and wood
sorrel for the forest-floor forbs). Shrubs and trees are still generated, but for sheep laurel among the heath (below). The streamed engine
(*Plant communities · streamed*) keeps its own plants. The Models tab lists the library with its sources and a count of each in
the scene, and places any of them by hand.

| Field (`index.json`) | Meaning |
|---|---|
| `file` | a single-file `.glb`: triangle meshes and one base-colour texture whose alpha is the cut-out (optionally a normal map), or untextured with vertex colours (`COLOR_0`); meshopt compression is read |
| `role`, `share` | as above; `sapling` (with `species`) replaces the smallest trees of those species; `heath` takes a share of the low heath shrubs; `sphagnum`, `cottongrass`, `crowberry`, `tussock` are bog plants with no generated stand-in |
| `height` | `[min, max]` m, for placing by hand (in the vegetation each plant takes the generated plant's size) |
| `variants` | `roots`: each root node of the file is its own plant |
| `view` | how far it is drawn, metres |
| `tint` | optional `[[r,g,b],[r,g,b]]` colour range (one model can serve two roles in two colours) |
| `source`, `url`, `licence` | where it came from and under what terms — keep these for every model |
| `far`, `near` | optional coarser file (same plants or stones, root for root, geometry only is enough) drawn beyond `near` m |
| `size`, `moss`, `sink`, `place` | stones only: diameters it is drawn for `[min, max]` m, how much of its top is greened (0–1), the part of its height set below ground (default 0.2), its size in the picker |

**Bog and wetland plants** come from the OZONE Groundcover Lab's original wetland collection and its bog assets (round 3):
modelled (not scanned) plants, mosses and lichens of Acadian peatlands and barrens, coloured per vertex. Their many materials and textures are baked into one vertex colour each by
`tools/pack-vertex-colour-plant.py` (`python3 tools/pack-vertex-colour-plant.py model.glb out.glb --name "…"`, then
`gltfpack -kn -km`, quantised but not meshopt-compressed, which would need the decoder from the network), so each is one draw; the shader's vertex-colour branch (part 8) lights, shadows and sways them like the
others. The Lab's LOD1 is the near level (simplified where it was heavy) and its LOD2 the far one.

| Role | Model | Near / far triangles | Where it grows |
|---|---|---|---|
| sphagnum (35 %) | Sphagnum hummock (*S. fuscum*-like), 0.12–0.3 m tall, ~1.5 m across | 15,373 / 7,291 | open bog peat, thinner under a treed swamp's cover; fen |
| sphagnum (20 %) | Sphagnum hummock, magellanicum-form (rose-red, broad heads; a visual type, not an identification) | 14,828 / 6,772 | as above |
| sphagnum (15 %) | Sphagnum hummock, *S. flavicomans* (rust-gold, compact) | 17,092 / 6,788 | as above |
| sphagnum (15 %) | Haircap moss hummock (*Polytrichum strictum*) | 17,845 / 6,827 | as above |
| sphagnum (15 %) | Peat-moss hummock with a wet hollow (*S. pulchrum*-inspired hollow; its optional water surface is not used) | 16,230 / 5,161 | as above |
| cladonia | Reindeer lichen mound (*Cladonia*, mixed), 9–18 cm tall, set on the ground rather than into it | 13,798 / 4,090 | painted lichen and heath barrens, outcrop, jack pine, krummholz; a bog's drier hummocks |
| cottongrass | Tussock cottongrass (*Eriophorum vaginatum*) | 16,490 / 4,360 | open bog and fen |
| crowberry | Black crowberry mat (*Empetrum nigrum*) | 16,440 / 4,743 | open bog; the heath and lichen barrens and krummholz painted with it |
| tussock | Tussock sedge (*Carex stricta*) | 14,078 / 4,334 | fen, sedge meadow, marsh, shallows; wet edges of water |
| heath (35 %) | Sheep laurel (*Kalmia angustifolia*) | 19,373 / 10,298 | wherever heath shrubs grow (bog, barrens, pine and spruce stands) |

The bog roles have no generated plant to share with, so they stand only where the library has them, on wet (≥ ~0.6), open,
peaty ground back from open water; how much of each a painted biome carries is in its `plants` (paint.js). Their colours do not
follow the season. © Fraxinus (Groundcover Lab); the hummock's colour comes from a CC0 *Sphagnum fuscum* photograph (iNaturalist
photo 211586096). About 6 MB together. The Round 3 lichen's far level is the near one simplified further, as its own LOD2
draws a cut-out lace texture this path does not carry.

**Stones and boulders are scans too** (role `rock`), from Poly Haven (CC0), chosen for glacial till and the granite and sandstone
of Nova Scotia: mossy and lichen-crusted stones and rounded boulders, no desert colours.

| Model | Drawn for (diameter) | Share | Triangles (far level) | Source |
|---|---|---|---|---|
| Mossy stones, grey (seven stones) | 0.1–2.2 m | 30 % | ~1,000 each (~360) | Poly Haven `rock_moss_set_02` |
| Mossy stones, brown (six stones) | 0.25–2.8 m | 25 % | ~1,200 each (~350) | Poly Haven `rock_moss_set_01` |
| Rock, weathered | 0.08–0.7 m | 25 % | 2,317 (359) | Poly Haven `rock_07` |
| Boulder, lichen | 0.9–6 m | 10 % | 3,879 (422) | Poly Haven `boulder_01` |
| Boulder, layered sandstone | 0.8–5 m | 10 % | 3,771 (291) | Poly Haven `namaqualand_boulder_02` |

They are drawn **wherever the explorer draws a rock**: the scattered stones (*Rocks and boulders* slider), a painted biome's stones
(cobble beach, rock outcrop, lichen barren, gravel beach), the channels' cobbles and boulders, and placed or scattered rocks from the
Stones group. Each stone takes a scan whose size range holds its diameter, picked by share and by its place (so the rest of the
scene does not move when the scans arrive); its scale is its diameter, it is turned at random, stretched a little differently along
each axis, sunk a fifth of its height into the ground, shaded darker toward the ground and greened on top like the generated rocks.
They are opaque and drawn with their own photograph and normal map in the vegetation shader (part 7), lit, shadowed and hazed like
everything else. Each keeps its full scan out to 28 m for a 1 m stone (7 m for a 25 cm cobble, 110 m for a 4 m boulder), a
~300-triangle level beyond, and is drawn to 160 m — about what the 320-triangle generated rocks cost. The Stones group of the picker
lists each scan by name next to the generated sizes (whose rocks are also drawn with scans). Until the scans load, or if they
cannot, every rock is generated as before (`trees.js`). Each scan is 0.4–0.7 MB with its 1k WebP colour and normal maps; the far
levels carry geometry only (6–60 kB).

To add a model: `python3 tools/pack-library-model.py model.gltf library/name.glb --alpha <material>=alpha.jpg [--only <material>]`
(folds a separate alpha map into the colour texture, keeps the normal map and drops the rest; `--bare` writes a far level with no
textures; a stone needs no `--alpha`), or
`python3 tools/build-card-plant.py rush|cattail <ambientCG folder> library/name.glb` for card plants; `python3 tools/build-clump.py model.gltf diffuse alpha normal library/name.glb [pieces] [radius] [dome]` for carpets
(moss) whose single pieces are too small to place one by one; then add its entry to
`index.json` and to `sw.js`. The stones were simplified first with `gltfpack -si <ratio> -sa -noq -kn -km -tr` (about 4,000 triangles a boulder, 1,000
a stone of a set; ~300 for the far level) from Poly Haven's 1k glTF.

Poly Haven's `fir_sapling` and `pine_sapling_small` were tried and removed: they model every needle as geometry (~400,000
triangles each) and, simplified to an instancable size, are bare twigs. **Scanned trees** are planned in
[`library/SCANNED-TREES-PLAN.md`](library/SCANNED-TREES-PLAN.md).

## Structures: the wind turbine (`structures.js`, `structures/`)

Built things that stand on the land at their real size. The first is a **wind turbine**: a 90 m tower, a hub at 92.6 m and
a 46 m rotor, 139 m to the tip. It is in the model list and the asset browser under **Structures**; choose it and **Place** it
with a click, or scatter a row of them. The size slider multiplies its real size. A new turbine is turned to face
west-south-west, give or take a few degrees, as a wind farm faces the prevailing wind. Its tower is solid to a vehicle.

**Levels of detail.** The model comes at three levels (20,096, 8,714 and 1,846 triangles). The finest is drawn within 260 m of
the eye, the middle one to 1.1 km and the coarsest to 12 km; the distance is to the nearest part of the turbine, so standing
under the rotor is "near". A level is taken up, and given up, 8% past the line, so a turbine at 260 m does not flicker between
two. A turbine placed at 2× changes level twice as far off. The coarsest level is read first (it is the smallest) and stands
in until the others arrive.

**The rotor turns.** The hub and its three blades are a part of their own (`rotor` in the file) and turn about the hub at
12 turns a minute, clockwise seen from in front, each turbine from its own starting angle.

**Globe and studio.** On a small planet a turbine belongs to the planet, not to the square. **Work on the planet ▸ TURBINE**
stands one where you click on land; UNDO with the tool in hand takes the last away, and CLEAR ALL takes them all with the
strokes. LAND HERE over a turbine opens a square with it standing at the same spot, facing the same way; a turbine placed,
undone or cleared in a landed square is put on, or taken off, the globe. They are kept with the planet in this browser
(`ozone.planetThings.<planet>`). The globe draws the same three files at the same distances, as flat-coloured solids (it has
no textures for them), and the rotor turns at the same rate. On real terrain and procedural worlds a turbine lasts for the
session, like every other placed model.

**Adding one.** `structures/index.json` lists each structure: its levels (`lods`: a file and the distance it is drawn `to`),
`view`, the `spin` node and its `rpm`, the bearing it is turned to `face`, its `foot` radius and, for the globe, a colour for
each material. `tools/pack-structure.mjs` packs a file as an authoring tool exports it (meshopt, quantised, KTX2 textures)
into what the app reads offline: plain floats and WebP base-colour textures, with its nodes kept. The turbine is
[tevy.dev](https://tevy.dev)'s wind-turbine-v2, CC0 1.0. `tools/check-turbine.js` is the headless check: place on the globe,
land, place in the square, back to the globe, with the level drawn at each distance.

**Present limits.** On the globe a turbine casts no shadow and is not solid to the walker or a vehicle; in the studio its
shadow is drawn when the shadow map is next made, so the rotor's shadow stands still.

## Standing water and flooding

All still water — the hydrology model's lakes, painted water and a flood — is one smooth surface (`water.js`): a flat plane
at each water body's level, cut by the terrain itself, so the shoreline follows the ground's contours exactly rather than a grid's
cells. Each pixel knows the depth beneath it: clear and bed-coloured in the shallows, dark in the deep, a thin bright line at the
shore. Shallow vegetated water is tea-brown with duckweed; flood water is silty.

- **Painted water** (biome brush: *Open water*, *Shallow vegetated water*) digs its own basin: each painted pond takes the level of
  the median ground it covers, and the ground inside is lowered to shelve from the shore to ~1.8 m (open) or ~0.4 m (shallow) —
  by no more than that depth and two metres, so on a slope the pond fills the lower part and the upper part stays a bank. Erasing it gives the ground back. Shallow water grows cattails, sedges and rushes; open water nothing.
- **Flood** (Water tab): fills everything below a chosen elevation; the panel reports the area under water.
- Vegetation keeps out of the water (emergent plants in the shallows), the vehicles slow in it, and the plan view shows it.
  Watercourses keep their own channels and water (`channel.js`).

## Painting biomes

*Paint biomes* (the brush in the button bar, `B`, or the Vegetation tab) brings out the build toolbar with the brush in hand.
Pick a biome from its dropdown and drag on the ground —
or on the plan view — and the land is repainted: the ground surface changes at once and the vegetation is regrown when the
stroke ends, in every vegetation source (procedural forest, forest on DSM canopy heights, plant communities).

| Biome | What grows |
|---|---|
| Spruce–fir forest · Acadian mixedwood · Tolerant hardwood · Hemlock grove · White pine stand · Birch and maple (young) | Forest of that composition, on needle or leaf litter, each with its own understorey (heath under pine, almost nothing under hemlock, ferns under hardwood) |
| Treed swamp | Black spruce, tamarack and red maple on wet peat; cinnamon fern, sedge, alder |
| Open bog | Sphagnum and peat, heath shrubs and sedge, a few stunted black spruce and tamarack |
| Marsh | Cattail stands, sedges and rushes; no trees |
| Alder thicket | Dense alder and willow clumps, a few young trees |
| Regenerating cut | Dense young fir, spruce and birch over slash |
| Meadow, old field | Tall grass and forbs, scattered shrubs and young spruce |
| Pasture, lawn | Short grass only |
| Heath barren | Blueberry heath over rock, a few stunted conifers |
| Bare ground, gravel | Nothing |
| Open water · Shallow vegetated water | A dug pond, ~1.8 m or ~0.4 m deep; cattails, sedges and rushes in the shallows |
| Salt marsh | Cordgrass and salt hay on tidal mud |
| Mudflat | Bare mud, a few sedges |
| Sand beach · Gravel beach · Cobble beach | Sand with a little beach grass; shingle; rounded cobbles and boulders (placed as stones) |
| Lichen barren (Cladonia) | Reindeer-lichen mats over thin soil and rock, low heath, a few stunted conifers |
| Rock outcrop | Bedrock and boulders, lichen on the rock, heath in the cracks |
| Wildflower meadow | Grass thick with flowers (forbs, and flecks of colour in the ground) |
| Burnt forest | Standing charred snags over burnt ground; fireweed and grasses coming in |
| Sand dune | Drifted sand raised into dunes — transverse ridges with a gentle windward and a steep lee side, hummocks and blowouts, about 1.6 m at most and fading out at the edge — under beach grass (marram), a few bayberry and rose |
| Fen | Shallow water (~0.15 m) over peat, thick with sedges, rushes and grasses, and scattered tamarack (a few black spruce) |
| Sedge meadow (beaver meadow) | An old pond bed: sedges and bluejoint, wet underfoot, alder and willow at the margins, no trees |
| Coastal krummholz (tuckamore) | Wind-pruned white spruce and balsam fir about 3 m tall, dense and low over heath and rock |
| Blueberry field (managed) | Lowbush blueberry, cut and burnt in rotation: low heath, grass and a few rocks, no trees |
| Floodplain forest (intervale) | Silver maple (drawn as sugar maple), elm, ash and red maple over ostrich fern on the alluvium |

- **Brush**: size 2–80 m (`[` `]`, or Shift + wheel); **shape** (round, square or diamond; the outline on the ground shows
  it); **hardness** (100% paints the whole shape; lower, the outer part thins out toward the edge, cell by cell, so the biome
  feathers into what is there — a thin inner line shows where the solid core ends); **density** (a forest's crown closure;
  cover for the rest); **stand age**
  for forest biomes (regenerating, young, mature, old growth — the stand height); **natural edges** roughen the outline.
  Right-drag or Alt-drag looks around while the brush is out; `W A S D` still move. **Eraser** removes paint.
- **Undo / Redo** by stroke (`Ctrl+Z`, `Ctrl+Y`), **Fill** the whole square, **Clear**. *Show biome colours* tints the ground
  by biome (and by inventory stand) while the brush is out. The bar lists the area painted in each biome (all of them in
  its tooltip).
- **How it works** (`paint.js`): a painted biome is a stand in the same land model the GIS layers fill — a land class (the
  ground surface), a species composition, a crown closure and a height — plus how wet the ground is and the biome's own
  palette of shrubs and ground plants. Paint lies over what the layers say: erasing gives the mapped stand back, reloading
  the layers keeps the paint, and Identify reads it. Under a canopy height model the paint decides what stands on painted
  ground, not the LiDAR. It works on the demonstration terrain too.
- Biomes proposed and not built yet: a conifer plantation in rows, eelgrass beds, coastal cliff and talus.
- Paint is kept per terrain in this browser (`localStorage`, `ozone.paint.<terrain>`). The biomes are plausible assemblages
  written as rules, not habitat models.

## Painting grass

**Grass comes with the biomes.** Every painted biome and every mapped land class carries a grass of its own, without the grass
brush: meadow grass near full cover in meadows, old fields and farmland, lawn in pasture and (thinly) on urban land, sedge in
marshes, swamps, bogs and on any mapped wet ground, wavy hair-grass tufts under pine, on barrens and thinly on the forest floor
(least under hemlock), marram on beaches. It is patchy, thins out on steep ground and stays off roads, buildings and water. It
is worked out from the land model when that changes (a moment after the biome brush rests) and is not stored. Where you have
painted grass yourself, the denser of the two is drawn; *Grass with biomes* in the grass panel switches the land's own grass
off. It needs a land model — painted biomes or loaded GIS layers with *vegetation from layers* on.

*Paint grass* (`T`, the build toolbar's **GRASS**, or Vegetation ▸ Paint ▸ **Grass**) paints a dense cover of grass — a lawn, a
hay meadow, a sedge meadow — far denser than the scattered grass tufts of the ground vegetation, with the same brush in 3D and
on the plan view. It is **visual vegetation**: it changes what the scene looks like where it is painted, not the land model, the
biomes, the forest, Identify or any mapped or modelled land cover.

| Grass | Height | What it looks like |
|---|---|---|
| Lawn, mown turf | 6–12 cm | Short, even, deep green (bluegrass, red fescue); drawn to ~16 m, the ground's colour beyond |
| Meadow, hay field | 35–90 cm | Timothy, redtop, orchard grass and fescue: mixed heights, seed heads, some blades drying |
| Wet sedge and rush meadow | 45–100 cm | Upright, blue-green, brown-tipped; dark spikes |
| Wavy hair-grass, dry barren | 20–45 cm | Fine, wiry, curling, bronze-green; airy silvery-purple heads |
| Dune grass (marram) | 50–95 cm | Stiff, grey-green, arching; pale straw heads |

- **What is painted**: a 512² raster over the square (about 1 m cells on the demonstration terrain), each cell a grass
  density 0–100 % and a type. The brush takes the biome brush's **size, shape and hardness** (`[` `]`, Shift + wheel); a
  soft brush ramps the density toward its edge. **Density** is the cover the brush lays: a stroke moves each cell toward it
  by how much of the brush reaches there, without building up within the stroke; the type changes where the brush is more
  than half on (or where there was little grass), so neighbouring types interfinger at a soft edge. **Eraser** (the type
  list, or the plan view's ERASE) takes grass away. **Natural edges** roughen the outline. **Undo / Redo** by stroke
  (`Ctrl+Z`, `Ctrl+Y`), **Fill** the square, **Clear**. The bar lists the area painted of each type, weighted by density.
- **Shown**: *Show grass* (also *Painted grass* in the Vegetation tab, beside Ground vegetation) hides or shows it without
  losing it; **Amount** (0–150 %) and **Height** (40–200 %) scale all of it; **Detail** (low, medium, high) sets how far and
  how finely the blades are drawn. The season (Vegetation tab) dries all but the lawn toward straw in autumn; the wind switch
  stills it.
- **How it is drawn** (`grass.js`): no grass geometry is stored. Each frame, three rings of cells fixed to the ground round the
  viewer — at medium detail about 0.18 m cells to 11 m, 0.45 m to 30 m and 1 m to 64 m — are tested in 16 × 16-cell tiles
  against the view and the painted density, and each tile in view with grass in it is one instanced draw of a clump of
  tapered blades (10, 6 or 5 blades of a few triangles). The vertex shader makes each blade from its cell and a hash —
  whether the clump is there (the density, from a texture), the blades' roots, heights, lean and curl, colour, drying blades
  and seed heads — so the same seed always gives the same sward. The rings cross-fade, far blades are fewer and wider, and
  beyond the blades the ground itself takes the grass's colour (darker near, where it is the shade between blades), so the far
  field still reads as grass. Blades sway with the trees' gust plus waves running across the field; stiffer grasses move less.
- **On the ground, out of the water**: blades stand on the terrain mesh's own heights (read from its vertices into a float
  texture and interpolated over its triangles, re-read when the surface is rebuilt and row by row while earthworks sculpts it),
  so they follow earthworks, painted ponds and vertical exaggeration. Grass is kept out of still water (each blade against the
  water level: ponds, lakes, a flood), the hydrology's water, the channels' water and bars, and the demonstration stream.
- **Cost**: at medium detail a view across a fully painted meadow runs about 20,000 clumps (1.5 million vertices, most of them
  culled clumps that cost only the vertex shader) in some 80 draws; low detail draws about a quarter of that.
- Grass is kept per terrain in this browser (`localStorage`, `ozone.grass.<terrain>`, run-length encoded); the display
  settings in `ozone.grass.settings`. The grasses are plausible forms for Atlantic Canada, not species records.

## Vegetation (Vegetation tab and Plant Studio)

**One generator draws every tree and fern** in the explorer — the forest, plant communities, plants you add, and the Plant
Studio: the procedural vegetation engine in `veg/` (documented in [`veg/README.md`](veg/README.md)). Trees are grown as
real branching skeletons and clothed in **textured foliage cards** from one painted atlas (`veg/atlas.js`: bottle-brush
spruce sprays, flat two-ranked fir and hemlock sprays, five-needle white pine tufts, sugar maple, red maple and birch leaf
clusters) over shaded crown masses, with near, mid and far levels of detail.

**Source** (top of the tab) chooses where the vegetation comes from, and shows only the controls that apply:

- **Procedural forest** — a stand grown on the site, not a scatter: stand development varies in patches (young, dense and
  short grading into old, tall and wider-spaced, shorter on steep, wet and exposed ground); canopy trees keep a spacing that
  grows with their height; gaps hold few canopy trees and fill with saplings, poles and shrubs; suppressed stems and advance
  regeneration (mostly shade-tolerant conifer) stand beneath the canopy, the youngest drawn with the engine's sapling-stage
  models; each species gathers in its own groves; conifer and hardwood sort into patches; crowns are fuller at gap and stand
  edges; and stand and biome boundaries interfinger over a few metres. Density, deciduous mix and ground vegetation below.
- **Forest on DSM canopy heights** — trees only where the canopy height model shows canopy, at its measured height.
- **Plant communities** — canopy, understorey and fern layers by community and site suitability, streamed around you:
  Acadian mixed, Red Spruce–Balsam Fir, Hemlock, Mixed hardwood, Forested swamp, Riparian forest, Fern-rich understorey, or
  *Mosaic by site*. Density, the weight given to the site (slope, aspect, terrain position, plus the hydrology wetness,
  channels and depth to water on real terrain), each species' share and the seed are adjustable; *Regenerate area* redraws a
  patch; with the DSM, *Use LiDAR canopy heights* stands trees on the measured canopy. *Site inputs used* lists every input
  and its source; missing data is never invented. The species–site rules are simplified demonstrations, not habitat models.
- **LiDAR point cloud** — the classified returns themselves, in place of generated vegetation.

Deadwood, the demonstration stream and *Regenerate vegetation* apply to every source. **Season** colours every tree and fern
(and sets the streams' water level, below). *Demonstration scene* sets up spruce, fir and yellow birch of all sizes over
ostrich and New York fern and stands you among them.

**Plant Studio** (*Plant Studio* button): a large, movable, resizable window over the scene for one plant at a time.
- Tree (11 species: red, white and black spruce, balsam fir, tamarack, eastern white pine, eastern hemlock, sugar and red
  maple, yellow and white birch) or fern (ostrich, New York, cinnamon, sensitive, bracken, interrupted); growth stage;
  **growth form** for trees (stand-grown, open-grown, spire, suppressed, slender pole, low fork, crooked).
- A large live preview: drag to turn, wheel to zoom, ⟳ turns it slowly, ⌂ resets the view, ⤢ fills the window; *Near*,
  *Mid* and *Far* show the levels of detail; the statistics give height, DBH, crown, branch and spray counts and triangles.
- Every geometric parameter is a slider (trunk, crown, branching, foliage; fronds and pinnae for ferns). Identical
  parameters and seed always give an identical plant.
- *Add to terrain* (the studio folds to its title bar while you click the ground), *Export .glb* (binary glTF in metres, Y up,
  origin at the base, the foliage texture embedded with the season's colour, species and parameters in the metadata),
  *Preset JSON* and *Load JSON*.

**Editing** (*Edit plants*): select a community plant or one you added by clicking it; change its height or orientation,
move it, give it a new seed, duplicate or delete it; export it, or every plant within 15 m, as a `.glb`. Edits are stored
as parameters (never geometry) for that terrain, in this browser.

**Rendering and performance**: detail quality, community view distance, full-detail distance, maximum community plants,
wind (all sources), and *Show level of detail*. Placement is deterministic (every plant comes from a global lattice cell) and
streamed in 32 m chunks; each species is a few shared, instanced prototypes generated off the main thread.

## Load real HRDEM from the map

Choose **Load HRDEM from map** in the panel. A map of Atlantic Canada opens (Esri imagery, topographic or OSM, with the HRDEM hillshade overlaid to show where LiDAR coverage exists). Click the map to place the square, or drag it; you can also type `latitude, longitude`, jump to your location, or move the square to the map centre. Pick a size (100 m, 250 m, **500 m** default, 1 km, 2 km, or *Custom*: any square side from 50 to 2000 m) and press **Load terrain**.

**Cell size.** The terrain mesh is always 257 × 257 nodes, so a smaller square gets finer cells: *Auto* uses 1 m cells up to
700 m, 2 m up to 1.4 km and coarser beyond, so no grid passes 1000 nodes a side. *Cell* can ask for 0.5 m or 0.25 m on a small square (the grid is capped
at 1000 nodes a side, so 0.25 m goes up to 250 m and 0.5 m up to 500 m). HRDEM itself is a 1 m product: finer cells are a smooth
(Catmull-Rom) resampling of the 1 m grid, said so in the panel, unless **Refine with LiDAR** is ticked. Then the COPC point cloud
for the square is fetched after the terrain and its ground returns (class 2) are gridded at the finer cell (`lidarground.js`):
each return's difference from the resampled surface is spread to its four nearest nodes, the median offset removed, gaps filled
from coarser levels, and the result lightly smoothed where the returns are sparse. The panel reports the returns used, the share
of nodes they reached and the RMS change. Once a point cloud is loaded (Vegetation tab, under the LiDAR point cloud), **Refine the ground** does the same for the square
already loaded, at a cell you choose, and *Restore* puts the HRDEM surface back.

The bare-earth DTM is fetched directly from NRCan, in the same order the Fraxinus OZONE app uses:

1. **HRDEM mosaic WCS 1.1.1** (`datacube.services.geo.ca/wrapper/ogc/elevation-hrdem-mosaic`, coverage `dtm`) — server-rendered, fastest for a small box.
2. **HRDEM STAC COGs** (`hrdem-mosaic-1m`, then `hrdem-mosaic-2m` where 1 m is absent) read by HTTP range request and resampled from EPSG:3979 in the browser — the fallback when the WCS is slow or empty.

The *Source* selector forces either one. The square is sized in metres at its centre latitude and requested at 1 m cells (2 m beyond 700 m), then resampled to the terrain mesh. Elevations are CGVD2013 metres. HRDEM NoData (some open water) is filled at the lowest elevation in the square and the panel states how much was filled; a square with almost no coverage is refused rather than drawn flat. Leaflet, proj4 and geotiff.js load on demand from jsDelivr, so the map loader needs a connection. The last square is remembered in `localStorage`. From the console: `HRDEMMapLoader.load(lat, lon, size, 'auto'|'wcs'|'stac', dsm, mappedWater)`.

### Real canopy from the DSM

With **DSM canopy heights** ticked in the map loader (default), the HRDEM surface model is fetched on the same grid and the canopy height model is CHM = DSM − DTM. **Cover follows the CHM directly**, and the tall trees stand on the treetops found in it (`canopy.js` `tops`, 2.15):

| CHM height | Cover | Drawn as |
|---|---|---|
| ≥ 7 m | Trees | Spruce or maple at the canopy height around the stem |
| 2–7 m | Tall shrubs | Tall shrubs; above 4.5 m, half are young trees |
| 0.5–2 m | Low vegetation | Low shrubs at the CHM height |

A treetop is a cell that nothing higher stands near, once the canopy is lightly smoothed; the circle it is judged in widens with the height there, from 3.7 to 6 m across. Each gets a tree of its own height. No field count was available to check the tops against, and a broad hardwood crown can show two, or two close trees one. The canopy between them is then filled: stems are packed by a minimum spacing that grows with the canopy height at that spot (about 2.2 m for a 7 m stand, 4.5 m for a 22 m one), so local stem density is whatever fills the measured canopy. *Forest density* tightens or loosens that spacing (up to 24,000 trees and 14,000 tall shrubs). **Cover and heights are measured; species are inferred** from crown shape and wetness, and the deciduous-mix slider nudges it. Buildings are tall in a CHM too and are not separated from trees. *Vegetation ▸ Procedural forest* switches to the procedural forest.

### Ground vegetation

Ground plants are placed by wetness (the Wetland Evidence Index, and distance to water): bunchberry and grass tufts on dry ground (grass in the open), wood ferns on moist ground, tall ferns on wet ground under cover, sedges and rushes on wet open ground and banks, and cattail stands at the water's edge and on saturated ground. *Ground vegetation density* scales all of it from 0 to 300%. Close to the viewer, the forest floor's own understorey (bunchberry, wood sorrel, New York fern, wood fern and sedge, at the density of the Groundcover Lab) fills in beneath them: see the next section.

### The forest floor (`groundcover.js`)

Merged from the **Groundcover Lab** (V2.5), a standalone study of one 20 × 20 m woodland plot. What came over is its ecology of
the floor and its close-up contact detail, rebuilt on OZONE's own data and renderer. Its trees, lighting and atmosphere stayed
behind (OZONE has its own), and so did its photographic GLBs (about 270 MB; the scanned ferns, grasses and stones of `library/`
stand in for them).

- **The substrate field.** A raster over the square (about 0.6 m cells, at most 1,400 a side) of what the floor is made of at each
  point: **needle litter, leaf litter, damp fern ground and moss**, as shares adding to one. It also records how much the point is
  forest floor at all, how close it is to a trail or road edge, how close it is to wood, and how wet it is. It is worked out from what is
  in the scene. Every tree's crown shades the ground round its stem and drops its litter there (a conifer needles, a broadleaf
  leaves), so a spruce stand has a floor of needles and a mixed stand has both, in patches under the trees that made them.
  Moss gathers round stems, along fallen logs and round stumps and stones. Moisture comes from the wetness model (WEI), mapped
  wet ground and the channels' banks; hollows collect water and slopes drain it. At trail and road edges the floor wears to grit. The
  weights are the Lab's (`substrateField`): dry litter where it is dry, and the more so under conifers; ferns in a band of moist
  ground away from wood; moss with wetness, wood and shade. With plant communities or the LiDAR cloud (no trees given), the canopy
  model and the stand composition stand in for the crowns.
- **On the ground** (*Forest floor from the trees*, Vegetation tab ▸ Forest floor and site): the terrain shader tints the floor by the
  field with the ground photographs. Needle litter is drawn from the needle photo, leaf litter from the leaf photo (warmer in autumn), damp fern ground as dark
  duff with moss, and moss as moss. Grit is drawn at trail and road edges.
- **Ground plants follow the floor**: ferns gather in the damp pockets and grow in **colonies** (a fern that takes there
  gathers more of its kind round it, out to about 1.5 m), moss round wood and in wet hollows, grass thins on needle litter, and the
  forest-floor forbs grow on leaf litter and moss. The counts are as before; only where the plants stand changes. Off the floor
  (open ground, wetlands without trees) nothing changes.
- **Forest floor detail** (3D, close to you): curled fallen leaves (old litter browns, with fresh orange, red and yellow in autumn),
  drifts of needles, mats of feather moss, twigs, and grit at trail edges. Each is a ~30 cm patch of a few dozen triangles, made
  in code as the Lab's floor meshes were, so no geometry is stored and nothing is downloaded. As the painted grass, each frame draws
  rings of cells fixed to the ground round the viewer, at medium reach about 0.3 m cells to 9 m and 0.6 m cells to 23 m (scaled
  by *Floor detail reach* and the performance preset's detail distance). The vertex shader decides from a hash of the cell
  and the substrate field whether a patch of each kind lies there. It stands the patch on the terrain mesh's own heights and keeps it out of
  still water. Patches receive the sun's shadows and the haze, and cast no shadows of their own (the Lab's choice as well). *Floor detail
  amount* (0–150 %) scales it. Above about 45 m over the ground it is not drawn.
- **Understorey plants near you** (from the Lab 1.8, *Visual study*): the low plants of an Acadian forest floor, drawn the same way
  as the floor detail, in rings round the viewer at Lab density (tens of plants a square metre where they suit). There are five:
  **bunchberry** (*Cornus canadensis*: whorls of four or six leaves, with the four white bracts of its flower or a bunch of red
  berries), **wood sorrel** (*Oxalis montana*: three heart-shaped leaflets on slender stalks, a few white flowers), **New York fern**
  (*Thelypteris noveboracensis*: single fronds along a creeping rhizome, the blade tapering at both ends), a **wood fern**
  (*Dryopteris*: a vase of eight to ten fronds) and **sedge** tufts (*Carex*). Each one is made in code, as the Lab made them: a
  patch of several plants of 200–500 triangles, no stored geometry. Each grows where the Lab's moisture niche puts it, along the
  field's wetness, and on the ground it likes. Bunchberry grows on drier conifer and mixed litter and moss, and wood sorrel on
  moist ground under conifers. New York fern takes damp hardwood and mixed floor, the wood fern moist fern ground, and sedge wet
  hollows and seeps. A noise of each one's own gathers them into clonal mats (bunchberry, sorrel) and colonies (New York fern).
  None grows on the tread of a trail or on a log. The niches are written twice, in `understorey()` and in the shader, and
  the two must change together. The herbs are drawn out to about 11 m, the New York fern and sedge to 20 m and the wood fern to
  28 m (medium reach), and beyond that the forest's own ferns and ground plants carry on. They sway in the wind. With the season
  (Vegetation tab), bunchberry flowers in spring and early summer, fruits from late summer and turns maroon in autumn. Wood sorrel
  flowers in summer. New York fern yellows in autumn and lies flat, brown, in winter, and sedge goes to straw. *Understorey amount*
  (0–150 %) scales it. The Lab's photographic plants (scanned ferns and grasses, leaf cut-outs) were not brought over: the
  library's scans already cover the ferns and grasses, and the Lab's own notes call the cut-outs' species unverified.
- **Show the substrate field** draws the field over the ground: amber needle litter, tan leaf litter, blue damp fern ground,
  green moss, darker green round wood. The panel lists the forest-floor area and its make-up.
- **Cost.** On a 1 km square the field takes about 2 s of computation. It runs a row at a time, in 8 ms slices, in the background after
  the forest is grown, and the ground plants read only the cells they ask about while the forest grows. A script that cannot wait
  calls `Groundcover.settle()`, which finishes the field at once. The settings are kept in this browser (`ozone.floor.settings`).
- The field is a model of plausible substrate from the scene's own trees, wood and wetness. It is not a survey and has no field
  calibration (neither did the Lab's). The Lab's chunk streamer (`ozoneGroundcover.mjs`) and its trampling (plants bent
  where something passed, recovering over seconds) were not taken over: the GPU rings replace the streamer, and the trampling is a candidate for later.

### Hydrology, wet areas and mapped water

On any real terrain, `hydrology.js` models drainage and the **Wetland Evidence Index (WEI)**.

**Analysis halo.** The map loader fetches the DTM for the square plus a margin (60% of the square's side, between 150 and 600 m — 300 m for a 500 m square) and the model runs on that whole window, so contributing area, channels and depth to water at the square's edge come from the ground that actually drains into it. Only the square is displayed. A file import has no halo, and the panel says so.

**Mapped water (Nova Scotia).** With *NS mapped water* ticked in the loader, watercourses and waterbodies are read from the NS Topographic Database hydrography (the NSHN service at `nsgiwa.novascotia.ca`, the same layers and feature-code rules Fraxinus OZONE uses; swamp, marsh and bog polygons are left out because those are wetlands, which are modelled here). They are drawn on the terrain and used by the model: mapped watercourses are burned 2 m into the routing surface so modelled flow follows them, and both are water sources for depth to water and height above drainage. Outside Nova Scotia the query returns nothing and the panel says so.

**The model.** OZONE's `standard` conditioning — mapped watercourses burned, then **selective breaching** of barriers up to 30 m long and 5 m deep (road embankments and berms are cut through rather than ponding water behind them; ported from OZONE's `selectiveBreach`), then Priority-Flood fill (with ε) — followed by D8 routing, flow accumulation, modelled channels above a contributing-area threshold with Strahler order, open water (mapped waterbodies, HRDEM NoData, and detected coherent flat surfaces), then the five WEI terms.

**Wet areas = the Wetland Evidence Index**, restated term for term from OZONE (`lib/wetlandEvidence.ts`, profile `ns-hrdem-v1`): a weighted mean of five linear memberships, multiplied by a slope gate.

| Term | Weight | Full evidence at | No evidence at |
|---|---|---|---|
| Depth to water (slope-weighted cost distance from water) | 0.30 | 0.10 m | 1.00 m |
| Height above nearest drainage | 0.20 | 0.5 m | 4.0 m |
| Topographic wetness index | 0.18 | 12 | 6.5 |
| Depression depth (pre-burn fill) | 0.17 | 0.50 m | 0.05 m |
| Topographic position, 15 m radius | 0.15 | −0.30 m | +0.10 m |

Slope gate: ungated to 4% grade, fully suppressed at 15%. Open water is excluded (a lake is not wet ground). Potential wetland is index ≥ the **threshold** (default 0.45, OZONE's candidate threshold; slider 0.25–0.85) in patches of at least 500 m². The **boundary line** (thin and solid) is the level set of the index at the threshold, traced by marching squares, so it sits where the index crosses the threshold rather than on cell edges.

The *Hydrology* panel has Natural / Classified symbology (Classified paints OZONE's index classes: low 0.25–0.45, possible 0.45–0.65, likely 0.65–0.85, very likely ≥ 0.85, in a choice of six colour ramps, as four classes or a continuous blend, with adjustable opacity; mapped watercourses navy, modelled channels by stream order), switches for mapped water, modelled watercourses, wet areas and the wetland boundary, and sliders for the index threshold and channel initiation. Modelled channels are drawn only beyond mapped water, so a mapped reach is not drawn twice. Vegetation follows the model, and the minimap shows all of it.

**What this is not.** The index is terrain evidence only — not a probability and not a delineation; soils and vegetation are not observed. Differences from OZONE: depression depth is measured on the raw surface, flats are routed by the fill's ε gradient, and the grid is the explorer's ~2 m mesh rather than a 1 m study grid. Mapped water is placed with a simple local projection and can sit a metre or two from the LiDAR.

### Watercourse channels

Every watercourse — mapped (NSTDB), modelled from the DEM, or the demonstration stream — is **cut into the terrain as a
channel** (`channel.js`, Water tab ▸ *Watercourse channels*) instead of being a uniform ribbon laid on the ground. Five
connected systems:

1. **Channel geometry.** Where the DEM shows a channel (a trough at least 0.25 m deep between two bank tops), its bank tops,
   width, depth and position are **measured** from cross-sections every metre and the centreline is snapped to it. Where it
   does not, the channel is **reconstructed**: bankfull width from contributing area by hydraulic geometry
   (W = 2.9 · A^0.42, A in km²), depth from width, and a meander (wavelength ~11 widths) kept on the valley floor. Either way:
   width varies along the reach, cross-sections are asymmetric at bends (steep, deep outer bank; gentle inner bank with a
   point bar), outer banks are undercut, and incision changes gradually. LiDAR rarely reaches a submerged bed, so even a
   measured channel's bed is set below the DEM's thalweg by an inferred water depth — the DEM constrains the geometry, it
   does not dictate every feature. The bed never sits more than ~1.8 depths below its own banks: over a rise it rises and
   water ponds behind it.
2. **Terrain modification.** The surface grid is carved (only ever lowered) along every channel, so the terrain mesh,
   walking, plant placement and shadows all follow the channel.
3. **Bed and bank materials.** Bed substrate by reach type and unit (silt and organic deposits in lowland glides and pools,
   gravel on pool–riffle reaches, cobble on riffles, boulders on step–pool and cascade reaches), drawn as stones sized by
   the grain; banks of exposed mineral soil in bands with roots where they are cut, wet gravel at the toe, sod at the top,
   and an apron that fades into the ground. Cobbles, boulders (lines of them at step lips), large wood across and along the
   channel, and root wads at undercut banks are placed as instances.
4. **Hydraulic morphology.** By bed slope: lowland glide (< 0.5 %), pool–riffle (0.5–3 %: pools at bend apexes and below
   wood, riffles at inflections, ~6 widths apart), step–pool (3–8 %: boulder steps every 2–3 widths, the bed a staircase),
   cascade (> 8 %). Confined reaches (valley walls close) are narrower with steeper banks.
5. **Riparian vegetation.** A zone map — water, active bed and bars (scoured: nothing grows), lower bank, bank, bank top,
   floodplain — with each point's height above the water steers the ground layer: sedges, rushes and cattails at the water's
   edge, grasses and tall ferns on the banks, alder and willow on the bank tops; trees keep clear of the channel. Plant
   communities read the same channels as their water and distance-to-water layers.

**Three surfaces, adjustable separately**: the *bed*, the *banks* (with the adjoining terrain apron) and the *water*, each
switchable. *Incision depth* (0.3–2.2× the measured or reconstructed depth), *Water level* (share of bankfull depth; follows
the season — spring 75 %, summer 45 %, autumn 55 % — until set; *Season* returns it), *Bank undercut*, *Meandering* (reconstructed reaches
only), *Bed material* (finer or coarser than the reach gives) and *Smallest channel* (modelled channels draining less are
not cut). The water is depth-toned (shallow water shows the bed), ripples faster and foams on riffles and steps, and reflects
the sky. The panel reports the reaches, the share measured from the DEM, the reach types and units, and the wetted area.
In the *Classified* hydrology style the analytical ribbons (by stream order) are drawn instead.

### Contours

*Topography ▸ Elevation contours* (off by default; the contour button in the bar) draws fine contour lines at 0.5, **1**, 2, 5 or 10 m. Options: index contour every 2nd, 4th, **5th** or 10th line (or none), line colour, line weight, index line weight (1–2× the regular line, default 1.6×) and opacity. Lines are computed per pixel from the surface elevation, so they are exact at any zoom and fade out where they would merge.

### Terrain surface

The terrain is drawn from the elevation grid **at the resolution it was delivered** — 1 m cells for a 500 m HRDEM square (a 500 × 500 mesh), not the ~2 m analysis grid — so the LiDAR's own micro-topography (hummocks, ruts, banks, old road beds) is in the mesh, and plants and the camera stand on it. Two controls under *Terrain source*:

- **Terrain smoothing** — a Gaussian of 0–4 m applied to that surface. *None* (default) is the LiDAR as delivered.
- **LiDAR relief emphasis** — strengthens the shading of the surface's departure from its ~5 m trend (1× is true shading, default 2.5×), so fine relief reads without the broad slopes darkening.

Hydrology always runs on the unsmoothed elevations. GeoTIFF and ASCII imports keep their own resolution up to 700 cells a side.

### Terrain in chunks, at a level of detail (`terrainlod.js`)

The terrain mesh is still one grid of vertices at the delivered resolution, but it is indexed in **chunks** (64 × 64 cells; 32
on a small grid) and each chunk at up to five **levels**: every vertex, every second, every fourth, and so on. Each frame only
the chunks in view are drawn, each at the coarsest level whose **error on the screen** is under about a pixel and a half —
a chunk's error at a level being the largest height difference between the surface and that level's coarser one — and whose
triangles stay small enough to carry the shading. Flat ground far away becomes a handful of triangles; broken ground, and
the ground at your feet, keeps every LiDAR cell. Neighbouring chunks never differ by more than one level, and the finer one
draws its edge in a stitched form that uses only the vertices its neighbour has there, so there are no cracks.
*Terrain ▸ Terrain level of detail* switches it off (every cell of the chunks in view is drawn).

- Nothing is added to the vertex buffer and nothing in it moves: sculpting still patches the mesh in place, and the chunks it
  touches are measured again.
- The **3D hillshade** is always drawn in full: it is an analysis of the surface as delivered.
- The shadow maps use fixed levels (full detail in the maps that follow you, one level down in the map of the whole square),
  because a map is kept for many frames and must not change with the view.
- Limits: a level changes at once as you move (no blending between levels), so a far ridge can shift by up to the tolerance;
  contours, water's shoreline and what lies on the ground follow the drawn surface and can shift by the same amount far away.
  This is level of detail **within the square**, which is still loaded whole; the ground beyond it is separate (below).

### The ground beyond the square, streamed (`rings.js`, `surround.js`)

The square no longer ends in the sky. Round it the ground carries on to the horizon as coarse tiles in **nested rings**: tiles
the size of the square in the first ring, three times that in the next, nine in the last (65 × 65 heights each; about 8 m,
23 m and 70 m cells round a 500 m square, out to some 7 km; a 1–2 km square gets two rings). The rings are centred on the
**viewer**: each frame the tiles wanted for where you are are looked up, the missing ones are asked for — a ring's missing
tiles together as one raster, the horizon first — and those not wanted for a quarter of a minute are dropped. **Flight may
leave the square** (to about 0.6 of the rings' reach), and the rings follow; walking and driving stay on the square.
*Terrain ▸ Surrounding terrain* switches it off, and the line under it says what is loaded. *View distance* now goes to 6 km:
at its default (750 m; it was 360 m) the first ring is clear and the far ones fade into the haze.

- **Where the heights come from.** On the demonstration terrain, the same function the square is made from. For a square
  loaded from the map, NRCan HRDEM asked for at each ring's own resolution, from the same sources in the same order as the
  square (WCS, then the STAC mosaic); a tile with no LiDAR coverage is left out, and NoData inside one is filled at its lowest
  elevation. A generated world (`procworld.js`) has no edge: its own function is asked, and its lakes and sea carry on as water. An imported file has no surroundings: a file says nothing about the ground round it.
- **Joins.** A coarser ring is cut away under a finer one once all of the finer one has arrived (the two overlap by a cell and
  a half), and under the square. Every tile, and the square itself, has a skirt hanging from its rim, so where two do not
  agree to the centimetre along an edge, what shows is ground and not sky. The square's 1 m edge and the first ring's ~8 m
  cells do differ by a metre or two on rough ground.
- **To look at only.** It is shaded relief in a forest's colours, lit and hazed like the scene. Nothing grows on it, nothing is
  analysed on it (no hydrology, no GIS layers, no designs, no Identify), it casts no shadow into the square, and it is not on
  the plan view, the layout sheets or the exports. The square is still the only ground the tools know; to work somewhere
  else, load that area.
- It is not drawn in the 3D hillshade, and in the bare-earth view it is neutral grey like the square.

### Shadows, bare earth and vertical exaggeration

- **Shadows** (*Atmosphere ▸ Shadows*, on by default): the terrain and vegetation cast sun shadows on the ground and on each other, from depth maps drawn from the sun's direction. They are **cascades**: one map covers the whole square, and up to three finer ones follow you (about 30 m, 130 m and, on a large terrain, 500 m round a point a little ahead of the eye), so a shadow near you is drawn at a few centimetres a texel — a leaf's outline, a log lying on its own shadow — and fades into the coarser map further off. A map is redrawn only when the sun, the terrain or the vegetation changes or you leave the middle of it, and one map a frame at most, so swaying leaves keep still shadows. *Detailed shadows near you* switches the following maps off (one 2048² map of the square).
- **Bare-earth view** (*Terrain source*): hides vegetation and ground cover and shows the LiDAR surface as a neutral shaded relief lit from three directions. Wetland classes, water, contours and the wetland boundary still draw on it.
- **Ambient occlusion**: ground below its ~5 m trend (hollows, ruts, channels) is darkened and ground above it lightened, always on, strongest in the bare-earth view.
- **Vertical exaggeration** (1–6×): stretches elevations for display. Contours, the elevation readout and hydrology keep true elevations; vegetation keeps its true height.

### Frame rate and quality (`perf.js`)

*Atmosphere ▸ Performance* sets how hard the renderer works. The frame rate is limited by the GPU's fill (pixels × the cost of
each), not the CPU, so the levers are the number of pixels and what each one costs:

| Preset | Resolution | Holds | Detail | Anti-aliasing | Other |
|---|---|---|---|---|---|
| Battery saver | 65 % of the window, at most 1.5× pixel ratio | 30 fps cap | 0.6× | 2× MSAA | no ambient occlusion, one shadow cascade, 30 fps when still |
| Tablet (default on a tablet) | 87 %, at most 1.5× pixel ratio, adaptive | about 45 fps | 0.75× | 4× MSAA | no ambient occlusion, the close shadow cascades |
| **Balanced** (default; Battery saver on a phone) | 100 %, adaptive | about 50 fps | 0.85× | 4× | 30 fps when still |
| Quality | 100 %, fixed | as fast as it goes | 1× | 4× | — |
| Ultra | 100 %, up to 3× pixel ratio | as fast as it goes | 1.35× | 8× | — |

**Adaptive resolution** lowers the render scale quickly when frames run long and raises it again slowly, holding back for 20 s
after a step up that did not hold; the image is upscaled, so it softens rather than stutters. The **frame cap** (30/60) and
**idle 30 fps** (when nothing has moved for 2.5 s) save power and heat on laptops and phones without changing the picture.
*Detail distance* scales the distances at which plants and terrain chunks change model. Every setting can be changed by hand
after a preset; the read-out shows the frame rate, the frame time on the CPU and the render scale. Higher frame rates are
possible on most discrete GPUs at Quality; on integrated graphics, Balanced trades a little sharpness for a steady rate.
Settings are kept in this browser (`ozone.perf`).

### High dynamic range, tone curve, bloom and ambient occlusion (`post.js`)

The scene is drawn into an off-screen half-float target (multisampled) instead of straight to the screen, and a short chain of
full-screen passes makes the picture: **ambient occlusion** from the scene's depth (creases, the foot of a stem, the ground
under a crown; within about 140 m), **bloom** of whatever is brighter than white, **exposure**, a **tone curve** and a light
vignette. Brightness above white is kept rather than clipped, and the sun's disc and its glint on water are written well above
white, so they glow and roll off instead of ending in a flat patch. *Atmosphere ▸ Rendering* has the switch, the tone curve —
**Filmic** (the ACES fit, eased in the shade), **Neutral** (colours below 0.8 unchanged, highlights compressed) or **Classic**
(clipped at white, as earlier versions) — exposure (±2 EV), bloom and ambient occlusion; they are kept in this browser
(`ozone.post`).

- **The surfaces' own lighting is unchanged.** Each shader still writes the colour it always did; the pipeline changes what
  happens to it afterwards. This is not physically based shading.
- **Views read against a legend are left alone**: hillshade, bare earth, elevation colours, depth to water, classified wet
  areas, Stands and x-ray reach the screen as drawn — no tone curve, bloom, occlusion or vignette — so a colour on the ground
  is the colour in its legend.
- **Sun glints on water are held in.** A glint is far above white only near the viewer; with distance, where it is smaller than
  a pixel, it falls back to an ordinary highlight, and bloom takes a brightness-weighted average of what it gathers and caps
  it — so a distant lake or stream does not throw sparks of bloom that come and go as the view moves (a glint is above white only within about 45 m, and bloom reads nothing as brighter than five times white).
- Thumbnails (models, skies) are drawn outside the pipeline, so a sky's thumbnail is a little flatter than the sky itself.
- Where the browser cannot draw to a floating-point target, the panel says so and the scene is drawn straight to the screen.

### Species

Eleven tree species, all from the vegetation engine: red, black and white spruce, balsam fir, tamarack, eastern white pine,
eastern hemlock, sugar and red maple, yellow and white birch — each with its own architecture (whorled or alternate
branching, excurrent leader or forking stems, crown shape) and its own painted foliage (spruce sprays; flat fir and hemlock
sprays; long pine tufts; maple, red maple and birch leaf clusters) and bark (birch bark is drawn in code, a layer each: white birch chalk-white in thin horizontal sheets with dark lens-shaped
lenticels, black branch scars and patches peeled back to salmon-tan; yellow birch bronze to golden-yellow, shredding in fine
horizontal ribbons). The ground ferns are the engine's New York, sensitive and bracken ferns, and cinnamon,
ostrich and interrupted ferns on wet ground.

**Species are inferred from the site, not from an inventory**: black spruce and tamarack on wet ground (tamarack where it is
also open), balsam fir and hemlock in shade on moist ground, white spruce and white pine in the open on dry ground, red
spruce in stands; red maple where wet, sugar maple and yellow birch on upland, white birch in openings and young stands. The
panel lists the resulting mix.

### LiDAR point cloud

*Vegetation ▸ Load LiDAR point cloud* reads the classified LiDAR returns for the loaded square from NRCan's CanElevation point clouds (COPC files read by range request) and shows them **in place of the generated vegetation** (*Vegetation ▸ LiDAR point cloud*). Colour by natural tones, classification, height above ground or return intensity; choose the point size; switch vegetation, ground and building returns on and off.

- **Coverage: Halifax County (NS), all of Prince Edward Island, most of New Brunswick, and parts of Newfoundland** — 49 NRCan acquisition projects and about 123,000 tiles. `catalog/index.json` lists the projects with their coordinate system and extent; each project's tile list is its own file, fetched only when the square falls inside that project. The rest of Nova Scotia has no NRCan-hosted point clouds. Elsewhere the loader says there is nothing to load.
- **Overlapping surveys**: New Brunswick was flown several times. One survey is read per load — the one covering most of the square, the newest among equals — never a mix. Where others exist, a *Survey* selector lists them and reloads from the one you pick.
- **Vertical datum**: HRDEM heights are CGVD2013 and some point clouds are CGVD28. The median gap between the cloud's own ground returns and the terrain under them is removed, and the panel reports the adjustment when it is 5 cm or more.
- **Classification varies by survey**: some classify vegetation into low, medium and high; others leave everything that is not ground or building unclassified. Either way, vegetation is taken from height above ground.
- `tools/build-copc-index.py` (adapted from Fraxinus HabLab) rebuilds or extends the index from the files' own headers: `python3 tools/build-copc-index.py ON/Lake_Simcoe_2019`. Projects in UTM zones 19–22 are recognised; other zones need their projection added to `pointcloud.js`.
- A point budget (1–12 M) takes whole octree levels, coarsest first, so it thins the cloud evenly rather than cropping it. The panel reports how many of the available returns were read and the class mix.
- copc.js and laz-perf load on demand from jsDelivr.

### Ground by land cover

The ground texture is chosen from **land cover combined with wetness**: leaf litter and moss under tree canopy, grass and low growth in the open, stony soil where the ground is bare, a plain hard surface on buildings and roads; wet and open reads as bog (sphagnum, pools), wet under canopy as swamp floor. Land cover comes from the canopy height model when that is all there is. Loading the point cloud refines it from the LiDAR classes: canopy and low vegetation as the share of returns at those heights, buildings and road surface from their classes, and bare ground from the brightness of the ground returns. *Terrain source ▸ Ground by land cover* turns it off.

### Model library and imported models

*Models* holds a library of natural items — small rocks to large boulders (scanned stones, with generated ones as the fallback), stumps, logs of three sizes, standing dead trees, grass tufts, sedges, rushes, cattails, ferns, shrubs of three sizes and all nine trees. Pick one, set its size, and either turn on **Place on click** and click the ground, or **Scatter 20** around the view centre; **Undo** and **Clear** remove them. A *Rocks and boulders* slider also scatters stones automatically, thickest on steep ground.

**Import 3D model (.glb)** adds your own model to the list: single-file glTF binary, metres, Y up, triangle meshes with base colour and texture. Meshopt-compressed files (`gltfpack -c` / `-cc`, with quantised attributes) are read; the decoder loads on demand from jsDelivr. Draco and KTX2 compression are not decoded and are refused with a message. Imported models are lit by the scene's sun, cast and receive shadows, and are placed like library items. Placed items last for the session only.

### Tree form

Each species is grown in several **growth forms** by the vegetation engine (the same forms the Plant Studio offers), and a tree's form is chosen from where it stands (with a DSM: how open the canopy is 6 m around it, and whether taller neighbours overtop it):

- Conifers: stand-grown, narrow spire (dense stands, wet ground), open-grown (stout, long branches, crown to the ground), suppressed (thin, sparse, crown high on a wandering stem).
- Broadleaves: stand-grown, open-grown (short stout bole, wide crown), slender pole, low fork (co-dominant stems), crooked.

On top of the form, every tree gets its own **stem diameter** (0.7–1.55× the model's) and its own **lean and sweep** off vertical: most stand nearly plumb, a few lean noticeably, more of them on wet or steep ground. Standing dead trees lean more.

### Deadwood and bark

*Vegetation ▸ Deadwood* adds standing dead trees (about 3.5% of stems, rising to 15% on wet ground: bare, branch-shedding, broken-topped), and coarse woody debris on the forest floor under tree cover — fallen logs of 3–14 m, mossed on their upper side, and stumps.

### Photographic textures

Bark and ground use photographic textures from [Poly Haven](https://polyhaven.com) (**CC0**), shipped in `textures/` (eight 512 px JPEGs, about 0.7 MB; sources listed in `textures/README.md`). Bark is wrapped round the stem and repeated along it in metres, with relief taken from the image's brightness — the way ez-tree maps its bark, and two of the three are the same Poly Haven images ez-tree ships. Ground blends forest litter, moss, grass, lichen rock and forest mud by slope, wetness, land cover and the GIS land model. **Rock faces** have a photograph of their own (`ground_rockface.jpg`): where the ground is steep, a picture laid flat from above smears down the slope, so the face is textured from the side — from the two horizontal directions, weighted by which way it looks — and its cracks and ledges keep their shape. Each photo is sampled with a different offset in different regions (blended across the region edges) and at two scales, and fades to its own average colour with distance, so its light and dark patches never line up into rows.

*Terrain ▸ Ground textures* shows the five ground photographs and where each is used, opens each full size, and lets you **replace** one with your own image (drawn into the same 512² layer; kept in this browser) or reset it. *Texture size* sets the metres one photo covers, *Texture contrast* how strongly its own patches show, *Hollow shading* how much hollows below the local trend darken. They load after start-up; until then, or offline on a first visit, the generated bark and procedural ground are used. *Terrain source ▸ Photo ground textures* switches the ground back to procedural.

### Surfaces and atmosphere

Ground is shaded procedurally: leaf litter, moss and grass in patches at three scales, bedrock and lichen on steep ground, peat and sphagnum where wet, and fine relief up close. Water has animated ripples, sky reflection and sun glint. *Atmosphere ▸ Atmospheric haze* turns distance haze off for a clear view of the whole area.

## Import actual HRDEM data from a file

1. Obtain NRCan HRDEM bare-earth DTM data through the CanElevation STAC collection `hrdem-mosaic-1m` or `hrdem-mosaic-2m` (https://datacube.services.geo.ca/stac/api/).
2. In QGIS clip a **roughly 500 × 500 m** AOI (recommended); reproject to a metric projected CRS such as NAD83 / UTM zone 20N (`EPSG:26920`) where needed.
3. Export a **single-band 32-bit float GeoTIFF** (elevation in metres). Prefer 1 or 2 m pixel spacing.
4. In the explorer choose **Import HRDEM elevation** and select the file. The WebGL terrain is rebuilt from actual raster values. Vegetation remains illustrative until species, canopy-height or other GIS layers are connected.
5. GeoTIFF imports require an Internet connection for the on-demand `geotiff.js` decoder. You can alternatively export an ESRI ASCII grid (`.asc`) from QGIS, which can be imported offline.

The viewer resamples up to 257 × 257 terrain vertices, for rendering performance. The importer uses raster pixel spacing to preserve horizontal scale (within the limits of correctly defined CRS metadata) and preserves elevation units. No vertical exaggeration is applied. The current importer supports metre-based projected rasters and can handle dimensions of 20 m–3 km. Missing raster values are replaced with the dataset's valid mean; use a DEM without large NoData holes.

**Data provenance:** The demonstration landscape is invented for demonstrating the engine, not sourced from any geographical DEM (its stream's valley floor is shaped to fall steadily downstream). The selected geographical *theme* is the real Wentworth Valley at approximately 45.607 N, −63.548 W. The map loader downloads NRCan HRDEM only when you ask it to. The demonstration stream is simulated and is intentionally disabled when importing a real DEM.

## GitHub Pages deployment

Upload the contents of this folder to the root of a repository on its `main` branch, then enable **Settings → Pages → Build and deployment → GitHub Actions**. The included `.github/workflows/deploy.yml` workflow will publish the site when you push.

## Architecture

- `index.html` — interface and data controls; the OZONE splash; `brand/` holds the OZONE mark, wordmarks and icons (from Fraxinus OZONE)
- `styles.css` — the controls, the start screen and what floats on the viewport
- `maploader.js` — the start screen: Atlantic Canada map picker with the projects sidebar, HRDEM WCS / STAC loader (DTM with analysis halo, DSM), NS mapped-water query
- `planet.js` — a small planet: its ground on the sphere, climate and biomes, the level-of-detail tiles and the flat square cut from it (pure; `test/planet.test.js`)
- `gullies.js` — gullies down the slopes: the height they cut and where their beds and ribs are, for the planet's ground and the Studio's shading (pure, MPL-2.0; `test/gullies.test.js`)
- `planetview.js` — the planet drawn and travelled: streamed tiles, sea, atmospheric scattering, orbit / fly / walk, plants round the viewer, landing a square; and the start screen's third pane
- `procworld.js` — a procedural world: the ground function, its water level, the biome layout and the preview (pure; `test/procworld.test.js`), and the start screen's pane that generates it
- `channel.js` — watercourse channels: measured or reconstructed geometry, terrain carving, bed/bank materials, hydraulic morphology, riparian zones, the bed / banks / water meshes (pure; `test/channel.test.js`)
- `terrainlod.js` — the terrain in chunks: index ranges per chunk and level, stitched seams, the error measure, the choice of what to draw (pure; `test/terrainlod.test.js`)
- `rings.js` — the ground beyond the square as rings of tiles: which are wanted for a viewer, tile meshes with skirts, grouping a ring into one request (pure; `test/rings.test.js`)
- `surround.js` — streams and draws those tiles: asking, dropping, the cut-outs between rings, flight beyond the square
- `audio.js` — sound: the model (ambience, town, footsteps, engines, knocks) and the mixer that plays the recordings in `assets/sound`
- `post.js` — the frame pipeline: the half-float scene target, ambient occlusion, bloom, the tone curve and exposure
- `display.js` — ways of looking at the terrain: the 3D hillshade, elevation colour ramps, the depth-to-water drape, the forest's trees on and off
- `sculpt.js` — terrain sculpting and earthworks: the operations, tie-in slopes, validation, volumes and layers, sections, and the routing helpers for the drainage comparison (pure; `test/sculpt.test.js`)
- `earthworks.js`, `earthworks.css` — the earthworks tool: the panel, drawing in the 3D view and on the plan view, the design surface, undo and history, the drainage comparison, exports
- `watercourse.js` — the watercourse design engine: stations, sections, profile, morphology, substrate, Level 2 hydraulics, checks, registered as an Earthworks operation (pure; `test/watercourse.test.js`)
- `watercourse-studio.js`, `watercourse.css` — the Watercourse Studio: the inspector, the profile and analysis dock, painting in 3D and on the plan, the visual-only sketch mode, exports
- `road.js` — the road design engine: alignment and stationing, the template (crown, shoulders, ditches in cut, fill slopes), vertical alignment with PVIs and parabolic curves, quantities and the mass haul, checks (pure; `test/road.test.js`)
- `waterbody.js` — the waterbody design engine: the spill by Priority-Flood, the extent as the level's contour, excavated basins with a littoral shelf, stage–area–storage (pure; `test/waterbody.test.js`)
- `design-studios.js` — the Road Studio and the Waterbody Studio: their editor panes, the plan-and-profile dock, the road surface as drawn, designed water in the standing-water surface, exports
- `docs/WATERCOURSE-STUDIO.md` — review of the Watercourse Studio brief, architecture and phased plan
- `atmosphere.js` — the atmosphere model: the skies and their parameters, the sun's arc and the moon's phase, the light, haze and colours each sky gives for an hour, the cross-fade (pure; `test/atmosphere.test.js`)
- `atmosphere-studio.js`, `atmosphere.css` — the Atmosphere Studio: the sky shader, the hooks that light the scene from it, the panel with its thumbnails, the Atmosphere ribbon tab, time-lapse and lightning
- `hydrology.js` — depression fill, D8 routing, channels, depth to water, HAND, TWI, TPI, the Wetland Evidence Index, candidate boundary tracing, rasterizers for mapped water
- `canopy.js` — canopy height model sampling
- `pointcloud.js` — COPC point-cloud loader (NRCan CanElevation); `catalog/` holds its tile index and `tools/build-copc-index.py` builds it
- `lidarground.js` — refines the terrain from the point cloud's ground returns at sub-metre cells (pure; `test/lidarground.test.js`), and the panel that runs it
- `perf.js` — the performance presets, render scale, adaptive resolution, frame cap and idle rate
- `gis.js` — the GIS layer catalogue (NS GeoNOVA), the forest-inventory reading (species codes, land classes), rasterising to the land model, UTM (pure; `test/gis.test.js`)
- `osm.js` — OpenStreetMap buildings: a vector-tile decoder, footprints, triangulation, and the building generator (roof forms, eaves, chimneys, materials; pure; `test/gis.test.js`, `test/buildings.test.js`)
- `layers.js` — GIS layers, buildings and pins in the explorer (the Map tab), the Stands view and Identify
- `toolbar.js` — the tool and view-mode logic and the x-ray legend (its own button row is no longer drawn: the ribbon presses its buttons)
- `studio.js`, `studio.css` — the Studio workspace: header, ribbon, Contents, the docked editor and asset browser, the status bar, and the drawer and sheets of the smaller arrangements. It moves the existing controls into place; it does not copy them
- `builder.js`, `paint.js` — the build tools (biome brush, grass brush, scatter, place) and the model picker; their controls are shown in the editor's Tool pane and the asset browser
- `groundcover.js` — the forest floor: the substrate field from trees, wood, wetness and relief, the ground plants' bias and the floor patches (pure; `test/groundcover.test.js`), and the GPU-instanced floor detail, the ground tint and the overlay
- `grass.js` — painted grass: the grass types, the density raster and its brush, undo and storage (pure; `test/grass.test.js`), and the GPU-instanced blade clumps and the ground tint
- `app.js` — native WebGL2 renderer, instanced vegetation with distance-based detail levels, terrain, navigation, raster importer
- `veg/` — the procedural vegetation engine: tree and fern generators, ecology and communities, placement and streaming, edits, GLB export, specimen preview, prototype worker (see `veg/README.md`)
- `vegapp.js` — connects the engine to this renderer: plant communities and editing in the Vegetation tab, and the Plant Studio
- `trees.js` — snags, logs, stumps, rocks (the fallback for the scanned stones) and ground plants (grasses, sedges, rushes, cattails, bunchberry); trees and ferns come from `veg/`
- `structures.js`, `structures/` — structures placed at real size with levels of detail (the wind turbine), in step between the globe and a landed square
- `library.js`, `library/` — the plant library: scanned plants and stones (`index.json` lists them), loaded after start-up and drawn as vegetation
- `textures/` — CC0 bark and ground photographs (Poly Haven)
- `credits.js`, `about.js` — the model credits list and the About panel that shows it
- `planetgeology.js` — a planet's geological provinces and where its rock formations show, made from its seed (pure; `test/planetgeology.test.js`); the globe draws them with `lithos.js`
- `manifest.webmanifest`, `sw.js` — installability and caching
- `.github/workflows/deploy.yml` — GitHub Pages static deployment

## Present limits

This is a working prototype, not a photorealistic landscape reconstruction. Trees are procedural GPU instances (eleven species, each in several growth forms, with near/mid/far detail levels) from the vegetation engine; species are inferred (from crown shape and wetness with a DSM, otherwise a simple elevation rule) unless the NS forest inventory is loaded, which gives each stand's composition, crown closure and height — a photo-interpreted stand average, so individual trees within a stand are still drawn from it, not mapped. GIS layers are Nova Scotia only for now. The FEC soil-type layer was left out because its codes could not be checked against a source here; roof forms are chosen from the footprint, not mapped; tile-cut OSM buildings are drawn in pieces. We have not yet included orthophoto or VR; the ground beyond the loaded square is streamed as coarse relief to look at, not as terrain to work on (no vegetation, hydrology or layers there, and the square itself is still loaded whole); dense ground vegetation is only the painted grass (visual, by
hand), not grown from the site. Only elevation from imported DTM is geographically constrained. Very large or high-resolution areas require chunked terrain loading beyond this proof of concept. Channels: the hydraulic-geometry constants are regional-curve approximations, not fitted to Nova Scotia gauges; reconstructed geometry is not marked as such on the map (each station records it, so it could be); channels do not braid, and junctions are cut independently and simply overlap.

Layout sheet fonts: Lato and Oswald, SIL Open Font License 1.1 (`brand/fonts/`). PDF export uses jsPDF and svg2pdf.js (MIT), fetched when first used.

Credits: public HRDEM source information — Natural Resources Canada, CanElevation. GIS layers © Province of Nova Scotia (GeoNOVA). Buildings © OpenStreetMap contributors (ODbL), tiles by OpenFreeMap. Bark and ground textures, and the scanned plants and stones in `library/`, from Poly Haven and ambientCG (CC0; each model's source in `library/index.json`). Simulated sky by @takustaqu/atmosphere (MIT). Shrub and snag branching adapted from ez-tree by Daniel Greenheck (MIT License; notice in `trees.js`). The OZONE brand is Fraxinus Environmental's. Code and scene generation created for this prototype. Stormtrooper walking figure: "Star Wars Rigged StormTrooper Model" by Martin Fauré; Obi-Wan: "Obi Wan rig" by
luigielgamerprotasoepiclol; K-2SO: "K-2SO fanart from Star Wars: Rouge One" by mikmlonek; Hooded character: "Male Hooded Character - IDLE [MESHY]" by Ethan Cox; AT-ST walker: "Star Wars AT-ST
[Rigged]" by smithson17 — all CC BY 4.0 (Sketchfab), modified (see Figure and Drive, above); the Star Wars designs belong to Lucasfilm.
Every model's credit is listed in the app under **About OZONE and model credits**, from `credits.js`: a new model with a
licence that asks for credit is added there (`test/credits.test.js` checks each CC BY model file is listed).
