# Vegetation, the plant library and structures

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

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
| cladonia | Reindeer lichen mound (*Cladonia*, mixed), 9–18 cm tall, set on the terrain rather than into it | 13,798 / 4,090 | painted lichen and heath barrens, outcrop, jack pine, krummholz; a bog's drier hummocks |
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
each axis, sunk a fifth of its height into the terrain, shaded darker toward the terrain and greened on top like the generated rocks.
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
[`library/SCANNED-TREES-PLAN.md`](../../library/SCANNED-TREES-PLAN.md).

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

## Buildings: the Building Lab (`buildlab.js`)

One building from a type, settings and a seed, on Home under the labs and in the Studio's environment menu. *Place in Studio* puts it
in the scene, *.glb* exports it, and its code (*Copy code*) is the whole of it: load one to have that building again.
*Series* chooses whose buildings they are, and the settings of each series are kept:

- **Town and city** (`buildgen.js`, codes that begin `b1-`): terraces, tenements, blocks and towers.
- **Rural** (4.14; `ruralgen.js` settles the settings, `ruralkit.js` builds and draws them; codes that begin `r1-`):

| Kind | Types |
| --- | --- |
| Thatch and earth | Thatched cottage, Cob cottage, Croft under roped thatch, Turf house, Round house |
| Timber frame | Tudor farmhouse, Tudor hall house |
| Stone | Fieldstone farmhouse, Stone longhouse, Stone barn |
| Timber | Thatched timber barn, Log cabin |
| Sticks and poles | Stick hut, Pole hut |
| Beach | Beach huts, Stilted beach hut, Palm shelter, Fishing shack |

A type is only a starting point: walls, roof, covering, chimney, front, windows and colours can be mixed, and a setting that does
nothing for the building in hand is dimmed. A building in a saved scene keeps its own code. Generated islands build their villages, farms
and beach huts from this series, and cities their farms (4.15; `STYLES` in `ruralgen.js`; [Island](island.md)). To add a type, give `TYPES` in
`ruralgen.js` a row; a new wall or covering also needs its piece in `ruralkit.js` (the shape) and its look in that file's GLSL.

## Vegetation (Vegetation tab and Plant Studio)

**One generator draws every tree and fern** in the explorer — the forest, plant communities, plants you add, and the Plant
Studio: the procedural vegetation engine in `veg/` (documented in [`veg/README.md`](../../veg/README.md)). Trees are grown as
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
- *Add to terrain* (the studio folds to its title bar while you click the terrain), *Export .glb* (binary glTF in metres, Y up,
  origin at the base, the foliage texture embedded with the season's colour, species and parameters in the metadata),
  *Preset JSON* and *Load JSON*.

**Editing** (*Edit plants*): select a community plant or one you added by clicking it; change its height or orientation,
move it, give it a new seed, duplicate or delete it; export it, or every plant within 15 m, as a `.glb`. Edits are stored
as parameters (never geometry) for that terrain, in this browser.

**Rendering and performance**: detail quality, community view distance, full-detail distance, maximum community plants,
wind (all sources), and *Show level of detail*. Placement is deterministic (every plant comes from a global lattice cell) and
streamed in 32 m chunks; each species is a few shared, instanced prototypes generated off the main thread.
