'use strict';
// The baked bark tiles and leaves (textures/bark/, textures/leaves/: painted offline by tools/bake-treegen-textures.mjs with
// TreeGen Studio's painters) and their wiring: the list of layers (veg/atlas.js BARK_TILES) against the files, the bake's own
// record and every species' `bark.layer`; the three places a bark array is built (app.js twice, planetview.js) and the Lab's
// preview; the stand-in for a tile that cannot be read; the baked leaves' list (LEAF_ART) against their files and the sprays
// that hang them; and the provenance (textures/README.md, credits.js, the service worker's cache).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const A = require('../veg/atlas.js');
const T = require('../veg/trees.js');
const W = require('../veg/species-world.js');
const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(root, f));

test('the bark layers: seven of the explorer’s own, then the baked tiles in a fixed order', () => {
  assert.deepEqual(A.BARK_BASE, ['spruce', 'maple', 'dead', 'birch', 'smooth', 'rock', 'ybirch']);
  assert.equal(A.BARK_LAYERS, A.BARK_BASE.length + A.BARK_TILES.length); assert.ok(A.BARK_TILES.length >= 8 && A.BARK_LAYERS <= 32, 'a modest array: ' + A.BARK_LAYERS + ' layers');
  // ids already given out keep their layer: new tiles are added at the END
  assert.deepEqual(A.BARK_TILES.slice(0, 12).map((t) => t.id), ['furrowed', 'plate', 'scaly', 'smoothbark', 'lenticel', 'shaggy', 'fibrous', 'ringed', 'mottled', 'cork', 'reticulate', 'block']);
  const ids = new Set(A.BARK_BASE);
  A.BARK_TILES.forEach((t, i) => {
    assert.equal(t.layer, A.BARK_BASE.length + i, t.id + ' is layer ' + t.layer); assert.ok(!ids.has(t.id), t.id + ' is named once'); ids.add(t.id);
    assert.ok(Number.isInteger(t.fallback) && t.fallback >= 0 && t.fallback < A.BARK_BASE.length && t.fallback !== 5 && t.fallback !== 2, t.id + ' stands on one of the explorer’s own bark layers');
    assert.ok(t.avg.length === 3 && t.avg.every((v) => v > 0.25 && v < 0.8), t.id + ' is a mid grey a tint can take either way');
    assert.equal(A.barkLayerOf(t.id), t.layer);
  });
  assert.equal(A.barkLayerOf('maple'), 1); assert.equal(A.barkLayerOf('nothing'), -1);
});

test('every baked file is there, is what its name says, and is in the bake’s record', () => {
  const webp = (f) => { const b = fs.readFileSync(path.join(root, f)); return b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'; };
  const png = (f) => { const b = fs.readFileSync(path.join(root, f)); return { ok: b.readUInt32BE(0) === 0x89504e47, w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: b[25] }; };
  const B = JSON.parse(src('textures/bark/bake.json')), L = JSON.parse(src('textures/leaves/bake.json'));
  for (const rec of [B, L]) { assert.equal(rec.generated, 'tools/bake-treegen-textures.mjs'); assert.match(rec.source, /^threejs-tree-gen \d/); assert.match(rec.licence, /^MIT, Copyright \(c\) 2026 SamG-Coder and contributors$/); }
  assert.equal(B.size, 512, 'a tile is a layer of the bark array (512 px)');
  assert.deepEqual(B.tiles.map((t) => t.id), A.BARK_TILES.map((t) => t.id), 'the list is the bake’s, in its order');
  for (const t of A.BARK_TILES) {
    assert.equal(t.file, 'textures/bark/' + t.id + '.webp'); assert.equal(t.height, 'textures/bark/' + t.id + '_h.webp');
    assert.ok(exists(t.file) && webp(t.file), t.file); assert.ok(exists(t.height) && webp(t.height), t.height);
    const b = B.tiles.find((q) => q.id === t.id); assert.equal(b.from, t.from, t.id + ' was painted from ' + b.from);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(b.avg[c] - t.avg[c]) < 0.006, t.id + ': the average colour the tints are worked out against is the baked one');
    assert.ok(b.seam < 1.6, t.id + ' tiles (its seam is no rougher than its inside)');
  }
  assert.deepEqual(fs.readdirSync(path.join(root, 'textures/bark')).sort(), A.BARK_TILES.flatMap((t) => [t.id + '.webp', t.id + '_h.webp']).concat('bake.json').sort(), 'nothing else is in textures/bark/');
  assert.deepEqual(L.sheets.map((s) => s.id).sort(), Object.keys(A.LEAF_ART).sort()); assert.deepEqual(L.cell, [128, 184]);
  for (const [k, a] of Object.entries(A.LEAF_ART)) {
    assert.equal(a.file, 'textures/leaves/' + k + '.png'); assert.ok(exists(a.file), a.file);
    const p = png(a.file), s = L.sheets.find((q) => q.id === k); assert.ok(p.ok && p.type === 6, k + ' is a PNG with alpha');
    assert.equal(p.w, 128 * a.cells, k + ': ' + a.cells + ' cells of 128'); assert.equal(p.h, 184); assert.equal(s.cells, a.cells); assert.equal(s.blade, a.blade, k + ': the blade’s share of its cell');
    assert.ok(a.tone.length === 3 && a.tone.every((v) => v > 0.3 && v <= 1.2));
    assert.ok(A.LEAF_SPRAYS[k] && A.PX[k] && A.REG[k], k + ' has a spray to hang on, a drawn leaf to fall back to, and a region');
  }
  assert.deepEqual(fs.readdirSync(path.join(root, 'textures/leaves')).sort(), Object.keys(A.LEAF_ART).map((k) => k + '.png').concat('bake.json').sort());
  let bytes = 0; for (const d of ['textures/bark', 'textures/leaves']) for (const f of fs.readdirSync(path.join(root, d))) bytes += fs.statSync(path.join(root, d, f)).size;
  assert.ok(bytes < 3.2e6, 'the baked images stay modest: ' + Math.round(bytes / 1024) + ' KB');
});

