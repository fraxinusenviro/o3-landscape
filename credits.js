/* OZONE — the credits for models, textures and other works by others that the app ships (a classic script; read by about.js,
 * which draws them under About ▸ Model credits, and by test/credits.test.js, which checks that every Creative Commons model
 * file the app ships is listed here with its author).
 *
 * TO CREDIT A NEW MODEL add an entry: what it is in the app, its title, its author (and their page), the licence (and its
 * page), where it came from, and what was changed. A CC BY model MUST be credited here — the licence's one condition — and its
 * file should keep the author and licence the source gave it (asset.extras in a glTF: the packing tools carry them over).
 * `files`: the app's files it is in (the test reads their author and licence). Entries show in this order. */
window.OZONE_CREDITS = [
  { what: 'Walking figure: Obi-Wan', title: 'Obi Wan rig', author: 'luigielgamerprotasoepiclol', authorUrl: 'https://sketchfab.com/luigielgamerprotasoepiclol',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/obi-wan-rig-3bf4cccf792a4d8b88fd5cd14e989f64',
    changes: 'Walk, run and idle animation added; textures reduced to flat shades; skeleton re-rooted (tools/pack-walker.py).', files: ['figures/obi_wan.glb'] },
  { what: 'Walking figure: K-2SO', title: 'K-2SO fanart from Star Wars: Rouge One', author: 'mikmlonek', authorUrl: 'https://sketchfab.com/mikmlonek',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/k-2so-fanart-from-star-wars-rouge-one-9fc10cf61ee042fa8f574f48da0de6c9',
    changes: 'Given a skeleton (tools/rig-rigid.py) and walk, run and idle animation; detail reduced; textures reduced to flat shades.', files: ['figures/k2so.glb'] },
  { what: 'Walking figure: Tung Tung Tung Sahur', title: 'Tung Tung Tung Sahur', author: 'Eks.Art', authorUrl: 'https://sketchfab.com/Eks.Art',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/tung-tung-tung-sahur-91ddd9079bd84019ba4a12e01d93a0d6',
    changes: 'Given a skeleton (tools/rig-rigid.py) and walk, run and idle animation; textures reduced to flat shades.', files: ['figures/tung_sahur.glb'] },
  { what: 'Walking figure: Hooded character', title: 'Male Hooded Character - IDLE [MESHY]', author: 'Ethan Cox', authorUrl: 'https://sketchfab.com/EthanfromEngland',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/male-hooded-character-idle-meshy-324bb454193f41e9b46e286a06a5a5f9',
    changes: 'Its idle replaced by walk, run and idle animation; textures reduced to flat shades; skeleton re-rooted (tools/pack-walker.py).', files: ['figures/hooded.glb'] },
  { what: 'Walking figure: Stormtrooper', title: 'Star Wars Rigged StormTrooper Model', author: 'Martin Fauré', authorUrl: 'https://sketchfab.com/beberlekhey',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/star-wars-rigged-stormtrooper-model-8d7e698218174e2b9e40f8c4c1acceba',
    changes: 'Walk, run and idle animation added; textures reduced to flat shades; nodes renamed and re-rooted.', files: ['figures/stormtrooper.glb'] },
  { what: 'Vehicle: AT-ST walker', title: 'Star Wars AT-ST [Rigged]', author: 'smithson17', authorUrl: 'https://sketchfab.com/smithson17',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/star-wars-at-st-rigged-18164d3b3eb64ea1b8d3dc2ad5f4f9cf',
    changes: 'Re-rooted and turned; detail reduced; textures reduced to flat shades; its own walk animation kept (tools/pack-skinned.py).', files: ['vehicles/at_st.glb'] },
  { what: 'City cars', title: 'Generic passenger car pack', author: 'Comrade1280', authorUrl: 'https://sketchfab.com/comrade1280',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5',
    changes: 'Ten cars turned, thinned and given a second, lighter model; pictures reduced and packed together, the paint made to take any colour; wheels made to turn (tools/pack-cars.py).', files: ['library/cars.bin', 'library/cars.jpg', 'library/cars_m.jpg'] },
  { what: 'City service vehicles: taxi, police, ambulance, fire engine, buses, tow, road, post and garbage trucks', title: 'Generic civil service vehicles pack', author: 'Comrade1280', authorUrl: 'https://sketchfab.com/comrade1280',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465',
    changes: 'As the car pack; roof lights made to flash (tools/pack-cars.py).', files: ['library/cars.bin', 'library/cars.jpg', 'library/cars_m.jpg'] },
  { what: 'Vehicle: Subaru WRX STI', title: '2018 Subaru WRX STI', author: '007', authorUrl: 'https://sketchfab.com/tangwang920',
    licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', source: 'https://sketchfab.com/3d-models/2018-subaru-wrx-sti-bca6328e0b584981bb9e0c0036fc1ac0',
    changes: 'Engine, badges and plate left out; thinned; pictures made named finishes; wheels made to turn (tools/pack-wrx.py).', files: ['vehicles/wrx_sti.glb'] },
  { what: 'Vehicle: Classic pickup', title: 'Pickup Truck', author: 'Quaternius', authorUrl: 'https://quaternius.com', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    changes: 'Wheels cut out to turn; colours sorted into finishes.', files: ['vehicles/classic_pickup.glb'] },
  { what: 'Structure: wind turbine', title: 'wind-turbine-v2', author: 'tevy.dev', authorUrl: 'https://tevy.dev', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    files: ['structures/wind_turbine_lod0.glb'] },
  { what: 'Scene Designer: the scatter brush\'s rules (minimum spacing by a hash grid, slope and elevation limits, a weighted palette) and the shape of its undo history', title: 'TreeGen Studio (ProcThreeTree): Scene Designer', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', changes: 'The ideas written again for this engine (sceneobjects.js); no file of the project is shipped.' },
  { what: 'Trees of the world: the species recipes (heights, girths, crown outlines, limb habits, leaf forms and bark families) that the imported tree species are translated from', title: 'TreeGen Studio (threejs-tree-gen 2.17.3): species catalogue', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', source: 'https://github.com/SamG-Coder/ProcThreeTree', files: ['veg/species-world.js'],
    changes: 'Each recipe translated offline (tools/import-treegen.mjs) into this engine\'s own preset schema and grown by its own generator; none of the project\'s code or models is shipped (the bark and leaf images painted with its painters are credited next). Copyright (c) 2026 SamG-Coder and contributors.' },
  { what: 'Bark and leaves of the imported tree species: twelve bark tiles (furrowed, plated, scaly, smooth, lenticelled, shaggy, fibrous, ringed, mottled, corky, netted, blocky) and ten sheets of leaves (oak, red oak, ash, willow, aspen, horse chestnut, elm, magnolia, tulip tree, ginkgo)', title: 'TreeGen Studio (threejs-tree-gen 2.17.3): procedural bark and leaf painters', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', source: 'https://github.com/SamG-Coder/ProcThreeTree',
    files: ['textures/bark/furrowed.webp', 'textures/bark/furrowed_h.webp', 'textures/bark/plate.webp', 'textures/bark/plate_h.webp', 'textures/bark/scaly.webp', 'textures/bark/scaly_h.webp', 'textures/bark/smoothbark.webp', 'textures/bark/smoothbark_h.webp', 'textures/bark/lenticel.webp', 'textures/bark/lenticel_h.webp', 'textures/bark/shaggy.webp', 'textures/bark/shaggy_h.webp', 'textures/bark/fibrous.webp', 'textures/bark/fibrous_h.webp', 'textures/bark/ringed.webp', 'textures/bark/ringed_h.webp', 'textures/bark/mottled.webp', 'textures/bark/mottled_h.webp', 'textures/bark/cork.webp', 'textures/bark/cork_h.webp', 'textures/bark/reticulate.webp', 'textures/bark/reticulate_h.webp', 'textures/bark/block.webp', 'textures/bark/block_h.webp', 'textures/leaves/oak.png', 'textures/leaves/redoak.png', 'textures/leaves/ash.png', 'textures/leaves/willow.png', 'textures/leaves/round.png', 'textures/leaves/palmate.png', 'textures/leaves/elm.png', 'textures/leaves/magnolia.png', 'textures/leaves/tulip.png', 'textures/leaves/ginkgo.png'],
    changes: 'Images painted offline by the project\'s own painters (tools/bake-treegen-textures.mjs), the bark in a neutral grey that each species tints, the leaves in one green, cut out and stood stalk-down; only the images are shipped, none of the project\'s code. Copyright (c) 2026 SamG-Coder and contributors.' },
  { what: 'Tree limbs: how a branch is joined to its stem (a collar that swells toward it, a socket ring seated on its surface with blended normals), bark wrapped in whole turns chosen from the girth, fan-closed tips, buttress ridges that decay with height and anchoring surface roots', title: 'TreeGen Studio (threejs-tree-gen 2.17.3): limb, junction and root meshing', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', source: 'https://github.com/SamG-Coder/ProcThreeTree', files: ['veg/trees.js'],
    changes: 'The techniques and a few of their formulas re-written for this engine\'s own mesher (veg/trees.js: limbSocket, limbTube, collarProfile, rootPlan, meshRoots); none of the project\'s code is shipped. Copyright (c) 2026 SamG-Coder and contributors.' },
  { what: 'Gullies down the slopes: the slope-aligned erosion filter', title: 'Advanced Terrain Erosion Filter', author: 'Rune Skovbo Johansen', authorUrl: 'https://blog.runevision.com/2026/03/fast-and-gorgeous-erosion-filter.html',
    licence: 'MPL-2.0', licenceUrl: 'https://mozilla.org/MPL/2.0/', source: 'https://www.shadertoy.com/view/wXcfWn', files: ['gullies.js'],
    changes: 'By way of its port, bevy_erosion_filter (https://github.com/korbindeman/bevy_erosion_filter, MPL-2.0); on earlier work by Fewes and Clay John. Rewritten in JavaScript for points on a sphere, run when the terrain is made; the file is under the MPL-2.0.' },
  { what: 'Scanned plants, stones and boulders; bark and ground photographs', title: 'Various (each model\'s source in library/index.json, each texture\'s in textures/README.md)',
    author: 'Poly Haven and ambientCG', authorUrl: 'https://polyhaven.com', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { what: 'Sounds: city, nature, vehicles, animals, people', title: '144 recordings from Freesound, by way of the FSD50K dataset (each is named in assets/sound/sources.json)', author: '101 recordists of Freesound', authorUrl: 'https://freesound.org',
    licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', source: 'https://zenodo.org/records/4060432', changes: 'Cut, evened out, made to repeat and mixed (tools/pack-sounds.py).', files: ['assets/sound/sources.json', 'assets/sound/manifest.json'] },
];
/* Characters and vehicles from films keep their designs' owners' rights whatever the model's licence: the licence covers the
 * modeller's work. They are here as fan-made models for an internal prototype. */
window.OZONE_CREDITS_NOTE = 'A model\'s licence covers the modeller\'s work. The Star Wars characters and the AT-ST are fan-made models of designs that belong to Lucasfilm; they are included for fun in this prototype.';
