# OZONE Landscape: what each version changed

Newest first. Each entry is `version: title, subtitle`, as on its commit.

<!-- NEW: the next entry goes here, above the last -->

## 4.15.0: the country is built in the country: villages, farms and beach huts on the islands, farms about the cities

- **An island's villages are built of 4.14's rural buildings**, each village in one style: thatch and cob, Tudor timber frame,
  fieldstone and slate, log and board, crofts and turf, stick and pole huts, or beach houses on stilts. The style is drawn from those
  that suit the kind of island (crofts and stone on a highland, thatch and Tudor on a lowland, huts where the biomes are mostly
  desert), and neighbours tend to differ. Larger houses stand at the middle, and barns behind some of the others.
- **Farmsteads** stand along the roads between villages, a house with a barn or two about a yard, in fields cleared from the woods: the
  more settled the island, the closer together. **Beach huts** stand on a beach near a village, where there is one: a painted row, a
  palm shelter and a hut on stilts, looking to the sea.
- **Village buildings**, a new setting beside *Settlement* in the Island Creator: to suit the site, any one of the styles for the whole
  island, or *Plain houses*, which are those of before. It is part of the island's code when it is set.
- **Cities have farms in their farmland**, in the manner of the city's style, with a lane where a street is near. *Farmsteads (%)* in the
  city's settings says how many; the town itself, its streets and its furniture are as they were. A city kept from before this version
  has none, and nor has the city of Pigeon City's story.
- **Drawn by distance.** These houses are a few thousand triangles each, so Travel makes them by squares of 48 m, in full close by and
  plainer farther off, one square a frame.
- An island with settlements is not the one its seed gave before. The planets build nothing of their own, so they are as they were.

## 4.14.0: buildings for the country: thatch, timber frame, stone, sticks and the beach

- **Building Lab: a second series, Rural** (`ruralgen.js`, `ruralkit.js`). *Series*, at the top of the panel, changes between the
  town and the country; each has its own types, settings and codes (`b1-…` and `r1-…`), and the Lab keeps the settings of both.
  Eighteen types to start from: thatched and cob cottages, a Tudor farmhouse and hall house, a fieldstone farmhouse, a stone
  longhouse, a croft under roped thatch, a stone barn and a thatched timber one, a log cabin, a turf house, a round house, a stick
  hut and a pole hut, a row of beach huts, a stilted beach hut, a palm shelter and a fishing shack.
- **They are modelled, not painted on a box.** Thatch is one thick surface that swells over the windows, with a rolled eave and a
  cut, pointed or roped ridge; a timber frame has its posts, rails and braces, and its upper floor juts; stone has deep openings
  with sills and lintels; logs cross at the corners; poles, wattle and bamboo are set one by one. Windows, doors, chimneys, dormers,
  porches, verandas, decks and steps are real pieces, and a few things stand about the door. On a slope the walls or the posts go
  down to the ground.
- **New materials** in the buildings shader: straw, palm, brush and turf; limewash and cob; rubble, drystone, coursed stone and
  brick; boards, logs, bamboo and wattle; slate, clay tile, stone slabs, shakes and rusting iron. They weather by the *Age* setting.
- As with the town's, they can be placed in the Studio, exported as a `.glb`, and shared by their code. The preview stands them on
  grass, or on sand for those of the beach. Generated islands, planets and cities are not changed: none of them builds these.

## 4.13.0: the six who are played in Pigeon City are painted afresh

- **Winston Baptiste, Nonna Graziella, Nibs, Simone Achterberg, Gerald and "Your own"** each have a new picture, drawn over the four
  views (front, back, right, left) of the picture they came with (`tools/rigs/people_<n>_*_picture.jpg`), and a new face for the card.
  They are the same six people on the street (17, 26, 60, 47, 63 and 44 of the cast), so those are seen so there too.
- `tools/pack-people-extra.py --repaint <n>:<picture> …` does it: the views are laid out from the person's own mesh, its triangles at
  every level of detail take the view that faces them and sees them (a vertex that two views share becomes two), and the cells of
  `people_0.jpg`, `people_1.jpg` and `people_f.jpg` are replaced. The meshes are otherwise as they were.

## 4.12.0: the woman in denim, the man in a T-shirt and the skeleton can be played in Pigeon City

- **Three more to be** under *Who are you?* in Pigeon City, nine where there were six: **Margot Delacroix** (the woman in denim),
  **Marcus Oyelaran** (the man in a T-shirt) and **Mr. Bones** (the skeleton), the walking figures of 4.11. Each can be dressed under
  *Change the looks* as the others can, and has a face for its card. Nobody on the street is one of them: they are only ever played
  (`CAST` kind `p`, left out of whom `cast()` gives a street, a camp or a case).
- The city's people are not the Figure menu's figures: each is a mesh of twelve bones moved in the shader (`citizens.js`), with one
  512 × 512 picture. `tools/pack-people-extra.py` (new) makes such a person of a figure rigged here: it stands it as its Idle does,
  turns it to the people's axes, folds its twenty-one joints into the twelve bones (a vertex keeps its two strongest), thins it to three
  levels of detail and draws its face, then adds it to `library/people.bin` after the seventy who came in packs (`people_2.jpg` is new;
  `people_1.jpg` and `people_f.jpg` have the new cells). It can be run again: whatever followed the seventy is replaced.
- The woman's and the man's pictures are cut into more pieces than a thinned mesh can keep, so each is **painted afresh as seen from
  the front, the back and each side**, the four side by side in the cell, every triangle taking the view that faces it and sees it
  (`…v` after the triangle count). The woman's and the man's cells are then taken from pictures drawn over those four views
  (`tools/rigs/denim_woman_picture.jpg`, `adult_male_picture.jpg`; `…v:<picture>`), and a head takes the front or the back view
  wherever they see it, a face being drawn to be seen from the front. The skeleton keeps its one plain colour and more triangles (16,000), being
  all small bones.
- A leg stood perfectly straight, as `pack-walker.py --stand` leaves the woman's, gave the shader's leg nothing to bend and the knee
  flew up: the tool sets such a knee 5 mm before the line from hip to ankle.
- The man's teeth and gums, behind his closed mouth, are left out of his skin (`tools/rigs/adult_male.json`), which also takes them
  out of `figures/adult_male.glb`.

## 4.11.0: three more to walk as: a woman in denim, a man in a T-shirt, and a skeleton

