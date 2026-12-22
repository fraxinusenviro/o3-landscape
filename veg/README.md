# Procedural Vegetation Engine

Botanically informed, procedurally generated 3D trees and ferns for the OZONE Terrain & Vegetation Engine — the one
generator behind every tree and fern in the explorer (its forest, plant communities, added plants and the Plant Studio). The engine is
dependency-free JavaScript that runs in the browser and in Node, and it never touches the DOM or WebGL. The
explorer plugs it into its renderer through `../vegapp.js`. Any other host can do the same by supplying a
height function and receiving packed instance data.

It works at three levels, kept apart:

| Level | Question | Module |
|---|---|---|
| **Plant morphology** | What does *this* tree or fern look like? | `trees.js`, `ferns.js` |
| **Vegetation assemblages** | Which plants grow together, at what density and size? | `ecology.js` (`COMMUNITIES`) |
| **Ecological landscape** | What grows *where* on this terrain? | `ecology.js` (sampler, suitability, placement), `engine.js` |

## Files

| File | Role |
|---|---|
| `core.js` | Seeded random numbers (`Rand`, `hashSeed`, `hash2`), vector maths, the mesh builder, swept tubes with parallel-transport frames, leaf fans, value noise, mesh validation |
| `atlas.js` | The foliage atlas: one painted 2048 × 8192 texture (rows y = 6912–7680 hold single leaves — four of each of thirteen kinds, `LEAF1` / `leafRegionsFor` — for the hero level; the last rows, from y = 7680, hold the pines' needle brushes and the glaucous spruce — see *Needle brushes*) and its relief (each painted leaf's tilt off the card and depth in the spray; broadleaf sprays are twigs carrying a few hundred life-size leaves, opposite on maples, alternate on birch) (red, white and black spruce, balsam fir, hemlock and tamarack shoots and branchlets; red, white and jack pine shoot tips and branch ends; sugar maple, red maple and birch leaf clusters; fern fronds, forbs, shrub leaves; and, for the species of `species-world.js`, oak, red oak, ash, willow, round, palmate and cedar sprays, and a fourth row of elm, magnolia, tulip-tree and ginkgo sprays). Its layout (UV regions) loads anywhere; painting needs a canvas. The conifers' pictures can come from image files instead (`CONIFER_PICTURES`, `textures/conifers/`, each with a depth map; `loadConiferPictures`): the page repaints the atlas with them once read, a painted picture standing in for any file it could not read. The world species' broadleaf sprays carry baked leaves in the same way (`LEAF_ART`, `textures/leaves/`, `loadLeafArt`), a drawn leaf standing in. The file also lists the **bark layers** (`BARK_TILES`: layers 7 onward of the renderers' bark texture array are baked tiles in `textures/bark/`, each with the layer that stands in if its file cannot be read; `fillBarkTiles`, `loadBarkTiles`) |
| `trees.js` | Tree skeletons (excurrent conifers, decurrent broadleaves), textured foliage cards and crown masses, three levels of detail, eleven species presets, growth stages, growth forms, the parameter schema |
| `ferns.js` | Crown or rhizome → frond → pinna → pinnule geometry, six species presets, fertile fronds, fiddleheads, the parameter schema |
| `ecology.js` | `TerrainSampler`, habitat suitability, communities, deterministic lattice placement |
| `engine.js` | `VegetationEngine`: the prototype library, chunk streaming, user edits (`EditStore`) and instance packing |
| `glb.js` | Binary glTF export of one plant or a bounded selection; a minimal reader used by the tests |
| `preview.js` | A WebGL2 orbit viewer for one specimen, with the foliage atlas (the Plant Studio) |
| `worker.js` | Builds prototypes off the main thread |

Every file loads as a classic browser script (`window.VegCore`, `window.VegTrees` …) and as a CommonJS module.

## Geometry format

A plant model is a **non-indexed triangle list at unit height**: y = 0 at the ground, y = 1 at the top. Each
instance is scaled by its height in metres. That is the explorer's existing vegetation layout, so procedural
plants share its instancing, LOD buckets, wind, shadows and fog. Each vertex is 10 floats: position xyz,
normal xyz, uv, part, ambient occlusion.

| Part | Meaning | Drawn as |
|---|---|---|
| 0 | bark | the explorer's bark texture array (a layer per kind of bark: seven of its own, then the baked tiles of `atlas.js` `BARK_TILES`; a species names its layer and a tint) |
| 1 | dead wood | weathered deadwood texture |
| 2 | solid foliage mass | crown clumps projected with the foliage atlas, recoloured to the species' leaf colour |
| 3 | atlas card | **tree foliage**: alpha-cut cards textured from the foliage atlas, recoloured to the species' and season's leaf colour. The fraction of the part (3 + 0.45 × age) is the card's age and vigour: old, weak or shaded shoots run duller and yellower. Readers round it to 3 |
| 4 | untextured blade | not used by this engine |
| 5 | **vertex-coloured leaf** | fern fronds: `uv.x` blends the material's colour A → B (new growth, fertile fronds), `uv.y` is brightness |

**Determinism.** `(species, parameters, stage, seed)` always produces the same arrays, and the level of
detail never changes the skeleton. The level-of-detail meshes are made from one grown skeleton. Every random
draw comes from a stream forked by a stable id (a branch id, a frond index), so adding a twig never reshuffles
a limb.

## Trees

Each tree is grown as a skeleton of polylines with radii: trunk, primaries, secondaries, terminal twigs. It is
then meshed three times.

- **Excurrent (conifers).** One leader. Primaries grow in **whorls** (spruces, fir, pine: 3–6 per node, at the
  annual internode spacing) or **alternately** (hemlock). Branch length follows the crown profile, and
  inclination runs from the base angle to the top angle. Branches droop with weight and turn up at the tips,
  or are pendulous (hemlock). Lower branches die and persist as stubs below the live crown. Secondaries lie in
  flat sprays.
- **Decurrent (broadleaves).** The trunk divides at the fork height into codominant stems. Laterals are
  **opposite and decussate** (maples) or **alternate** on a 2/5 spiral (birches). Growth is stopped at the
  crown envelope, so the crown shape *emerges* from the branching.
- **Foliage: textured cards over a crown mass.** The crown is read the way the eye reads one: alpha-cut CARDS
  textured from the shared foliage atlas (`atlas.js`) carried on the real skeleton, over an inner crown MASS
  (part 2, the atlas projected onto it in the shader) that gives depth and carries the crown at a distance.
  - Spruces, fir, hemlock and tamarack: **shoots on the skeleton.** A spruce or fir keeps its needles for years, so its foliage clothes
    whole branchlets. Each species has two pictures, rendered (`textures/conifers/`) or else painted (`SHOOT_SPRAYS`): one shoot with its last laterals, and a
    whole branchlet (a secondary branch with side shoots and shorter ones off those, long and pointed in outline).
    Both are projections of a real 3D shoot system: every side shoot has its own tilt out of the picture, every needle
    a direction round its shoot, drawn back to front and shaded by how far it faces the viewer, the year's new growth
    paler at each tip. Spruce needles stand all round the shoot (white spruce crowds them onto its upper side; black
    spruce's are short and dense); a fir's lie in two flat ranks, with short ones lying forward along the top and
    round buds in threes. Every live secondary branch carries a branchlet set along it from its base (several end to
    end on a long one, the single shoot on a short one), so the foliage follows the skeleton and sags with it; each
    limb's leading end has its own picture (a short limb is one branchlet from base to tip), and the limb between
    its secondaries carries short shoots set out to either side (`foliage.axial` per metre). Each picture is two cards
    in a shallow V along its shoot (a fir's flatter), mirrored at random; one card beyond the near level. Hemlock is
    set out like the fir (two-ranked, a flat V) on its drooping limbs; tamarack's pictures show its needles in tufts on
    spur shoots along the older wood and single along the new.
  - Pines: **shoot-tip tufts.** A pine holds its needles in brushes round the last few years of each shoot, with
    bare wood behind, so its crown reads as clumps at the branch ends with sky between them. Each species has two
    pictures, rendered (`textures/conifers/`) or else painted (`PINE_TUFTS`): one shoot tip, and a branch end (the leading shoot and its last whorls of side
    shoots). Both are painted as projections of a real 3D brush: every needle has a direction round the shoot, is
    drawn back to front, shaded by how far it stands toward the viewer, lighter toward its tip, the oldest needles
    at the base widest and some yellowing. Each live shoot ends in a branch-end card (a shoot-tip card on short
    shoots), turned up toward the light (`foliage.lift`), smaller on weak shoots; along its last `foliage.life`
    metres single tufts stand for the short shoots of the last years (`foliage.lateral` per metre). A tuft is round
    in section: three cards crossed about the shoot up close, two at middle distance, one far off. Pine side
    shoots leave all round their limb (`branching.shoots: 'round'`), not in flat sprays, and the inner ones have
    died: the limbs are bare toward the stem. Red pine carries long, stiff two-needle brushes held up; white pine
    soft five-needle tufts held level; jack pine short, twisted needles on much-branched shoot ends.
    Since 1.84 the pines draw **needle brushes** instead (below).
  - Broadleaves: **leaf clusters** (sugar maple five-lobed, red maple three-lobed, birch ovate and toothed) on
    the outer twigs, standing out on every side and turned to the light, over a solid core shaped to where the
    clusters actually are. Every tree shader cuts that core (and a conifer's) out in the shape of the foliage near the eye and
    closes it up with distance (`CROWN_CUT` in `veg/core.js`, 2.2.1), so it is seen into and not a lump.
  - **Shade from the foliage itself.** The cards' area is laid into a voxel grid and, from every voxel, the light
    that gets through is traced toward the sky (straight up, and round the horizon at 50° and 15°). A shoot deep in
    a dense crown or under a heavy layer is dark; one at the tip of a limb in the open is not. The extinction is set
    per tree so the middle of its foliage sees about half the sky (card area stands for different amounts of
    needle and leaf on different species), so the field shows where a crown is denser or more open than its own
    average. Cards take it as their light (blended a fifth with the crown-envelope estimate); bark inside the
    crown is darkened by it. Card normals follow the crown's shape, and a pine tuft's are also bent round its own
    centre, so each clump has a lit side and a shaded side.
  - Cards seen nearly edge-on fade out in the shader (a crossed card covers that view).
- **Levels of detail from one card set.** The cards are collected once from the skeleton; near draws every card
  crossed in pairs (up to the budget: 2,400 conifer sprays, 3,600 spruce and fir shoots, 3,400 pine tufts, 1,900 broadleaf clusters × quality), mid every
  second card, single and larger, over a fuller crown mass; far a sixth of them over the mass. Fine twigs are
  carried by the texture, so only branches thick enough to see are geometry.
- **Season**: the painted foliage takes the species' and season's colour (luminance kept): red maple scarlet,
  sugar maple orange, birches and tamarack gold in autumn; conifers stay green.

### Wood: thickness and sag

Two passes run over the grown skeleton before it is meshed (`pipeModel` and `bendUnderLoad` in `trees.js`). Both are
deterministic and draw no random numbers.

- **Thickness follows the foliage (pipe model).** A stem is treated as a bundle of pipes, one per unit of foliage it
  supplies. The radius at any point therefore follows the foliage carried beyond it: r ∝ A^(1/e), with e = 2 + `wood.evenness`.
  The trunk's radius at breast height stays the allometric DBH, and that fixes the constant. The trunk keeps part of its
  old taper and all of its root flare. A branch is never thicker than 92% of the stem it leaves. Dead wood keeps the
  girth it had.
- **Branches sag under what they carry.** Each segment is a cantilever loaded with the wood and foliage beyond it,
  children included, and turns by M·ds / (E·I), with I = π r⁴/4 × (r / 3 cm)^(`stiffExp` − 4). Thick limbs barely
  move, while long, thin, leafy shoots sag. Each joint turns everything beyond it. The load is applied in four steps,
  each measured on the shape the last one left. The trunk does not bend. E is calibrated per architecture and scaled
  per species (stiff spruce, pine and maple limbs; flexible hemlock and birch). With the wood model on, the shape-only
  `branching.droop` keeps 35% of its effect: that part is the direction the shoot grew in, not its weight.

`generateTree(id, { physiology: false })` builds the skeleton of earlier versions, without either pass.

### Wood: limbs, junctions, bark and roots

How the skeleton becomes wood (`limbTube`, `limbSocket`, `rootPlan`, `meshRoots` in `trees.js`). The techniques are adapted
from TreeGen Studio (MIT, © 2026 SamG-Coder and contributors), re-written for this mesher.

- **Junctions.** A first- or second-order branch no longer starts buried on its parent's axis. Its first ring is a **socket**
  seated on the parent's surface as that level of detail draws it (each vertex where that side of the branch comes out of the
  parent, a little under the bark, its normal turned most of the way to the parent's so light crosses the join without a
  crease), swollen by a **collar**: radius × (1 + k·e^(−s/λ)), k = 0.38 off the trunk and 0.26 on a second-order branch, λ a
  little over the branch's own radius. A limb off the trunk at least 2.2 cm in radius gets one more ring where the collar has
  eased back (near level only). The middle level seats the ring without adding one; the far level is unchanged. A branch off
  its parent's end is not socketed: the stems of a broadleaf fork are set out from the centre so their outer sides run on from
  the trunk's, over a low dome that closes the trunk between them. The junction's rings are darkened a little through the
  ambient-occlusion channel, most in the crotch.
- **Bark by girth.** The renderers read bark uv as (u × 2 turns, v × 0.7 repeats per metre of height). The mesher now writes u
  as a **whole number of turns** chosen from the limb's girth at its base (`barkLoops`: one turn per 0.8 m of circumference ×
  `bark.scale`, at least one; held along the limb, so no seam) and advances v by arc length over a tile that follows the local
  girth (`barkTile`: 1.3 × the width of one turn, between 4 cm and 0.92 m). One repeat of the bark therefore covers a patch of
  about the same shape on the trunk as on a limb, where it used to be stretched 20–50 times along a twig. Limbs thinner than one
  tile round still take one whole turn, so the bark is finer on them, not stretched.
- **Tips.** A shoot that carries no others ends in a point (fewer triangles than the open ring it replaces); a dead or broken
  end thicker than 8 mm is capped with a fan whose triangles keep their own u.
- **Buttresses and surface roots** (`trunk.buttresses`, `trunk.buttress`, `trunk.buttressHeight`, `trunk.roots`,
  `trunk.rootLength`; 0 unless a species opts in). Ridges are an angular modulation of the trunk's radius that decays with
  height, each ridge with a strength of its own and a foot that sweeps out along the ground; a root leaves from under a ridge
  (or on golden-angle azimuths where there are none), runs out half buried and dives. They grow in with age (`STAGE_MODS.roots`:
  none on a sapling or juvenile, 0.75 mature, 1 senescent). Near level only: the ridges need 3 sides each (2 from seven up) and a
  few added rings low on the stem; the middle and far levels carry their mean swelling and no roots. Sugar maple, red maple and
  yellow birch opt in; among the imported species `tools/import-treegen.mjs` gives them to the large broadleaves that stand on
  root swellings when old and fluted boles to dawn redwood, giant sequoia and water tupelo, cut back or dropped where they would
  cost more than 7% of a tree's near-level triangles.

### The hero level (`detail: 'hero'`)

`generateTree(species, { detail: 'hero' })` returns, beside the three levels (which are bit-identical with or without it),
`plant.hero` (a vertex array in the same format), `plant.heroTriangles` and `stats.leaves`. It is the tree for a close look —
the Lab's and the Asset Library's previews and thumbnails, the few placed trees nearest the camera — never a forest's:
about 40,000–180,000 triangles and 6,000–24,000 leaves or shoots, built in 0.1–0.5 s.

- **Wood**: the same skeleton, every branch order, kept to finer twigs (6 mm; 7 mm on a conifer; thicker where a big crown's
  twigs would cost more than `HERO_WOOD`, 70,000 triangles), with rounder tubes (up to 24 sides) and more rings along a limb.
- **Broadleaves** (`heroLeafLayout(skeleton)`): leafy shoots along every outer twig, each with its leaves at nodes by the
  species' `branching.arrangement` — opposite pairs or alternate, to either side in turn — and one at its end; a compound
  leaf is one card of the whole leaf. Each leaf is a picture of one leaf on a card folded along its midrib and curled at the
  tip (4 triangles). Pendulous species hang their shoots as strands. The count follows `HERO_BUDGET.leaf` × foliage
  density (met by the spacing of the shoots), so big crowns carry leaves a little over life size.
- **Conifers** (`heroShootLayout(skeleton)`): a side shoot every few centimetres along every live branch and branchlet,
  to either side in the branchlet's plane, each the species' single-shoot picture on a V-folded card; scale-leaved species
  hang small fans of their spray; pines keep their tufts, more of them, each drawn three ways crossed.
- Palms: the near level with half as many leaflets again. Cacti: the near level.
- `VegEngine.buildPlant({ …, detail: 'hero' })` and `veg/worker.js` pass it through (the worker transfers the buffer; the
  prototype key gains `|hero`). `VegPreview.setPlant` uploads it and `setLod(VegPreview.HERO)` shows it (a plant without
  one shows its near level there).

### Scaffold limbs (`branching.scaffold`)

`{ limbs, lift, arch, drop, tiers }` on a broadleaf (the imported species use it; absent, nothing changes): the stem runs to
`forkHeight` carrying `limbs` main limbs in turn from the crown base, each set out by where its end should be — out by the
crown's half-width × `crown.table` read by the limb's place on the stem, up by a share of the height above it (`lift`: a low
dome, a vase, a column). `arch` bows a limb over, `drop` lets the lowest descend, `tiers` gathers them in storeys. The layout
is after TreeGen Studio (MIT, © 2026 SamG-Coder and contributors).

- **Habit.** The branches off a scaffold limb go out level and hang at their ends low in a dome's crown (low `lift`), and rise
  along the limbs in a vase's (high `lift`), so the V of a vase stays open below and its crown widens upward.
- **Inner foliage** (`foliage.inner`, default 0.9 on a scaffold crown): leafy clusters along the inner length of every live
  limb and branch, from 17% of a limb's length (12% of a branch's) out, not only at the twig ends, so an open crown is full
  and deep, not a shell (at the hero level as leafy sprigs, counted at half weight against the leaf budget).
- **Pines on scaffolds.** A pine (`shoots: 'round'`) with `branching.scaffold` grows like a broadleaf from its fork, its limbs
  carrying the pine's own shoots and tufts: the stone pine's umbrella, an old Scots pine's head.
- **The open form of the hand-tuned broadleaves** (`GROWTH_FORMS.open`, `openScaffold`) sets the sugar and red maples and the
  birches out on scaffold limbs with a hint of each species' own (`preset.open`: limbs, lift, arch, drop, base, width, fork,
  table, stiffness), on a stouter stem (`OPEN_DBH`: × 1.65 broadleaf, × 1.4 conifer).

