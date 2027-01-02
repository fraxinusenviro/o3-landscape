# Island: generated islands and their cities

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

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

**What the extent can be.** The world itself has no edge: its terrain is one function of position, so any square can be cut
from it and the terrain carries on beyond the square to the horizon (`surround.js`), lakes and sea included. Features are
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

**How it is made.** *The terrain* is seeded gradient noise: broad swells, hills, ridges and incised valleys, with a metre of
pit-and-mound on top. *Standing water* has one level: ground below it is lake or sea bed, shelving from a gently graded
shore; the hydrology is given the surface flattened at that level and a mask of the water (as hydro-flattened LiDAR and a
mapped waterbody would give it), so lakes are drawn, kept clear of trees and used as water by depth-to-water and the wet
areas. The river valley's stream is handed over as a mapped watercourse and cut by the channel engine. Modelled channels,
wet areas, contours, earthworks and the studios then work as on any terrain. *The biomes* are laid out cell by cell from
the site — height above the water and distance from it, slope and aspect, how hollow or exposed the terrain is, how much
ground drains through it — and from smooth fields for soil, stand history and disturbance: salt marsh, mudflat, beaches,
dunes and krummholz on a salt shore; marsh, fen, sedge meadow and alder round a lake; bog, fen and treed swamp in wet
flats; alder and floodplain forest along drains; meadow and pasture on a valley floor; heath, lichen, jack pine and
outcrop on thin exposed ground; cuts, young birch and the odd burn; and forest by site — spruce–fir where it is cold or
north-facing, hardwood on warm slopes, hemlock in ravines, pine on dry sand — in young, mature and old stands.

The biomes are **paint** (`paint.js`): the same biomes the brush paints, so they can be repainted, erased and undone, and
they are kept with the terrain like any paint. A project keeps only the world's settings (they are its terrain's source
id); the world is generated again when the project is opened, and the paint, edits and designs kept for it come back.

**What the villages are built of** (4.15). Each village keeps to one style of the Building Lab's Rural series
([Vegetation and assets](vegetation-and-assets.md)), and *Village buildings*, beside *Settlement*, says which:

| Village buildings | What stands there |
|---|---|
| **To suit the site** | Each village draws its own from the styles that suit the kind of island: crofts, stone and logs on a highland plateau, stone and crofts on granite, thatch and Tudor on a lowland, any but stick huts on a maritime island, and stick huts where the biomes are mostly desert |
| **Thatch and cob** | Thatched and cob cottages, a hall house at the middle, thatched barns |
| **Tudor timber frame** | Tudor farmhouses and hall houses, some cottages, timber barns |
| **Fieldstone and slate** | Fieldstone farmhouses and longhouses, stone barns |
| **Log and board** | Log cabins, board shacks, shingled barns |
| **Crofts and turf** | Crofts under roped thatch, turf houses, longhouses, stone barns |
| **Stick and pole huts** | Stick huts, pole huts and round houses |
| **Beach houses on stilts** | Stilted huts, shacks and palm shelters |
| **Plain houses** | Bare houses with no style, as before 4.15, and no farms or beach huts |

Between villages, farmsteads stand along the roads in fields of their own (the fields are left out when a biome mix is set, which says
what the land is to be), and a village with a beach within about 900 m has a few huts on it. *Settlement* decides how many of all of these
there are; *Wilderness* has none. A city has farms too, in its farmland fringe: *Farmsteads (%)*, next to *Farmland fringe (%)*.

**Biome mix.** Under the island settings, **Biome mix…** lists the island's biomes with their share of the land. A share
can be changed (slider or number), a biome removed (×) or added from the list (farmland, desert and every other paint
biome); **Apply** regenerates the island with those shares. The biomes still go where they fit (marsh and bog in wet
hollows, krummholz high up, dunes and beaches on the coast, farmland on gentle low ground in rectangular fields) and in
patches, and their shares come out within a percent or so of the target. **As generated** returns to the island's own
mix. The mix is part of the island's settings and source id; an island without one is made as before.

It is scenery with the logic of Atlantic Canadian landscapes, not a model of one: nothing is surveyed or predicted. What
needs a real place is not offered on it: GIS and data layers, the LiDAR point cloud, DSM canopy heights, and the export of
a game level. From the console: `OzoneProcUI.generate({ seed, size, landform, relief, water, forest })`.
