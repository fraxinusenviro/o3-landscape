# Studio: ground, water, light and ways of looking

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

## Ways of looking: hillshade, elevation colours, depth to water (`display.js`)

None of these changes an elevation or a model result.

- **3D hillshade** (*Terrain ▸ Display ▸ Hillshade*, also on Home and View; Contents ▸ Terrain ▸ 3D hillshade). A crisp analytical
  hillshade of the surface alone: each facet of the terrain mesh lit by one light, with no texture, no haze and nothing standing
  on the terrain. Light azimuth and altitude, a z-factor (for the shading only) and contrast are in the Terrain editor; *Keep the
  terrain colours* shades the elevation colours or the depth to water instead of drawing in grey.
- **Elevation colours** (Contents ▸ Terrain ▸ Elevation colours, or *Terrain ▸ Display ▸ Elevation*). The elevation surface in a
  colour ramp over its true range — terrain, viridis, spectral, earth, grey or magma — continuous or in 5 to 20 bands, with an
  opacity and a legend.
- **Depth to water** (Contents ▸ Water ▸ Depth to water, or *Water ▸ Depth to water*). The cartographic depth to water the
  hydrology models, from the **first run on the source surface** — it stays the site as surveyed, whatever is sculpted since —
  draped on the terrain from 0 m to a depth you set, in a choice of ramps, continuous or in classes with a line at each class
  edge. It is a terrain index of how near the terrain is to water, not a measured water table. Real terrain only.
- **The forest's trees** have their own eye in Contents (and *Vegetation ▸ Forest ▸ Trees*): ground plants and deadwood stay.

**Ribbons.** *Navigate* (how you move, the walking figure, cruise, hiking pace, speed, view distance, flight path, camera),
*Paint* (biomes · vegetation · models · water · terrain) and *Hydrology* (watercourses and channel initiation, channel shape,
depth to water, wet areas, the design's drainage) join the others.

**Free sculpting** (*Terrain ▸ Shape ▸ Sculpt*). The brush alone — raise, lower, smooth, flatten — for shaping what is
seen, outside the earthworks workflow. Its strokes are **visual only**: the surface you see and walk on changes, but the
hydrology (channels, wet areas, depth to water, the drainage comparison) keeps reading the terrain without them. They are kept
with the terrain, undone stroke by stroke, cleared together, and marked `visual` in the operation log. For cuts and fills the
drainage should follow, use Earthworks.

## Night: torch and moon (`night.js`)

**Sky ▸ Night**, and two buttons on the right edge of the view (bottom right on a phone).

- **Torch** (**F**, or the torch button — always there on foot, and in the other modes once it is dark or while the torch is on): a cone of warm light from
  just below your eye. It lights whatever is in front of you — ground, trees, grass, water, placed models — brightest near
  you and fading by its *reach* (15–90 m, default 45 m), with a *brightness* control. It is added in the picture's final
  pass from the depth of each pixel, so it needs **high dynamic range** (Sky ▸ Rendering, on by default). It casts no shadows
  of its own. In a vehicle it serves as headlights.
- **Moon**: *As the sky has it*, *Tonight's moon* (the real phase for today's date), *Choose a phase* (new to full and back)
  or *No moon*, and **Moonlight** (25–300 %). At night the moon is the key light, so its phase and this setting decide how
  bright the terrain is; it also sets the disc drawn in the sky. It applies to the Atmosphere Studio's skies (Blue hour,
  Starry night, Aurora and the rest); every sky has the moon once it is night.
- **Night light** (0–100 %): a soft, even, cool light added to the sky's as it gets dark (none by day), up to about a
  bright moonlit night's, so the terrain, the trees and the grass can be seen without the torch. The same setting is in
  the globe's **LIGHT & WEATHER** menu, for the planet.

**Mute**: the speaker button on the view silences every sound at once and keeps the sound settings as they were.

**Keep walking on a phone**: in Walk, double-tap ▲ to walk on without holding it; steer with ◀ ▶, and ▼ (or double-tap ▲
again) stops. On a keyboard it is **R**, and it is also *Cruise* in Move (Navigate in the Studio).

## Ground colour, shrubs and scatter

