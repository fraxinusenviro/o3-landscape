# STRATA v4.0 → OZONE Landscape: integration specification

**Status:** experimental; released on `main` in 1.64.0 with every switch off by default; in 1.65.0 the switches became the planet's own settings, set and previewed on the start screen (§12). Phase A (audit and contract), Phase B (environmental attribute provider, diagnostics,
inspector) and the roadmap of Phase B's first report (§11: geology in the incision, groundwater head, lake ledger,
landscape evolution, biomes from geology, the tint in a worker, map export, landed squares, a cross-model check) are
built (developed on `feature/strata-integration`). With every experimental switch off the
planet is drawn, and its rivers worked out, exactly as on `main` (tested).

| | |
|---|---|
| Baseline OZONE revision | `a56d6af` (main, "Globe: AT-ST walker, any figure rides the ATV, rock formations made with the world"), version 1.63.0 |
| STRATA package | `STRATA_v4.0_package.zip`: `strata_v4/engine.js`, `geology.js`, `ozone-adapter.mjs`, `test.cjs`, `test_inset.cjs`, validation JSON, `STRATA_v4.0.html` |
| Authority | OZONE is the host. STRATA is a source of algorithms only; nothing of its HTML or runtime is embedded. |

This document is the authoritative specification for the integration. It records the audit (§1–2), the contract
(§3–5), what was built and measured (§6–8, §11), the limitations (§9) and the roadmap (§10).

---

## 1. Audit: OZONE

OZONE has **two terrain systems** that share almost no code:

### 1.1 The globe (planet scale)

| Module | Role | Notes for the integration |
|---|---|---|
| `planet.js` (UMD, pure) | The planet: `elev(x,y,z,res)` as a function of a unit direction; noise (`makeNoise3`, `fbm3`, `ridged3`); climate; biomes; land cover; edits (paint/sculpt strokes); **hydrology** (priority-flood fill, D8, lakes, streams, valley incision, fans, roads); cube-sphere quadtree tiles (`lodTiles`, `buildTile`); `patch()` to land a square | The single elevation surface and the single drainage network. Elevation is analytic (no stored grid); the hydrology samples it on a cube-sphere grid of N² cells per face (96 ≤ N ≤ 384) and its results modify `elev` (valleys, channels) only as the detail allows. |
| `planetworker.js` | Runs `hydroData()` off the page | Message `{t:'water', p, edits, gen}`; buffers transferred. |
| `planetview.js` | WebGL2 globe renderer, UI, travel modes, forest, stones, formations | Tiles built on the main thread (`makeTile` → `buildTile` → `standTint`); vertex layout `VERT_BYTES` (position+shore, normal+flags, colour+canopy, 8 ground materials, flow, cliff/scree/boulder). |
| `planetgeology.js` | Provinces and rock-formation sites; LITHOS heightfields | **Province chosen by noise LEANED BY THE BIOME** (`LEAN`), exposure frequency BY THE BIOME (`SHOWS`). One rock per province. |
| `lithos.js` / `lithos-worker.js` | LITHOS geological exposures (Geological Studio engine) | Lithology indices 0 granite … 8 schist. |

### 1.2 The local explorer (square scale)

| Module | Role |
|---|---|
| `procworld.js` | A generated square: `height(x,z)`, x east, z south, centred, metres; biomes on a raster; water level |
| `hydrology.js` | Square-grid hydrology: priority-flood + ε, D8, contributing area, channels and Strahler order, slope, cartographic depth to water, HAND, TWI, depression depth, TPI, Wetland Evidence Index |
| `channel.js`, `watercourse.js`, `sculpt.js` | Channels carved into a copy of the surface; the watercourse design engine; earthworks |
| `terrainlod.js` | Chunked LOD over one vertex grid |
| `geology.js`, `geology-studio.js` | LITHOS exposures as project records in the explorer |
| `project.js`, `projectstore.js` | Project records; unknown fields are kept (so new fields are compatible) |

### 1.3 Deficiencies found (relevant to STRATA)

1. **Geology follows the biome** on the globe (`LEAN`, `SHOWS`): rock is a consequence of vegetation. Lava biome ⇒
   volcanic province, badlands ⇒ red beds. Causally backwards.
