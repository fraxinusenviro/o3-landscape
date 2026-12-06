# Textures

All images here are from [Poly Haven](https://polyhaven.com) and are **CC0** (public domain); no attribution is required. They were resized to 512 × 512 and re-encoded (the land-class surfaces from the 1k diffuse maps).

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
| `ground_gravel.jpg` | `gravel_floor_02` | unpaved roads, shores, beaches |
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

The bark photographs carry their scanned relief as well: `bark_*_h.jpg` are the same assets' displacement maps (512 × 512, grey), and `bark_*_n.jpg` their normal maps (512 × 512), used for the relief of stems and limbs (the height where a bark has no normal map). The ground surfaces ship colour only; their relief is derived from each image's brightness when it is loaded.

Birch bark is not a photograph: no CC0 birch bark was found on Poly Haven or ambientCG (the birch barks on other sites are licensed for non-commercial use or forbid redistribution, so they cannot be shipped here), and it is drawn in code — white birch with lenticels, branch scars and peeled patches, yellow birch bronze-gold and shredding.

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