### Weeping (`branching.pendulous` ≥ 0.85)

From the end of every outer twig of a true weeper (weeping willow) a strand of up to six narrow clusters hangs straight down,
a curtain a quarter to a half of the tree's height long (longer from the outer, higher twigs), held off the ground; its length
is after TreeGen Studio's weeping shoots, h × droop × (0.17 + 0.4 r) × (0.5 + 0.52 q). Below 0.85 shoots only droop.

### Pine shoots

A pine's side shoots turn up at their ends (`branching.upturn` × 0.8 on its shoots, 0.4 on other trees'), and `foliage.flat`
(0..1) holds its shoots and tufts in the plane of the limb, so a white pine's crown reads in level layers. Tufts are drawn
`foliage.cardScale` (default 1.3) × their old size and `CARD_BUDGET.tuft` is 3,800 at the near level (1.85).

### Needle brushes (1.84)

After TreeGen Studio (MIT, © 2026 SamG-Coder and contributors): a pine shoot is a dark, dense brush of fascicles spiralling
round the twig by the golden angle, each a few needles splaying from its sheath, long needles bending out and down, the
youngest lightest. `NEEDLE_BRUSHES` in `atlas.js` holds three, painted by `paintNeedleBrush` as projections of that 3D
brush, each seen side-on and end-on:

| region | side-on (px) | end-on (px) | for |
|---|---|---|---|
| `pinelong` | 0,7680 – 512,7936 | 512,7680 – 768,7936 | long two- and three-needle pines (red, ponderosa, loblolly, pitch, Austrian…): stiff, 14 cm |
| `pineshort` | 768,7680 – 1280,7936 | 1280,7680 – 1536,7936 | short-needled pines (jack, lodgepole, Scots…): 3.5 cm, twisted, a side shoot |
| `pinesoft` | 1536,7680 – 2048,7936 | 0,7936 – 256,8192 | five-needle pines (white, sugar…): soft, drooping, blue-green |
| `gspruce` | 256,7936 – 768,8192 | 768,7936 – 1280,8192 | glaucous spruce shoot and branchlet (the white spruce pictures lifted toward silver-blue, `GLAUCOUS`) |

`PINE_TUFTS[k]` for these carries `brush: true` and the needle length it was painted at; `foliage.needle` scales the
cards. `collectBrushes` (trees.js) gives every live shoot a leading brush turned up to the light, a whorl of smaller
laterals round it and older brushes back along `foliage.life`; up close a brush is two crossed side cards and an end-on
card at its centre (three sides at the hero level), at middle distance one side and the end, far off one side. Pines'
mid and far levels lay their mass as clumps where the brushes are (`broadleafCore`), not a smooth cone. The older
`rpine`/`wpine`/`jpine` tuft regions stay in the atlas, unused.