2. **One rock per province**, no strata, no structure: a cliff of a "basin" is sandstone at every height.
3. **No erodibility**: the hydrology's valley incision (`D = f(A^0.4, S)`) is lithology-blind.
4. **D8 only**: hillslope accumulation is single-direction; dispersive flow on planar slopes is lost.
5. **No subsurface or regolith state** of any kind; no soil, wetland or water-table attribute on the globe (the local
   explorer has DTW, HAND, TWI and a WEI on its square grid, but nothing joins the two).
6. Hydrology arrays useful to other systems (drained area, drainage level) were computed and discarded.

## 2. Audit: STRATA v4.0

| Part | What it does | Assessment |
|---|---|---|
| `geology.js` `field(seed, style)` | 2D structural lithology: rotated frame, fbm warp, two step faults, two-term fold, stratigraphic phase `z − fold − fault + 0.12v`, bed sequence by style; joints → fracture; `k = K·(1 + 1.5·fracture)` | **Adopted (adapted):** the structure model, the K table, the fracture-to-K rule. Planar and grid-bound as written. |
| `engine.js` `routing` | Priority-flood from the grid edge, D8 by rank | Same algorithm OZONE already has. Not ported (duplicate). |
| `engine.js` `lakes` | Depression components, acyclic spill graph, storage/overflow ledger | Valuable; OZONE's lakes have no volume ledger. **Roadmap.** |
| `engine.js` `fractional` | D∞ facets, hybrid D8 capture ≥ 0.10 km² | **Adopted:** generalised to irregular cube-sphere fans. |
| `engine.js` glacial/fluvial | Prescribed ice retreat, ice erosion by K, till/gravel/alluvium layers, stream-power proxy, bulk-volume conservative | Landscape evolution; would be a second elevation surface if run as is. **Roadmap**, only as an operator on OZONE's surface. |
| `engine.js` HAND, floodplain, groundwater head (55-iteration relaxation), mineral diffusion, soils 0–6, landforms 0–7 | Wetland and soil proxies | **Adopted (as proxies):** the soil codes and the fen/bog split by base status. Head relaxation not ported (roadmap); HAND taken from OZONE's own network. |
| `inset()` | Registered fine channel terrain with feedback to the parent | Matches OZONE's local explorer conceptually. **Roadmap** (globe → square handoff). |
| `ozone-adapter.mjs` | Bilinear continuous / nearest categorical sampling, mesh | Conventions verified and encoded in `planetenv.js` frames (§5). |

**Deficiencies:** STRATA is a fixed planar raster (default 256×192×25 m) with grid-bound noise, a single frame, an
edge-outlet assumption and no curvature. Its validation is internal consistency (ledgers, controls), not calibration
against real data.

