# Watercourse Studio — review, architecture and plan

This note covers four things. First, a critical review of the Watercourse Studio brief against what this engine is and
holds. Second, the architecture it was built on. Third, what Phase 1 delivers, and how it was tested. Fourth, the plan for
the later phases. The user guide is in the README (*Watercourse Studio*).

## 1. Review of the existing application

| Asked to inspect | What exists | Decision |
|---|---|---|
| Terrain mesh and elevation data | One square at a time. A regular grid (`S.surf`), drawn at its delivered resolution (1 m for HRDEM); hydrology on a ~2 m analysis grid with a halo. | Reuse. A watercourse is evaluated on the surface grid, like every Earthworks operation. |
| HRDEM and other LiDAR sources | WCS/STAC loader (DTM with halo, DSM), GeoTIFF/ASCII import, the synthetic demo terrain. | Reuse as is. |
| CRS and transformations | A local plane in metres about the square's centre (x east, z south); a simple local projection to WGS 84; UTM in `gis.js`. No registered CRS for the design itself. | Reuse. Exports say plainly which coordinates they are in. A registered CRS for the design is a later step. |
| Terrain sculpting | **Earthworks** (`sculpt.js` + `earthworks.js`): source / design / conditioned surfaces kept apart; a replayable operation list; preview → apply; undo/redo; history; persistence per terrain; operation-log export and replay; prism volumes; tie-in slopes that must daylight; validation that says what it could not do; the drainage comparison. There is also a visual-only free brush. | **The foundation.** A watercourse is one more operation type, registered with the engine, so it gets all of this without a second terrain engine. |
| Watercourse and water rendering | `channel.js`: mapped, modelled and demo channels carved for display, with bed and bank materials, morphology by slope, undercuts, depth-toned water, stones, wood, riparian zones read by the vegetation. `water.js`: standing water. | Reuse. Designed reaches go in as prebuilt stations carrying their own section and water surface. Sketches go in as lines with their own width, depth, meander and character. |
| Vegetation and asset placement | Procedural forest and ground vegetation that read `channel.js` riparian zones; rocks, wood and root wads instanced from the channel network. | Reuse through the channel network. A designed or sketched reach gets bankside planting and stones automatically. |
| Tiles and LOD | None: one square. | Not applicable. "Disconnected at tile boundaries" cannot arise. An edit cannot extend past the square, and the engine says so. |
| Hydrology and drainage | `hydrology.js` (breach → Priority-Flood → D8, channels, WEI); the Earthworks drainage comparison (source vs design, breach / fill / preserve conditioning, depressions, catchments, local preview). | Reuse. A watercourse is a terrain-affecting operation, so the drainage is re-routed on Apply like any other. |
| Undo / persistence / scenarios | Earthworks undo/redo (80 steps), per-terrain localStorage, operation log. No scenario manager. | Reuse. Scenarios (alternative operation lists) are Phase 5. |
| OZONE core cut/fill engine (GPS2026felt) | Not reachable from this repository. `sculpt.js` already restates `lib/cutFillEngine.ts` (footprint to target, H:V tie-in to daylight, balanced elevation). | Reuse the restatement. Abstracting a package shared with GPS2026felt is a cross-repository task, noted below. |
| Docked panels, ribbon, contents | `studio.js` ribbon tabs and docks; Earthworks' own panel. | A **Watercourse** ribbon tab. The inspector and the profile dock are panels over the viewport, sized like Earthworks' (sheets on a narrow screen). |

## 2. Critical review of the brief

The brief is broad and mostly sound. These are the places where following it literally would lower the rigour that
Earthworks already has, or would promise more than the data and arithmetic support.

1. **A brush engine is the wrong primitive for an analytical channel.** Additive brush dabs do not converge and are hard
   to replay or audit. The brief itself asks that "replace" converge. Here the channel is **parametric with replace
   semantics**: inside bankfull the surface is set to the section, and above bankfull it only cuts. Evaluating the design
   on its own result changes nothing (a test proves it). Morphology is placed as units on station ranges, not as dabs.
   A brush still exists — Earthworks' brush and the visual-only free brush — but brush-driven channel editing with
   channel-relative masks belongs to a later phase, and it should record dabs as Earthworks does.
2. **The brief over-determines the cross-section.** It lists bankfull width, bed width, bankfull depth, thalweg depth and
   two bank angles all at once. They are not independent. The primary set here is **bankfull width, bankfull depth
   (thalweg to bankfull) and a bank slope each side**. Bed width is derived, and an impossible combination is refused
   with a reason.
3. **"Hydraulic radius, shear, Froude" need a discharge that nothing here estimates.** Level 2 therefore takes flows as
   **fractions of the computed bankfull capacity** (low 10 %, normal 30 %, bankfull, high 2×) or a discharge the user
   gives. It never presents them as a hydrologic estimate. Normal depth is by Manning on the section the design actually
   leaves. Pools are held level behind the next downstream control: a flat-pool approximation, stated as such. There is
   no standard-step backwater, so "Level 2 backwater when boundary conditions support it" is deferred, not faked.