- **Three new figures** on every Figure menu (the Studio's Move tab, the globe, the islands), each walking, running, standing and riding
  as the others do: the **Woman in denim** (`figures/denim_woman.glb`, 1.68 m; "Casual Denim and Blac" by Grauwolf), the **Man in a
  T-shirt** (`figures/adult_male.glb`, 1.8 m; "Mixed Adult Male" by iDuntthinkso) and the **Skeleton** (`figures/skeleton.glb`, 1.75 m;
  "Skeleton" by Diego Luján García). All CC BY 4.0 from Sketchfab, credited under About ▸ Model credits (`credits.js`).
- None of the three came with a skeleton to move it by. `tools/rig-rigid.py` gave each one from a joint list (`tools/rigs/denim_woman.json`,
  `adult_male.json`, `skeleton.json`) and `tools/pack-walker.py` its idle, walk and run. The rig tool learned three things for them:
  `facing` (a bone the surface faces is not the one inside it: a hand held against the hip stays the hand's), `islands` (a stray patch
  of one joint's vertices goes to its neighbours' joint) and `skip_materials` (eyelash and tear cards left out).
- The woman's file holds her in mid-stride, one foot ahead of the other and a heel raised. `pack-walker.py --stand` stands such a figure
  up before the gait is laid on: legs and forearms straight down, feet set flat, and the ground taken from the soles as they then stand.
  `--corners` takes a triangle's colour from its corners alone, for a mesh thinned after it was unwrapped.
- As every figure, they are drawn in flat shades (twelve for the two people, one for the bones), not with their textures.

## 4.10.1: a proper fire engine, and vehicle damage on or off

- **The fire brigade's engine** (`games/pigeoncity/elements.js`) is the photographed one of the streets' own cars (Comrade1280, CC BY 4.0,
  already credited) in place of a box on wheels: cab, glass, lockers, ladder rack, wheels that turn and lights that flash. It is one of the
  road's vehicles now, so traffic waits behind it and it can be run into; if it is wrecked, another is sent. The water leaves from its
  deck. The drawn one stands in until the cars' pictures have been read.
- **Vehicle damage: on or off**, in Pigeon City's menu, and remembered on the device. Off, what you drive neither dents nor slows for what
  it has hit, and a mechanic has nothing to do; on again, it is as you left it. Other people's cars are harmed either way.
- On a phone held sideways, LIGHT no longer lies over the dice.

## 4.10.0: gardens, sidewalks, mechanics, rooms with room in them, and a roof for every roof line

- **Roof anatomy for every roof line** (`roofkit.js`, new; `osm.js`, `buildforms.js`). A roof now says what its edges are (an eave, a
  rake, a ridge, a hip, a valley, a wall it runs into, a parapet) and one module draws what belongs there. The fourteen lines that
  had none have it: saltbox, butterfly, half-hip, monopitch, dormers, crow steps, both mansards, hipped blocks, saw-tooth, barrel,
  dome, slant, taper, ziggurat and mast. Those that had it have more: a drip edge, a bed mould, gutters with brackets, outlet,
  elbows, straps and shoe, rafter tails cut square, curved or notched, scalloped and pointed bargeboards, purlin ends on knee
  braces, a collar and king post, lead where a roof meets a wall or a chimney, louvres, finials, skylights, vents, snow guards
  and solar panels. Flat roofs have the back of their parapet, a jointed coping, scuppers with their pipes, and modillions or
  dentils under the cornice.
- **Walls and doors**: corner boards and a water table on timber houses; an entrance with its steps, railings and a hood, a gabled
  canopy or a porch. Cities' houses know which wall is the street's (`front`), so they have doors.
- **Detail from near by.** In a city of 900 to 6,000 buildings the small parts are drawn for the squares round the viewer, out to about
  100 m, and the depth of the eaves for all of it. Smaller places have everything in the one mesh; a metropolis is as it was.
- **Building Lab**: Roof settings in four groups (Eaves and cornices, Structural timber, Roofing and drainage, Accessories).
- **Gardens** (`gardens.js`, new). Before the houses: a path to the door, flower borders, clipped box and topiary, roses, gravel with
  grasses. Behind them: beds of eleven crops, a greenhouse, compost, a water butt, fruit trees, a pond, a rockery. Allotments on
  open ground and a knot garden in a park. They are the last thing laid in a city, so nothing else has moved. New city setting:
  Gardens (%).
- **Sidewalks** (`islandtravel.js`, `streetmarks.js`). Each is laid along its own street: concrete panels, panels with a brick band, brick,
  stone flags or asphalt, by district, with kerb stones. Where there is room a strip of grass lies between the walk and the kerb.
  Behind the walk a lawn is banked up to it, or a paved forecourt meets it flush. Gaps between a street's pieces are closed.
- **Indoors** (`indoors.js`, `interiors.js`). What is put down in a room now has to have room there: clear of walls, doors and their
  swing, stairs and windows, or it moves to the nearest place, or is left out. This ends the hotel's front rooms that could not be
  entered, furniture standing in furniture, tables across doorways, people inside counters, and floors that flickered. The
  cathedral's side aisles and its crypt could not be reached; they can. New: skirtings, cornices and picture rails, window casings,
  sills, radiators, curtains and blinds, panelled doors, kitchens, wardrobes, and more to furnish with.
- **Mechanics** (`games/pigeoncity/mechanics.js`, new). Garages make a damaged vehicle as new and take mayhem; backyard mechanics get it
  going again and take intel, for less, and it shows. What is paid comes off a balance, never off the score or the rank. A garage
  is shut to whoever the wardens are after; a backyard asks nothing. They are on the map, and the menu can put the marker on the
  nearest. In free play it costs nothing. A vehicle's damage is now saved with the game.
- **Sky**: a setting in Pigeon City's menu, beside the weather. Any of 21 skies, or the game's own choice; it is saved with the game.

## 4.9.0: roofs with anatomy, and a house's windows in bays

A pitched roof was a sheet laid on the walls, and a house's windows fell where the world's own grid put them: against a corner,
through a gable's roof line. Both are now set out from the building.

- **Roof anatomy** (`osm.js`, the gable, hip, gambrel and shed forms, and the hipped roof of an L- or T-plan). The roof has depth
  at its edges: a fascia along each eave and its soffit (boxed and level, or open to the decking), bargeboards up each gable,
  and cornice returns where the two meet. Fuller: the soffit under the rakes, a frieze board, ridge and hip caps, gutters with
  downspouts to the ground, rafter tails under an open eave, a chimney's crown and pots. Eave overhang 0.30 to 0.65 m, gable
  overhang 0.15 to 0.40 m, fascia 0.15 to 0.25 m, by the building's seed; or its own (`b.roofTrim`).
- **How much a mesh carries** (`HRDEMOsm.detailFor`). A city is one mesh, with no nearer and farther in it yet, so the detail goes by
  its size: all of it up to 900 buildings, the eaves, rakes and returns (about 40 triangles a house) up to 6,000, and the plain
  sheet beyond (a metropolis is as it was). The story's city of Pigeon City, at 1,736 buildings, has the eaves and rakes.
- **A house's walls in bays** (`osm.js` walls, `buildings.js` bkWall). Each wall tells the shader where it begins and ends. Its
  windows are set out from its middle, 0.8 m clear of its corners, in bays about 2.5 m wide, on the same centrelines on every
  floor; a row that would not clear the eaves is left out; a gable has the rows that fit under its roof line and one smaller
  window above them, where there is room for it and its trim. Windows have a casing, a head with its drip cap and a sill.
- **Doors and party walls.** The Building Lab's houses have a door on the street wall (the middle bay, or the first of two), and
  the walls between row houses have no openings. Cities' houses have neither yet: they do not say which wall is the street's.
- **Building Lab**: a new group, Eaves and drainage (boxed or open eaves, eave and gable overhang, fascia depth, gutters, the
  entrance). Town houses have boxed eaves and returns; the Timber house open eaves with rafter tails.
- **Fixed: half the houses in Studio were lit from inside.** A wall or roof face was wound by the order of its corners, not the
  way it faces, and Studio (and the lab) turn a back face's normal round: such walls took the light of the far side. Faces are
  now wound the way they look.
- **Not in this**: roof lines of `buildforms.js` (saltbox, dormered, mansard and the rest) have no anatomy yet; blocks keep their
  windows on the grid; there is no detail by distance.

## 4.8.1: the skateboard, ridden properly

- **The tricks are seen.** In the game an ollie, a flip, a grab or a grind was drawn in the pose of one who jumps on foot, facing ahead, with the
  board loose beneath. The rider is now the board's to hold for as long as they are on it.
- **The rig bends where a skateboarder does** (`citizens.js` uBend): at the waist, and with each leg, knee and foot put where it is wanted. It is the
  same twelve bones, so all seventy citizens and a dressed player ride with it, and nobody else is drawn otherwise than before.
- **Twenty-four poses** (`skate.js` POSES), mixed by what is going on, where there were a few: standing with a foot down, a tuck at speed, toe-side and heel-side
  turns, a push that reaches and follows through, a foot dragged, the pop, the tuck and the reach of an ollie, each grind, and each of the five
  grabs with its own hand on its own part of the board. The feet are worked out from the deck, so they stay on it as it tips.
- **New:** hold Space for a higher ollie. Pull back and to a side at speed for a powerslide. A manual (W/S) and a grind (A/D) are balanced, with a
  gauge; a manual let go too far back throws one.
- **Mended:** switch riders looked backwards, and snapped half round on landing; a boardslide lay along the rail; let go of the stick near to square,
  or coming off a rail sideways, one now squares up instead of falling.
- `tools/check-skate.js` draws every pose as a sheet, and measures shoes and hands against the deck.

## 4.8.0: buildings with more shape, and a Building Lab

After Metropolygonia's generator: geometry from explicit rules, settings that can be edited and a seed that repeats. One new file
(`buildgen.js`) holds the plan tools and the description of a building, and both the city and a new lab use it.

- **The city's buildings have more shape** (`city.js` massing, `buildgen.js` articulate), in the City Creator's islands, the Studio squares
  cut from them, and the cities of Pigeon City's random games and free play. On the lots a city already had: corners rounded (Art Deco, modern and Nordic streets) or cut;
  pavilions along a street face, the door's bay always at the face; upper floors stepped back in one terrace or two; a U closed at
  the back by a lower wing, which makes a court; towers with eight-sided or round-cornered shafts, and a crown on the tallest; houses
  with an ell, hipped from their own outline. Every draw is from a stream of the lot's own, apart from the one that laid the lot
  out, and everything stays inside the lot: the streets, lots, colours, families and ids of a city are what they were.
- **Building shape (%)** is a setting of the City Creator (Architectural character, and Look). A new city has it at 50; at 0 a city is
  the city of 4.7, corner for corner. **A city made before this keeps its buildings**: an id with no `mg` in it, and a city kept
  whole in a saved game or a project, are read as 0.
- **The story's city of Pigeon City is not changed** (its massing is 0). Its places, its freeway and its wind farm were laid among
  the buildings it has: with the new shapes the freeway takes another way round and no turbine finds open ground, so the story
  keeps its city until its places have been looked at again. The freeway now weighs a lot by the building it was given (its
  whole height where the upper floors are tiers, and not the wings and terraces added to it), which keeps its way steadier.
- **What it costs.** A metropolis of 13,600 buildings goes from 795,000 triangles to 861,000 (8%) at 50, and to 924,000 (16%) at 100.
- **Building Lab** (`buildlab.js`; Home, under the labs, and the Studio's environment menu). One building from settings and a seed:
  nine footprints (rectangle, row housing, projected bays, pavilions, L, U, T, enclosed court, articulated), floors, cut and
  rounded corners (how many, how large, which first), tiers stepped back on all sides or from the street, the eight facade families,
  glass and concrete walls, a shop-front ground floor, colour, a cornice in courses, string courses, plinth and corner piers, the
  parapet, twenty roofs and planted roofs. Eleven building types to start from, each a set of those settings and nothing more;
  Randomise draws another variant of the type (with Custom, only another seed). It is meshed by `osm.js` and drawn by `buildings.js`, so the preview is the building
  the City Explorer and Studio draw; Solid or Wireframe, by day, at dusk and at night.
- **Place in Studio.** A building is set down on the ground of the scene or project that is open by a click, facing the way asked.
  It is kept with that terrain in this browser as its settings (a string of about 160 letters, `b1-…`), made again when the terrain
  is opened, and drawn and shadowed with Studio's other buildings.
- **Export.** A `.glb` (metres, y up, a material for each part and colour, window panes on masonry walls) and the settings as JSON.
  The string can be copied and loaded again.
- **For any building** (`osm.js` buildMesh): `b.trim` (its own cornice, string course, plinth and corners), `b.parapet`, `b.build` (the
  form it is built as) and `b.like` (the building whose seed it shares, so a wing or a tier has its walls). One that asks for none
  is meshed as before. A corner that is only a bend in a wall, as round a rounded corner, has no pier.

## 4.7.3: a wind farm, the great houses in town, and a freeway of the land

- **A wind farm** (`windfarm.js`). The turbine of the Structures library (139 m to the tip) stands where one would be built: up to six on the highest
  open ground outside the town, each on a gravel crane pad with its foundation and transformer, at the end of an access track that leaves the
  nearest road or the turbine before it; and up to four in the shallow sea a few hundred metres off the shore, each on an engineered knoll of rock
  armour with a concrete plinth, a landing and a light. The rotors turn. It is on the map as the Wind Farm.
- **In town.** The cathedral, the city hall and the colosseum needed a large empty plot, and the only such ground was out in the woods. They now
  take a block among the streets, and what stood on it is gone. The mall, the university, the hospital and the school do the same where the town
  has a block for them, and otherwise stand at its edge.
- **The freeway keeps to the land.** It was drawn round the middle of town, which in a city on the coast put half of it over the sea (49% over
  ten cities, with crossings of up to six kilometres). It is now drawn round a point inland of the town, and water costs it dear: 6% over the
  same ten. On an island too small for a ring it still crosses (the story's: 28%, where it was 30%).
- **On the screen.** The hour and the weather lie under the compass when it is shown, not over it, and the board's button is above the die.
- A pier's head is always over water, and the landfill keeps off the shore.

## 4.7.2: a stream goes under the street, not through it

- A stream's water lay a hand below its bank all the way, so where it met a street the pipe and its headwall stood above the road. It is now cut
  down over the last thirty metres towards a street, far enough for the crown of the pipe and a cover over it to lie under the road: between 1.2 and
  2.4 m below it, where it was 0.2 to 1.1. Below a street it stays in its cut until the land falls to meet it.
- **No stream ends at nothing.** Every stream already ran downhill all the way to the sea, in the open or in a pipe, through whatever ponds lie on
  its way; but where it went under a house or a paved district, and not under a street, the open water simply stopped. There is now a headwall and
  a pipe's mouth at every such place, where it goes in and where it comes out again. Tests hold all three: never uphill, every reach to the sea,
  a mouth at every end of open water.
- **On the map** the stretches under the town are drawn as a broken line, from where a stream goes in to where it comes out.
- **Tree pits.** A tree that stands in paving (a sidewalk, a square, a paved district) stands in a bed of its own: open soil or mulch with a stone
  kerb round it, round on a sidewalk and square in the middle of town. None grows straight out of the concrete.

## 4.7.1: the day goes by

- **A clock.** Time passes in Pigeon City: an hour in a minute, so a day and a night in twenty-four. The sky, the lamps, the lit windows, who is
  about, the wild things, the sounds and the music all go by it. It is kept in a saved game.
- **On the screen**, beside the weather: the hour, a sun or a moon, and a line that fills as the day (or the night) wears on. Press it, or U, for
  night or for day: the hours run through to it in a few seconds.
- **The weather says whose it is**: "auto" while the game decides it, "held" while one is kept. In the menu: Weather: the game decides / held, and
  Time: passes / stands still.

## 4.7.0: Pigeon City gets weather, water, wild things, a skateboard, a soundtrack and a great deal to look at

- **A soundtrack** (`music.js`). There was none. Music is now written as it is played, with no files: each city has its own key and chords, and what is
  played goes by what one is doing (on foot by day, at night, at the wheel, on the wing, and a pulse for a while after a blow lands). Music: on/off in
  the lobby and the pause menu.
- **A skateboard** (`skate.js`): B or BOARD. Push, roll, carve, drag a foot; ollies, flips, shove-its, grabs, spins, manuals and grinds, chained into
  combos paid as Mayhem; a bad landing throws you. Kickers, quarter pipes and half pipes are ridden and walked up, and every city has a skate park.
- **Weather** (`weather.js`, `weatherfx.js`): spells of fair, cloud, showers, thunder, mist, and snow in a cold city. Rain leans with the wind, stops under
  roofs, rings where it lands; roads darken, shine and puddle, and give less grip. Lightning, thunder by distance, a rainbow after. Y holds a weather.
- **Fire** (`fire.js`): T or LIGHT sets light to a bin, pallets, a parked car, dry grass or a window. It grows, spreads downwind, throws embers, burns
  out to a char; rain slows it; people run; a fire engine comes and hoses it down.
- **Streams and ponds** (`cityhydro.js`): streams start where enough ground drains, follow the fall, join, widen, meander on the flat, pool and riffle,
  go under streets in culverts and end in a pond or the sea; ponds fill to their rim, shallow and reedy at the edge. Wading is slow. No street or
  building is moved. A game saved before this keeps its land.
- **Wild things** (`wildlife.js`): thrushes, tits, sparrows, swallows, swifts, a hawk, starlings, an owl, a woodpecker; ducks, a heron, frogs, turtles,
  dragonflies and midges at fresh water; a basking snake; squirrels, rats, bats; butterflies, bees, moths at the lamps, fireflies, ants. Each in its
  place and at its hour, and each minds you.
- **Lichens and mosses** on bark, rock, roofs, walls and kerbs: moss on the shaded and wetter side, and the air-quality gradient, the leafy and beard
  lichens gone toward the centre and the works, the orange one coming in on the town's dust.
- **Glass and concrete** (`buildforms.js`): curtain-wall towers, board-marked and precast concrete, podiums and crowns; saltbox, butterfly, mansard,
  saw-tooth, barrel-vault, domed and other roofs; parapets, tanks and plant on flat roofs; and green roofs of sedum, meadow or garden.
- **Big works** (`infra.js`): a container terminal with its cranes and a ship, a harbour behind a breakwater, jetties, a pier, a canal basin with a
  lock, a mall, a university, a hospital, a school, a golf course, bridge structures by span, retaining walls, and a landfill with capped cells, an
  active face, leachate ponds, gas wells and a flare, and gulls over it.
- **Street furniture and stockpiles** (`cityfurnish.js`): the furniture redrawn and added to (meters, fountains, clocks, cafe tables, stalls, skips,
  scaffolds); heaps of sand, gravel, rock, soil, salt, coal, chip and scrap at their own angles of repose, in yards with bays, a loader and a stacker.
  A heap is climbed on foot. More in the yards behind houses.
- **A pocket** (`games/pigeoncity/extras.js`, N): a paper aeroplane, rockets, busking for coins, a wave and a dance that others answer, a camera that
  makes postcards, the Evening Coo (a paper that reports what one has just done), and nine cats in hats to find.
- The freeway keeps off a site's banks as well as its fence (a lagoon's bank had lain across the carriageway). A note in the buildings' shader had cut
  off the sun on their walls: restored.
- **On a car, properly** (`cardamage.js`). One waded through cars because every one was stood on as the same small saloon; each is now stood on where
  its own body is: bonnet, windscreen, roof, boot, a pickup's bed with the cab as a wall, a van's or a bus's roof. Past its side is a fall, and what
  drives off takes one with it.
- **Dents and glass.** A car that is hit keeps it: a dent where it was struck, as deep as the knock was hard, the paint scraped to the metal; windows
  craze and then go, with glass in the air; a lamp in a dent is out, a deep one in the nose steams, and a parked car's alarm flashes. The vehicle one
  drives is dented too, pulls to the side that was hit and loses a little speed.

## 4.6.1: the cars have their paint back

- In 4.6.0 the cars lost their own colour and came out a bright blue: a note written in the middle of a line of the shader had cut off the rest of it, where the paint is chosen.

## 4.6.0: Pigeon City, over the cars, into the yards, and a street with people doing things in it

- **A jump is a flail.** In the air the arms go round and the legs tread it, a knee up on the way up and the feet reaching down on the way down.
- **Onto a car, and over it.** A jump lands on a bonnet or a boot; from there one walks up the windscreen, along the roof and down the back, rides it if it drives off, and
  falls off its edge. Buses and wrecks are as high all the way along. `perch()` and `profile()` in `cityphysics.js`, `surface.perch` in `islandflight.js`.
- **Over the rail.** A jump clears what is lower than the feet are high: the street's rails, barriers, benches, hydrants and low fences, as it already did the freeway's guardrail.
- **Yards.** Behind houses, sheds and works: chairs, loungers, a table under an umbrella, a barbecue, a paddling pool, a wheelbarrow, a mower, a spade and a hose; and, the less
  the upkeep, washing machines, refrigerators and cookers put out to die, tyres, heaps of what nobody wanted, lumber and spoil. Along the back a fence of wire or of boards, whole
  or with boards gone, or a concrete wall coming down. Off some streets a kicker, a quarter pipe or a half pipe (to look at: they are not skated or walked up yet).
- **People doing things.** Along the pavements, groups that are going nowhere: stood talking, sat back along a wall, dancing round a radio, two at chess on a crate with one who
  knows better, three jeering at a fourth; and, with wear, somebody with a hand out and somebody flat on their back. Seven new ways to hold oneself in `citizens.js`; they are
  talked to as anybody is. A city kept perfectly (wear 0) has no junk, nobody begging and nobody passed out.
- **Patina.** No two cars are as old: road film along the sills, rust through the paint and run down from it, a roof the sun has faded, a few nearly new and one in eight with a
  hard life behind it. Rust runs and old gum on the pavements, and dark spills on the asphalt and the paving.
- **Nobody else first.** The one who is played is not drawn as the simple stand-in while their own figure is read: they are there when they are themselves.

## 4.5.0: Pigeon City, the rest of the city moves like that too

- **Those who come at you run.** Whoever a fight or a dare brings toward the one who is played goes at their own pace now, as the player does: a walk, a run or a sprint by the ground
  they cover, their feet kept where they are put, leant into a start and into a turn. Before, they came at a run with a walker's legs.
- **Everybody's picture is crisper.** The pictures of all seventy on the street are sharpened as they are read, on phones as well.
- From 4.4.0 the street already had the new walk, the shift from foot to foot, the weave of what is worn and the sky on a shoulder.
- `pace()` and `drawFighter()` in `islandflight.js`.

## 4.4.0: Pigeon City, whoever one plays moves like somebody

- **Three paces.** On foot the one who is played walks, runs from 1.6 m/s and sprints from 4, each with a longer stride and less of it on the ground, so that the foot that is down
  stays where it was put; before, one walk did for every speed and the feet slid under a run. In a run the knees come up, the heels kick back, the elbows bend and the trunk goes forward.
- **A jump, a fall and a landing.** A knee comes up on the way up, the arms go out and the feet reach down on the way down, and the knees take the landing, the more the further one fell.
- **Weight.** They lean into a turn and into a start, and sit back as they stop. Shoulders turn against the hips, the hips go over the foot that carries, and the head stays level.
- **Everybody on the street** has the new walk too, and shifts from one foot to the other while standing.
- **What they look like, close.** Whoever is played, and whoever is talked to, is drawn from a picture twice the size and sharpened (not on phones); what people wear has a weave within
  twenty metres; and the sky lights the edge of a shoulder or a cheek turned from the eye.
- `uGait` and `sharpen()` in `citizens.js`; `walkCitizen()` in `islandflight.js`.

## 4.3.0: one renderer to move through any terrain: Studio terrains and wind farm sites explored as the islands and cities are

Pigeon City has no renderer of its own: it is played in the Island's (`islandflight.js`), which was made for moving through
a place. Until now only a generated island or city could be handed to it. Any ground can be.

- **Explore this terrain** (Studio, under the Walk · Fly · Orbit · Drive buttons, and the key E from Orbit). The terrain that
  is open (real elevations or generated, with its earthworks) is opened in the Island renderer where the Studio camera is:
  on foot from Walk or Orbit, at the wheel from Drive, in the air from Fly. **Back to Studio** returns. The ground walked on
  is the ground designed: inside the square the heights are the source's own, to the centimetre, with none of the Island's
  added roughness (`g.exact`, honoured by `island.js`). Standing water is there as lakes at its level; forest stands where
  the canopy is 2 m or more. Beyond the square the country is invented, carried on from the edge, as Studio's surround is.
- **Explore the site** (Wind Farm Simulator, beside 3D · Plan). The site opens in a tab of its own in the same
  renderer, with the machines (scaled to the chosen hub height and rotor, facing the prevailing wind, turning), the access
  tracks as roads and the crane pads and yard as slabs. The design stays open in the simulator's tab.
- **One way of getting about.** Jump and Run on a touch screen, and the gentle step from a light push of the stick, were a
  game's to ask for. They are the Island renderer's own now, in every use of it.
- **For whoever adds the next ground** (`explore.js`): `OzoneExploreCore.region({ width, depth, height, water, canopy, sea })`
  writes a region the Island renderer opens; `things` are solid models set down in it (the renderer takes them ready-made,
  `g.things`, and draws them with the bridge rails' shading); `pack` / `unpack` carry a site between pages through the
  cache store. `start.go` says how to arrive (walk, drive, fly).

- **"Terrain", not "the ground".** Across the application's own wording (buttons, tips, messages, panels, the guides) the
  land a project is built on is called the terrain: "Click the terrain to place", "New project: choose the terrain",
  "Generated terrain", the Scene Editor's Terrain menu. Kept where the word means something else: ground cover, ground
  plants and ground textures, LiDAR ground returns, groundwater, and a kind of land (wet, stony, level ground). The games'
  own stories are as they were.

Not carried over yet, and said in the module: a Studio terrain's own placed plants and models (the Island renderer plants
by cover, so the trees are of the same kind of ground but not the same trees), its painted ground and its layers; a wind
farm's cut and fill (the tracks and pads lie on the natural ground). Studio's own Walk, Fly and Drive are unchanged: the
tools work in them. The Planet keeps its renderer: a sphere needs its own.

## 4.2.0: scenes from templates, drawn as block models; a trochoidal sea; clouds with depth

After a review of procedural-terrains.com's Terrain Studio against the three renderers here. Its terrain, planet and
lighting are simpler than ours; what it does better is the way a small scene is presented, its clouds and its sea. Those
three are taken up, in this engine's own terms. Nothing of that product's code is used.

- **A new scene starts from a template.** *Open a scene* shows ten cards: Blank site, Rolling meadow, Island, Mountain
  range, Terraced rock, Dunes, Cliff cove, Wooded islet, Mountain lake, Valley. A template is a landform, the relief over
  it, the water, the ground's surface and the light (`sceneland.js` TEMPLATES); every one of those is an ordinary setting
  of the scene, changed afterwards from Ground, Water, Surface and Light, and the whole template is one step of Undo.
  Each card's picture is the template's own ground drawn as a small block (`blockPicture`), so there is no artwork to
  keep in step with the landform.
- **Landforms.** `sculpt.js` has a `form` operation: island, islet, cove, lake basin, mountain range, terraces, dunes,
  valley. It is laid over the whole square from a seed, under the relief and under everything sculpted, and replays like
  any operation. Ground ▸ Landform picks one, takes it away, or shuffles it. Heights are shares of the site's side, so a
  100 m island and a 1 km one are the same shape.
- **The block model.** A scene can be drawn as a block cut out of the ground (`blockmodel.js`, the cube in the view's
  corner; on for a scene made from a template, kept with the scene): cut sides showing humus, subsoil and bedded rock,
  the scene's water cut in section where it reaches the edge, a plain backdrop in place of the sky and the surrounding
  country, the block's shadow under it, and no haze. It is a way of drawing the edge of the square in the Scene Editor
  only: the terrain, the tools and the project are unchanged, and Open in Studio shows the same scene in its country.
- **The sea is trochoidal.** The three wave trains shared by Studio, Island and Planet (`marine.js`) now carry the
  surface forward on a crest and back in a trough as well as lifting it (Gerstner), so crests gather and sharpen and
  troughs open out. Shading everywhere uses the gathered crest's slope. The steepness is bounded so the surface cannot
  fold over itself at the strongest sea.
- **Volumetric clouds** in the Atmosphere Studio's skies, in Studio and Island Travel. The cloud deck is marched through
  from its base to its top (26 steps, three more toward the sun at each) instead of drawn as three flat sections, so a
  cloud has a lit side, a shaded base and a bright rim against the sun. Its footprint is the same field the ground's
  shadows are cast from. **Volume** in the Atmosphere Studio's header turns it off; it starts off on a touch screen,
  where every pixel of sky is paid for. Thumbnails keep the three sections. The planet's cloud shells are unchanged.

- **Clear still water in Studio has the planet's depth colour.** A pond, a lake or a scene's sea loses red first and blue
  last on the way to its bed and back (the planet's own rates), so shallows are the bed seen through turquoise and deep
  water is blue. One rate for all three colours had every pond black beyond two metres. Vegetated and flood water are
  as they were.

Not done in this version, from the same review: the planet's scattering atmosphere, caustics and river flow are still
the planet's alone, Island water still reflects only the sky, and generated ground is still shaded from its mesh rather
than from a baked height texture.
## 4.1.0: Kept with OZONE GIS: projects saved to a mapping project, levels fit to publish

For the copy of the application that OZONE GIS serves beside itself, and for what the public site holds.

- **A project is kept with its mapping project.** In the copy served by OZONE GIS, a project made in a tab opened from
  a mapping project is saved to that project as well as to the device, a few seconds after each save (`gisstore.js`).
  What is sent is the project file Export writes. The mapping project's own access rules decide who may open and change
  it. A project already on the device is linked only after asking.
- **Opened from OZONE GIS's Workspace.** `?scene=<id>&project=<id>` fetches the scene when OZONE GIS holds a newer
  copy than the device and opens it. A save names the copy it was made on top of: when someone else saved meanwhile it is refused, and nothing is merged.
- **Changes the record does not see are sent too.** Paint, earthworks and the other per-terrain values are compared
  once a minute, so they reach OZONE GIS without a save of the record.
- **Where the project is kept reads true.** The save message and the Workspace say "This device and OZONE GIS" for a
  linked project.
- **A level never carries the job.** The level export leaves out the project's client, number, location, author and
  notes, its named area, its OZONE GIS link and any credential. The project's own data layers are left out unless a
  box is ticked, and the level's line then says `"ownData": true`.
- **Published levels are checked.** `tools/check-levels.mjs` refuses a level nobody listed and a level carrying any of
  the above, in the tests and before the site is built.
- **The public site can be the games alone.** `tools/build-public-site.mjs --games-only` replaces the pages that open
  the application with a way to the games. The Pages workflow does this when the repository variable `PUBLIC_SITE` is
  `games`; unset, the whole application is published as before.
- **Not changed:** nothing outside a copy served by OZONE GIS saves anywhere but the device. Deleting a project in the
  application does not delete its copy in OZONE GIS.

## 4.0.0: OZONE Landscape: worlds to author, explore and play in

The product is renamed and described as it is. Nothing a person does in Studio, on an island, on a planet or in a game
has changed.

- **A new name.** The OZONE Terrain & Vegetation Engine is **OZONE Landscape**: on the page title, the splash, the
  installed app, every game's "Powered by" line and the opening comment of each script that carried the old name. The
  Procedural Vegetation Engine (`veg/`) keeps its name; it is one part.
- **Five layers in place of "Studio and the engine".** Worlds, Simulation, Exchange, Presentation, Experiences
  (`docs/ARCHITECTURE.md`). Studio, Island, Planet, the labs and the games are peers on the same lower layers.
- **The layers are a file, and a test holds the code to it.** `architecture.json` gives every script one layer;
  `test/architecture.test.js` fails on a script with no layer and on a script that requires a higher one. Three requires
  reach up today, each named with its reason.
- **What reaches up a layer is read off the code.** Scripts here use each other's globals without declaring it, so the
  tool reads which global each script publishes and which globals of a higher layer each names: 48 today, recorded in
  `architecture.json` and listed in `docs/MODULES.md`. A new one fails the test until it is recorded on purpose. What
  each game uses is recorded the same way.
- **Worlds and Simulation no longer know the application.** The Island Creator's pane, the second half of
  `procworld.js`, is `procworldui.js`; the world generator is numbers only, as the worker and the games use it.
- **Opened on a place, from somewhere else.** `index.html?at=44.65,-63.57&size=500&name=Site%204` opens the picker with
  the square placed there (`deeplink.js`; what is not a place is refused and Home opens as usual). OZONE GIS offers it
  from its map as *Open here in 3D*. Served under `landscape/` of an OZONE GIS site, the Fraxinus OZONE data source is
  filled in with that site's own address and needs no token.
- **One stage and one nursery for the games.** `games/stage.js` and `games/nursery.js` replace the copy Deadfall and
  Pigeon City each had; the trees' promise is `window.OzoneNursery`.
- **The documents, rewritten.** The README is one page. `docs/VISION.md` (a draft for the owner to correct) says what
  the product is for. `docs/MODULES.md` lists every script by layer and is generated
  (`node tools/build-architecture.mjs`). The README's long sections are in `docs/guide/`, as they were written; the
  release notes are this file; the 1.79 audit is in `docs/history/`.

## 3.12.0: Wind Farm Simulator, a new project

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

## 3.11.0: Wind Farm Simulator, mapped buildings, public roads and the entrance

- **Buildings and public roads.** Mapped buildings (NSTDB) are read with the water and each is taken as a dwelling: a
  600 m setback to begin with, and a place where noise and flicker are worked out (one for every 250 m square that
  holds any, when there are many). The map does not say which buildings are homes. Public roads (NSRN) are read as the
  road setback, and the site entrance is put on one: where a road can reach the most turbines without crossing water,
  wetland or the ground round a building. An entrance placed by hand is kept.

## 3.10.0: Wind Farm Simulator, mapped water and property parcels

- **A real site in Nova Scotia starts from its mapped water.** Watercourses, wetlands and waterbodies are read from the
  provincial Hydrographic Network when the site is read, and become the first constraints: no turbine within the buffer
  of any, no road through a wetland or a lake, a culvert where a road crosses a stream. Waterbodies are a constraint
  of their own. They can be read again, switched off, or have their buffers changed in step 4.
- **Property parcels (NSPRD).** Step 4 reads the parcel fabric for the site and draws it on the map. The Land tab lists
  the parcel numbers (PIDs) that a turbine, the circle of its blade tips, a pad or a road with its earthworks stands
  on, and what stands on each; the list downloads as a CSV, and the parcels go out with the GIS layers.

## 3.9.1

- The Wind Farm Simulator reads NRCan's HRDEM (ground and canopy) from its cloud-optimised GeoTIFFs through the STAC
  catalogue. The WCS it read before is to be withdrawn on 1 April 2027 and already refuses requests on some days; it is
  still tried if the new way fails.

## 3.9.0: Wind Farm Simulator, machines in the photograph

- **Photomontage as a picture.** On a viewpoint's photograph the machines are now solids: a tapered tower lit on the side
  the sun was, a nacelle, a hub and blades of a true plan form, paled with distance. Whatever stands against the sky in
  the photograph (trees, roofs) hides the machines behind it. **Save the photomontage (JPEG)** writes the photograph at
  its own size with nothing on it but the machines.
- **The photograph says what it knows.** Its lens, the direction the camera faced, where it was taken and when are read
  from it (EXIF): the field of view, the bearing and the sun's place are set, and on a site of real elevations the
  viewpoint is moved to where the photograph was taken. A photograph that has lost this record takes them by hand.
- Every viewpoint figure carries a plan of the layout with the viewpoint and its field of view.

## 3.8.0: Wind Farm Simulator, hand-off and photomontage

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

## 3.7.0: Wind Farm Simulator, design detail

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

## 3.6.3

- What is told of an old stone when it is found in Pigeon City stands clear of the button under it, and of **Talk**, a dare and the radar's words, on tablets and phones.

## 3.6.2

- Pigeon City fills the screen when it is opened from the home screen of an iPhone held upright: iOS left a dark band along the bottom, as tall as the status bar.

## 3.6.1

- Pigeon City's compass is along the top on a phone held upright too, in a row of its own under the scores, and no longer over the one who walks.

## 3.6.0: the way to the old stones, and a compass

- **Navigate.** Beside an old stone that has been found in Pigeon City, and for half a minute after finding one, a button (or **E**) leads to the next, where its
  shadow points; the casebook has it too, under **Old stones**. It holds until that stone is found, and is kept with the game. A **?** on the large map can be tapped for the same.
- **On the maps** one's marker, this or any other, has its bearing as a dashed line; how far it is and its bearing stand under the small map and on the line of the large one.
- **A compass** (`games/pigeoncity/compass.js`) along the top, off until it is asked for: **K**, or **Compass** in the menu. It turns with the view and shows the bearing ahead, with
  the marker (orange), the task and the lore radar's nearest stone (violet) where they lie. A small triangle shows which way one is really going, when that is not where one looks.

## 3.5.1

- Pigeon City has an icon of its own, in the browser's tab and on the home screen: a pigeon in a traffic cone (`games/pigeoncity/icon.svg`).

## 3.5.0: Pigeon City opened up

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

## 3.4.1

- Two quick taps no longer zoom the page on an iPad, in Pigeon City, Deadfall and the list of games (`games/touch.js`); a button tapped twice still counts twice.

## 3.4.0: the lore radar, jumping, and people who really do hit back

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

## 3.3.0: what the city sounds like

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

## 3.2.0: art and advertising in the cities, old stones in the country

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

## 3.1.1: a power by chance

- **One button, any power** (C) in Pigeon City: it no longer asks which. A press gives one of the six, each as likely as the next and never the
  same twice running. They all take 70% of the charge now. The list of powers (T) has gone.
- **Mayhem counts quietly**: points for collisions and the like go straight to the total at the top, and no longer come up over the view.

## 3.1.0: fights, a freeway, streets cut into the hills and more trees in Pigeon City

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

## 3.0.0: free play, powers, fists, pets and islands in Pigeon City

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

## 2.21.0: driving and roads in Pigeon City, and updates in every game

- **Update available** in every game and on the list of games (`games/update.js`): a button in the lobby or level chooser and in the pause
  menu, with a mark on the menu's button while one plays. Nothing is loaded in the middle of a game unless it is asked for; saved games are kept.
- **Driving**: the same at every frame rate, a brake that only brakes, grip by the wheel, three ways to steer by touch (Menu ▸ Steering).
- **Roads**: maps, tours, traffic and routes share one network (`roadnet.js`), so ways follow streets. New games have round kerbs, stop and
  give-way signs and lines the traffic keeps to, boards on bends and rails above drops (`roaddetail.js`); games begun before keep their streets.
- How it works, what was measured and what is left: `docs/DRIVING-ROADS.md`.

## 2.20.0: Pigeon City, a new look for what is on the screen

- **Dark plates with a white edge**, along the top and in the corners, in all three ways of going, so that nothing moves when one gets into the car.
- **What one is asked to do** is one plate: a large arrow for the way, the name, how far and the bearing. The words show for seven seconds
  when they are new, and whenever the plate is tapped. Walk, Drive and Fly are under it. It and the race's panel share one column (`.pc-left`), so none covers another.
- **The scores** are in the middle of the top edge with what a run of hits multiplies by, and under them what the last hit brought.
  **The wardens** have a siren and four lamps beside the casebook; where there is no room in that row the notice goes down beside or under the map.
- **Driving**: a dial of seven parts by a round brake, full at the most this vehicle does on a good road (`PigeonCity.lit`). The small map is
  larger, with a white edge, and the way to go on it is an unbroken line.

## 2.19.1: Pigeon City, a clear middle on a small screen

- **On a phone the middle of the screen is for the street.** The two scores are a slim strip beside the ways of going, with a picture
  each in place of the words; a run of hits shows there as its multiplier and a line that runs out. The wardens' notice stands at the
  upper right, points as they come run down the right edge by the small map, and the speed is by the stick. Messages are smaller and at the top.
- **Walk, Drive and Fly are pictures** at every size, in a narrower bar. Their names are still there for a screen reader and on hover.
- On a large screen points no longer come up behind the wardens' notice.

## 2.19.0: Pigeon City, where to stand, where to look, and a place to race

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

## 2.18.1: Pigeon City, a sprint button

- **Sprint on a phone or tablet.** On foot in Pigeon City a round **Sprint** button stands at the lower right on a touch screen.
  Hold it while the other thumb steers: it does what **Shift** does on a keyboard. A game on the island engine asks for it with
  `play.sprint`.

## 2.18.0: Deadfall from one's own eyes

- **Deadfall is a first-person shooter.** Arms and four weapons modelled in code (`games/deadfall/viewmodel.js`), with sights that
  come to the eye, parts that move, recoil, sway, sprint, crouch, and blows that land when the arm comes round.
- **`hands.js`**, a pass for what is held before the eye (`render.hands`): its own lens and depth, the scene's sun, shadows and
  exposure. With it, `render.blast` (a shot's light on the world), `s.pace` (how fast one goes on foot) and `play.pad` (a game
  that reads a gamepad's buttons itself).

## 2.17: Wetland Scene: more places, seasons, boardwalks, and wetlands on real ground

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

## 2.16: Wetland Scene

- **Wetland Scene** (Home → Wetland Scene): start from a finished place, a **cattail marsh** or a **beaver pond**, and change
  it. **Water** raises or draws down the level, and the plants follow the shore; **Wildness** goes from neat bands to a broken
  mix; **Openness** opens the planting to clear water; **Shuffle** makes another wetland with the same settings.
- **By hand:** tap to place cattails, sedge, lilies, alder, dead trees, logs, boulders or a beaver lodge, or to clear a gap.
  What you place stays where it is when the controls move. One Undo covers both. **Scene Editor** opens the same scene with
  every asset and the ground brushes.
- **Lighter / Fuller** sets how many plants are drawn (up to about 3,600 or 8,000); Lighter is the default on touch.
- It is a picture and does not predict hydrology: the water stands where you put it. The depth range of each plant zone is a
  typical value to check (`ZONES` in `wetlandscene.js`).

## 2.15.0: Scanned ground, string bogs, and gullies on islands and cities too; trees on their own treetops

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

## 2.14.0: Gullies that run down the slopes of a planet (`gullies.js`)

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

## 2.13.0: Deadfall on a ruined island; a quieter OZONE Games

- **Deadfall** (`games/deadfall/`) is a new game: an open, generated island two winters after it was cut off, with the dead in
  its streets, two rival groups of the living, a pack, missions, ranks and a score. It replaces the wave shooter that was played
  in the explorer. See *Deadfall* below.
- **A town let go**: `IslandFlight.open`'s `play` hooks take `ruin` (grass over the streets, moss, rust, streaked walls, no
  lamps), `render.led` (people a game moves, the dead among them), `render.emitters`, `aim`, `modes` and `can`.
- **OZONE Games** (`games/`): a new background (`games/relief.js`, ridgelines in mist) and the games as a plain list.

## 2.12.0: Wind Farm Simulator (`windsim/`)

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

## 2.11.0: Pigeon City, built properly

- **Codex's models stand in the city:** the ten great places, the five ranks of the Order (who now stride, and carry their staffs), the white pigeon, the grey ones (which peck) and the goose. `tools/pack-pigeon.py` makes one small file of them, `games/pigeoncity/art/models.bin`, for `models.js` to read; if it does not load, the simpler shapes stand there as before.
- **Kerbs no longer stop a walker.** Whether one could step up a kerb depended on how fast the pictures came: at 60 a second or more, walking, it was refused. A rise is now judged over a pace, not over a frame. This was so in every city, not only this one.
- **A walker slides along** walls, benches and cars, and steps round a lamp post or a tree stem met head on.
- The water in the drowned chapel goes when its valves are solved, and shows what lies beneath.
- What moves (robes, birds, doors) is sent to the graphics card once and only placed anew each frame.

## 2.10.0: Pigeon City answers back

- **The city gets stranger** the more of the mystery is uncovered, in five stages: pigeons that come down to look at you; the light going, and lamps that cannot decide; flocks in the shape of a sign, and signs alight on the ground; doors standing by themselves, which lead somewhere else, night in the middle of the morning, and another city hanging in the sky the other way up. From the fourth stage on it stays there, over Sanctuary Island.
- **The Civic Wardens.** Too much mayhem and they come in their cars, one to four of them; on foot they get out and run after you. Get out of their sight for long enough, by speed, round corners or upward, and they give up. If they have you there is a form, a small fine and a walk. The cars are part of the traffic and can be struck like any other. *Wardens: off* in the menu calls them off.
- **The Order follows** those who are too curious: a hood at the end of the street, gone when you walk up to it. Push it further and they wait for you.
- **The photographs the story speaks of can be seen.** They are made in the game, with whoever is being played in them: held out in a conversation (tap to look closely), in the first messages, where they are found, and in the casebook.
- **Codex's art is in:** fourteen plates for the great places and the endings, and thirty painted objects for the casebook. Its models are in `games/pigeoncity/art/` and not used yet.
- **The ten who guide the story speak clearly,** whatever the dial says: what they know, why it matters, and where to go next. The people with odd jobs are as odd as ever.
- The casebook says how things stand with all three.
- The lamps never flicker faster than some two and a half times a second, and not at all where the device asks for less motion.

## 2.9.0: Pigeon City, the story

- **Two ways to play.** *The Story* is set in one city that is always the same: ten districts, streets with names, and an order of robed people who will not say what they are guarding. *Random City* is the old game, a new city every time, now with small jobs in it.
- **Missions.** People with a diamond over their heads have something for you to do: gold for the story, blue for the rest. The story has five acts, 21 missions, puzzles to work out on the spot and five endings; seven more missions stand beside it. The panel at the top left says what to do, how far it is and on what bearing. A press makes it small.
- **The map opens.** Press the small one, or M. Streets you have walked are lit and the rest is dim; every street, district and landmark has its name; it zooms and drags, and shows how much of each district you have seen. Press anywhere on it to set a way there.
- **Shrines, totems and temples**, 65 of them, from chalk marks on a wall to seven great sites. The larger ones are watched. Stand too close for too long and the watchers come after you; crumbs distract them.
- **Things to pick up**, shown in the Casebook (J) with the missions and what you have found out. Some matter.
- **Saved games.** The game saves itself on your device every twenty seconds and when you leave. There are three slots, and a file to keep or to take to another device.
- **You are closer to yourself.** On foot the view stands 2.7 m behind you; drag to look round yourself while you walk, scroll or pinch to come closer.
- **Updates arrive whole.** A phone could keep an older part of the engine beside a newer page, which could leave the player's figure out of the picture and show controls the game hides. Files of a new version now always come from the server.

## 2.8.0: Pigeon City

- **A new game, Pigeon City** (`games/pigeoncity/`): a city nobody has seen, laid out while you choose. There is one dial, from Normal to Unhinged, which sets how people talk and dress, how hard things fly and which sky you get. Nothing else is set.
- **You are one of its people.** Twelve of the city's own can be played: six ordinary ones, who are told more (intel × 1.25), and six odd ones, a bear among them, who do more damage (mayhem × 1.25). Three vehicles: Raptor, Subaru WRX STI, ATV. In the city you walk, drive or fly.
- **Mayhem points** for what you hit, more the harder you hit it, and half as much again for what it hits in turn. Hits within four seconds of each other make a chain, up to × 5. On foot you can run people over by hand.
- **Intel points** for each new person or creature you meet and each new thing they tell you. A first meeting with each kind of odd one or animal pays more. What you were told is kept in a notebook on the score card, with your rank.
- **Hero trees in every city.** The few trees nearest to you are drawn leaf by leaf, as the asset library shows them.

## 2.7.0: face to face, and pile-ups

- **Conversations are face to face.** When you talk to someone the view goes to an arm's length from them, so that they fill the picture from the hips up above the card, with a light on their face. Drag to look round them. It goes back to where you stand when the talk is over. The card is slimmer, and the buttons and maps not needed for a talk step aside.
- **They move like people in a game.** They sway from foot to foot, rock their shoulders and bob their heads, and never stand quite still. Their hands talk: a wave hello, open palms, a shrug, a pointed finger, counting on fingers, a hand on the heart, hands on hips, arms flung wide. Polite people do less of it, unhinged ones far more, and some answers get a reaction.
- **Pile-ups.** A vehicle that is knocked away now hits what is in its path: traffic, parked cars, people, lamps, benches. Each of those goes on to hit the next. Wrecks collide with each other and can end up on top of one another. Traffic that cannot stop in time runs into them, and buses and trams stop for them. A line at the bottom counts the vehicles in the pile-up.
- Raising an arm no longer pulls the side of the shirt out with it.

## 2.6.0: seventy citizens

- **New people on the streets.** The drawn person of the City Explorer gives way to seventy modelled ones: "[Citizen NPC Pack 1 Character Lowpoly Mobile](https://sketchfab.com/3d-models/citizen-npc-pack-1-character-lowpoly-mobile-711ee48bcf80426bbf98ad01e1b9da1c)" by 00amza, and "[Characters_Extras_01](https://sketchfab.com/3d-models/characters-extras-01-1811cbd6cdb744a2beecf9f3ce7a0ded)" and "[Characters_ Extras](https://sketchfab.com/3d-models/characters--extras-f2b0b976ecdd47b49254b512c7f152b3)" by Elbolillo, all CC BY 4.0 on Sketchfab. The files had no skeletons: `tools/pack-people.py` gives each one twelve bones, lets their arms down and makes three levels of detail. They walk with each foot kept on the ground, stand and look about, sit, talk with their hands, and tumble when struck (`citizens.js`). Three figures in next to nothing were left out.
- **The odd ones come with the dial.** From *A bit odd* on there are bears about; from *Unhinged* on, a few masks, a lagoon creature, a tall stranger and a sasquatch. Each has a name, a trade and something to say. At *Normal* there are none, and there are never any among those who live outdoors.
- **Faces and names.** The conversation card shows the face of whoever is being talked to, and first names suit the figure.
- Where the models cannot be read, the drawn person still stands in.
- **Sound**, from a parallel 2.4.0 on `main`, is joined with all of this: steps, wind, water, traffic and knocks (`audio.js`; its samples were replaced in 3.3.0).

## 2.5.0: a dial from Normal to Unhinged, odd wildlife, boulders, and shores from the Water Lab

- **The dial.** On the City Creator's map: one turn from *Normal* through *Neighbourly*, *A bit odd* and *Unhinged* to *Full goat*. It sets how most people talk, how far things fly when they are struck, how much odd wildlife there is, and how worn the place is (`city.js` `vibe`). A new city starts at Unhinged; each setting can still be changed by itself, and the dial says when one has been.
- **Odd wildlife.** Goats (some on roofs), capybaras, platypuses and axolotls stand about the city. They can be sent flying, and can be talked to, each in its own way (`citybeasts.js`). The models are simple ones made here, behind one function, so that better ones can take their place.
- **Boulders, on planets and islands.** Boulder fields, lone erratics, tors, the blocks rolled out below a cliff, river boulders and rocky shores, from 1.5 to 12 m across (`boulders.js`, one set of rules for both worlds), seen from about 600 m on a planet and 500 m on an island. They cast shadows, can be stood on (planet) or run into (island), and no tree grows out of one. How many is set under *Rocks and boulders* on a planet, for both.
- **Shores from the Water Lab.** An island's streams now lie in a bed cut to the lab's section, with clear water over it, banks that climb out as the recipe says, a course that wanders, and the lab's stones in the bed and at the foot of the banks (`islandrock.js`). Lakes, ponds, wetlands, beaches and rocky coasts, on islands and on planets, take the lab's stones too: the recipe in use for that kind of water, or else the kind as the lab opens it.
- **Mended:** stones were not drawn, and could not be stood on, on a planet's high ground: their tiles were looked for at the level of the sea.

## 2.4.0: A city that has been lived in, and answers when you hit it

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

## 2.3.0: Cities to live in, and a Studio that looks like them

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

## 2.2.1: Lighter trees you can see into

- The lighter tree models, which a phone or an iPad draws even beside you, carry a solid mass inside the crown to stand in for
  the leaves on its far side. Near, it showed as a smooth dark lump up the stem. It is now cut out in the shape of the foliage,
  most of it close to you and at its edges, so the stem, the boughs and the sky show through; past about 50 m it closes up and
  keeps distant crowns full. The trees cost no more triangles, and nothing is blended or sorted. One rule (`CROWN_CUT` in
  `veg/core.js`) serves the island, the city, the planet, the Studio and the plant previews. Shadows are as they were.

## 2.2.0: Driving on hills, round corners and off the road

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

## 2.1.0: One nature for the island, the city and the planet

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

## 2.0.0: Crashes, kerbs and greener streets in City Explorer; your walker on show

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

## 1.99.0: New islands and cities grow on Terrain Lab ground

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

## 1.98.0: LiDAR worldwide, Studio's simple start, the City Creator's own tile, Terrain Lab hand-offs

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

## 1.97.0: Glacial till in the Terrain Lab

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

## 1.96.0: Larger Terrain Lab grids; Terrain Lab on Home

- **Grids of 1536 and 2048 nodes a side** in the Terrain Lab (2.4 and 4.2 million nodes): about four times the work for
  each doubling of the side (a 2048 grid takes 10–15 s on a tablet, ~400 MB while it is made), and the lab says so while
  it works. Above 1024 the 3D preview's mesh has a vertex at every second node so it stays smooth; its heights, normals
  and colours are still read from the full grid, and the exports and Open in Studio use every node. The new sizes are
  added at the end of the list, so every lab id made before them keeps its grid. 4096 is left out: a browser tab would
  likely be stopped for memory.
- **Home:** the Terrain Lab is a card of its own beside the Vegetation Lab, the Asset Library and the Scene Editor, with a
  picture captured from the lab (`brand/home/terrainlab.webp`); the four cards are one size, the picture over the words.

## 1.95.0: Eroded planets (`planet.js`)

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

## 1.94.0: Terrain Lab, an erosion-based landscape generator (`terraingen.js`, `terrainlab.js`)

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

## 1.93.0: Eroded islands (`erosion.js`)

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

## 1.92.0: City buildings with shape and dressed facades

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

## 1.91.0: Urban activity: traffic, people, transit and night lighting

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

## 1.90.0: City Creator 2.0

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

## 1.89.1: Farm rows on planets, no more run-on driving, folding Scene Editor panes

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

## 1.87.2: Grass painting in the Scene Editor; Studio's grass options found again

- **Scene Editor → Grass** (rail, T): the grass brush, with its options beside the rail: grass type, density, natural
  edges, amount, height, detail, brush size, hardness and shape, Undo/Redo (Ctrl+Z), Fill and Clear. A second tap, or
  Esc, puts it down. The grass is kept with the terrain, as in Studio. It is not drawn over the "Grid only" surface.
- **Studio**: with the grass brush in hand, the Tool pane now opens with its options (the type picker and the rest
  were built but hidden). Home ▸ Tools has a Grass button.

## 1.87: Scene Editor laid out like a scene designer; one tree, one look at every distance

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

## 1.86.3: moving objects by touch

- On a touch screen, a finger on an object (or, with Move, Turn or Resize, anywhere while something is selected) now holds
  it and the view stays still; before, the view panned under the finger at the same time, so the object hardly moved.
  On empty ground with Select, one finger still pans the view; a tap there still clears the selection.
- A fingertip picks the object whose stem is nearest the touch on screen (within about 32 px) when it misses the object itself.

## 1.86.2: Scene Editor polish

- The toolbar no longer runs over the scene's name on an iPad: it closes up (labels, then spacing) and, failing that, scrolls.
- Stones, structures and other models now have pictures in the palette (they were drawn only while the Asset Library was open).
- Clicking the tool in use a second time puts it down (back to Select), Terrain and Water included.
- While drawing a stream, its points show on the view, numbered, with the curve the channel will follow.
- **Surface** button: a picture of each ground, and **Grid only**: a neutral surface ruled every 1 m and 10 m, without the
  grass; placed objects and water still show.

## 1.86.1: smooth streams

- Scene Editor streams run on a smooth curve through the clicked points, and the water's edge follows the ground's
  contour instead of the terrain grid's square cells (no more stair-stepped banks). Ponds and groundwater edges get the
  same treatment. Streams drawn before this keep their straight runs between clicks; their edges are smooth.

## 1.86: Scene Editor ground, water and per-tree editing; a third conifer pass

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

## 1.85: a second pass on the conifers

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

## 1.84: conifers with needles, and an Update button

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

## 1.83: a Scene Editor, a two-tier Home, and close-up trees in Studio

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

## 1.82: a Vegetation Lab workbench, and trees with real leaves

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

## 1.81: a Scene Designer, and trees from beyond Nova Scotia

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

## 1.80: one HUD, extraction, previews, and a benchmark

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
