# Studio: the design studios

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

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
row). Take up a tool, then draw: click corners or points on the terrain in 3D or on the plan view (the panel's map button opens
it), or drag a freehand outline or line on the plan; double-click, Enter or the first corner finishes a shape. The operation is
then **previewed** in both views — affected area, deepest cut and fill, cut, fill and net volume, and everything it could not do
as asked — and follows the settings as you change them and the corners as you drag them on the plan. **Apply** commits it;
**Cancel** drops it. Ctrl+Z / Ctrl+Y undo and redo a commit; **History** lists the operations (select, edit, delete; *Reset to
source* removes them all and can itself be undone). Editing or deleting an operation replays the ones after it.

**Tools**

| Tool | What it does | Settings |
|---|---|---|
| Brush | Raise · lower · smooth · flatten, dragged in either view. One stroke is one operation. | diameter, depth per pass, strength, edge falloff, smoothing, target elevation |
| Grade | An area to an elevation, or by an offset from the terrain | cut and fill / cut only / fill only, tie-in slope, tie-in limit |
| Slope | An area to a plane along a grade line (two points, or the outline's first edge) | a slope and direction, or start and end elevations; tie-in |
| Platform | A level or cross-falling pad | elevation (or *Balance cut and fill*), crossfall and bearing, separate cut and fill slopes |
| Channel | A channel or trench along a centreline | trapezoid · V · parabolic · rectangular; bed width at start and end; depth, a constant grade, or between two elevations; continuous fall; left and right bank slopes |
| Berm | A berm or ridge along a centreline | crest height or elevation, crest width, left and right slopes, tapered · rounded · blunt ends |
| Pond | A basin that is real terrain | floor and overflow elevations, inside slopes, a rim embankment with freeboard and an outer slope, a spillway (placed, or at the lowest ground) |
| Breakline | A line the surface is held to | divide · crest (only raise), drain (only lowers), channel edge · road edge · generic; follow the terrain or run between two elevations; blend width; protected from smoothing |
| Smooth | Smooth an area · **blend** it (interpolated from its edges and any protected breakline inside it) · restore the source | radius, strength, feather |
| Section | A line across the terrain: source and design, with cut, fill and the display layers | — |
| Catchment | A point: what drains to it on the source and on the design | — |
| Select | A committed feature, in either view | edit, go to, delete |

Side slopes are **horizontal : vertical** (2 = 2 m across per 1 m up). Left and right of a channel or berm are as you look from
the start of the line to its end. A line feature shows its profile and a cross-section at any station.

**Nothing is clipped quietly.** A result says, in plain words, where a side slope does not meet existing grade inside the tie-in
limit or the terrain's edge; where a basin's slopes meet above its floor or its terrain stands above its rim; where a channel bed
is at or above the terrain or rises in the direction of flow; where a bed is narrower than a terrain cell; where an edit lies on
NoData that was filled at a level; where it would leave a closed depression that did not exist; where a berm or fill crosses a
drainage path. A self-crossing outline, geometry outside the square and a slope of zero or less are refused.

**Layers.** Cut and fill are coloured on the terrain and the plan (warm cut, cool fill, darker with depth), with a line every
**lift** — a display band thickness you set. **Conceptual material layers** (a name, a thickness, a colour) are counted down
from the finished surface within fill, are drawn in the sections, and get a volume each; fill and cut are also summed by lift
from the existing terrain. These are a way to read the earthwork in slices — **not a geotechnical or construction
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
[`docs/WATERCOURSE-STUDIO.md`](../WATERCOURSE-STUDIO.md).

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

**Replace, not accumulate.** Inside bankfull the terrain is *set* to the section (cut or fill); benches and the banks above
bankfull only cut, back to the terrain at the tie-in slope, inside a limit, with a rounded crease where they meet it.
Applying the same design to its own result changes nothing.

**Hydraulics are Level 2 and indicative.** Normal depth by Manning's equation at each station on the section the
design leaves; the energy slope is the reach-averaged bed slope; pools are held level behind the next control
downstream. Flows are fractions of the computed bankfull capacity (low, normal, bankfull, high) or a discharge you give
— **not a hydrologic estimate**. Velocity, Froude number, shear stress (ρgRS) and a Shields check on the bed's D50 are
given with every assumption listed. There is no step-backwater, structure or unsteady-flow solution: the drawn water is
this estimate, not a simulation.

**Checks** are split into **geometry** (what the surface or the routing cannot do as drawn: a bed rising downstream outside
a pool or step, a blocked outlet, a closed depression outside a pool, banks that do not meet the terrain within the limit,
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
  strip, sidewalk, ditches and side slopes are left out across the side road's mouth, in the terrain and as drawn (each road
  records its carriageway, and a later road keeps everything but its own travelled way off it). Edge lines break at the
  mouth and round the returns; the side road's centre line stops before them.
- **Fitted to the road already in the terrain** (on by default). Most mapped roads are built, and LiDAR shows their prism,
  so the design never exceeds it. Every 10 m along the line the terrain is read across it, ±20 m: the **top** is the flat
  band nearest the line (cross-slope within 8 %, a crown or crossfall rather than the hillside it is cut into), so a road
  across a slope reads as wide as it is; a **ditch** is a low beyond an edge that rises again on its far side (a fill slope
  does not), measured below its lower rim. Medians over the stations, so junctions, bridges, driveways and culverts do not
  decide it. Where the band sits off the mapped line (the NSRN line is not survey-accurate), the centreline is **moved onto
  it** (a running median of the offsets, at most 5 m, and only where they agree). The design is then held within it: travelled
  way and shoulders **no wider than the measured top** (a narrower template is not widened; values rounded down), a ditch only
  where one shows and **no deeper**, side slopes tied off just beyond the ditches, and the grade line on the existing surface
  (follow the terrain, no raise, light smoothing, no maximum grade imposed). Where no prism shows (flat ground, a road at
  grade), the width stands but **no ditch is dug**. The reading is as fine as the surface grid (about 1.4 m on a 1 km
  square) and errs narrow: a top can read up to a cell short at each edge, never wider. Untick it to lay the templates as
  they are.
- **Template.** Surface (gravel, paved, chip seal, earth), surface width, crowned or one-way crossfall, and the **edge**:
  *shoulders* (width and slope, then ditches or slopes) or *curb and gutter* — a gutter pan (0.45 m, falling 8 % to the curb),
  a curb (0.15 m high, its top width set), a **grass strip** (boulevard) and a **sidewalk** (on both sides, either side or
  none), both at a slope toward the road, then side slopes from the back of the walk; a street drains by its gutters, so
  no ditches. Each part is laid exactly, and drawn at its designed height, sharper than the terrain grid. Curb returns at
  junctions are in the template too (radius at the start and at the end). Beyond the shoulder edge, on each side and at each station: in **cut**, a ditch (depth below the shoulder
  edge, foreslope, flat bottom) and a backslope up to the terrain; in **fill**, a fill slope down to the terrain. Which applies
  is read from the terrain just past where a ditch would end, so the same answer comes back when a road is applied again.
  The roadway is set exactly; ditches and cut slopes only cut; fill slopes only fill.
- **Vertical alignment.** Follow the terrain (smoothed, raised, held within a maximum grade), a constant grade, or **PVIs**
  joined by grades with symmetric **parabolic vertical curves** of length K × |A|. In the dock's **Profile**, PVIs are
  dragged, added (double-click) and removed (right-click); grades and each curve's K and length are labelled.
  *Edit as PVIs* turns the present grade line into PVIs.
- **Quantities.** Cut and fill by the prism method, split into the roadway, ditches and cut slopes, and fill slopes; a
  **mass-haul** ordinate every 20 m (dock ▸ Mass haul); surfacing, shoulder and base volumes from the template (width ×
  thickness × length).
- **Checks.** Grade above the maximum set, or above what is often used for the surface; curves tighter than an indicative
  minimum radius for the design speed (R = V²/127(e + f), no superelevation, a simple side-friction value — said so);
  curves tighter than the roadway itself; vertical curves too short for their K; flat ditches; high fills and deep cuts;
  side slopes that do not meet the terrain; closed depressions behind the road. A road crossing a drainage path needs a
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

Water held at a level **the terrain can hold** (`waterbody.js`, `design-studios.js`). Painted water takes the median ground it
covers as its level, so on a slope it can stand above the terrain at its upper edge. A designed waterbody cannot:

- **Spill.** The surface (after any digging) is filled by Priority-Flood over the whole square; the lowest point inside the
  outline fills to its depression's **spill elevation** and no higher. A level asked for above it is held at the spill, and
  the **pour point** where the water would leave is marked on the plan.
- **Shore.** The water is every cell connected to that lowest point that lies below the level: the shoreline is the level's
  contour on the terrain, not the outline drawn. Water reaching beyond the outline is reported with its area.
- **Natural or excavated.** *Fill the hollow as it is* digs nothing. *Excavate a basin* digs inside the outline: a bank from
  the rim (the water level plus a freeboard) down to a **littoral shelf**, the shelf, an inside slope to the floor; outside
  the outline the bank keeps rising at its slope until it meets the terrain, so a basin on a slope has no vertical wall. The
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
  clouds drifting on the wind, whose shadows cross the terrain beneath them); **Overcast** (an unbroken low deck: no sun, flat
  grey light, almost no shadow); **Golden hour** (19:30: low warm sun, glowing horizon, blue shade); **Winter clear** (08:00:
  dry cold air, a deep blue sky, pale low light, the longest view).