4. **Grid resolution limits what is real.** On a 1 m grid a 0.5 m low-flow channel cannot be held, so the engine says
   so. The same is true of a ditch narrower than a cell, and of an undercut, which a 2.5D surface cannot hold at all.
   Undercuts stay where they already are: the visual channel meshes, never the analytical surface.
5. **Morphology presets are not standards.** Generated sequences and presets are labelled as starting points.
   Gradient–morphology and riffle-spacing checks are **advisory** ("often reported", "a guide, not a rule") and are kept
   apart from **geometry** errors. A deliberate exception (a wetland channel, a backwater) is ticked and kept, marked
   accepted, not hidden.
6. **Substrate composition and its rendering are different things.** Mixtures are compositional and normalised to
   100 %. D16/D50/D84 are derived from the class shares, labelled *derived, not measured*. The number of stones drawn is
   a rendering choice and is said to be one.
7. **Pools are depressions.** The drainage conditioning would fill or breach them. The engine tells intended
   depressions (pools and step pools, reported as residual pools) from unintended ones (reported). Making the
   drainage comparison exempt designed pools from breaching is Phase 4 work.
8. **WebGPU and GPU terrain modification do not fit this engine.** It is a no-build WebGL2 site. The pure engine
   (`watercourse.js`, like `sculpt.js`) can move to a Web Worker unchanged; it was not needed. Measured on the demo
   terrain, a 109 m reach evaluates, with hydraulics and checks, in about 60 ms.
9. **Several requested items need data this app does not hold.** Soil moisture, flooding regime, existing vegetation as
   a mask, and ecological community presets "typical of Atlantic Canada" are examples. They are Phase 3. The vegetation
   already responds to the riparian zones of designed and sketched reaches.
10. **A purely visual mode was asked for.** It must stay clearly separate from the analytical one, or rendered water
   will be mistaken for analysis. **Sketch** mode is explicitly visual only: it is not volumed and not routed, and every
   panel says so.

## 3. Architecture

```
sculpt.js        HRDEMSculpt — operations, tie-in, volumes, replay; + register(type, def) for operations defined elsewhere
watercourse.js   HRDEMWatercourse — the watercourse operation (pure, node-tested); registers 'watercourse' with sculpt
channel.js       HRDEMChannel — + prebuilt (designed) reaches with their own sections and water; + sketch-line overrides
earthworks.js    + the 'watercourse' tool and a small API for the studio (editOp, select, beginLine, persist, events)
watercourse-studio.js   the inspector, the profile dock, painting in 3D and on the plan, sketch mode, exports
studio.js        + the Watercourse ribbon tab
app.js           buildChannels: designed and sketched reaches added; mapped/modelled lines along them left out
```

**Data model.** One Earthworks operation per reach:
`{ type: 'watercourse', pts: [[x, z], …] (upstream → downstream), params }`. `params` holds:

- the section (`template`, `bankfullWidth`, `bankfullDepth`, `leftHV`, `rightHV`, `asym`, `bedCurve`, `lowFlowWidth`,
  `lowFlowDepth`, `benchWidth`, `benchHeight`, `custom` control points) and `sections`, stops `{ s, …overrides }`
  between which every number is interpolated;
- the profile: `profile` (`depth` · `grade` · `controls` · `existing`), `gradePct`, `zStart`, `controls [{ s, z }]`,
  `fall`, `minGradePct`, `maxGradePct`;
- the tie-in: `tie`, `tieHV`, `tieLimit`, `blend`;
- the morphology: `units [{ id, type, s0, s1, …parameters, mix? }]`;
- the substrate: `bedMix`, `bankMix`, `substrate [{ id, s0, s1, zone, mix }]`;
- the hydraulics: `scenario`, `Q`, `n`, `nMode`;
- QA and identity: `accept` (the codes of deliberate exceptions), `id`, `name`, `L0` (the length the stations refer to).

Positions are **channel-relative**. Station *s* is metres from the upstream end; offset *o* is positive toward the left
bank looking downstream. When an edit changes a centreline's length, units, stops, control points and patches stretch
with it.

**Evaluation pipeline** (`evaluate`): stations every ~0.5 m (tangent, left normal, curvature) → section parameters
interpolated → ground on the centreline and at the bank tops (read just outside the channel, so a re-evaluation
converges) → base profile → units (thalweg, width, curvature and thalweg offset) → per-cell section, through a bucketed
segment index (channel zone set exactly; benches and tie cut only; a smooth-min blend at daylight) → `grow` until the
tie-in daylights or reaches its limit → volumes by zone and by unit → sampled cross-sections of the result → Level 2
hydraulics → checks. The full result is cached per operation (a WeakMap).

**Dependencies.**

| Change | Recomputed | Not recomputed |
|---|---|---|
| Centreline, section, profile, units, tie-in, accepted exceptions | the terrain (an Earthworks preview); on Apply, the drainage and the vegetation | — |
| Discharge, scenario, n, roughness mode, substrate | the hydraulics on the cached evaluation, and the water and materials as drawn | terrain, volumes, drainage |
| Sketches | the channel rendering and the vegetation | terrain analysis, volumes, drainage |
| Vegetation, view | — | everything above |