`tools/import-treegen.mjs` takes each imported pine's needle length from TreeGen Studio's table (`NEEDLE_MM`): five-needle
pines get `pinesoft`, needles of 8 cm or more `pinelong`, shorter `pineshort`, and `foliage.needle` the real length.
Glaucous spruces draw `gspruce`. Scale-leaved conifers (*Thuja*, *Chamaecyparis*, *Juniperus*, *Platycladus*) are
narrowed to dense dark columns, and US conifers with no region listed (eastern redcedar, Atlantic white cedar) are imported.

**1.85.** A brush near is two cards (its side and its end), at middle distance and far one: `CARD_BUDGET.tuft` is 3,800 and a
pine's twigs at the near level are held to `NEAR_WOOD_PINE` (4,000) triangles, so the triangles go to foliage. Brushes grow
with the tree (× 1.5 by 22 m). The bloom (`GLAUCOUS`) reaches past the spruces: `gfir` (balsam fir pictures at half size,
1792,7936 – 2048,8064 and 1280,7936 – 1792,8192; white and noble fir) and `gcedar` (the cedar spray at 3/8 size,
512,7488 – 896,7680, beside the last single leaves; Rocky Mountain juniper). The cedar spray itself is darker and duller
(`CEDAR_TONE`). The importer's fit is frozen (`KFIX` in `tools/import-treegen.mjs`): retuning a hand species no longer moves
every import; the report's `refit` shows what a fresh fit would give. The Scots pine grows as the red pine does (a full
rounded head) under short brushes; an imported pine's brush follows its needle length, whatever pine it grows as.