test('every species names a bark layer there is, with a tint and a colour', () => {
  const all = Object.assign({}, T.TREE_PRESETS, T.SHRUB_PRESETS, T.WORLD_PRESETS || {}); for (const s of W.species) all[s.id] = s.preset;
  assert.ok(Object.keys(all).length > 250);
  const used = new Set();
  for (const [id, p] of Object.entries(all)) {
    const b = p.bark; assert.ok(b && Number.isInteger(b.layer) && b.layer >= 0 && b.layer < A.BARK_LAYERS, id + ': bark layer ' + (b && b.layer));
    assert.ok(b.layer !== 5 && b.layer !== 2, id + ' is not barked with rock or dead wood'); used.add(b.layer);
    assert.ok(b.tint.length === 3 && b.tint.every((v) => v >= 0.3 && v <= 1.5), id + ': tint ' + b.tint); assert.equal(b.color.length, 3);
    assert.equal(T.treeMaterial(id).barkLayer, b.layer);
  }
  for (const t of A.BARK_TILES) assert.ok(used.has(t.layer), 'a baked tile is in the array because a species uses it: ' + t.id);
  // the hand-tuned species keep the layers they were tuned on (none was moved onto a baked tile)
  for (const [id, p] of Object.entries(T.TREE_PRESETS)) assert.ok(p.bark.layer < A.BARK_BASE.length, id);
  // the tint gives the recipe's colour on its tile: tint × the tile's average ≈ colour (within the clamp)
  for (const s of W.species) { const b = s.preset.bark, t = A.BARK_TILES.find((q) => q.layer === b.layer); if (!t) continue;
    for (let c = 0; c < 3; c++) if (b.tint[c] > 0.36 && b.tint[c] < 1.49) assert.ok(Math.abs(b.tint[c] * t.avg[c] - b.color[c]) < 0.012, s.id + ' channel ' + c); }
});

