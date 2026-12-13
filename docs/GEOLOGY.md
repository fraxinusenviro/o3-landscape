# Geology: LITHOS in OZONE

How the LITHOS v1.0 procedural geology SDK became OZONE's Geological Studio, what was changed in the engine and why, and
what the integration does and does not do. The user-facing description is the *Geological Studio* section of the README.

## The files

| File | Role |
|---|---|
| `lithos.js` | The engine (UMD: `window.OzoneLithos` / `require('./lithos.js')`). Pure CPU: recipes, the nine lithologies, the thirteen scenarios, mesh generation, LODs, talus, feature planning, GLB encoding. No DOM, no WebGL. |
| `lithos-worker.js` | The worker around it (`generate`, `glb`). Buffers are transferred, never cloned. |
| `geology.js` | The runtime in the scene: the exposure record, persistence, the worker pool, GPU upload, the PBR shader, LOD selection, culling, picking, collision, the tools, undo/redo, plan-view drawing, export. Its pure part (`window.OzoneGeologyModel`) is the exposure model and history. |
| `geology-studio.js`, `geology.css` | The Geological Studio pane, the Geology ribbon tab and the Contents group (prefix `geo-`). |
| `test/lithos.test.js`, `test/geology.test.js` | Unit tests of the engine and the model. |
| `tools/check-geology.js` | A headless Chromium check of the whole thing in the app. |

The standalone `studio.html` of the SDK is **not** shipped: the engine was ported, not embedded. Its GLSL (`fs.glsl`) was
ported onto OZONE's `commonFrag` so the rock is lit, shadowed and hazed as everything else is.

## The record: a recipe and a place, never a mesh

```js
{ id, name, kind: 'point' | 'line' | 'polygon', geometry /* local X/Z metres */, ll /* the same in lon/lat */,
  preset, settings /* overrides on the preset */, heading, anchor: 'world' | 'rock', scale, visible, made, updated }
```

Exposures live on the project record (`record.geology = { v: 1, engine, exposures }`); project.js keeps a field it does
not know, so they travel in the project file. With no project store they are kept per terrain in this browser
(`ozone.geology.<terrain key>`). On open, a georeferenced exposure is re-placed from `ll` (so a square re-centred on
the same ground puts the rock on the same ground) and its meshes are made again. **Generation is deterministic**: the
same recipe on the same terrain gives the same triangles, which `tools/check-geology.js` asserts across a save and load.

Recipes leave as GeoJSON (Geology ▸ Recipes, WGS 84 lon/lat, `properties` = the recipe) and come back with Import.

## Changes to the engine, and why

- **Speed.** The SDK took 1–40 s and 70k–1.1M triangles per preset. The port uses scalar loops, shares vertices
  between face cells and chooses the tessellation per face from its size: 0.03–1.2 s and 15k–300k triangles at LOD0.
- **Determinism across engines.** Value noise from an integer hash instead of `Math.sin` hashing, which differs between
  JavaScript engines in its last bits.
- **One geology frame.** Every mesh vertex carries its position in a GEOLOGY frame (`geo = R(dh)·local + B`) beside
  its position. Beds, folds, the fault, joints and the cover are evaluated in that frame by the mesh generator and by
  the shader, so the bands drawn are the beds the mesh was cut along — and pieces of one feature (a line's segments, a
  polygon's tiles) share one frame, so **the beds run straight across their joints**. With `anchor: 'world'` the frame's
  heading is fixed so that *strike is a compass azimuth* and dip a true dip.
- **Terrain conformance.** Bedrock in the SDK is a rigid body at one origin. `conform` (0–1) shears the top of the rock
  to follow the true ground (`rawHeightAt`, never the exaggerated display height), and the base is sunk to the lowest
  ground under the footprint plus the burial fraction, so no edge floats on a slope.
- **Exact polygons.** A polygon is decomposed into convex pieces (trapezoids, then merged), each generated with its own
  footprint and the faces on interior seams skipped; the shoulder is battered by distance to the true boundary, and every
  vertex is snapped inside the outline. Holes are honoured. Large polygons are tiled (≤ 120 m) sharing one frame.
- **Talus instancing.** Talus is a few prototype blocks plus instances (position, quaternion, scale, prototype; stride
  12 floats), drawn with one instanced call per prototype. GLB export bakes the instances.
- **Levels.** Three per asset; cell size `max(0.15 m, R/70)`, LOD2 3.5× coarser. Selection by the distance to the
  bounding sphere with hysteresis.

## The runtime

- **Workers.** A pool of workers (one on a phone, else `navigator.hardwareConcurrency` − 2, between 1 and 3), one job each, newest-and-selected first. A job
  for an exposure changed since is dropped before it is sent, or its answer ignored. Each job carries a window of the
  terrain grid (true heights) around its piece. Without workers the same code runs on the main thread.
- **Memory.** GPU buffers are made for a level when it is first drawn; past the budget (256 MB desktop, 64 MB phone)
  levels not drawn for a while are given up, and made again by a worker when wanted. The CPU copy of LOD0/LOD1 is
  dropped once uploaded; LOD2's is kept for picking and collision.
- **Phones** (coarse pointer or small screen): lower mesh resolution, a shorter distance for the full material, coarser
  levels.
- **Material.** The LITHOS material per pixel (lithology palette, beds, folds, fault, cover, joints, veins, crystals,
  clasts, vesicles, weathering, oxide, lichen, striations), a triplanar photographic rock face (`textures/ground_rockface.jpg`)
  blended by *Image material blend*, GGX highlights by roughness and moisture, OZONE's sun shadows, sky light and haze.
  Beyond *far* metres the baked vertex colours.
- **Picking** casts the view ray against LOD2 in each asset's own space (Möller–Trumbore). **Collision**: rock tops in a
  coarse grid per asset — the walker stands on outcrops and cannot step up a cliff; the vehicle's obstacles include rock
  (`drive.js`); new trees avoid rock when the forest is next grown (`inWater` in `app.js`).
- **Tools** in 3D and on the plan view: Select, Point, Line, Polygon, Move, Rotate. Every change is one undo step
  (Ctrl+Z / Ctrl+Y); Delete removes the selection; arrows / Q / E nudge with Move or Rotate.
- **Export.** Geology ▸ Export .glb: the selected exposure or all shown ones, one node per piece with rock and talus as
  children (vertex colours; the procedural material is the renderer's), positions relative to the first exposure's origin, with `extras.geographicAnchor` (lon, lat, elevation, CRS statement).

## Limits, stated

- Procedural approximations, not surveyed geology.
- Seams between the convex pieces of a polygon are pinned flat for a narrow strip; line segments overlap by 8 %.
- At most 128 exposure pieces per feature (the engine's `MAX_EXPOSURES`).
- Existing trees are not cleared from under new rock until the forest is grown again.
- LITHOS's own scene settings (sun, exposure, its demo ground) are not used: OZONE's sun, camera and terrain stand in.
