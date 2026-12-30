# Studio: the workspace, projects and views

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).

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
- **PLACE** — click or tap the terrain to place the chosen model.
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
  telemetry. The docks take their room beside it, so the canvas is exactly the terrain you see and a click lands where it looks.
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
  dither so the terrain, stems and stand structure read through the crowns, and every plant drawn in its species' colour, with a
  legend counting the plants of each species and a slider for how much foliage is kept; **Stands** — the forest inventory draped
  on the terrain: forest stands in their leading species' x-ray colour, other land by class, stand boundaries darker, mapped
  wetland tinted (it reads the inventory for the square first if needed); **Relief** — bare earth.
- **Tools** — one click tool at a time: **Identify** (I) — click the terrain to read latitude/longitude, UTM, elevation, canopy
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
leaves the ordinary view: the applied design stays in the terrain and a waterbody's water stays at its level, without the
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
| Vegetation | **Canopy plan** — every tree and shrub as a crown seen from above, sized from its height, coloured by species, the tall over the short, conifers with their leader · **Rendered view** — the 3D scene drawn straight down by the renderer itself (every plant at its finest model, buildings, and the terrain unless *ground* is off, which leaves the plants alone over the layers below); *RENDER* draws it again, and the row says when the vegetation has changed since · **Grass** · **Biomes** (the paint, with an opacity) |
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
layout sheets, and **draped on the terrain in 3D** (labels of point features stand in the scene). Each has a switch,
opacity, colour or colour-by-field, a label field, a drape switch, an order, an attribute table and Zoom to. A click on
the plan view (Pan tool) or with Identify in 3D reads the features there. **Use as** hands a feature to a design tool:
a line as a road, watercourse, channel, berm or breakline; a polygon as a platform, graded area, pond or waterbody.

Limits, stated: a service that does not allow cross-origin reads is refused with the reason (its picture cannot be put
on the terrain). Features are capped per layer and the list says when the cap was reached. Coordinates are WGS 84
longitude/latitude; a shapefile, GeoPackage or DXF is not read here — convert it in OZONE or QGIS first. The drape
shares a texture slot with the Stands view and the paint overlay, which take it while they are on.

### Layout sheets (`sheet.js`, `layout-studio.js`)

Workspace ▸ Layout sheets ▸ New sheet, or ＋ ▸ New layout sheet. A sheet is a page in millimetres (Letter to ARCH D,
A4 to A1) with a Fraxinus title block and **frames** you drag and resize:

| Frame | What it draws |
|---|---|
| Plan | The terrain at a stated scale (1:N): relief or imagery, contours with labels, water, cut and fill, the designs with stations, the data layers, coordinate ticks, north arrow and scale bar. It can follow a line, turned to it. |
| Profile | Existing terrain and design along a line, cut and fill shaded, stations, a data band (station, existing, design, cut/fill), horizontal and vertical scales. |
| Cross-sections | Sections across the line at a chosen spacing, existing against design, with the water level of a designed pond or watercourse where it stands, and a key (existing terrain, design surface, cut, fill, water level). |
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
every section*, the default) or each section as wide as the design changes the terrain at its station, with a margin of
existing terrain beyond each toe (*Width ▸ As wide as the design at each station*; *Widest reach* limits how far a section
may go). A berm across a valley is then drawn wide where it is tall and narrow at the valley sides. All the sections of a
frame still share one scale; each writes how far it reaches left and right of the centreline. `tools/check-berm.js` is the
headless check: it builds a berm across the demonstration terrain's valley and makes its plan-and-profile and
cross-section sheets. `node tools/check-berm.js balanced` borrows the berm's fill from a bench cut into the valley side beside it
at the crest's level, run into the hillside until the design's cut matches its fill, and draws the bench in the same sheets.

**Profile** (＋ ▸ Profile and sections) is the same profile and sections full pane for the line in hand, with *Make a sheet*.

Limits, stated: plan frames and 3D captures are pictures inside the PDF (the 3D capture at screen resolution); the PDF
writer is fetched from a CDN the first time, so the first PDF export needs a connection; sheets are conceptual design
drawings from LiDAR terrain and say so in the title block.