test('the import maps their bark families and leaf forms onto the tiles and sprays', () => {
  const byId = (id) => W.species.find((s) => s.id === id).preset, layer = (id) => A.barkLayerOf(id);
  for (const [id, bark] of [['northern_red_oak', 'reticulate'], ['american_beech', 'smoothbark'], ['shagbark_hickory', 'shaggy'], ['american_sycamore', 'mottled'], ['coconut_palm', 'ringed'], ['white_ash', 'reticulate'],
    ['northern_white_cedar', 'fibrous'], ['norway_spruce', 'scaly'], ['ponderosa_pine', 'block'], ['black_cherry', 'plate'], ['quaking_aspen', 'lenticel']]) assert.equal(byId(id).bark.layer, layer(bark), id + ' → ' + bark);
  for (const [id, atlas] of [['american_elm', 'elm'], ['sweetbay_magnolia', 'magnolia'], ['american_tulip_tree', 'tulip'], ['ginkgo', 'ginkgo'], ['white_ash', 'ash'], ['northern_red_oak', 'redoak'], ['black_willow', 'willow']]) assert.equal(byId(id).render.atlas, atlas, id + ' → ' + atlas);
  for (const s of W.species) assert.ok(A.REG[s.preset.render.atlas], s.id + ': atlas region ' + s.preset.render.atlas);
  for (const p of Object.values(T.TREE_PRESETS).concat(Object.values(T.SHRUB_PRESETS))) assert.ok(A.REG[p.render.atlas], p.name + ': atlas region ' + p.render.atlas);
  const tool = src('tools/import-treegen.mjs');
  assert.match(tool, /VA\.barkLayerOf\(id\)/); assert.match(tool, /for \(const t of VA\.BARK_TILES\) BARK_AVG\[t\.layer\] = t\.avg/); assert.match(tool, /read\('src\/plants\/finishes\.js'\)/);
  assert.ok(!/\bimport\(|generateMaps/.test(tool), 'the importer still reads their tables as text and runs none of their code');
});

test('a tile that cannot be read is its stand-in layer, brought to the tile’s colour — never an empty layer', () => {
  const size = 4, L = size * size * 4, px = new Uint8Array(L * A.BARK_LAYERS);
  for (let l = 0; l < A.BARK_BASE.length; l++) for (let i = 0; i < size * size; i++) { const o = l * L + i * 4, v = 60 + l * 20 + (i % 5) * 9; px[o] = v; px[o + 1] = v * 0.9; px[o + 2] = v * 0.8; px[o + 3] = 40 + i * 10; }
  const own = A.fillBarkTiles(px, size, null, null);
  assert.deepEqual(own, A.BARK_TILES.map(() => false));
  for (const t of A.BARK_TILES) {
    const s = [0, 0, 0]; let alphaSame = true;
    for (let i = 0; i < size * size; i++) { const o = t.layer * L + i * 4, f = t.fallback * L + i * 4; for (let c = 0; c < 3; c++) s[c] += px[o + c]; if (px[o + 3] !== px[f + 3]) alphaSame = false; }
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(s[c] / (size * size) / 255 - t.avg[c]) < 0.02, t.id + ': the stand-in has the tile’s average colour');
    assert.ok(alphaSame, t.id + ': and its stand-in’s relief');
  }
  // some tiles read, some not: the read ones take their picture, the rest their stand-in
  const ctx = { clearRect() {}, drawImage(im) { this.im = im; }, getImageData() { const d = new Uint8ClampedArray(L); d.fill(this.im.v); return { data: d }; } };
  const imgs = A.BARK_TILES.map((t, i) => (i % 2 ? null : { img: { v: 100 + i }, height: i % 4 ? null : { v: 7 } }));
  const own2 = A.fillBarkTiles(px, size, ctx, imgs);
  A.BARK_TILES.forEach((t, i) => { assert.equal(own2[i], i % 2 === 0); if (i % 2 === 0) { assert.equal(px[t.layer * L], 100 + i); assert.ok(Math.abs(px[t.layer * L + 3] - (i % 4 ? 100 + i : 7)) <= 1, 'relief from the height picture, else the colour’s brightness'); } else assert.ok(px[t.layer * L] > 0); });
});

test('loading: a missing tile or leaf sheet is left out, not an error', async () => {
  const seen = [], load = (srcName) => { seen.push(srcName); return /shaggy|ringed_h/.test(srcName) ? Promise.reject(new Error('404')) : Promise.resolve({ src: srcName }); };
  const tiles = await A.loadBarkTiles(load);
  assert.equal(tiles.length, A.BARK_TILES.length);
  A.BARK_TILES.forEach((t, i) => { if (t.id === 'shaggy') assert.equal(tiles[i], null); else { assert.equal(tiles[i].img.src, t.file); assert.equal(tiles[i].height === null, t.id === 'ringed'); } });
  assert.ok(seen.every((s) => /^textures\/bark\/\w+\.webp$/.test(s)));
  // leaves: prepareScans needs a canvas, so give it one that records; a sheet that fails is simply absent
  const mk = (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {}, fillRect() {}, set globalCompositeOperation(v) {}, set fillStyle(v) {} }) });
  const art = await A.loadLeafArt((s) => (/ginkgo/.test(s) ? Promise.reject(new Error('404')) : Promise.resolve({ width: 512, height: 184 })), mk);
  assert.ok(!art.ginkgo && art.oak && art.elm); assert.equal(art.oak.leaves.length, 4); assert.equal(art.oak.blade, A.LEAF_ART.oak.blade);
});

