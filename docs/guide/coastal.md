# The Coastal Lab

Home ▸ **Coastal Lab** makes a stretch of shore, 3 to 9 km a side and about half of it under the sea, from what happened to it: ice
left a surface, the sea rose over it, the headlands were cut back, and what came off them was carried along and built into
beaches, barriers, dunes and marsh. Nothing is placed by hand, and nothing is drawn as a noise shape and called a beach.

It is procedural. The relations between its parts are those of the textbooks; the numbers are chosen to look and behave
right and are **not calibrated to any real shore**. Do not use it for hazard, flood or design work.

## What is made, in order

1. **The ground the ice left** (`coastgeology.js`): bedrock with its strike, carried on uninterrupted under the sea as
   reefs, ledges and skerries; till, drumlins (on land and drowned), river valleys, islands; then the sea raised over it.
2. **The waves** (`coastwaves.js`): the year's swell brought in from several directions over that bed. They slow, turn toward
   the shallows, grow, break at about 0.78 of the depth, and leave a shelter behind islands and heads.
3. **The shore** (`coastforms.js`): exposed till is cut back quickly and granite hardly at all. What the cutting frees, what
   the shelf gives and what rivers bring is sorted into sand, stone and mud, and **each beach is held to what it was given**.
   The waves' angle decides which way the sand goes, and so where a spit grows and where an inlet is pushed. A bay closes
   into a barrier only if there are sand and years enough; then it has an inlet sized by the tide that must pass it, deltas,
   a lagoon that fills, marsh, and creeks branching back from the channels.
4. **Storms** (`coaststorm.js`), if any: the dune face cut, sand taken to the bars, washover fans, and a breach where a low
   barrier is overtopped. A storm makes no sand: what it lays down is what it took, and the bluffs' share.
5. **The tide** (`coasttide.js`): harmonic, 0 to 16 m, lower and later in the lagoon than outside. Water is only where it can get to:
   a hollow with no way in stays dry, a pool keeps what the tide left.

## Using it

- **Eight kinds of shore** to start from: the Atlantic shore (everything at once), a granite coast, a drumlin and cobble shore, a
  sandstone strait, a barrier beach and lagoon, spits and tidal flats, great tides, and a drowned archipelago. *New seed* makes another of the same kind.
- **The layers** along the top show the same coast as it looks, as **bare ground**, and as its parts: depth, ground, loose
  sediment, what was worn and built, storm change, wave height and power, fetch, drift, time under water, salt, habitat. Heights are
  drawn three times too tall in all but the natural and drift views; the slider says so and changes it.
- **Click the shore** for a section across it, with the till and the bedrock beneath, as a chart and a CSV.
- **The bar below** runs the tide, or holds it at low or high water, and sets the waves and the sun.
- **Storm**: set waves, surge, direction and hours and run it; *At its height* shows the sea at the peak. Storms add up, are kept
  with the coast, and can be taken back.
- **Watch it form** makes the same ground at a run of ages and plays them: open bay, spit, barrier, filled lagoon.
- **Walk, Fly, Drive** open the coast in the renderer the islands use, its tide going on from where it was (see below), with the
  driftwood and boulders. **Settle it** puts villages and roads on it, and **Build a town on it** a town, in the Island and City
  Creators. **Open in Studio** takes a square of it as a project, which reopens from its code.
- **Exports**: 16-bit heightmap, ESRI ASCII grid, a picture, the section.

## Being there (`coastsea.js`, `coastplay.js`)

- **The tide runs** by its own clock: held, real time, 60 or 600 times as fast, or set by hand. The waves are brought in again over
  the depth there is as it moves, and run up the beach; what the sea has just left is dark with wet.
- **The weather** is held, or comes as it will. Wind raises the sea over a minute or two, more when it blows onshore.
- **One wades, then swims**, and goes up and down with the waves. A vehicle stops where it is too deep for it.
- **Take a boat** brings a dory to the nearest water that will float it. W and S go and back, A and D steer. It draws 42 cm and goes
  aground on less; it stays where it is left, and the tide will take it up or leave it dry.
- **Kelp** grows on rock, **eelgrass** on the quiet sandy bottom and **cordgrass** on the low marsh: lifted by the water, laid down without it.
- **Stacks, arches and sea caves** (`coastrock.js`) stand at the foot of rock cliffs in the waves' way, up to twelve to a coast. They are
  solid, and an arch is gone through. Cliffs of till have none, nor have coasts with no cliff over about 4 m.

## Islands, towns and games on a made coast

An island's settings can name a coast (`shore`: its code). The ground, sea and beaches are then that coast's, and the villages,
or a whole town, are set down on it by the rules any island has, **above its highest tide**. In the Island and City Creators it is
the *Coast* choice. Pigeon City (*Free play* and *Random city*) and Deadfall each have a box for it on their start page; it is off
unless it is ticked, and Pigeon City's story keeps its own city. In a game the tide and the waves are live and one can swim; the
weather is the game's own, and the boat and the tide panel are not there. Another game gets the same by giving island.js a
`shore` and its play hooks `sea: true`.

## What it does not do

- **Planets do not use it**, nor do Studio's own generated terrains, except a square brought over from the lab. Islands without a
  *Coast* keep the coasts they had.
- In Studio the square is ground: the running tide, the swimming, the plants and the stacks are in the islands' renderer, and the stacks in the lab.
- The stacks, arches and caves are set on the ground where the sea would have cut them; they are not part of the height map or its exports.
- A made coast is one piece of shore with land behind it and sea before it, not a shore all round.
- No whales, seals or other boats; the townspeople and the fallen pay the tide no heed.
- The ages are the same rules given fewer or more years, not a simulation stepped through time. Rising seas, seasons
  and ice are not in it.