## 4. What Phase 1 delivers (with parts of Phase 2)

The acceptance criteria, and where each is met:

1. **Load a LiDAR landscape.** The existing loader. HRDEM, imports and the demo all work.
2. **Paint a watercourse.** *Paint* (drag in 3D or on the plan), *Points*, *Import line* (GeoJSON) and *Existing…*
   (take up a mapped or modelled watercourse, keeping its bed) all create one. The line is smoothed, thinned and turned
   to run downstream.
3. **Variable width, depth, slope and banks.** Templates; bankfull width and depth; left and right bank slopes; thalweg
   offset; bed curvature; a low-flow channel; benches; section stops along the reach; profile modes; minimum and
   maximum grade.
4. **See the excavation at once.** The Earthworks preview: cut/fill colouring, volumes, the local drainage preview, and
   the channel drawn with its water.
5. **Edit the profile and the sections.** The dock's longitudinal profile, with source, existing, bank tops, base,
   thalweg, bankfull and water lines, unit bands and cut/fill. Control points can be dragged, added (double-click) and
   removed (right-click). The dock also offers fit to terrain, set grade, smooth and anchor inverts, plus a cross-section
   at any station, synchronised with the 3D and plan markers.
6. **Pool or riffle.** Pick a unit and click the channel, or add one at the station; each is edited, removed and volumed
   on its own. A pool–riffle, step–pool, plane-bed or glide–pool sequence can be generated from a seed.
7. **Gravel/cobble substrate.** Bed and bank mixtures, per-unit mixtures and patches, normalised, with derived
   D16/D50/D84 and Strickler grain roughness. The bed colours and stones follow the mixture.
8. **Water surface.** From the Level 2 hydraulics: depth-toned, with flow and foam by unit, inside wetted edges taken
   from the actual section.
9. **Cut/fill.** Prism volumes, by zone (channel, benches, banks) and by unit, as well as Earthworks' totals, layers and
   lifts.
10. **Undo and restore.** Earthworks' Undo/Redo; *Reset to source* restores the original terrain exactly (tested:
    maximum difference 0).
11. **Save and reload.** Kept per terrain in the browser, in the Earthworks operation log, and in a watercourse design
    file (designs and sketches) that can be opened again.

The **sketch mode** is visual-only rapid prototyping: paint, then width, depth, meander, water level, bed material and
character. Undo and redo are separate from Earthworks. Sketches are kept per terrain, can be promoted to a design, and
are never volumed or routed.

**Exports.** GeoJSON (centreline with its design attributes, bankfull and wetted extents, unit polygons), profile CSV,
cross-sections every 10 m (CSV), substrate and units (CSV), and the design file (JSON). Earthworks adds the design
surface and the cut/fill depth as ESRI ASCII grids.

**Tests.** `node --test test/*.test.js` runs 38 tests, 18 of them for the watercourse engine. They cover section
geometry against hand-worked values, replace convergence, profile modes, pools, riffles and steps, intended and
unintended adverse gradients, accepted exceptions, substrate normalisation and D50, Manning's normal depth against the
closed form, flow scenarios, pool levels behind a crest, volumes that add up, validation, the blocked-outlet check,
replay determinism, the renderer bridge and deterministic generation. The browser was exercised on the demo terrain in
headless Chromium: paint, preview, apply, add units, apply, substrate, profile drag, sketch, reload, reset and undo.

## 5. Plan for the later phases

- **Phase 2 — morphology and substrate.** Depositional features (point, lateral and mid-channel bars, shoals,
  sediment wedges) as units with a lateral extent. Secondary channels and backwaters as linked reaches with a junction.
  A channel-relative brush (bed, wetted, bankfull, bank-only masks) recording its dabs as operations. Instanced
  cobbles and boulders placed from the mixture's size distribution rather than the visual grain index.
- **Phase 3 — habitat and riparian.** Wood, root wads and boulder clusters as placed objects in channel coordinates,
  each marked decorative or hydraulically active. Overhead, submerged and combined cover, computed on a raster so
  overlaps are counted once. Ecological planting presets for Atlantic Canadian riparian communities, through `veg/`
  communities and the riparian zones. Bank treatments (riprap, bioengineering) as bank-zone materials.
- **Phase 4 — hydrology and hydraulics.** A standard-step backwater solution through the station sections, with
  boundary conditions (normal depth, a known stage, critical depth at a drop) and a divided-channel method for
  overbank flow. Designed pools exempted from breaching in the drainage conditioning. Inundation extents by scenario.
  A Web Worker for evaluation.
- **Phase 5 — advanced design.** An interface to a 1D/2D solver (HEC-RAS geometry export, or a shallow-water engine)
  fed the stations, sections and roughness. Scenarios as alternative operation lists, compared. Floodplain
  connectivity metrics. GeoPackage and GeoTIFF writers. A shared cut/fill package with GPS2026felt.

**Known limits now.** One square; no junctions (reaches overlap where they cross); Manning on a single n per section;
the flat-pool approximation; the visual channel meshes can show undercut banks the analytical surface does not hold;
designed pools appear as depressions in the drainage comparison.
