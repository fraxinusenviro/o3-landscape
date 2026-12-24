# Textures

The images in this folder itself are from [Poly Haven](https://polyhaven.com) and are **CC0** (public domain); no attribution is required. They were resized to 512 × 512 and re-encoded (the land-class surfaces from the 1k diffuse maps). The subfolders have their own origins: `conifers/` (original renders, below) and `bark/` and `leaves/` (baked with TreeGen Studio's painters, MIT, at the end).

| File | Poly Haven asset | Notes |
|---|---|---|
| `bark_spruce.jpg` | `pine_bark` | |
| `bark_maple.jpg` | `bark_brown_02` | the texture ez-tree ships as its "oak" bark |
| `bark_dead.jpg` | `bark_willow_02` | desaturated and lightened to read as weathered, barkless wood; ez-tree's "willow" bark |
| `bark_smooth.jpg` | `tree_bark_03` | used for balsam fir |
| `ground_litter.jpg` | `forest_leaves_04` | |
| `ground_moss.jpg` | `forest_leaves_02` | |
| `ground_grass.jpg` | `forrest_ground_01` | |
| `ground_rock.jpg` | `mossy_rock` | |
| `ground_mud.jpg` | `mud_forest` | |
| `ground_needles.jpg` | `forrest_ground_03` | needle litter, coniferous stands (tinted darker in the shader) |
| `ground_gravel.jpg` | `Gravel035` | unpaved roads, shores, beaches; from ambientCG, with its relief in `ground_gravel_n.jpg` (below) |
| `ground_asphalt.jpg` | `clean_asphalt` | paved roads |
| `ground_lawn.jpg` | `leafy_grass` | fields, meadows, yards |
| `ground_heath.jpg` | `withered_grass` | blueberry barrens (tinted red-brown in the shader) |
| `ground_urban.jpg` | `ground_grey` | urban hardstanding |
| `ground_sand.jpg` | `sand_03` | sand beaches, painted water beds (warmed and brightened) |
| `ground_cobble.jpg` | `dry_river_pebbles` | cobble beaches, rock outcrops |
| `ground_burnt.jpg` | `burned_ground_01` | burnt forest |
| `ground_rockface.jpg` | `rock_face_03` | steep rock faces, projected from the side; desaturated toward grey and given a little contrast |
| `road_asphalt.jpg` | `asphalt_02` | paved road surface (Road Studio), laid along the road at 3 m |
| `road_chipseal.jpg` | `gravel_stones` | chip seal surface, 2 m |
| `road_gravel.jpg` | `gravel_road` | gravel road surface and shoulders, 2 m (greyed in the shader: the photograph is a red crushed stone) |
| `road_dirt.jpg` | `dirt` | earth tracks, 2 m |
| `road_concrete.jpg` | `asphalt_06` | curb and gutter, 3 m (a fresh, fine surface that reads as poured concrete) |
| `road_sidewalk.jpg` | `concrete_floor_03` | sidewalks, 2.5 m (a broom finish; the slab joints are drawn) |
| `ground_lichen.jpg` | — | reindeer lichen (Cladonia) mats: not a photograph, generated (a field of small pale grey-green cushions) |

The bark photographs carry their scanned relief as well: `bark_*_h.jpg` are the same assets' displacement maps (512 × 512, grey), and `bark_*_n.jpg` their normal maps (512 × 512), used for the relief of stems and limbs (the height where a bark has no normal map). Most of the ground surfaces have their scanned relief in `ground_*_n.jpg` (see the end); where one has none (lichen, lawn, asphalt, urban), its relief is derived from the image's brightness when it is loaded.

Birch bark is not a photograph: no CC0 birch bark was found on Poly Haven or ambientCG (the birch barks on other sites are licensed for non-commercial use or forbid redistribution, so they cannot be shipped here), and it is drawn in code — white birch with lenticels, branch scars and peeled patches, yellow birch bronze-gold and shredding.

## The ground's scanned relief

`ground_{grass,heath,litter,needles,rock,sand,mud,rockface,cobble,moss,burnt}_n.jpg` are the normal and displacement maps of the same
Poly Haven assets as the photographs above (CC0), 512 × 512, laid out as those below: red and green the normal's x and y, blue the
height, with most of the broad swell taken out of the height so that no repeat shows. Packed by `../tools/build-ground-relief.py`. How
strongly each leans is `SCANS` in `../naturekit.js`.

## Building materials and gravel with relief

`build_*.jpg` are the walls, roofs and paving of buildings and streets (`../buildings.js`), and `ground_gravel.jpg` the gravel. Each has
its scanned relief in `*_n.jpg`: red and green the normal's x and y, blue the height. All are **CC0**, from [Poly Haven](https://polyhaven.com)
or, where the name begins with a capital, [ambientCG](https://ambientcg.com); packed to 512 × 512 by `../tools/build-materials.py`, which
evens out their broad light and dark so that no repeat shows.

| File | Asset | Used for |
|---|---|---|
| `build_siding.jpg` | `WoodSiding009` | clapboard walls |
| `build_shakes.jpg` | `roof_slates_02` | cedar shakes |
| `build_brick.jpg` | `large_red_bricks` | brick walls and works buildings |
| `build_plaster.jpg` | `plastered_wall` | stucco and render |
| `build_concrete.jpg` | `concrete_wall_008` | concrete walls, slabs, stacks and sidewalks |
| `build_stone.jpg` | `white_sandstone_bricks_03` | cut stone walls and quoins |
| `build_metal.jpg` | `corrugated_iron_02` | metal siding, roofs and containers |
| `build_shingle.jpg` | `grey_roof_01` | shingled roofs |
| `build_clay.jpg` | `clay_roof_tiles_02` | clay tile roofs |
| `build_slate.jpg` | `grey_roof_tiles_02` | slate roofs |
| `build_flatroof.jpg` | `tarred_gravel` | flat roofs, asphalt and yard gravel |
| `build_paving.jpg` | `concrete_pavement` | paved ground |

## Scanned leaves

`leaves_*.png` are sprite sheets cut from [ambientCG](https://ambientcg.com) leaf atlases, **CC0** (public domain), by
`../tools/build-leaf-sprites.py`: each leaf cropped to its outline and stood petiole-end down in a 128 × 184 cell. The foliage
atlas (`../veg/atlas.js`) hangs them on its painted twigs in place of drawn leaves.

| File | ambientCG asset | Used for | Notes |
|---|---|---|---|
| `leaves_maple.png` | `LeafSet010` | sugar maple | four leaves |
| `leaves_redmaple.png` | `LeafSet027` | red maple | seven leaves; scanned in autumn colour, so recoloured to a summer green keeping their own veining and blotches (the season's colour is applied by the renderer) |
| `leaves_birch.png` | `LeafSet014` | white and yellow birch | six ovate, doubly serrate leaves |

The scans are of leaves of these FORMS; ambientCG does not name the species, and they are not claimed to be the Acadian
species they stand in for. No suitable CC0 scans of spruce, fir, hemlock, pine or tamarack shoots were found (ambientCG's
needle set is a cypress-like spray); the conifers have rendered pictures of their own instead (below).

## Conifer pictures

`conifers/` holds the conifers' foliage pictures: for each spruce, balsam fir, hemlock and tamarack a single shoot
(`*_shoot.png`, 512 × 256) and a whole branchlet (`*_branchlet.png`, 1024 × 512); for each pine a shoot tip (`*_tip.png`)
and a branch end (`*_end.png`), 682 × 512. Each has a depth map (`*_depth.png`, grey, white nearest the viewer). They are
original procedural 3D renders (orthographic, from above) made for the project by its consultant to the atlas brief
("OZONE conifer foliage cards", first pass, v1), with no third-party imagery; supplied at twice this size and reduced to the
atlas regions' size (box filter on premultiplied alpha; depth averaged over the covered pixels). The foliage atlas
(`../veg/atlas.js`, `CONIFER_PICTURES`) draws them in place of its painted conifer pictures, darkened to the painted
pictures' brightness; a picture that cannot be read is painted.

## Baked bark tiles and leaves (TreeGen Studio's painters)

`bark/` and `leaves/` are **not** Poly Haven or ambientCG images and are not CC0. They were generated by
`../tools/bake-treegen-textures.mjs` from the procedural painters of [TreeGen Studio](https://github.com/SamG-Coder/ProcThreeTree)
(`threejs-tree-gen` 2.17.3: `src/maps.js` `generateMaps` — `src/bark.js`, `src/bark-patterns.js`, its leaf painter and
`src/leaf-design.js`), which is under the **MIT** licence, Copyright (c) 2026 SamG-Coder and contributors. The painters were run
once, offline, in Node; what they painted is shipped as images. None of the library's code (and no three.js) is part of the
app. Each folder's `bake.json` is the bake's own record.

`bark/<id>.webp` is a 512 × 512 tiling bark, `bark/<id>_h.webp` its relief (grey, white highest). Each was painted from one of
their species' recipes with the bark colour replaced by a neutral grey (and little lichen), so that a tile takes each species'
own colour from its tint, and with their baked cavity shading multiplied in. They are layers 7 onward of the renderers' bark
texture array (`../veg/atlas.js` `BARK_TILES`), after the seven above; a tile that cannot be read is replaced by one of those
seven, brought to the tile's average colour.

| File | Painted from their recipe | Their bark family | Used for |
|---|---|---|---|
| `bark/furrowed.webp`, `bark/furrowed_h.webp` | English Oak | furrowed | oaks, poplars, basswood, Douglas fir |
| `bark/plate.webp`, `bark/plate_h.webp` | Scots Pine | plate | pines, larches, old cherries |
| `bark/scaly.webp`, `bark/scaly_h.webp` | Norway Spruce | scaly | spruces, true cedars |
| `bark/smoothbark.webp`, `bark/smoothbark_h.webp` | American Beech | smooth | beech, hornbeam, holly, serviceberry |
| `bark/lenticel.webp`, `bark/lenticel_h.webp` | Southern Magnolia | lenticel | cherries, aspens, rowans, young maples, magnolias |
| `bark/shaggy.webp`, `bark/shaggy_h.webp` | Shagbark Hickory | shaggy | hickories, silver maple, white oak |
| `bark/fibrous.webp`, `bark/fibrous_h.webp` | Western Redcedar | fibrous | redwoods, cypresses, junipers, arborvitae |
| `bark/ringed.webp`, `bark/ringed_h.webp` | Coconut Palm | ringed | palms |
| `bark/mottled.webp`, `bark/mottled_h.webp` | American Sycamore | lace | planes and sycamore, lacebark pine, strawberry tree |
| `bark/cork.webp`, `bark/cork_h.webp` | Cork Oak | cork | cork oak, hackberry, bur oak |
| `bark/reticulate.webp`, `bark/reticulate_h.webp` | White Ash | diamond | ashes, walnuts, elms, red oaks, willows |
| `bark/block.webp`, `bark/block_h.webp` | Black Tupelo | block | tupelo, persimmon, dogwood, old pines |

`leaves/<id>.png` is a sprite sheet of leaves (128 × 184 cells, each leaf standing stalk-end down, like the scanned sheets
above): their leaf map's four variants of one species' leaf, painted in one summer green, cut out, given the blade's real
proportions (their map stretches every leaf to a square) and turned stalk-down. The foliage atlas hangs them on its painted
twigs in place of its drawn leaves (`../veg/atlas.js` `LEAF_ART`); a sheet that cannot be read leaves the drawn leaves.

| File | Painted from their recipe | Leaves | Used for |
|---|---|---|---|
| `leaves/oak.png` | English Oak | 4 | white-oak-group oaks (round lobes) |
| `leaves/redoak.png` | Northern Red Oak | 4 | red-oak-group oaks (pointed, bristle-tipped lobes) |
| `leaves/ash.png` | White Ash | 4 | ashes, walnuts, hickories, rowans, locusts (the whole pinnate leaf) |
| `leaves/willow.png` | Black Willow | 4 | willows, and other lance leaves |
| `leaves/round.png` | Quaking Aspen | 4 | aspens, poplars, lindens, redbud |
| `leaves/palmate.png` | Horse Chestnut | 4 | horse chestnuts and buckeyes (the whole palmate leaf) |
| `leaves/elm.png` | American Elm | 4 | elms, zelkova, hackberry, chestnut (new spray) |
| `leaves/magnolia.png` | Southern Magnolia | 2 | magnolias and other large entire leaves (new spray) |
| `leaves/tulip.png` | American Tulip Tree | 4 | tulip trees (new spray) |
| `leaves/ginkgo.png` | Ginkgo | 4 | ginkgo (new spray) |

The licence these images' generator is used under:

```
MIT License

Copyright (c) 2026 SamG-Coder and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
