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
- **Walk, Fly, Drive** open the coast in the renderer the islands use, the sea held where the tide is, with the driftwood and
  boulders. **Open in Studio** takes a square of it as a project, which reopens from its code.
- **Exports**: 16-bit heightmap, ESRI ASCII grid, a picture, the section.

## What it does not do

- The lab has its own 3D view. The islands' renderer shows the coast through *Walk, Fly, Drive*, with its own sea at one level:
  the running tide, the refracted waves and a storm at its height are seen in the lab only.
- No overhangs: the ground is one height to a place, so there are no sea caves, arches or stacks undercut by the waves.
- No swimming, and no boat.
- Habitats are mapped and coloured (kelp, eelgrass, low and high marsh, dune), and passed on as the nearest of OZONE's
  existing biomes. There are no kelp, eelgrass or cordgrass plants of their own.
- Islands, planets and Studio's own terrain do not use it yet: their coasts are made as before.
- The ages are the same rules given fewer or more years, not a simulation stepped through time. Rising seas, seasons
  and ice are not in it.