**1.86.** `render.tone` (default 1) scales a species' foliage brightness, where recolouring keeps the picture's: it rides in
`treeMaterial().recolor[3]` as whole hundredths above 1 (tone 0.66, strength 0.35 → 66.35), and the four plant shaders
(`veg/preview.js`, `app.js`, `planetview.js`; `vegapp.js` for the baked GLB texture) read a value over 1.5 so. Arborvitae and
junipers take 0.66, false cypresses 0.82, the Scots pine 1.15, silver pines 1.25, hemlock 0.85, jack pine 1.1.
`foliage.core` (near level, brush pines) fills a dense head's bare middle (the Scots pine). A hand conifer may set
`openConifer: { base, width }` for its open-grown form (the red pine keeps a narrow oval). Spruce and fir hero shoots keep
nearer the level as their branchlets sag. Every conifer's near twigs are held to 4,000 triangles, and the importer thins a
whorled conifer only when its wood crowds out the shoots (`woodOver`), not whenever the whole passes a budget the generator
already keeps (big firs had come out with whorls 1.8 m apart). Short-needled five-needle pines draw `pineshort`; a brush is
never under 0.32 of its picture's needle length (a bristlecone's 24 mm needles had made it look bare).

### Species presets

| Id | Species | Architecture | What makes it itself |
|---|---|---|---|
| `rspruce` | Red Spruce (*Picea rubens*) | whorls of 4–6 + interwhorl branches | narrow conical crown, branches droop then turn up, bottle-brush shoots, persistent dead stubs |
| `bfir` | Balsam Fir (*Abies balsamea*) | regular whorls | narrow pyramidal crown and spire top, level branches, flat cupped sprays, smooth grey bark |
| `wpine` | Eastern White Pine (*Pinus strobus*) | widely spaced whorls of 3–5, many missing | irregular layered crown that flattens with age (weak apical dominance), long upswept limbs, soft blue-green five-needle tufts held level |
| `rpine` | Red Pine (*Pinus resinosa*) | whorls of 4–6 | straight, clean, orange-plated bole that prunes itself; rounded crown of stout upturned limbs; long stiff two-needle brushes held up at the branch ends |
| `jpine` | Jack Pine (*Pinus banksiana*) | several small whorls a year, many missing | often crooked and open, dead branches held for decades; short twisted yellow-green needles on much-branched shoot ends; the driest, poorest sites |
| `hemlock` | Eastern Hemlock (*Tsuga canadensis*) | **alternate**, not whorled | broad cone, drooping branches with pendulous tips, nodding leader, short two-ranked needles |
| `bspruce` | Black Spruce (*Picea mariana*) | short whorls | very narrow spire, skirt of low branches, dense "club" near the top |
| `wspruce` | White Spruce (*Picea glauca*) | whorls of 4–6 | broader cone, crown low on the stem, bluish foliage |
| `tamarack` | Tamarack (*Larix laricina*) | open whorls, many missing | airy, irregular, light green; golden in autumn (deciduous conifer) |
| `smaple` | Sugar Maple (*Acer saccharum*) | decurrent, **opposite** | clear bole to ~half its height, steep ascending limbs, rounded crown, orange in autumn |
| `rmaple` | Red Maple (*Acer rubrum*) | decurrent, **opposite** | oval crown, two or three codominant stems, three-lobed leaves, scarlet in autumn |
| `ybirch` | Yellow Birch (*Betula alleghaniensis*) | decurrent, alternate | broad irregular crown, crooked branching, bronze bark, golden autumn |
| `wbirch` | White Birch (*Betula papyrifera*) | weakly decurrent, alternate | slender stem, open narrow crown, white bark, finer twigs |