- **Ground cover greenness** (Terrain tab, default 70%) draws open ground, and to a lesser degree the forest floor, towards living grass-and-groundcover green. At 0% the ground photographs show as they are (leaf litter and soil tones).
- **Shrubs are grown by the tree engine** (`veg/trees.js`, `SHRUB_PRESETS`), with the trees' own wood model, leaf clusters, bark, levels of detail and season colour: a short stock dividing low into many stems. Eight species fill four roles, chosen by the height asked for: **speckled alder** clumps on wet and open ground; **witherod** and **mountain holly** as tall shrubs; **hobblebush** (with young witherod and holly) under the canopy; and as low **heath** lowbush blueberry to about half a metre, black huckleberry, sheep laurel and rhodora above that. In autumn the blueberry and huckleberry turn red. Tall-shrub cover also carries young trees, and low cover carries conifer seedlings.
- **Small trees are young or stunted trees, not mature ones scaled down.** Each species has three saplings (to about 3.4 m: crowned to the terrain) and two poles (to about 10 m: the engine's juvenile stage). On **barrens, bogs, lichen barrens, outcrops and burns** a tree under 9 m takes the **stunted** growth form instead — a thick, crooked stem, a crown wide for its height and green to the terrain, lopsided — for the spruces, fir, tamarack, white and jack pine, red maple and white birch.
- **Foliage** is painted at life size (a sugar maple leaf about 12 cm, a few hundred leaves to a spray) and lit leaf by leaf: the
  atlas carries a relief texture — each leaf's tilt and depth — so a flat card catches the sun unevenly and shows a sheen. It varies in brightness and hue within a crown, is darker and bluer inside than on its sunlit surface, glows when backlit, and no two crowns have the same outline.
- **Scatter** (Vegetation ▸ Paint) places any number from 1 to 500 of the chosen item; larger numbers spread over a wider area.

## Standing water and flooding

All still water — the hydrology model's lakes, painted water and a flood — is one smooth surface (`water.js`): a flat plane
at each water body's level, cut by the terrain itself, so the shoreline follows the terrain's contours exactly rather than a grid's
cells. Each pixel knows the depth beneath it: clear and bed-coloured in the shallows, dark in the deep, a thin bright line at the
shore. Shallow vegetated water is tea-brown with duckweed; flood water is silty.

- **Painted water** (biome brush: *Open water*, *Shallow vegetated water*) digs its own basin: each painted pond takes the level of
  the median ground it covers, and the terrain inside is lowered to shelve from the shore to ~1.8 m (open) or ~0.4 m (shallow) —
  by no more than that depth and two metres, so on a slope the pond fills the lower part and the upper part stays a bank. Erasing it gives the terrain back. Shallow water grows cattails, sedges and rushes; open water nothing.
- **Flood** (Water tab): fills everything below a chosen elevation; the panel reports the area under water.
- Vegetation keeps out of the water (emergent plants in the shallows), the vehicles slow in it, and the plan view shows it.
  Watercourses keep their own channels and water (`channel.js`).

## Painting biomes

*Paint biomes* (the brush in the button bar, `B`, or the Vegetation tab) brings out the build toolbar with the brush in hand.
Pick a biome from its dropdown and drag on the terrain —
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
| Wildflower meadow | Grass thick with flowers (forbs, and flecks of colour in the terrain) |
| Burnt forest | Standing charred snags over burnt ground; fireweed and grasses coming in |
| Sand dune | Drifted sand raised into dunes — transverse ridges with a gentle windward and a steep lee side, hummocks and blowouts, about 1.6 m at most and fading out at the edge — under beach grass (marram), a few bayberry and rose |
| Fen | Shallow water (~0.15 m) over peat, thick with sedges, rushes and grasses, and scattered tamarack (a few black spruce) |
| Sedge meadow (beaver meadow) | An old pond bed: sedges and bluejoint, wet underfoot, alder and willow at the margins, no trees |
| Coastal krummholz (tuckamore) | Wind-pruned white spruce and balsam fir about 3 m tall, dense and low over heath and rock |
| Blueberry field (managed) | Lowbush blueberry, cut and burnt in rotation: low heath, grass and a few rocks, no trees |
| Floodplain forest (intervale) | Silver maple (drawn as sugar maple), elm, ash and red maple over ostrich fern on the alluvium |

- **Brush**: size 2–80 m (`[` `]`, or Shift + wheel); **shape** (round, square or diamond; the outline on the terrain shows
  it); **hardness** (100% paints the whole shape; lower, the outer part thins out toward the edge, cell by cell, so the biome
  feathers into what is there — a thin inner line shows where the solid core ends); **density** (a forest's crown closure;
  cover for the rest); **stand age**
  for forest biomes (regenerating, young, mature, old growth — the stand height); **natural edges** roughen the outline.
  Right-drag or Alt-drag looks around while the brush is out; `W A S D` still move. **Eraser** removes paint.
- **Undo / Redo** by stroke (`Ctrl+Z`, `Ctrl+Y`), **Fill** the whole square, **Clear**. *Show biome colours* tints the terrain
  by biome (and by inventory stand) while the brush is out. The bar lists the area painted in each biome (all of them in
  its tooltip).
- **How it works** (`paint.js`): a painted biome is a stand in the same land model the GIS layers fill — a land class (the
  ground surface), a species composition, a crown closure and a height — plus how wet the terrain is and the biome's own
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
| Lawn, mown turf | 6–12 cm | Short, even, deep green (bluegrass, red fescue); drawn to ~16 m, the terrain's colour beyond |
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
- **How it is drawn** (`grass.js`): no grass geometry is stored. Each frame, three rings of cells fixed to the terrain round the
  viewer — at medium detail about 0.18 m cells to 11 m, 0.45 m to 30 m and 1 m to 64 m — are tested in 16 × 16-cell tiles
  against the view and the painted density, and each tile in view with grass in it is one instanced draw of a clump of
  tapered blades (10, 6 or 5 blades of a few triangles). The vertex shader makes each blade from its cell and a hash —
  whether the clump is there (the density, from a texture), the blades' roots, heights, lean and curl, colour, drying blades
  and seed heads — so the same seed always gives the same sward. The rings cross-fade, far blades are fewer and wider, and
  beyond the blades the terrain itself takes the grass's colour (darker near, where it is the shade between blades), so the far
  field still reads as grass. Blades sway with the trees' gust plus waves running across the field; stiffer grasses move less.
- **On the terrain, out of the water**: blades stand on the terrain mesh's own heights (read from its vertices into a float
  texture and interpolated over its triangles, re-read when the surface is rebuilt and row by row while earthworks sculpts it),
  so they follow earthworks, painted ponds and vertical exaggeration. Grass is kept out of still water (each blade against the
  water level: ponds, lakes, a flood), the hydrology's water, the channels' water and bars, and the demonstration stream.
- **Cost**: at medium detail a view across a fully painted meadow runs about 20,000 clumps (1.5 million vertices, most of them
  culled clumps that cost only the vertex shader) in some 80 draws; low detail draws about a quarter of that.
- Grass is kept per terrain in this browser (`localStorage`, `ozone.grass.<terrain>`, run-length encoded); the display
  settings in `ozone.grass.settings`. The grasses are plausible forms for Atlantic Canada, not species records.
