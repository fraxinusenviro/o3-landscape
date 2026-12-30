# Exchange: real terrain, GIS layers and files

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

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
gravel; **paved roads** asphalt. Building footprints keep trees off but are not painted (with buildings hidden, the terrain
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
A concrete foundation shows where the terrain falls away. The panel lists how many of each form were made.
*Extrude in 3D* off lays the footprints flat; *Height scale* multiplies every height.

**Pins**: turn on *Drop pins*, click the terrain. A pin shows its **latitude/longitude** (decimal and DMS), **UTM** (zone, easting,
northing) and ground **elevation**; the datum is NAD83(CSRS) and heights are CGVD2013, as HRDEM is (on the demonstration
terrain the coordinates are illustrative). Pins can be renamed, walked to, copied and exported as CSV or GeoJSON; they are kept
per terrain in this browser.

## Load real HRDEM from the map

Choose **Load HRDEM from map** in the panel. A map of Atlantic Canada opens (Esri imagery, topographic or OSM, with the HRDEM hillshade overlaid to show where LiDAR coverage exists). Click the map to place the square, or drag it; you can also type `latitude, longitude`, jump to your location, or move the square to the map centre. Pick a size (100 m, 250 m, **500 m** default, 1 km, 2 km, or *Custom*: any square side from 50 to 2000 m) and press **Load terrain**.

**Cell size.** The terrain mesh is always 257 × 257 nodes, so a smaller square gets finer cells: *Auto* uses 1 m cells up to
700 m, 2 m up to 1.4 km and coarser beyond, so no grid passes 1000 nodes a side. *Cell* can ask for 0.5 m or 0.25 m on a small square (the grid is capped
at 1000 nodes a side, so 0.25 m goes up to 250 m and 0.5 m up to 500 m). HRDEM itself is a 1 m product: finer cells are a smooth
(Catmull-Rom) resampling of the 1 m grid, said so in the panel, unless **Refine with LiDAR** is ticked. Then the COPC point cloud
for the square is fetched after the terrain and its ground returns (class 2) are gridded at the finer cell (`lidarground.js`):
each return's difference from the resampled surface is spread to its four nearest nodes, the median offset removed, gaps filled
from coarser levels, and the result lightly smoothed where the returns are sparse. The panel reports the returns used, the share
of nodes they reached and the RMS change. Once a point cloud is loaded (Vegetation tab, under the LiDAR point cloud), **Refine the terrain** does the same for the square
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
  in the scene. Every tree's crown shades the terrain round its stem and drops its litter there (a conifer needles, a broadleaf
  leaves), so a spruce stand has a floor of needles and a mixed stand has both, in patches under the trees that made them.
  Moss gathers round stems, along fallen logs and round stumps and stones. Moisture comes from the wetness model (WEI), mapped
  wet ground and the channels' banks; hollows collect water and slopes drain it. At trail and road edges the floor wears to grit. The
  weights are the Lab's (`substrateField`): dry litter where it is dry, and the more so under conifers; ferns in a band of moist
  ground away from wood; moss with wetness, wood and shade. With plant communities or the LiDAR cloud (no trees given), the canopy
  model and the stand composition stand in for the crowns.
- **On the terrain** (*Forest floor from the trees*, Vegetation tab ▸ Forest floor and site): the terrain shader tints the floor by the
  field with the ground photographs. Needle litter is drawn from the needle photo, leaf litter from the leaf photo (warmer in autumn), damp fern ground as dark
  duff with moss, and moss as moss. Grit is drawn at trail and road edges.
- **Ground plants follow the floor**: ferns gather in the damp pockets and grow in **colonies** (a fern that takes there
  gathers more of its kind round it, out to about 1.5 m), moss round wood and in wet hollows, grass thins on needle litter, and the
  forest-floor forbs grow on leaf litter and moss. The counts are as before; only where the plants stand changes. Off the floor
  (open ground, wetlands without trees) nothing changes.