Heights per stage (metres) are in `TREE_PRESETS[id].height`. DBH follows height by allometry
(DBH ∝ H^1.35 from the species' mature size) unless overridden.

### Growth stages

`sapling` (crowned to the ground, one branch order fewer) · `juvenile` · `mature` · `senescent` (higher crown
base, thicker stem, more dead limbs, sparse foliage, often a broken top).

### Growth forms (`GROWTH_FORMS`, option `form`)

How the tree grew where it stands, applied after the stage and before the user's overrides: `forest`
(stand-grown, the default) · `open` (crown nearly to the ground, wider, stouter) · `spire` (conifers: narrow,
drooping, dense stands) · `suppressed` (understorey: short sparse crown high on a wandering stem, thinner) ·
`slender` (broadleaves: long bole, small high crown) · `forked` (broadleaves: low fork into co-dominant stems) ·
`crooked` (sweeping, leaning, irregular). `formsFor(type)` lists the ones that apply. The open form of a broadleaf is set
out on scaffold limbs (above); an imported species (`openGrown: true`) is already open-grown and is left as it is. A plant's form is part of
its prototype key and is stored with an edit or an added plant.

### Tree parameter schema (`TREE_SCHEMA`)

Paths into the resolved parameters. An override wins over the preset, the stage and the random envelope.

| Key | Meaning | Unit |
|---|---|---|
| `heightM` | height of this prototype | m |
| `trunk.dbh` | diameter at breast height (1.3 m) | m |
| `trunk.taper` | taper exponent (radius ∝ (1 − h)^taper) | – |
| `trunk.flare` | root flare at the base | – |
| `trunk.buttresses`, `trunk.buttress` | buttress ridges at the base: how many, and how strong (0 = none) | –, 0–1 |
| `trunk.roots`, `trunk.rootLength` | surface roots: how many, and how far they run | –, m |
| `bark.scale` | size of the bark's pattern (× the 0.8 m tile; not in the panel) | × |
| `trunk.curvature`, `trunk.irregularity` | sweep and wander of the stem | 0–1 |
| `trunk.lean` | lean off vertical | ° |
| `crown.base` | branch initiation (live-crown base) height | × height |
| `crown.width` | crown diameter | × height |
| `crown.asymmetry` | one-sided crown (light) | 0–1 |
| `branching.internode` | whorl / node spacing (conifers) | m |
| `branching.childDensity.1` | branching frequency | per m |
| `branching.lengthRatio.1` | branch length relative to the parent | – |
| `branching.inclBase`, `branching.inclTop` | lower and upper branch angle from vertical (conifers) | ° |
| `branching.childAngle.1` | branch inclination off the parent | ° |
| `branching.droop`, `branching.upturn` | weight droop and tip upturn | 0–1 |
| `branching.apical` | apical dominance (1 = single leader to the top) | 0–1 |
| `branching.forkHeight` | where the stem divides (broadleaves) | × height |
| `branching.radiusRatio` | branch thickness relative to the parent (only with `wood.physics` off) | – |
| `wood.physics` | thickness from the pipe model and sag under load (below); `false` keeps the shape-only skeleton | – |
| `wood.evenness` | pipe-model exponent above Leonardo's 2 (0 = area kept through every fork, 1 = Murray's 3: slimmer trunk, heavier twigs) | 0–1 |
| `wood.stiffness`, `wood.leafLoad`, `wood.stiffExp` | wood stiffness and foliage weight (× the species' own), and how fast stiffness rises with radius | ×, ×, – |
| `branching.mortality` | missing and dead branches | 0–1 |
| `branching.gnarl` | branch irregularity | – |
| `foliage.density`, `foliage.needle`, `foliage.leaf` | foliage density, needle length, leaf size | –, m, m |
| `variation` | randomization strength of the individual envelope | 0–1 |

## Ferns

Built as the plant is built:

```
Fern
 └── crown / rhizome   (a vase-shaped crown, a creeping rhizome with tufts, or fronds scattered singly)
      └── frond        (stipe → rachis, an arching curve with a slow twist)
           └── pinna   (placed by the blade outline; opposite or alternate; curling)
                └── pinnule / lobe   (or a further division for bi- and tri-pinnate blades)
```

Every lobe is real geometry. Species differ in their **geometry rules**:

- the blade outline: `oblanceolate`, `bothEnds`, `lanceolate`, `deltoid`, `triangle`;
- the division: pinnatifid (lobes on a winged costa), `lobed` (once-pinnate with wavy margins), `tripinnate`;
- the crown type;
- the blade tilt;
- the fertile fronds.

| Id | Species | Rules |
|---|---|---|
| `ostrich` | Ostrich Fern (*Matteuccia struthiopteris*) | upright shuttlecock crown; oblanceolate blade, pinnae dwindling gradually to the base; stiff brown fertile fronds with pod-like pinnae |
| `nyfern` | New York Fern (*Parathelypteris noveboracensis*) | creeping rhizome in tufts; delicate blades tapering to **both** ends; yellow-green |
| `cinnamon` | Cinnamon Fern (*Osmundastrum cinnamomeum*) | large erect crown; woolly tufts at the pinna bases; separate erect cinnamon fertile spikes (spring–summer) |
| `sensitive` | Sensitive Fern (*Onoclea sensibilis*) | fronds arise singly; long stipe, broad deltoid blade of few, broad, wavy-lobed pinnae; **winged rachis**; beaded fertile stalks |
| `bracken` | Bracken (*Pteridium aquilinum*) | scattered fronds; tall stipe carrying a broad triangular, **tri-pinnate** blade held nearly horizontal |
| `interrupted` | Interrupted Fern (*Claytosmunda claytoniana*) | arching vase; on some fronds, two to five pairs of brown fertile pinnae "interrupt" the middle of the blade |

Stages: `fiddlehead` (spring croziers and part-unfurled fronds) · `juvenile` · `mature` · `senescent` (autumn
colour, flopping fronds). Seasons (`spring`, `summer`, `autumn`) choose colours and whether fertile fronds are
present.

### Fern parameter schema (`FERN_SCHEMA`)

`frond.count`, `frond.length` (m), `frond.width` (× length), `frond.stipe` (× length), `frond.arch` (rachis
curvature), `frond.incl` (°, from vertical), `frond.inclSpread` (°), `pinna.pairs`, `pinna.angle` (°),
`pinna.lobes` (pinnule count), `pinna.curl`, `detail` (pinnule detail), `symmetry`, `scale`, `variation`.

The near level is fitted to a triangle budget by lowering the *effective* pinnule detail (reported as
`params.effectiveDetail`). Frond and pinna counts are never reduced.

## Ecology

**`TerrainSampler`** describes a site. The host gives `height(x, z)`; slope, aspect (northness), and
topographic position (height above the mean of a 15 m ring) are derived from it. Optional layers are used
when the host has them:

| Layer | Meaning |
|---|---|
| `moisture` | 0 dry … 1 saturated |
| `canopy` | canopy height (m) |
| `distWater` | distance to water (m) |
| `dtw` | depth to water (m) |
| `water` | open-water mask |
| any other | e.g. land cover, wetland polygons, soils |

**A layer the host does not have is absent**, never invented. `inputs()` lists what a run used and where each
input came from. Without a moisture layer, an optional **terrain-position proxy** is used (hollows and flats
wetter, ridges and steep slopes drier). It is labelled as a proxy everywhere and is never treated as evidence
of a wetland.

**Suitability** is a weighted geometric mean of trapezoidal response curves per species (`HABITAT`). A missing
variable is neutral for every species. These are **simplified demonstration rules, not predictive habitat
models**. Examples: ostrich fern favours moist, sheltered stream sides; black spruce favours wet flats; white
pine favours dry, convex ground, red pine drier sandy ground and jack pine the driest, poorest, most open sites; hemlock favours cool hollows and ravines.

**Communities** (`COMMUNITIES`) each define:

- canopy, understorey and ground layers: species composition, density per hectare, and a stage mix;
- spatial structure: cluster scale, clustering, gap frequency;
- site preferences.

The communities are: Acadian mixed forest · Red Spruce–Balsam Fir · Hemlock · Mixed hardwood · Forested
swamp · Riparian forest · Fern-rich understorey · the demonstration assemblage. `community: 'mosaic'` chooses
a community at each place by its site. A community defined by an input the site lacks (riparian forest
without any water layer) is not guessed at.

**Placement** is a *global jittered lattice*, one per stratum (canopy 3.2 m, understorey 2.6 m, ground
0.95 m pitch). A cell's fate is a pure function of `(seed, stratum, i, j)` and the environment at its point:

- its jittered position;
- acceptance by density × spatially correlated clustering × gaps × site fit;
- species by composition × suitability;
- stage, height, variant, rotation.

Canopy and understorey are thinned by **dominance**: a stem is dropped when a taller neighbour stands within
its crown radius. That test reads the neighbour's own cell evaluation, so it is order-independent too. A cell
belongs to the chunk containing its origin, so chunks partition the lattice exactly. Consequences:

- a chunk generated in any order, or streamed out and back in, is identical;
- a plant's id (`canopy:i:j`) is stable, which is what user edits are keyed by;
- *Regenerate area* gives the cells in a rectangle their own seed, and nothing outside it changes.

**LiDAR canopy constraint.** With a canopy height model (DSM − DTM), canopy trees stand only where it shows
canopy (≥ 5 m), at its measured height, with the stage following from that height. The understorey thins
under dense canopy.

## Engine

`VegetationEngine({ sampler, config, storage, terrainKey, onEvict })`:

- `plantsNear(x, z, { viewDistance, maxChunks })` returns the placements in view (32 m chunks, nearest first),
  with edits applied and capped at `maxInstances` (canopy and nearest kept first).
- `pack(plants)` groups them by prototype into `[x, y, z, height, yaw, c1, c2, lean]` instance arrays. `y` comes
  from `sampler.renderHeight` (the renderer's own surface, vertical exaggeration included) with a small sink.
- `PrototypeLibrary` is bounded and least-recently-used. A forest reuses a few variations per species and
  stage (`variants`) instead of unique geometry per tree. Evicted prototypes call `onEvict` so the host frees
  GPU buffers.
- Edits are stored per terrain (`EditStore`, `veg.edits.<terrainKey>`) as **procedural parameters**:
  overrides by id (deleted, x, z, height, yaw, seed), user-added plants (species, stage, seed, parameters,
  position) and regenerated regions. Geometry is never stored.

## GLB export

`exportPlant(plant, material, { lod })` writes one plant. `exportSelection(items)` writes a bounded selection
(≤ 400 plants) with one node per plant and one shared mesh per prototype. The output is:

- metres, Y up, origin at the plant base;
- a root node per plant with *Stem and branches* and *Foliage* children (ferns have foliage only: their
  stipes are leaf tissue);
- *Bark*, *Deadwood*, *Foliage cards* and *Foliage* (double-sided) materials. The cards carry the foliage
  texture: the species' atlas region cropped and embedded as a PNG (`opts.texture(rect, material)` paints it —
  the page passes one that bakes in the season's colour), alpha-masked at 0.5, card UVs remapped into the crop.
  Without a painter (headless) the cards export as opaque average colour;
- per-vertex `COLOR_0` on the other foliage (crown masses, fronds), divided by the material's base colour, so
  viewers that ignore vertex colours still show green leaves;
- species, seed, stage, generator version and every parameter in `extras`.

Validated with the Khronos glTF Validator: no errors or warnings.

## Tests

```bash
npm test                         # node:test suites: generators, ecology, engine, edits, export
node test/drive-paint.mjs out/   # with Playwright: the stand's structure, driving the truck, painting biomes
node test/drive-app.mjs out/     # the app in Chromium: demo scene, streaming, selection, editing, exports
```

## Simplifications and limits

- **Not a habitat model.** Suitability curves and community preferences are simplified demonstration rules.
  Species placement is plausible, not predicted. Species are not observed from any inventory.
- **Foliage is textured cards, not individual needles or leaves.** A crown is a few thousand painted sprays or
  leaf clusters over a crown mass — the established real-time technique, and what lets a forest of them draw.
  Up close a card can be seen edge-on; individual needles or leaves everywhere would cost hundreds of thousands of
  triangles per tree.
- **Species within a growth form share generators.** All conifers use one excurrent grower and all
  broadleaves one decurrent grower, with species rules (arrangement, crown profile, droop, fork, foliage
  kind) and their own painted foliage (in the atlas: a shoot and a branchlet for each spruce, the fir, hemlock and tamarack, a shoot tip and a branch end for each pine, and the broadleaf clusters).
- **One terrain square.** The explorer loads a single square (250 m – 2 km), not streamed terrain tiles.
  The engine still places and streams by 32 m chunks around the camera, so it is ready for tiled terrain:
  chunk ids depend only on world position.
- **Level 3 (landscape distance)** is plain distance culling at the vegetation view distance. Beyond it the
  explorer's ground cover and fog carry the landscape.
- **Frustum ordering** is a generous view cone, re-sorted when the view turns about 7°. Shadows are still
  cast by plants outside the view.
- **Wind** is the explorer's existing GPU vertex sway (trunk sway, leaf and frond flutter). Switching it off
  removes it; it has no separate cost setting.
- **WebGL 2** is required, as for the rest of the explorer. There is no WebGPU path.