test('the renderers build the same layers: app.js (drawn and photographed), the planet, and the Lab’s preview', () => {
  const app = src('app.js'), pv = src('naturekit.js'), pre = src('veg/preview.js');
  // app.js, the drawn start-up array: sized for every layer, the tiles filled from their stand-ins
  assert.match(app, /const W=256,L=7,LA=VegAtlas\.BARK_LAYERS,px=new Uint8Array\(W\*W\*4\*LA\)/); assert.match(app, /VegAtlas\.fillBarkTiles\(px,W,null,null\);/); assert.match(app, /gl\.texImage3D\(gl\.TEXTURE_2D_ARRAY,0,gl\.RGBA,W,W,LA,0/);
  // app.js, the photographs: the seven named layers in BARK_BASE's order, then the tiles
  const names = app.match(/loadTextureArray\(\[([^\]]+)\],512,\[[^\]]+\],tiles\)/); assert.ok(names, 'the bark array is loaded with its tiles');
  assert.deepEqual(names[1].split(','), ["'bark_spruce'", "'bark_maple'", "'bark_dead'", 'paintBirch', "'bark_smooth'", "'ground_rock'", 'paintYBirch']);
  assert.match(app, /VegAtlas\.loadBarkTiles\(loadImage\)\.then\(tiles=>loadTextureArray\(/); assert.match(app, /if\(tiles\)TEX\.barkTiles=VegAtlas\.fillBarkTiles\(px,size,ctx,tiles\)/);
  // the normal maps stay seven layers ending in a FLAT one (yellow birch): a tile's layer, past the end, reads that last layer
  assert.match(app, /\['bark_spruce','bark_maple','bark_dead',null,'bark_smooth',null,null\]\.map\(n=>n\?loadImage\('textures\/'\+n\+'_n\.jpg'\)/);
  // the planet, the island and the city (naturekit.js): the same seven, then the tiles; a tile counts as there when its own picture or its stand-in's was read
  assert.match(pv, /L = \['bark_spruce', 'bark_maple', 'bark_dead', 0, 'bark_smooth', 'ground_rock', 1\]/); assert.match(pv, /LN = L\.length \+ \(VAB \? VAB\.BARK_TILES\.length : 0\)/);
  assert.match(pv, /texStorage3D\(gl\.TEXTURE_2D_ARRAY, 10, gl\.RGBA8, TS, TS, LN\)/); assert.match(pv, /VAB\.fillBarkTiles\(px, TS, cx, tiles\)/); assert.match(pv, /ok\[t\.layer\] = own\[i\] \|\| !!ok\[t\.fallback\]/);
  // the preview: a baked layer is drawn with its tile, anything else (and a tile that fails) with the flat bark it always had
  assert.match(pre, /VA\.BARK_TILES\.find\(\(t\) => t\.layer === layer\)/); assert.match(pre, /if \(!img\) \{ this\.barks\.set\(layer, null\); return; \}/); assert.match(pre, /uniform1i\(U\('uHasBark'\), bark \? 1 : 0\)/);
  assert.match(pre, /if\(uHasBark==1\)\{[^]*?\}\s*else\{float s=n3/, 'the flat bark is the other branch');
  // all three wrap and tint a tile the same way
  for (const [f, s] of [['app.js', app], ['naturekit.js', pv], ['veg/preview.js', pre]]) assert.ok(s.includes('vec2 uv=vec2(vUV.x*2.,vUV.y/30.*'), f + ' wraps the bark as the others do');
  // the baked leaves ride the scanned leaves' pass in app.js, and the atlas is sized from the atlas object everywhere
  assert.match(app, /await VegAtlas\.loadScans\(loadImage\)/); assert.match(src('veg/atlas.js'), /Object\.assign\(scans, await loadLeafArt\(loadImage\)\.catch\(\(\) => \(\{\}\)\)\)/);
  assert.match(app, /gl\.texImage2D\(gl\.TEXTURE_2D,0,gl\.RGBA,treeAtlas\.width,treeAtlas\.height,/); assert.match(pre, /gl\.texImage2D\(gl\.TEXTURE_2D, 0, gl\.RGBA, a\.width, a\.height,/);
  for (const [f, s] of [['app.js', app], ['naturekit.js', pv], ['planetview.js', src('planetview.js')], ['veg/preview.js', pre], ['vegapp.js', src('vegapp.js')]]) assert.ok(!/\b6400\b|\b6912\b/.test(s), f + ' does not write the atlas’s height down');
});

test('the sprays with baked leaves: drawn first, the picture in its place when it was read', () => {
  const atlas = src('veg/atlas.js');
  assert.match(atlas, /function paintLeafSpray\(ctx, ox, oy, r, kind, nctx, scans\)/); assert.match(atlas, /paintLeafSpray\(ctx, p\[0\], p\[1\], rt, k, nctx, scans\[k\]\)/);
  assert.match(atlas, /catch \(e\) \{ \/\* drawn instead \*\/ \}/);
  for (const k of Object.keys(A.LEAF_ART)) { const K = A.LEAF_SPRAYS[k]; assert.equal(typeof K.hw, 'function'); for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) assert.ok(K.hw(t) > 0 && K.hw(t) < 0.8, k + ' has a drawn outline at ' + t); }
  // the regions: none overlaps another, all inside the atlas (the layout the tree meshes' UVs are written from)
  const rects = []; for (const [k, v] of Object.entries(A.PX)) for (const r of Array.isArray(v[0]) ? v : [v]) rects.push([k, r]);
  for (const [k, r] of rects) assert.ok(r[0] >= 0 && r[1] >= 0 && r[2] <= A.ATLAS_W && r[3] <= A.ATLAS_H && r[2] > r[0] && r[3] > r[1], k);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const [ka, a] = rects[i], [kb, b] = rects[j]; if (ka === 'spruce' || kb === 'spruce') continue; // the old spruce spray is painted 1024 wide into its 1000
    assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], ka + ' and ' + kb + ' do not overlap'); }
});

test('provenance: the README, the credits and the offline cache name every baked file; nothing of the library ships', () => {
  const readme = src('textures/README.md'), sw = src('sw.js'), win = {}; vm.runInContext(src('credits.js'), vm.createContext({ window: win }));
  assert.match(readme, /tools\/bake-treegen-textures\.mjs/); assert.match(readme, /TreeGen Studio/); assert.match(readme, /2\.17\.3/); assert.match(readme, /MIT/); assert.match(readme, /Copyright \(c\) 2026 SamG-Coder and contributors/);
  const files = A.BARK_TILES.flatMap((t) => [t.file, t.height]).concat(Object.values(A.LEAF_ART).map((a) => a.file));
  for (const t of A.BARK_TILES) { const line = readme.split('\n').find((l) => l.startsWith('| `bark/' + t.id + '.webp`')); assert.ok(line, t.id + ' is in textures/README.md'); assert.ok(line.includes(t.from), t.id + ' ← ' + t.from); }
  for (const k of Object.keys(A.LEAF_ART)) assert.ok(readme.split('\n').some((l) => l.startsWith('| `leaves/' + k + '.png`')), k + ' is in textures/README.md');
  const c = win.OZONE_CREDITS.find((q) => (q.files || []).includes('textures/bark/furrowed.webp')); assert.ok(c, 'credited'); assert.equal(c.licence, 'MIT'); assert.match(c.author, /SamG-Coder/); assert.match(c.changes, /Copyright \(c\) 2026 SamG-Coder and contributors/);
  for (const f of files) { assert.ok(c.files.includes(f), f + ' is in the credit'); assert.ok(sw.includes("'./" + f + "'"), f + ' is cached for offline use'); }
  // the tool is never loaded by the page, and no file of the app imports three or the library
  const html = src('index.html'); assert.ok(!/bake-treegen|three(\.module)?\.js|threejs-tree-gen/.test(html));
  for (const f of ['app.js', 'planetview.js', 'veg/atlas.js', 'veg/preview.js', 'veg/trees.js', 'sw.js']) assert.ok(!/from\s+['"]three['"]|bake-treegen-textures\.mjs['"]\)/.test(src(f)), f);
  const tool = src('tools/bake-treegen-textures.mjs'); assert.match(tool, /AUDIT FAILED — nothing was executed/); assert.match(tool, /const hits = audit\(src, C\);[^]*process\.exit\(3\)[^]*await import\(/, 'the audit comes before the import');
});