- **Forest floor detail** (3D, close to you): curled fallen leaves (old litter browns, with fresh orange, red and yellow in autumn),
  drifts of needles, mats of feather moss, twigs, and grit at trail edges. Each is a ~30 cm patch of a few dozen triangles, made
  in code as the Lab's floor meshes were, so no geometry is stored and nothing is downloaded. As the painted grass, each frame draws
  rings of cells fixed to the terrain round the viewer, at medium reach about 0.3 m cells to 9 m and 0.6 m cells to 23 m (scaled
  by *Floor detail reach* and the performance preset's detail distance). The vertex shader decides from a hash of the cell
  and the substrate field whether a patch of each kind lies there. It stands the patch on the terrain mesh's own heights and keeps it out of
  still water. Patches receive the sun's shadows and the haze, and cast no shadows of their own (the Lab's choice as well). *Floor detail
  amount* (0–150 %) scales it. Above about 45 m over the terrain it is not drawn.
- **Understorey plants near you** (from the Lab 1.8, *Visual study*): the low plants of an Acadian forest floor, drawn the same way
  as the floor detail, in rings round the viewer at Lab density (tens of plants a square metre where they suit). There are five:
  **bunchberry** (*Cornus canadensis*: whorls of four or six leaves, with the four white bracts of its flower or a bunch of red
  berries), **wood sorrel** (*Oxalis montana*: three heart-shaped leaflets on slender stalks, a few white flowers), **New York fern**
  (*Thelypteris noveboracensis*: single fronds along a creeping rhizome, the blade tapering at both ends), a **wood fern**
  (*Dryopteris*: a vase of eight to ten fronds) and **sedge** tufts (*Carex*). Each one is made in code, as the Lab made them: a
  patch of several plants of 200–500 triangles, no stored geometry. Each grows where the Lab's moisture niche puts it, along the
  field's wetness, and on the terrain it likes. Bunchberry grows on drier conifer and mixed litter and moss, and wood sorrel on
  moist ground under conifers. New York fern takes damp hardwood and mixed floor, the wood fern moist fern ground, and sedge wet
  hollows and seeps. A noise of each one's own gathers them into clonal mats (bunchberry, sorrel) and colonies (New York fern).
  None grows on the tread of a trail or on a log. The niches are written twice, in `understorey()` and in the shader, and
  the two must change together. The herbs are drawn out to about 11 m, the New York fern and sedge to 20 m and the wood fern to
  28 m (medium reach), and beyond that the forest's own ferns and ground plants carry on. They sway in the wind. With the season
  (Vegetation tab), bunchberry flowers in spring and early summer, fruits from late summer and turns maroon in autumn. Wood sorrel
  flowers in summer. New York fern yellows in autumn and lies flat, brown, in winter, and sedge goes to straw. *Understorey amount*
  (0–150 %) scales it. The Lab's photographic plants (scanned ferns and grasses, leaf cut-outs) were not brought over: the
  library's scans already cover the ferns and grasses, and the Lab's own notes call the cut-outs' species unverified.
- **Show the substrate field** draws the field over the terrain: amber needle litter, tan leaf litter, blue damp fern ground,
  green moss, darker green round wood. The panel lists the forest-floor area and its make-up.
- **Cost.** On a 1 km square the field takes about 2 s of computation. It runs a row at a time, in 8 ms slices, in the background after
  the forest is grown, and the ground plants read only the cells they ask about while the forest grows. A script that cannot wait
  calls `Groundcover.settle()`, which finishes the field at once. The settings are kept in this browser (`ozone.floor.settings`).
