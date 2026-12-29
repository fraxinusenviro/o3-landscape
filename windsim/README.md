# OZONE Wind Farm Simulator (`windsim/`)

A technical tool beside the landscape engine, kept out of it as the games are: a page of its own that loads the parts of
the engine it uses and none of the editor. It takes a site and a capacity and produces a wind farm: where the machines
stand, the roads and crane pads that reach them, and what the neighbours hear and see.

Open `windsim/` (or **Wind Farm Simulator** on Home's shelf). Press **Design the wind farm**.

```
windsim/
  index.html    the page, written by hand: the engine scripts it needs, then its own
  site.js       WindSite    the ground: a generated site or real elevations, the canopy, constraint layers, rasters, distances
  wind.js       WindModel   the wind rose, terrain speed-up, generic machines, Jensen wakes, annual energy, turbulence
  layout.js     WindLayout  buildable land, the avoidance score, the optimiser, the audit of a layout moved by hand
  civil.js      WindCivil   transport criteria, crane pads, least-cost road network, alignment, grade line, daylight lines,
                            cross-sections, elevations set by hand, quantities
  impact.js     WindImpact  ISO 9613-2 noise, zone of visibility, worst-case shadow flicker
  viewpoint.js  WindViewpoint  one person's view: a camera at a place, what of each machine it sees past terrain and forest, the wireline
  gisout.js     WindGIS     the design as GIS layers (GeoJSON, WGS 84, one geometry type to a layer) in a zip, for OZONE GIS;
                            LandXML and DXF on the UTM grid, for road design software and CAD
  drawings.js   WindDrawings  A3 sheets as SVG: general arrangement, plan view series, plan and profile, quantities, viewpoint figures
  view.js       WindView    the WebGL2 view: ground, draped plan, the engine's turbine, forest, roads, cut and fill
  windsim.js                the steps, the maps, the tables, the files
  windsim.css
test/windsim.test.js        one known answer for each model, then the whole workflow on a generated site
```

The model files (all but `view.js` and `windsim.js`) are pure (no DOM) and run in Node. From the engine it uses `terraingen.js` and `erosion.js` (the
Terrain Lab's ground, whose drainage gives the site its streams), `lidarsources.js` (every national elevation source
OZONE reads) and NRCan's HRDEM, `geodata.js` (GeoJSON, KML, GPX), `structures.js` and
`structures/wind_turbine_lod1.glb` (the turbine, scaled to the chosen machine).

## What it does

| Step | What happens | Method |
|---|---|---|
| 1 Site | A generated ridge, upland or rolling site 4–16 km across with forest, streams, wetlands, a habitat patch, dwellings and a public road; or real elevations for a latitude and longitude, with the canopy as surface model less terrain model | `terraingen.js`; `lidarsources.js` + HRDEM |
| 2 Wind | A 12-sector rose with Weibull distributions from prevailing direction, mean speed, shape and spread; per-sector speed-up from the terrain | exposure index tuned to the order of linear theory (about 2 H/L over a ridge) |
| 3 Machine | Five generic machines, 3.4 to 7 MW; the number needed for the capacity | power and thrust curves from rating and rotor |
| 4 Constraints | Layers, hard (kept clear by a buffer) or soft (avoided at a cost), imported from GeoJSON, KML, GPX or a zipped shapefile | exact distance transform |
| 5 Layout | Machines placed for net energy, clear of constraints, an ellipse of spacing along and across the prevailing wind, within the noise limit at dwellings | greedy start, then hill-climbing on net energy less the avoidance penalty; N.O. Jensen (PARK) wakes |
| 6 Roads and pads | A level hardstand beside each tower, a yard at the entrance, a road network joining them; grade lines; cut, fill, aggregate, clearing, crossings; every criterion not met, listed | least-cost routing, arcs at the minimum radius, relaxation to grade, crest and sag limits, average end areas |
| 6 by hand | The finished elevation of any pad typed in; control points on any road's grade line (dragged on the profile, typed, or a whole length held between two stations at two elevations). The works are graded again on the same alignment at once, and every road that joins a changed one follows it. A held point is rounded over or under within the crest and sag radii. The profile zooms to 400 m round a station for fine work; under it, the road's mass haul (cut less fill from its start, by average end areas). Daylight lines (top of cut, toe of fill) on the plan and in the 3D view; a cross-section at any station | `Civil.regrade`; side slopes marched out to the ground from the shoulder (fill) or the back of the ditch (cut) |
| 7 Neighbours | Sound level map and levels at dwellings; turbines visible from everywhere; hours of shadow flicker | ISO 9613-2 broadband with ground effect and terrain screening; line of sight over terrain and canopy with curvature; astronomical worst case |
| 8 Viewpoints | A viewer at a place (clicked, or a dwelling), with an eye height, a bearing, a pitch, a lens and a frame shape. For each machine: whether hub and tip are seen, the share of the tower and of the rotor in view, what hides the rest (terrain or forest), where it falls in the frame and how tall it stands. A wireline, and the 3D view looked through the same camera, with the forest as a solid canopy | rectilinear pinhole camera; sight lines over the ground and the canopy height model with the Earth's curvature and refraction (k = 0.13); the viewer stands in a clearing whose width is an input |

Machines can be moved, added and removed by hand, dwellings added and the entrance moved; the layout is measured again at
once and the roads and assessment marked out of date. The project saves to a `.o3wind` file (with the elevations set by
hand and the viewpoints); the design exports as GeoJSON (turbines, roads with design elevations, pads, dwellings), the
turbines as CSV, each road profile as CSV, and a report prints to PDF.

**Drawings** (Project menu, or the links under the Civil and Views tabs) open as a document of A3 landscape sheets, each
an SVG drawn in millimetres at a stated scale with a title block, north arrow and scale bar; print it to PDF:

| Sheets | What is on them |
|---|---|
| G-01 | General arrangement: the whole site, with the key to the plan sheets |
| C-01 … | Plan view series at 1:2000, 1:2500, 1:5000 or 1:10 000: contours, roads with stations, daylight lines, pads with finished elevations, crossings, constraints, match lines to the neighbouring sheets |
| PP-R1-01 … | Plan and profile for each road, up to 700 m a sheet: the plan turned to run along the sheet, above the profile (ground, finished grade, held points, junctions, crossings) and a band of station, ground, grade, cut or fill, gradient and daylight widths every 50 m |
| Q-01 | Quantities by road and by pad, and the criteria |
| V-01 … | A figure for each viewpoint: the rendering, the wireline under it at the same scale, the camera, and the table of what is seen |

**For OZONE GIS** (Project → Export for OZONE GIS): a zip of GeoJSON layers in WGS 84 longitude and latitude, each of one
geometry type (point, line or polygon, never multi-part) with flat columns, which is what an OZONE GIS layer takes, and a
`manifest.json` naming each layer, its geometry and its columns. Turbines, rotor sweeps, foundations, road centrelines
(with grade elevations), road surfaces, stations every 50 m, limits of earthworks, daylight lines, crane pads,
crossings, collector cable, grade control points, design issues, dwellings, the entrance, noise contours, visibility
zones, viewpoints, view cones, sight lines, the site boundary and each constraint layer. The simulator writes the files;
it does not write to an OZONE GIS project itself. A generated site has nominal coordinates, and says so in the manifest.

**For road design software and CAD** (Project menu), in metres on the UTM grid (WGS 84) of the site's zone, each point
taken through its longitude and latitude: **LandXML 1.2** (each road an `Alignment` with a `Profile` holding the
finished grade as PVIs at every station and the ground as a `ProfSurf`; turbines as `CgPoints`; pads, road edges and
daylight lines as `PlanFeatures` with elevations) and **DXF** (R12 ASCII: 3D polylines on layers `WF-ROAD-CL`,
`WF-ROAD-EDGE`, `WF-DAYLIGHT-CUT`, `WF-DAYLIGHT-FILL`, `WF-PAD`, `WF-FOUNDATION`, `WF-CONTOUR`, `WF-CONTOUR-INDEX`,
`WF-STATION`, `WF-TURBINE` and others).

**Photomontage.** A viewpoint can carry a photograph taken from it. The frame takes the photograph's shape; set the
field of view of the lens, then turn and tilt the camera (the arrows under the picture step by a fifth and a tenth of a
degree) until the model's skyline, drawn in yellow, lies on the photograph's. What is seen of each machine is then drawn
on the photograph in position and at size, as solids lit from where the sun stood (read from the photograph's time and
place, or set by hand), paled with distance, and behind whatever stands against the sky in the photograph: the sky is
found by growing down from the top edge through pixels like their neighbours, and what is left hides the machines. That
last is right where machines stand against the sky and wrong where they stand in front of a hillside, so it can be
turned off. The lens, the camera's compass direction, the place and the time are read from the photograph's EXIF where
it has them; many apps strip them when a photograph is sent, and then they are entered by hand. What it is not: the
weather of the day, the blur of turning blades, or shadows cast on the ground. Photographs are kept in the project file,
reduced to 2400 pixels across.

### Transport criteria (defaults; every one is an input)

Running width 5 m with 0.75 m shoulders, widened on curves by the trailer's off-tracking; grade to 10 %, to 14 % only
with a tow vehicle (flagged), never beyond; centreline radius at least 0.85 × the blade length (60 m for a 71 m blade);
crest curves no sharper than a 500 m radius (K 5), sags 300 m (K 3); 55 × 35 m level crane hardstands. These are the
usual run of turbine suppliers' transport and crane specifications laid over low-volume road practice. Published
specifications differ a good deal by machine and by year, so **the supplier's specification for the chosen machine
governs**.

### What it is not

Preliminary design, for comparing layouts and seeing where a site is hard. The wind model is a screening index, not WAsP
or CFD and not measurements; the machines are generic; the civil design sees the site's grid (tens of metres), not the
detail of the ground; noise is broadband and flicker worst case. Nothing here is for financing, permitting or
construction.

## A new project

The card the page opens on (`newProject()` in windsim.js; `?nonew` in the address skips it). The map is Leaflet, loaded
when the card first shows a real place, with NRCan's HRDEM hillshade as a WMS layer. A study area in longitude and
latitude becomes a site by `Site.areaToSite` (the square round its bounds, to the next half kilometre, 2 to 16 km) and
an exclusion layer by `Site.outside` (the square less the outline; roads may pass through it, so the entrance can be on
a public road beyond the area). The outline is kept in the project file. Vertical exaggeration is one matrix on the
camera of view.js, stretched about the level the camera looks at; the ray a click casts goes back through the same
matrix, so picking is unchanged.

## Mapped water and property parcels

For a real site in Nova Scotia the page reads, for the site square: the Hydrographic Network (NSHN) lines and wet
areas, sorted into **watercourses** (single lines; the banks of lakes and two-line rivers are left to their areas),
**wetlands** (swamp, bog, marsh, fen) and **waterbodies** (every other wet area), each a hard constraint with a 30 m
buffer to begin with; the topographic buildings (NSTDB), every one taken as a dwelling because the map does not
classify most of them (switch the layer off, or import the real dwellings, where that is too cautious); the public
roads (NSRN, private ones left out), which give the road setback and the places the site entrance may be (`Civil.entranceFor`:
the point on a public road from which the most turbines can be reached without crossing what roads may not cross,
and of those the nearest to them); and, when asked in step 4, the Property Records Database (NSPRD) parcels. The Land tab then lists
the parcels under the works: a parcel counts if it holds a turbine's base or any of the circle of its blade tips, a
pad, or a road centreline or the edge of its earthworks. The parcel fabric is an index to the registry, not a survey:
a boundary can be metres out, so a machine near one needs the surveyed line. Other provinces: import the layers.

## The brief, as specification

The request this was built from, restated so that it can be handed on, checked against and extended.

> **Build the OZONE Wind Farm Simulator**, a preliminary wind farm design tool at `windsim/`, as a sub-project beside
> the landscape engine (as `games/` is): its own page, loading only the engine modules it needs, with its models as
> pure, tested modules.
>
> **Input.** A site (generated terrain now; real LiDAR elevations from the sources OZONE already reads as the design
> baseline), a nominal capacity in MW, a turbine model, a wind climate (prevailing direction, mean speed, distribution),
> and environmental and land constraints imported as GIS layers.
>
> **Do, in order, each step re-runnable after a change:**
> 1. **Resource.** Estimate the wind across the site from the climate and the terrain.
> 2. **Constraints.** Hard constraints exclude land by a buffer; soft ones are avoided at a cost. Dwellings carry a
>    setback; the site boundary a blade's length; steep ground is excluded.
> 3. **Layout.** Place the number of machines the capacity needs to maximise net annual energy, wakes included, with
>    spacing in rotor diameters set along and across the prevailing wind, maximising distance from constraints, and
>    within the noise limit at every dwelling. Report gross and net energy, wake loss and capacity factor, per machine.
>    Say plainly when the capacity does not fit.
> 4. **Civil.** From the layout, design crane pads, a yard and an access road network to North American practice for
>    turbine component transport: maximum grade, minimum horizontal radius for the blade trailer with curve widening,
>    crest and sag vertical curve limits, road width, level hardstands. Route to minimise earthworks and constraint
>    impact. Report lengths, cut and fill, aggregate, clearing, watercourse crossings, and every place a criterion is
>    not met.
> 5. **Regulatory.** Noise (ISO 9613-2) against a limit at dwellings; zone of visibility using terrain and vegetation;
>    shadow flicker.
> 6. **Show it** in 3D on the terrain with forest, turbines to scale turning into the wind, roads with cut and fill, and
>    each analysis as a map; let machines be moved by hand with immediate feedback.
> 7. **Hand on.** Save and reopen a project; export the design as GIS data and a report.
>
> **Standards of work.** State each method and its limits where the result is shown. Every design criterion is an input
> with a defensible default. One known-answer test per model. Follow commercial practice (windPRO, WindFarmer, OpenWind)
> for what a module does and how work passes between modules.

## Phases: against windPRO's modules

| windPRO module | Here now (phase 1) | Next (phase 2) | Later (phase 3) |
|---|---|---|---|
| BASIS (project, maps, WTG catalogue, elevation, roughness) | Site from generated or real elevations; canopy; five generic machines; constraint layers; project file | Manufacturer power, thrust and noise curves from file (`.wtg`, CSV); roughness map from the engine's land cover; UTM and NAD83 CSRS output | The site as a Studio project: the farm on 1 m LiDAR with the engine's full terrain and vegetation rendering |
| METEO, MCP | A rose from four numbers | Measured time series or a tabulated rose (`.tab`), shear and height extrapolation | Long-term correction against reanalysis |
| MODEL (WAsP, CFD) | Terrain-exposure speed-up | Import resource grids (`.wrg`, `.rsf`) from WAsP or a wind atlas | A linearised flow model (BZ or MS3DJH class) of our own |
| PARK | Jensen wakes, 60 directions, 1 m/s bins, air density, per-machine results | Wake decay by turbulence; Bastankhah Gaussian and TurbOPark; curtailment and sector management | Time-stepped energy; blockage |
| LOSS & UNCERTAINTY | One figure for other losses | Itemised losses; P50, P75, P90 | |
| OPTIMIZE | Net energy less an avoidance penalty; spacing, constraints and noise as limits | Road and cable cost in the objective (levelised cost of energy); several machine types and hub heights; noise-optimised operating modes | Multi-objective fronts; load constraints |
| SITE COMPLIANCE, LOAD RESPONSE | Effective turbulence (Frandsen) flagged against class A | Extreme wind, shear, inflow angle from the terrain; IEC 61400-1 class check | |
| DECIBEL | ISO 9613-2 broadband, ground effect, screening, receptors | Octave bands, wind-speed-dependent sound power, ambient and cumulative noise, provincial presets (Ontario, Alberta Rule 012, Nova Scotia by-laws) | Nord2000 |
| SHADOW | Worst case at dwellings | Real case from sunshine and wind statistics; flicker map; shutdown calendar | |
| ZVI, PHOTOMONTAGE, ANIMATION | Zone of visibility over terrain and canopy; a 3D view; viewpoints with a true-perspective wireline and rendering, per-machine visibility past terrain and forest, and the arc of horizon occupied; lit machines set in a photograph matched by its skyline, behind what stands in it, with the camera read from its EXIF | Rendered machines (the engine's model, motion blur, the day's haze sampled from the photograph); aviation lighting at night; vegetation from a LiDAR surface model, tree by tree | Photomontage on a camera-matched photograph; rendered in the Studio |
| eGRID | Cable trench length beside the roads | Collector layout as a tree, cable sizing, losses; substation siting | Load flow |
| (not in windPRO) Civil | Pads, road network, grade lines, quantities, criteria checks; finished elevations by hand; daylight lines; cross-sections; mass haul of each road; plan, and plan and profile, drawings; GIS layers; LandXML and DXF | Swept-path envelopes at curves and junctions; culvert sizing from the catchment; intersection flares; mass haul carried between roads and pads; hand-editing the horizontal alignment | Hand a road to the Studio's road design (`road.js`) on LiDAR for sections and volumes at 1 m; a surface (TIN) of the finished works in LandXML |
| Environmental data | Imported layers; generated ones on generated sites | The engine's own catalogue (`gis.js`: forest inventory, wetlands, watercourses, roads, buildings) fetched for a real site; OpenStreetMap dwellings and roads | Bird and bat risk surfaces; setbacks by jurisdiction |

**How work passes between steps.** Each step owns one output and reads only those before it: site → resource →
buildable land → layout → civil → assessment. A change upstream marks what follows as out of date rather than leaving
old numbers on the screen, and nothing downstream runs until asked. The `.o3wind` project is the hand-off between
sessions; the GIS layers are the hand-off to OZONE GIS, the single GeoJSON file to the Studio, the drawings to people.

## Adding to it

A model change goes in its pure module with a known-answer test in `test/windsim.test.js` (`node --test
test/windsim.test.js`). A script the page comes to need is added to `windsim/index.html` **and** to `ASSETS` in `sw.js`
(the test checks both). The page shows `version.js`'s version; there is no separate one.
