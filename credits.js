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
  { what: 'Vehicle: Classic pickup', title: 'Pickup Truck', author: 'Quaternius', authorUrl: 'https://quaternius.com', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    changes: 'Wheels cut out to turn; colours sorted into finishes.', files: ['vehicles/classic_pickup.glb'] },
  { what: 'Structure: wind turbine', title: 'wind-turbine-v2', author: 'tevy.dev', authorUrl: 'https://tevy.dev', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    files: ['structures/wind_turbine_lod0.glb'] },
  { what: 'Scene Designer: the scatter brush\'s rules (minimum spacing by a hash grid, slope and elevation limits, a weighted palette) and the shape of its undo history', title: 'TreeGen Studio (ProcThreeTree): Scene Designer', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', changes: 'The ideas written again for this engine (sceneobjects.js); no file of the project is shipped.' },
  { what: 'Trees of the world: the species recipes (heights, girths, crown outlines, limb habits, leaf forms and bark families) that the imported tree species are translated from', title: 'TreeGen Studio (threejs-tree-gen 2.17.3): species catalogue', author: 'SamG-Coder and contributors', authorUrl: 'https://github.com/SamG-Coder/ProcThreeTree',
    licence: 'MIT', licenceUrl: 'https://github.com/SamG-Coder/ProcThreeTree/blob/main/LICENSE', source: 'https://github.com/SamG-Coder/ProcThreeTree', files: ['veg/species-world.js'],
    changes: 'Each recipe translated offline (tools/import-treegen.mjs) into this engine\'s own preset schema and grown by its own generator; none of the project\'s code, models or textures is shipped. Copyright (c) 2026 SamG-Coder and contributors.' },
  { what: 'Scanned plants, stones and boulders; bark and ground photographs', title: 'Various (each model\'s source in library/index.json, each texture\'s in textures/README.md)',
    author: 'Poly Haven and ambientCG', authorUrl: 'https://polyhaven.com', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
];
/* Characters and vehicles from films keep their designs' owners' rights whatever the model's licence: the licence covers the
 * modeller's work. They are here as fan-made models for an internal prototype. */
window.OZONE_CREDITS_NOTE = 'A model\'s licence covers the modeller\'s work. The Star Wars characters and the AT-ST are fan-made models of designs that belong to Lucasfilm; they are included for fun in this prototype.';