- The field is a model of plausible substrate from the scene's own trees, wood and wetness. It is not a survey and has no field
  calibration (neither did the Lab's). The Lab's chunk streamer (`ozoneGroundcover.mjs`) and its trampling (plants bent
  where something passed, recovering over seconds) were not taken over: the GPU rings replace the streamer, and the trampling is a candidate for later.

### Hydrology, wet areas and mapped water

On any real terrain, `hydrology.js` models drainage and the **Wetland Evidence Index (WEI)**.

**Analysis halo.** The map loader fetches the DTM for the square plus a margin (60% of the square's side, between 150 and 600 m — 300 m for a 500 m square) and the model runs on that whole window, so contributing area, channels and depth to water at the square's edge come from the terrain that actually drains into it. Only the square is displayed. A file import has no halo, and the panel says so.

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
channel** (`channel.js`, Water tab ▸ *Watercourse channels*) instead of being a uniform ribbon laid on the terrain. Five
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
   and an apron that fades into the terrain. Cobbles, boulders (lines of them at step lips), large wood across and along the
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
the terrain at your feet, keeps every LiDAR cell. Neighbouring chunks never differ by more than one level, and the finer one
draws its edge in a stitched form that uses only the vertices its neighbour has there, so there are no cracks.
*Terrain ▸ Terrain level of detail* switches it off (every cell of the chunks in view is drawn).

- Nothing is added to the vertex buffer and nothing in it moves: sculpting still patches the mesh in place, and the chunks it
  touches are measured again.
- The **3D hillshade** is always drawn in full: it is an analysis of the surface as delivered.
- The shadow maps use fixed levels (full detail in the maps that follow you, one level down in the map of the whole square),
  because a map is kept for many frames and must not change with the view.
- Limits: a level changes at once as you move (no blending between levels), so a far ridge can shift by up to the tolerance;
  contours, water's shoreline and what lies on the terrain follow the drawn surface and can shift by the same amount far away.
  This is level of detail **within the square**, which is still loaded whole; the terrain beyond it is separate (below).

### The terrain beyond the square, streamed (`rings.js`, `surround.js`)

The square no longer ends in the sky. Round it the terrain carries on to the horizon as coarse tiles in **nested rings**: tiles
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
  elevation. A generated world (`procworld.js`) has no edge: its own function is asked, and its lakes and sea carry on as water. An imported file has no surroundings: a file says nothing about the terrain round it.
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

- **Shadows** (*Atmosphere ▸ Shadows*, on by default): the terrain and vegetation cast sun shadows on the terrain and on each other, from depth maps drawn from the sun's direction. They are **cascades**: one map covers the whole square, and up to three finer ones follow you (about 30 m, 130 m and, on a large terrain, 500 m round a point a little ahead of the eye), so a shadow near you is drawn at a few centimetres a texel — a leaf's outline, a log lying on its own shadow — and fades into the coarser map further off. A map is redrawn only when the sun, the terrain or the vegetation changes or you leave the middle of it, and one map a frame at most, so swaying leaves keep still shadows. *Detailed shadows near you* switches the following maps off (one 2048² map of the square).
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
full-screen passes makes the picture: **ambient occlusion** from the scene's depth (creases, the foot of a stem, the terrain
under a crown; within about 140 m), **bloom** of whatever is brighter than white, **exposure**, a **tone curve** and a light
vignette. Brightness above white is kept rather than clipped, and the sun's disc and its glint on water are written well above
white, so they glow and roll off instead of ending in a flat patch. *Atmosphere ▸ Rendering* has the switch, the tone curve —
**Filmic** (the ACES fit, eased in the shade), **Neutral** (colours below 0.8 unchanged, highlights compressed) or **Classic**
(clipped at white, as earlier versions) — exposure (±2 EV), bloom and ambient occlusion; they are kept in this browser
(`ozone.post`).

- **The surfaces' own lighting is unchanged.** Each shader still writes the colour it always did; the pipeline changes what
  happens to it afterwards. This is not physically based shading.
- **Views read against a legend are left alone**: hillshade, bare earth, elevation colours, depth to water, classified wet
  areas, Stands and x-ray reach the screen as drawn — no tone curve, bloom, occlusion or vignette — so a colour on the terrain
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

The ground texture is chosen from **land cover combined with wetness**: leaf litter and moss under tree canopy, grass and low growth in the open, stony soil where the terrain is bare, a plain hard surface on buildings and roads; wet and open reads as bog (sphagnum, pools), wet under canopy as swamp floor. Land cover comes from the canopy height model when that is all there is. Loading the point cloud refines it from the LiDAR classes: canopy and low vegetation as the share of returns at those heights, buildings and road surface from their classes, and bare ground from the brightness of the ground returns. *Terrain source ▸ Ground by land cover* turns it off.

### Model library and imported models

*Models* holds a library of natural items — small rocks to large boulders (scanned stones, with generated ones as the fallback), stumps, logs of three sizes, standing dead trees, grass tufts, sedges, rushes, cattails, ferns, shrubs of three sizes and all nine trees. Pick one, set its size, and either turn on **Place on click** and click the terrain, or **Scatter 20** around the view centre; **Undo** and **Clear** remove them. A *Rocks and boulders* slider also scatters stones automatically, thickest on steep ground.

**Import 3D model (.glb)** adds your own model to the list: single-file glTF binary, metres, Y up, triangle meshes with base colour and texture. Meshopt-compressed files (`gltfpack -c` / `-cc`, with quantised attributes) are read; the decoder loads on demand from jsDelivr. Draco and KTX2 compression are not decoded and are refused with a message. Imported models are lit by the scene's sun, cast and receive shadows, and are placed like library items. Placed items last for the session only.

### Tree form

Each species is grown in several **growth forms** by the vegetation engine (the same forms the Plant Studio offers), and a tree's form is chosen from where it stands (with a DSM: how open the canopy is 6 m around it, and whether taller neighbours overtop it):

- Conifers: stand-grown, narrow spire (dense stands, wet ground), open-grown (stout, long branches, crown to the terrain), suppressed (thin, sparse, crown high on a wandering stem).
- Broadleaves: stand-grown, open-grown (short stout bole, wide crown), slender pole, low fork (co-dominant stems), crooked.

On top of the form, every tree gets its own **stem diameter** (0.7–1.55× the model's) and its own **lean and sweep** off vertical: most stand nearly plumb, a few lean noticeably, more of them on wet or steep ground. Standing dead trees lean more.

### Deadwood and bark

*Vegetation ▸ Deadwood* adds standing dead trees (about 3.5% of stems, rising to 15% on wet ground: bare, branch-shedding, broken-topped), and coarse woody debris on the forest floor under tree cover — fallen logs of 3–14 m, mossed on their upper side, and stumps.

### Photographic textures

Bark and ground use photographic textures from [Poly Haven](https://polyhaven.com) (**CC0**), shipped in `textures/` (eight 512 px JPEGs, about 0.7 MB; sources listed in `textures/README.md`). Bark is wrapped round the stem and repeated along it in metres, with relief taken from the image's brightness — the way ez-tree maps its bark, and two of the three are the same Poly Haven images ez-tree ships. Ground blends forest litter, moss, grass, lichen rock and forest mud by slope, wetness, land cover and the GIS land model. **Rock faces** have a photograph of their own (`ground_rockface.jpg`): where the terrain is steep, a picture laid flat from above smears down the slope, so the face is textured from the side — from the two horizontal directions, weighted by which way it looks — and its cracks and ledges keep their shape. Each photo is sampled with a different offset in different regions (blended across the region edges) and at two scales, and fades to its own average colour with distance, so its light and dark patches never line up into rows.

*Terrain ▸ Ground textures* shows the five ground photographs and where each is used, opens each full size, and lets you **replace** one with your own image (drawn into the same 512² layer; kept in this browser) or reset it. *Texture size* sets the metres one photo covers, *Texture contrast* how strongly its own patches show, *Hollow shading* how much hollows below the local trend darken. They load after start-up; until then, or offline on a first visit, the generated bark and procedural ground are used. *Terrain source ▸ Photo ground textures* switches the terrain back to procedural.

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