- *Weather* — **Storm front** (a dark deck with a layered shelf cloud low on the side the wind comes from, bright sky under
  it, cool dim light, and distant lightning that lights the clouds and, briefly, the terrain); **Fundy fog bank** (sea fog:
  the sun a pale silver disc, the view closed to about 110 m at the default view distance); **Wildfire smoke** (a sepia sky, a small red sun, orange light
  and haze, about a third of the usual view).
- *Twilight and night* — **Blue hour** (the sun 5° down: deep blue overhead, a last warm band in the west, cool shadowless
  light); **Starry night** (stars hashed from the view direction, twinkling, the Milky Way with its dust lane, and the moon
  drawn with its phase; the moon is the key light, so a new moon leaves only the sky's faint light); **Aurora borealis**
  (curtains of green rising to violet in the northern sky, as seen from Atlantic Canada on an active night; they tint the
  terrain); **Noctilucent clouds** (rippled electric-blue ice clouds low on the sun's side, deep in a summer twilight).
- *Imagined* — **Aurora and meteors** (a moonless aurora with a meteor shower streaking through it); **Total eclipse**
  (the moon's black disc in a streaming corona with prominences, stars by day, a sunset glow round the whole horizon and
  twilight light on the terrain); **Twin suns** (another world: a second, orange sun, a ringed gas giant lit by the first and
  a violet sky); **Impressionist** (the sky in brush strokes and soft pastel bands, soft painted light on the land);
  **Synthwave** (a striped neon sun sinking into a magenta haze, a glowing grid laid over the terrain, violet light);
  **Flooded world** (the land under clear sea: the surface overhead with Snell's window, sun shafts, drifting motes,
  teal haze, and caustics rippling over the terrain and the plants).

**Parameters.** Every studio sky has **cloud cover**, **cloud height**, **cloud drift** (m/s) and the **wind direction** it
comes from, **haze density** (0.3 is the classic view distance; it scales *View distance*) and a **haze tint**, and
**exposure** (scales the sky and all the light together). The solar hour moves the sun and moon. Skies that use them add
**stars**, **moon phase** (with *Tonight*, the real phase), **aurora** strength and its low and high colours, **noctilucent**
strength, **meteors** per minute and **lightning** per minute. *Reset* puts the sky's own values and hour back.

**Light on the terrain.** The key light is the sun, or the moon once the sun is down and the moon up, with its colour and a
strength relative to the classic noon light; the sky's light in the shade has its own colour (blue at twilight, grey under
cloud, green under aurora, teal under water). Clouds are one layer of fbm noise at the cloud height, moving with the wind:
the same field is drawn in the sky and cast on the terrain along the sun's direction, so a shadow lies under its cloud.
With **Volume** on (the Atmosphere Studio's header; on by default with a mouse, off on a touch screen) the deck is marched
through from its base to its top as a volume and lit from the sun or moon, so clouds have lit sides, shaded bases and
bright rims; off, it is drawn as three flat sections, which is lighter. The footprint and the shadows are the same either
way.
Haze is brighter toward the sun and along the horizon on the sun's side, in the sky and on the terrain alike, so the two meet
without a seam. Library thumbnails keep a neutral afternoon light whatever the sky.

**Motion.** Drifting clouds and their shadows, moving aurora, twinkling stars, meteors, caustics and lightning run while
**Animate** is on; it starts off when the system asks for reduced motion. Lightning is a few gentle pulses at a time, can
be switched off (*Show lightning flashes*), and is never shown with reduced motion. **Time-lapse** runs the hour on (a day
in a minute) with the clouds racing; moving the hour stops it.

**Kept.** The chosen sky, each sky's changed parameters, the hour and Animate are kept in this browser
(`ozone.atmosphere`). With nothing kept, the sky is Broken cumulus at its own hour (14:00).

**Cost.** The sky is one full-screen pass with a few fbm octaves (five for the clouds, sixteen cheap layers for an aurora),
no ray marching. Cloud shadows add three noise octaves to each lit pixel of the terrain and plants while there are clouds;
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

**On the terrain.** Rock is sunk into the true elevation (never the exaggerated display) and its top can follow the
terrain; talus lies on it. The walker stands on outcrops and cannot step up a cliff; the vehicle drives round rock; new
trees avoid rock when the forest is next grown. Rock casts and takes the sun's shadows and fades into the haze. Up close
it carries the full procedural material — beds, folds, joints, veins, crystals, weathering, lichen and a photographic
rock face — and three levels of detail switch by distance; on a phone, coarser meshes and a shorter distance for the
full material.

**Kept and shared.** An exposure is a recipe and a place, never a mesh: it is kept with the project (or in this browser
per terrain), placed again by its longitude and latitude, and made again from its recipe — the same rock every time.
*Recipes* exports them as GeoJSON (WGS 84) and *Import* reads them back; *Export .glb* writes the selected exposure, or all
shown ones, as a glTF anchored by longitude, latitude and elevation.
