# Pigeon City: art brief for Codex

Pigeon City 2.9.0 has a story, *The Order of the Returning Wing*. Every object and person in it is first drawn in code
(`games/pigeoncity/shapes.js`), so the game works without any of this. Each item below replaces one of those drawings or adds a
picture. **They are in order of how much they would improve the game; each stands alone, so stop anywhere.**

**Deliver:** only new files under `games/pigeoncity/art/`, on a branch of their own named `codex/pigeon-art`. Please change no code, and
do not touch `sw.js`, `version.js` or any `.js` file: the wiring in is done separately. Add `games/pigeoncity/art/CREDITS.md` with, for each file, how
it was made and its licence. Everything must be original, or CC0 / CC-BY with the author named. Nothing taken from another game or film.

## The look

Ancient pigeon worship under an ordinary modern city: solemn, slightly funny, never gory. Weathered granite, black basalt, oxidised copper
(green), aged brass, white-stained stone, candle wax, amber light. Motifs: concentric circles, a pigeon's eye, wings, spirals, seven-pointed
stars, two overlapping circles. No real religion's symbols, no real people, no brand names, no words in the pictures unless asked for below.

Colours of the game's screens: ink `#10242b`, gold `#ffd166`, bone `#f2efe6`, teal `#8fe0d0`, orange `#ff9d76`.

## 1. The Order, five figures (3D)

`art/order.glb`: one file, five separate meshes named `initiate`, `keeper`, `sentinel`, `seven`, `archon`.

| Mesh | Who |
|---|---|
| `initiate` | Ordinary person in a grey hooded sweatshirt, hood up, jeans, trainers; a small silver feather pin. Face in shadow |
| `keeper` | Dark floor-length hooded robe, brass stole, half-mask of brass with a short beak |
| `sentinel` | Near-black robe, full white pigeon mask (blank, round amber eyes, short beak) |
| `seven` | Deep red robe, white mask, crown of seven thin brass spikes |
| `archon` | White mantle of layered feathers to the floor, smooth white mask with no features at all |

- Metres, y up, feet at the origin, facing **+z**, 1.75 to 1.95 m tall.
- Standing straight, arms hanging about 25° away from the body, fingers relaxed: they are given a skeleton afterwards, as the citizens were.
- At most 6,000 triangles each. One 1024 × 1024 base-colour texture each (JPEG), and nothing else needed. Opaque; no alpha hair or cloth.
- **No staffs in their hands.** One staff as a sixth mesh, `staff`: 2.4 m, dark wood, a brass ring at the top with an amber bead in it; origin at its foot.

## 2. Pictures of what one finds (2D)

`art/things.webp`: a single sheet, 6 columns × 5 rows of 256 px cells (1536 × 1280), transparent ground, quality about 85.
Each object is centred with 20 px clear all round, seen from slightly above, lit from the upper left, painted like a museum catalogue plate. In this order, left to right, top to bottom:

1. battered brass key 2. old snapshot of a figure before a doorway (face not readable) 3. folded street map 4. silver feather 5. brass survey marker disc 6. white feather
7. curved slice of an engraved brass disc 8. teal municipal access card 9. broken compass, needle askew 10. black obsidian egg 11. glass pigeon eye, amber 12. tracing-paper city plan
13. typed list with a paperclip 14. sepia archive photograph 15. complete engraved brass disc of a city 16. stone with a spiral cut in it 17. tiny porcelain pigeon 18. cream-coloured egg with a faint glow
19. sealed green jar with a blank label 20. brick with a blank paper label 21. laminated photo of a long-haired man (blurred) 22. newspaper clipping 23. missing-person notice 24. handful of crumbs
25. seeded loaf 26. half an egg sandwich 27. traffic cone 28. single yellow rubber boot 29. bent spoon 30. set of dentures

Text on papers should be illegible scribble.

## 3. Plates for the casebook and the endings (2D)