**Reference runs (STRATA's own tests, run on the package as supplied):** `node test.cjs` passed every scenario
(folded, granite, carbonate, carbonate seed 9127, iceStrength 0, d8, granite with a parent grid; ~11 s); the regenerated
`validation.json` is identical to the supplied one (deterministic). D∞ control: fraction 0.57777… against
1 − 19/45 = 0.57778, receivers [+1, +w+1]. `node test_inset.cjs` passed (~2.8 s): 36 links, eroded 5029.2 m³,
deposited 2021.97 m³, exported 3007.26 m³, residual 2.7 × 10⁻¹², feedback residual −1.7 × 10⁻⁶.

## 3. Integration principles (as implemented)

1. **One elevation surface**: `planet.js` `elev`. Nothing here produces another.
2. **One drainage network**: `planet.js` `hydrology`. Hybrid routing is an *option of that network*, not a second one;
   the environment reads its fields, never routes on its own.
3. **No double incision**: STRATA's fluvial and glacial erosion are not applied. OZONE's valley incision remains the
   only incision.
4. **Native ports**, rewritten for the sphere; no STRATA runtime, no HTML.
5. **Deterministic** from the seed, parameters, direction and hydrology fields; **versioned** (`ENV_VERSION`).
6. **Off by default**, and off means identical (tested, §7).
7. **Proxies are named as proxies** everywhere a user sees them.

## 4. The contract: `planetenv.js` (`OzonePlanetEnv`)

`OzonePlanetEnv.of(world, OzonePlanet)` → `world.env` (made once per world, re-made when `ENV_VERSION` differs).

| Call | Returns | Cost |
|---|---|---|
| `attributes(d, e, slopeDeg, convex, out?)` | Every attribute at unit direction `d`, given the ground there. No extra elevation sampling. | ~5 µs (Node) |
| `sample(d, {span, res}?)` | Samples the ground itself (9 elevation reads), then `attributes` + dip, dip direction, strike (compass °) | ~30–55 µs |
| `province(d)` | Province key | — |
| `structure(d, h, pk?)` | `{phi, throw, faultNear, fold, tilt, G}` at height `h` | — |
| `rockAt(d, pk, phi)`, `rockAtPoint(P)` | LITHOS lithology index; `rockAtPoint` works **inside** the planet (the strata continue under the ground) | — |
| `dipAt(d, pk?)` | `{dip °, dir, strike}` — φ's gradient by central differences at 1 m, one-sided across a fault | — |
| `fractureAt(d, faultNear)` | 0..1 | — |

**Attribute record** (all relative or proxy unless stated): `province, provinceName, rock, lithology, phi (m), fault
(0..1 nearness), fracture, erodibility (relative K), permeability, weathering, regolith (m, proxy), surficial (0..6) +
surficialName, exposure (0..1), area (m², effective drained), hand (m), twi, dtw (m, proxy), wetland (0..1, proxy), soil
(0..6) + soilName, base (base-cation proxy), temp, moist, e, slope, convex, hydro (whether the drainage fields were
read)`. Hydrology attributes are `NaN` until the fields exist.

**Lithology table** (LITHOS indices): granite K 0.44, sandstone 0.95, limestone 1.65, slate/shale 2.2, gneiss 0.55,
quartzite 0.26 (STRATA's six), basalt 0.6, conglomerate 0.8, schist 1.0 (placed among them). Each also carries
`perm`, `weather`, `base`, `reg` — relative, not measured.

**Diagnostic layers** (`LAYERS`, `colour(layer, attrs)`, `legend(layer)`): province, lithology, dip, fracture,
erodibility, regolith, surficial, exposure, flow, hand, dtw, wetland, soil.

### 4.1 Geological framework (biome-independent)

* **Province**: the highest of eight noise fields at a province scale (`fq = clamp(R/25000, 1.5, 4.5)`), each scaled by
  `1 + 0.9·orogen·(sstep(0.08, 0.4, e/peak) − 0.5)` where `e` is `natural()` at a fixed coarse detail (`R/40`, clamped
  150–1500 m). Orogenic provinces (belt, slate, quartzite, shield) favour high ground; basin, platform and red beds the
  lowlands. Edits and paint do not move it (tested: painting a volcanic biome over a point leaves its province and rock).
* **Strata**: `φ = h − tan(δ)·G − fold(G_w, H) − Σ throws`. `G = R·asin(pole·d)` is a dip coordinate with a gradient of
  exactly 1 m/m on the sphere (singular only at the two poles of the axis); `G_w` adds STRATA's ~350 m warp (capped at a
  quarter fold wavelength); folds are two sinusoids across the strike as in STRATA; faults are three noise fields whose
  zero lines are fault traces with throws of 9, 24 and 39 m. Province parameters: bed thickness, dip range, fold
  amplitude/wavelength, sequence (e.g. basin `[shale, sandstone, shale, limestone, sandstone, shale]`, 35 m beds,
  1–6° dip). The shield is massive granite with gneiss screens.
* **Fracture**: two joint sets (`exp(−|sin(G/210)|·12)` along and `exp(−|sin(H/320)|·13)` across, as STRATA's) and the
  faults' damage zones.
* **Regolith proxy**: weathering = lithology rate × (chemical: `exp(2.2(T−0.55))·(0.25+M)`; frost: cold and wet) ×
  (1 + 0.5·fracture); kept where the slope allows (`1 − sstep(18°, 42°)`), thinned on convex ground; plus alluvium on
  low valley floors (drained area ≥ 0.2 km², slope < 6°, HAND < 12 m), a till *proxy* in cold climates, lacustrine
  within 3 m of a lake's (or dry lake's) level, organic where the wetland potential > 0.72.

### 4.2 Hydrological attributes (from OZONE's own network)

`planet.js` `hydrology(…, {fields: true})` now also returns, per cell, `AREA` (the effective drained area it always
computed, weighted by climate wetness) and `DRN` (the level of the water each cell drains to first: a stream's valley
floor, a lake's level, the sea's 0; computed downstream-first in fill order). `hydroQuery.field(x,y,z)` looks them up.

* **HAND** = ground − `DRN` (≥ 0).
* **TWI** = ln(a / tan β), a = area / cell width, tan β ≥ 0.001.
* **Depth-to-water proxy** = HAND × (0.35 + 0.65(1 − moisture)) × (0.6 + 0.8·permeability) × (0.4 + 0.6·sstep(0.5°, 6°, slope)), ≤ 200 m. **Not groundwater.**
* **Wetland potential proxy**: 0.3·TWI membership + 0.3·shallow-water membership + 0.15·flatness + 0.15·moisture +
  0.1·impermeability — the same shape as OZONE's Wetland Evidence Index. **Not a wetland classification.**
* **Soil drainage proxy** (STRATA's codes 0–6): rock/thin, skeletal, well, imperfectly, poorly drained mineral; peat
  potential split into minerotrophic (base-rich rock, or a groundwater-fed flat with > 1 km² drained) and ombrotrophic
  (base-poor, wet climate). **Not soil chemistry.**

### 4.3 LITHOS consistency

`planetgeology.js` gains a **structural mode** (`world.geoMode = 'structural'` with `world.env`): province from the
environment, exposure frequency from the environment's exposure potential, and each formation's rock **the bed at that
place** (`attributes(...).rock`), its LITHOS preset chosen from `LITH_PRESETS[rock]` (columns on basalt, karst on
limestone, ledges on sandstone…). The surface's own state still excludes a site (water, ice, beach, road). Without the
mode, `planetgeology.js` is unchanged — `of()` keys its cache by mode, so switching back restores the legacy geology
exactly (tested).

## 5. Coordinate frames (tested)

| Frame | Axes | Origin | Handedness |
|---|---|---|---|
| STRATA grid | x east, **y south**, z up | upper-left **corner**; samples at cell centres `(i+0.5)·cell` | left-handed as a physical frame (E, S, U) |
| OZONE local | x east, **y up**, z south | the square's centre | right-handed: **E × U = S** (asserted at 20 directions against `planet.js frame`) |
| Sphere | planet-centred metres; `frame(d)` = {e, n, u} | planet centre | right-handed |

* `gridToLocal(grid, i, j, z) = [(i+0.5)·c − W/2, z, (j+0.5)·c − H/2]`; `localToGrid` its exact inverse.
* **Winding:** STRATA's adapter winds `(i, i+1, j)` with `j` the next row south — up in its own x-y-z, **down** in
  OZONE's. A STRATA mesh brought into OZONE must be reversed (`reverseWinding`). Tested.
* **Curvature:** `localToSphere` uses the exponential map at the frame origin (distance from the origin = arc length;
  bearings kept), `sphereToLocal` the logarithmic map; round trips to 10⁻⁶ m at a face seam (lon −45°), at a cube corner
  (35.26°N 45°E) and 0.5° from the pole. A flat 1 km square on a 10 km planet departs 25 m from the sphere at its corners
  (`curvatureDrop`); on a 100 km planet a 500 m square departs 0.6 m. Local squares (planet.js `patch`) must keep
  accounting for it, as `heightfield` already does by sampling along the frame's up.
* **Cube-face seams:** attributes evaluated a hair either side of the face 0/face 4 seam agree (province identical; φ
  within 0.5 m; fracture within 0.05; regolith within 0.3 m) at five latitudes. The hydrology's neighbour table already
  joins across seams (`NB` built through `faceDir`/`cellOf`); the D∞ fan sorts neighbours by bearing in each cell's own
  tangent plane, so a face's turned axes do not matter, and duplicates at cube corners are dropped.
* **Tiles / parent–child:** the diagnostic colours are a function of direction, ground and slope only, so a child tile
  and its parent agree except where their meshes' slopes differ (an LOD effect, as the biome colours have).

## 6. Hydrology: D∞ and hybrid routing

`planet.js` `dinfFan(xs, ys, dz, n, out)` is Tarboton's D∞ generalised to an irregular fan: neighbours sorted by
bearing in the cell's tangent plane; each adjacent pair less than half a turn apart is a facet; the facet plane's
steepest descent is split between its two neighbours by angle, else the steeper edge takes all. On a square grid it is
Tarboton's own: **STRATA's control reproduces exactly** (0.5777… to the east, 0.4222… to the south-east, slope 1).

`hydrology(…, {routing: 'hybrid'})`: in reverse fill order, a cell with drained area < 0.10 km² (`HYB_CAPTURE`,
STRATA's threshold) is split by `dinfFan` between two neighbours *taken earlier by the fill* (guaranteeing acyclicity:
under priority flood with ε, a strictly lower filled neighbour was always taken earlier); otherwise, and on any failure,
the whole goes down the D8 receiver as before. Channels therefore stay single threads; only hillslope area disperses.

**Conservation ledger** (`D.ledger`, with `fields`): the sum of every cell's own area against what reaches the sea or a
sink. Measured relative residuals: D8 1×10⁻⁸, hybrid 2×10⁻⁸ (radius 4 km), 6×10⁻¹⁰ (10 km), 1×10⁻⁸ (50 km) — Float32
accumulation, nothing lost or counted twice.

## 7. Verification

`test/planetenv.test.js` (12 tests) and `test/planetenvb.test.js` (8 tests); full suite 379 pass, 0 fail (359 on the
baseline).

* D∞: STRATA's control; an irregular 7-neighbour fan in any order and any rotation gives the same split, by angle.
* Hybrid routing conserves area as D8 does; splits > 1000 cells; stream count within 10 % of D8.
* **Legacy unchanged:** default hydrology carries no `AREA`/`DRN`, routing `d8`; with `fields` on, the river pieces,
  valleys and lakes are byte-identical to the default; `geology` without an erodibility given is the default exactly;
  an environment made on a world does not change `planetgeology` until the structural mode is asked for, and
  switching it off restores the identical sites; the evolution layer removed gives back every elevation exactly; the
  geology-biome hook removed gives back every biome exactly; the plan map without a diagnostic is byte-identical.
* Determinism and ranges of every attribute over 500 directions; `world.env` kept and versioned.
* Biome independence (paint + sculpt over a point leave its province and rock).
* Strata: the bed's down-dip fall equals tan(dip) (within 0.2 % + 0.002); a vertical column crosses several beds.
* Seam continuity (attributes; the evolution layer within 0.01 m across the face 0/4 seam).
* Structural formations' rock equals the environment's bed, and their preset belongs to that rock.
* Frames: grid ↔ local round trip, STRATA metres, winding, handedness, exponential map round trips and bearings; a
  landed square's `dirAt` equals `localToSphere` to 10⁻¹², its bed and every attribute equal the globe's.
* Ledgers: hybrid routing (area), lakes (runoff = held + exported, to 10⁻⁹; spill graph acyclic; held ≤ capacity),
  evolution (eroded = deposited + exported, relative residual ≤ 10⁻⁹; the ground's net change = − exported).
* Groundwater head between drainage and ground; depth to water ≥ 0 and positive over most land.
* The water worker, run in a VM as the browser runs it, keeps its world and answers a tile's colours equal to the
  page's own, and answers a question for another water generation as stale.
* Every layer has a colour on land, none at sea, none for a hydrology layer before its fields; every layer a legend.

## 8. Renders and performance

Renders were made by driving the actual OZONE globe (`index.html` → `OzonePlanetView`, Chromium/SwiftShader, seed 42,
radius 10 km, 12°S 105°W, 2.6 km up, weather clear) and are in `docs/strata/`:

| File | Shows |
|---|---|
| `globe-off.jpg` | The ground as drawn on `main` (experimental switches off) |
| `globe-province.jpg`, `globe-lithology.jpg`, `globe-dip.jpg` | Provinces; bedrock lithology at the surface (bed outcrops follow the folded strata); bedding dip |
| `globe-erodibility.jpg`, `globe-regolith.jpg`, `globe-exposure.jpg` | Relative K (fracture-raised); regolith thickness proxy; bedrock exposure potential |
| `globe-flow.jpg`, `globe-flow-hybrid.jpg` | Effective drained area under D8 and under hybrid D∞ routing |
| `globe-dtw.jpg`, `globe-wetland.jpg`, `globe-soil.jpg` | Depth-to-water proxy (first version, HAND-based); wetland potential proxy; soil drainage proxy |
| `formations-legacy.jpg`, `formations-structural.jpg`, `formations-lithology.jpg` | One view from 260 m (41.4°N 61.6°E): legacy vs structural formations (49 and 88 made round the eye in that run; at this distance they are too small to tell apart, and close-up comparisons were not usable in this run), and the lithology diagnostic over it — bed outcrops following the folded strata over the hillsides |
| `evolution-off.jpg`, `evolution-on.jpg` | The same view without and with the landscape evolution layer and geology in the incision: basins partly filled by deposition change the lakes |
| `evolution-dtw.jpg` | Depth to water from the relaxed head, over the evolved ground (tinted by the water worker) |
| `map-province.png` | The plan map with the province diagnostic, as saved by the map's SAVE PNG |

**Performance (Node, this container).** Hydrology at radius 4/10/50 km (N = 105/262/384): D8 160/620/1140 ms (this
run); with fields (drained area, drainage level, the head's 30 sweeps, the lakes' ledger) +4–11 %; geology in the
incision +7–17 %; hybrid routing +8–40 %. Evolution (8 steps on its own grid, N = 52/131/160) 160/610/870 ms, once per
water job, in the worker. Attributes ~5 µs a call, `sample` 30–55 µs. **Browser (SwiftShader):** the tint in the
water worker took 6–8 ms a tile off the page's thread (0 ms on it); on a return to a layer, tiles came from the cache
(5 hits of 32 asked in the run). Without a worker, the page tints as before (2–7 ms a tile). Memory with fields:
12 bytes a cell (5 MB at N = 384); with the environment on, the worker keeps its own copy of the water (the page's
is copied, not transferred).

## 9. Limitations (stated plainly)

* **Nothing is calibrated.** No real reference data were evaluated. Every soil, water and wetland attribute is a proxy;
  the K, permeability, weathering and base values, the evolution's rates and the head's recharge are relative choices,
  not measurements. The cross-model check (§11.9) compares two models of a generated planet, not a model with nature.
* The **evolution** is a fixed number of steps of rules, not time: no uplift, no isostasy, no climate history; the ice is
  PRESCRIBED from today's climate, so the glacial erosion and till are proxies, not emergent glaciation. Deposition
  partly fills basins, which changes the lakes the hydrology then finds (visible in the renders). Its grid (≥ 120 m
  cells) shapes valleys and basins, not channels; channels are still the hydrology's incision.
* **Incision by rock** scales valley depth only; strata do not make benches or knickpoints at bed contacts.
* **Biomes from geology** links only the lava fields to the volcanic province; nothing else of the biome follows rock.
* The **groundwater head** is a relaxed surface (30 Gauss-Seidel sweeps, ~a few cells of reach), pinned at the drainage
  and capped at the ground: no transmissivity, no aquifer geometry, no seasons.
* Diagnostics colour per tile vertex (≈ tile edge / 48 apart); far tiles show coarse patterns. While a layer changes,
  tiles are rebuilt one by one over several seconds (a patchwork in between).
* A landed square carries the environment as functions (asked at the square's own places), not as rasters, and the
  explorer uses it only for a new exposure's rock; its own hydrology (`hydrology.js`) is unchanged.
* The dip coordinate's axis has two singular poles per planet where strike swings round.

## 10. Roadmap (what remains)

1. **Calibration against real data** (highest value, needs data): HRDEM-derived DTW/WEI (the explorer already
   computes both on real squares) and provincial surficial and bedrock maps, to fit the proxies' coefficients and
   report errors. Until then every attribute stays labelled a proxy.
2. **Geology in the profile:** knickpoints and benches at bed contacts (the incision reading φ, not only K).
3. **A solved water table** (transmissivity from permeability and regolith, recharge from climate) in place of the
   relaxed head; seasonal range.
4. **Evolution with time:** uplift and a stated time step, so a step means years; ice from a mass balance rather than a
   prescription.
5. **The explorer's own analyses from the planet:** its WEI and depth to water started from the globe's fields at the
   square's edge (the STRATA `inset` feedback check as the test).
6. **More of the biome from geology:** bare rock where exposure is high, calcareous meadows on limestone.

## 11. Phase B continued: the first report's roadmap, as built

### 11.1 Geology shapes the incision (`hydrology(…, {geology})`)
`planetenv.js` gives `erodibility(x, y, z, h)` (the bed's K, raised with fracture); `attach(world, PL, ho)` hands it to
the world (`setErodibility`) on the page and in the water worker, which now loads `planetenv.js`. The valley depth's
stream-power term is scaled by √(K / 0.9), clamped 0.5–1.6×; the relief cap is unchanged. Off (or without an
erodibility) the hydrology is the default exactly.

### 11.2 Groundwater head (`fields`)
`HEAD`: pinned at the sea, lakes and stream floors; elsewhere started at the drainage + (0.2 + 0.5·wetness)·(ground −
drainage) and relaxed by 30 Gauss-Seidel sweeps toward its neighbours' mean plus a recharge term (0.004·cell·wetness),
kept between the drainage and the ground (seepage where it meets the ground). The environment's depth-to-water proxy is
now ground − head (× 0.75 + 0.5·permeability); `ENV_VERSION` 2.

### 11.3 The lakes' ledger (`fields`)
STRATA's `lakes()` on OZONE's lakes: capacity (Σ (level − ground) × cell area), the spill graph (the next lake down the
spill cell's flow line), and a nominal runoff (0.3 m over the wetness-weighted area) settled lakes-upstream-first in
Kahn order over the spill graph. Radius 4/10/50 km: 155/1021/5091 lakes; runoff = held + exported to 10⁻¹⁴ relative
(a first version ordered by fill rank lost 1 %: overflow reached lakes already settled; fixed). In the inspector: what a
lake basin holds of its capacity, and whether it spills to another lake.

### 11.4 Landscape evolution (`evolve`)
`evolution()` in `planet.js` (see its header): on its own grid, 8 steps of route → fluvial (implicit stream power,
Braun & Willett 2013, by K) → glacial proxy → sediment (basins, ice margin, export) → pair-wise hillslope diffusion.
The result is ONE layer added in `ground()` through a compact kernel over the 3 × 3 cells round a point (continuous
across cells and faces), made from the ground before it, so there is still a single surface; the rivers are worked out
over it afterwards, in the same worker job. Ledgers (seed 42):

| Radius | Grid N | Eroded (fluvial) | Glacial | Deposited | Till | Exported | Relative residual | Deepest cut / fill |
|---|---|---|---|---|---|---|---|---|
| 4 km | 52 | 106.2 Mm³ | 2.37 | 4.4 | 0.94 | 103.2 | 1.4 × 10⁻¹⁴ | −47.0 / +17.5 m |
| 10 km | 131 | 615.4 | 13.82 | 70.4 | 5.50 | 553.3 | 1.1 × 10⁻¹⁴ | −50.7 / +27.5 m |
| 50 km | 160 | 100 125 | 3 532 | 6 018 | 978 | 96 660 | 1.8 × 10⁻¹⁴ | −179.6 / +134.6 m |

The ground's net change equals − exported (diffusion moves volume, makes none). In the browser the same ledger came
back from the worker (10 km: eroded 615.4 Mm³, residual 7 × 10⁻⁶ m³).

### 11.5 Biomes follow the geology (`biome`)
`setGeoBiome(fn)`: lava fields only where the province is volcanic (and more of them there). Set by `attach` on the
page and in the forest worker (which now loads `planetenv.js` and receives the options), so trees and tiles agree.
The volcanic province's weight was raised (to ~5 % of land over four planets, from ~0.1 %) or this left no lava at all.
Seed 42: 80 lava samples before and after, none outside the volcanic province.

### 11.6 The tint in a worker, with cache keys and stale guards
With the environment on, the water worker keeps the world it made (the page gets a copy of the arrays) and answers
`tint` questions: a tile's land vertices → colours. The page asks under the key `ENV_VERSION | water generation |
layer | tile`, caches up to 400 answers, colours a tile at once from the cache, and drops an answer whose key no longer
matches the tile (made again, another layer, another water generation); the worker itself answers `stale` for another
generation. Without a worker the page tints on its own thread, as before.

### 11.7 Inspector and map
The inspector follows the marked spot (a click on the globe marks one, as it always has for landing) and says so; it
reports a lake basin's holding. The plan map draws the chosen diagnostic over land (`planRows`' `o.colour`; water stays
water) and **SAVE PNG** writes the map as drawn (`ozone-planet-<seed>-<layer>-<lat>_<lon>.png`).

### 11.8 Landed squares carry the environment
`patch()` gains `env` where the planet has one: `at(x, z)` (every attribute, with the square's own slope and
convexity), `rockAt(x, z, h)` and `grid(n, key)`, asked through `dirAt` — the exponential map, identical to
`localToSphere`. In the explorer, a new LITHOS exposure on such a square takes the planet's bed there as its rock
(`geology.js` `add`; not where the brush has a rock of its own, as the point brush's boulders do).
Checked in the app: a 1 km square landed at 12°S 105°W of seed 42 with the structural geology on carried its environment
(version 2; Sedimentary basin, Slate and shale at its centre), and a polygon-less point exposure added there through
`Geology.add` took rock 3 (slate), the planet's bed. (The explorer's screenshot timed out under software rendering.)

### 11.9 Cross-model consistency (not calibration)
`tools/strata-crossmodel.js`: on three 2 km landed squares (96 × 96), Spearman rank correlations between the globe's
fields and the explorer's own `hydrology.js` on the square's heights:

| Square | DTW proxy vs DTW | HAND vs HAND | TWI vs TWI | Wetland potential vs WEI |
|---|---|---|---|---|
| seed 42, 12°S 105°W | 0.579 | 0.543 | 0.437 | 0.382 |
| seed 42, 46.2°N 140.6°E | 0.657 | 0.656 | 0.524 | 0.525 |
| seed 882744, 10°N 20°E | 0.629 | 0.598 | 0.485 | 0.643 |

Moderate agreement, as expected between a ~60–400 m planet grid and a ~21 m square grid. Both sides model the same
generated ground; neither is a measurement.

## 12. The planet's own settings, and a preview before it is made

The integration's switches began as device-wide globe settings, which meant a planet looked different on two devices and
nothing could be judged before a planet was opened. They are now **the planet's parameters** (`planet.js` `normalize`,
`GEO_DEFAULTS`):

| Key | Range (default) | What it changes |
|---|---|---|
| `geo` | 0/1 (0) | structural geology for the rock formations (`world.geoMode`) |
| `route` | 0/1 (0) | hybrid D∞ routing |
| `incise` | 0/1 (0) | erodibility shapes the incision |
| `evolve` | 0..2 (0) | landscape evolution, and its strength (multiplies `kf` and `kg`) |
| `gbio` | 0/1 (0) | biomes follow the geology |
| `prov` | 0.5..2 (1) | province size (divides the province noise frequency) |
| `fold` | 0..2 (1) | fold amplitude and bedding tilt |
| `volc` | 0..2 (1) | weight of the volcanic province (0: none) |
| `rain` | −1..1 (0) | adds `0.25·rain` to the climate's moisture (biomes and runoff) |
| `perm` | 0.5..2 (1) | permeability: the head proxy and the recharge are divided by it, the env's permeability multiplied |

`hydroOptionsFor(p)` turns them into the hydrology's options; the globe's switches read and write `world.p` (and the stored
pick). They are left out of `paramKey`, so a planet's edits survive changing them, and written into `sourceId` (`:g…`, only
when one differs from its default) so a landed square reproduces them; `parseSource` reads both forms. `planetenv.js` is
version 3: its environment is remade when `volc`, `fold`, `prov` or `perm` change. A new diagnostic layer, **evolution**,
shows the landscape evolution's change in metres (±30 m diverging).

**The chooser's preview** (`planetview.js`, `PL.preview(world, px, lat0, lon0, { water, colour })`): the disc as the
planet, the planet with its rivers, or any diagnostic layer, with its legend. Rock layers are immediate; water layers run
the hydrology at cap 96 (and evolution at cap 48 when set) on the page, about a quarter of a second for a 15 km planet, and
keep it while only the view or the layer changes. It is a coarse look, not the globe's own result (the globe works its
water out at full resolution in a worker), but the same code and the same settings. Without options `preview` draws
exactly as before (tested).

