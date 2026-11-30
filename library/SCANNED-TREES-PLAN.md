# Plan: scanned trees in the explorer

Status: planning. Nothing here is built yet. The ground layer and the broadleaf foliage already use scans
(see `index.json`, `../textures/README.md`); this plan covers trees.

## What we learned from the first trial

- **Whole-tree scans are far too heavy as they come.** Poly Haven's `fir_tree_01` is 7.9 M triangles and
  `pine_tree_01` 17.4 M; even the saplings are ~400 k. A forest draws thousands of trees.
- **Simplifying them does not work.** Their needles are real geometry; decimated to an instancable size
  (~20 k triangles) they became bare twigs. They were tried and removed (README, *Plant library*).
- **A forest tree has to carry its foliage on alpha-cut cards**, as the engine's own trees do and as game
  trees and Megaplants-style assets do: a modest trunk and branch mesh, and twigs/leaves painted on cards.
- **No CC0 scans of our species exist** that we have found: red, black and white spruce, balsam fir,
  eastern hemlock, white pine, tamarack, sugar and red maple, yellow and white birch.

## The approach: scanned parts on our own trees

Keep the engine's procedural skeletons — they already give species architecture, growth forms, sizes,
stand structure and levels of detail — and replace what you see with scans, part by part:

| Part | Now | Scanned replacement |
|---|---|---|
| Bark (trunk, limbs) | Poly Haven photos + normal maps (4 barks) | Our species' own bark: field photos or photogrammetry of 11 trunks |
| Broadleaf foliage | ambientCG leaf scans of *similar* leaves (maple-, red maple-, birch-form) | Scans of our species' own leaves and leafy twigs |
| Conifer foliage | Drawn (sprays, tufts) | Scanned shoot sprays per species: the biggest visible gain left |
| Far trees | Coarse model | Octahedral impostors baked from the near model |
| Hero trees (optional) | — | A few photogrammetry trees, retopologised with card foliage, for close-up placement |

## Steps

1. **Capture conifer and broadleaf foliage (field).** For each species, 6–10 shoot sprays or leafy twigs
   photographed flat on a light table (or a white sheet in shade) with a colour card, plus a backlit shot
   for translucency. That's about a day for all 11 species, and our own captures carry no licence question.
   We can build the cut-out, normal and opacity maps from them the way `tools/build-leaf-sprites.py` does
   now.
2. **Spray atlas per species.** Extend `veg/atlas.js` to take photographed sprays (as it now takes leaf
   sprites), keeping the painted ones as the offline fallback. Card shapes and placement already exist
   in `veg/trees.js`.
3. **Bark per species.** Photograph a 1 m patch of each species' bark (raking light, colour card), make
   it tileable, and derive height and normal maps; birch replaces the code-drawn bark.
4. **Impostors.** Bake each species × growth form × stage into an octahedral impostor (colour + normal,
   ~16×16 views), and draw trees beyond ~120 m as impostors. This frees triangles for denser near
   foliage.
5. **Hero trees (optional, later).** Photogrammetry of 3–5 specimen trees (e.g. a veteran white pine,
   a sugar maple), with trunk and limbs retopologised to ~10–20 k triangles, foliage rebuilt on cards from
   step 1, and packed with `tools/pack-library-model.py`. Placed by hand or as a library `role`.
6. **Measure on a real GPU at each step.** Frame rate, triangles drawn and GPU memory, on a laptop and an
   iPad, with a budget agreed before step 4.

## Sources other than our own capture

| Source | What it has | Licence | Notes |
|---|---|---|---|
| Poly Haven | A few pines and firs, saplings, stumps, roots | CC0 | Geometry too heavy, but their bark and twig textures are usable |
| ambientCG | Leaf and grass atlases, bark | CC0 | Already in use; no conifer sprays found |
| Sketchfab | Many scanned trees and twigs | Mostly CC BY (attribution); some CC0 | Check each model's licence, record it in `index.json` |
| Quixel Megascans / Megaplants via Fab | High-quality Acadian-adjacent species | Fab licence | **To confirm** whether use outside Unreal and on the web is allowed before downloading anything |
| SpeedTree | Species library and modeller | Commercial | Export to glTF for the web is possible; licence cost and terms to check |

## Decisions needed

- **Field capture:** whether Fraxinus will do it (steps 1 and 3). It is the cheapest path to scans of
  *our* species, and it removes the licence question.
- **Fab and Megascans:** whether to ask about the licence for web use.
- **Performance target:** which device, and what frame rate it must hold.