Each `art/plate-<name>.webp`, 1200 × 800, quality about 80, under 180 kB. Style: hand-coloured etching on old paper, one light source, quiet lower third (text may lie over it).

| Name | What |
|---|---|
| `eye` | The Blind Observatory: a green copper dome on a wooded hill, its brass telescope pointing down at the city |
| `feather` | The Memorial Gardens: twelve standing stones round a tall white feather of stone |
| `spiral` | The Spiral Stair: a stone stair winding round a black column, in the open air, leading nowhere |
| `vessel` | The Drowned Chapel: roofless, by a river, a pool in the nave with a mosaic city under the water |
| `crown` | The Abandoned Exchange: seven columns, one of them brass, and a door that is only a front |
| `mirror` | The Twin Towers: two narrow stone towers, exactly alike, a white bird on one, a black one on the other. Old and squat, not skyscrapers |
| `wing` | The Great Aviary: a huge copper cage with its door off, a stone bird with raised wings inside |
| `nest` | The First Nest: an enormous nest of beams on a small island, a tiny complete city lying in it |
| `rookery` | Night: hooded people round a three-metre granite pigeon, all turning to look at us |
| `end-keeper`, `end-return`, `end-cartographer`, `end-forgetting`, `end-ascension` | A closed door with a robe on a hook · a sky filled with rising pigeons like one wing · hands lifting a street out of a model city · an empty bench on a clear morning, one phone lit · the city from high above, seen past white wing-tips |

## 4. The white pigeon (3D)

`art/pigeon.glb`: a white feral pigeon, dark red eyes, pink feet; 0.33 m long; metres, facing +z, origin on the ground between the feet. At most 2,500 triangles, one 512 texture.
Four separate static meshes rather than an animation: `stand`, `peck` (head down), `up` (flying, wings raised), `down` (flying, wings lowered).
Also `goose`: a Canada goose, 0.95 m, standing, plainly unimpressed. Also `grey`: the `stand` pose in ordinary city-pigeon grey.

## 5. The great stones (3D)

One file each, `art/site-<name>.glb`. Metres, y up, origin on the ground at the middle, **the front (where one walks in) toward +z**. At most 12,000 triangles. Up to two 1024 textures.
Must stand on level ground within the circle given; the paving may reach the edge. Leave the way in open, as one walks inside.

| File | Fits in a circle of | Notes the game depends on |
|---|---|---|
| `site-statue` | radius 1.5 m, 3 m tall | A granite pigeon, worn, white-stained, amber eyes: used at all the temples |
| `site-totem` | radius 1 m, 5 m tall | Four stacked carved drums and a small white bird on top |
| `site-eye` | radius 12 m | Dome open toward +z; telescope in the middle no wider than 1.2 m at its foot |
| `site-feather` | radius 12 m | Central feather 6.5 m tall; twelve stones at 9.4 m from the middle |
| `site-spiral` | radius 12 m | Everything solid within 2.6 m of the middle: one walks round it |
| `site-vessel` | radius 12 m | Leave clear for three valves, 1 m across, at x, z = (−9.4, −2), (9.4, 0.5), (−7.2, 6.4) |
| `site-crown` | radius 12 m | Building behind z = −5; open floor before it |
| `site-mirror` | radius 12 m | Two towers at x = ±7.6, each within 3 m × 3 m; nothing between them |
| `site-wing` | radius 12 m | Ribs at 10.8 m with gaps of 3 m or more, **open at the top** (one flies in); bird in the middle within 3 m |
| `site-nest` | radius 22 m | Nest wall at 18 to 21 m with a 7 m gap toward +z; a low round table, radius 8.9 m, in the middle, left empty |

## Checks before handing over

- Every GLB opens in <https://gltf-viewer.donmccurdy.com> with no errors, is embedded (no outside files), uses no Draco, Meshopt or KTX2 compression, and has its scale applied.
- All of `art/` together is under 12 MB.
- Names are exactly as above.
