# The environments: Home, Studio, Island, Planet and the labs

Part of the OZONE Landscape guide ([all documents](../../README.md#documents)).
## OZONE Landscape: three environments and a shelf of resources

OZONE Landscape is one application with three purpose-built environments over a common engine. **Studio is where
landscapes are authored. Island is where regional landscapes are explored. Planet is where entire worlds are discovered.
The Asset Library is where reusable resources are managed. Labs are where those resources are created and refined.**
`docs/history/ARCHITECTURE-1.79.md` holds the audit this arrangement came from, the capability comparison of the three renderers, what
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
`docs/history/ARCHITECTURE-1.79.md`.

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
