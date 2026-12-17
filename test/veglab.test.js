'use strict';
/* The Vegetation Lab's workbench (veglab.js): the parts that need no page — the library pane's list, the Inspector's summaries,
 * the render styles' palettes — and that the window, the stylesheet and the viewport are wired as the workbench expects. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const L = require('../veglab.js'), A = require('../assetlib.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
global.self = global; global.VegCore = require('../veg/core.js'); global.VegAtlas = require('../veg/atlas.js');
const VT = require('../veg/trees.js'); global.VegTrees = VT; require('../veg/species-world.js'); const VF = require('../veg/ferns.js');

const metaOf = (id) => { const p = VT.presetOf(id); if (!p) return null; const m = VT.speciesMeta(id) || {}; return { type: p.type, shrub: !!VT.SHRUB_PRESETS[id], palm: !!p.palm, regions: m.regions, habitats: m.habitats, traits: m.traits, heightM: m.fallbackH || 0 }; };
const def = { id: 'd1', name: 'My tall spruce', latin: 'Picea rubens', lab: 'veglab', preset: { kind: 'tree', species: 'rspruce', stage: 'mature', form: 'open', seed: 3, overrides: { heightM: 30 }, heightM: 30, triangles: [9000, 3000, 500] } };
const cat = () => A.catalogue({ trees: VT.allTrees(), speciesMeta: VT.speciesMeta, shrubs: VT.SHRUB_PRESETS, ferns: VF.FERN_PRESETS, definitions: [def], rocks: { granite: {} }, skies: [{ id: 'clear', name: 'Clear', group: 'day' }] });
const entries = () => L.labEntries(cat(), metaOf);

test('the library pane lists what the Lab can grow, and nothing else', () => {
  const e = entries(), nTrees = Object.keys(VT.allTrees()).length, nShrubs = Object.keys(VT.SHRUB_PRESETS).length, nFerns = Object.keys(VF.FERN_PRESETS).length;
  assert.equal(e.length, nTrees + nShrubs + nFerns + 1); assert.ok(e.every((x) => typeof x.species === 'string' && x.entry && x.entry.lab === 'veglab'));
  const sp = e.find((x) => x.id === 'tree:rspruce'); assert.equal(sp.kind, 'tree'); assert.equal(sp.cat, 'conifer'); assert.ok(sp.regions.includes('north-america') && sp.habitats.length && sp.heightM > 5);
  const mine = e.find((x) => x.mine); assert.equal(mine.id, 'def:d1'); assert.equal(mine.cat, 'conifer'); assert.equal(mine.heightM, 30); assert.ok(mine.regions.length, 'a definition is filed where its species grows');
  assert.ok(e.filter((x) => x.kind === 'fern').every((x) => x.cat === 'fern' && !x.regions.length)); assert.equal(e.filter((x) => x.kind === 'shrub').length, nShrubs);
  const palms = e.filter((x) => x.kind === 'palm'); for (const p of palms) assert.ok(VT.presetOf(p.species).palm);
  assert.deepStrictEqual(e.map((x) => x.order), e.map((_, i) => i));
});

test('search, the filters and favourites narrow the list together', () => {
  const e = entries(), f = (F) => L.filterEntries(e, F);
  assert.equal(f({}).length, e.length); assert.equal(f(null).length, e.length);
  const spruce = f({ q: 'spruce' }); assert.ok(spruce.length >= 3 && spruce.every((x) => /spruce/i.test(x.name + x.latin)));
  assert.ok(f({ q: 'PICEA' }).length >= 3, 'the Latin name, in any case'); assert.ok(f({ q: 'north america conifer' }).every((x) => x.cat === 'conifer' && x.regions.includes('north-america')), 'every word, across name and tags');
  assert.equal(f({ q: 'no-such-plant-xyz' }).length, 0);
  assert.ok(f({ type: 'fern' }).every((x) => x.kind === 'fern')); assert.ok(f({ type: 'shrub' }).every((x) => x.kind === 'shrub')); assert.deepStrictEqual(f({ type: 'definition' }).map((x) => x.id), ['def:d1']);
  const trees = f({ type: 'tree' }), palms = f({ type: 'palm' }); assert.ok(trees.every((x) => x.kind === 'tree' || x.kind === 'palm')); assert.ok(palms.every((x) => x.kind === 'palm') && palms.every((p) => trees.includes(p)), 'Trees takes in the palms');
  assert.ok(f({ cat: 'broadleaf' }).every((x) => x.cat === 'broadleaf')); const eu = f({ region: 'europe' }); assert.ok(eu.length && eu.every((x) => x.regions.includes('europe')));
  const wet = f({ region: 'north-america', habitat: 'wetland', cat: 'conifer' }); assert.ok(wet.every((x) => x.habitats.includes('wetland') && x.regions.includes('north-america') && x.cat === 'conifer'));
  const favs = new Set(['tree:rspruce', 'def:d1']); assert.deepStrictEqual(f({ onlyFavourites: true, favourites: favs }).map((x) => x.id).sort(), ['def:d1', 'tree:rspruce']); assert.equal(f({ onlyFavourites: true }).length, 0);
});

test('sorting leaves the list itself alone and is stable', () => {
  const e = entries(), ids = e.map((x) => x.id);
  assert.deepStrictEqual(L.sortEntries(e, 'library').map((x) => x.id), ids); assert.deepStrictEqual(L.sortEntries(e, 'nonsense').map((x) => x.id), ids);
  const n = L.sortEntries(e, 'name'); for (let i = 1; i < n.length; i++) assert.ok(n[i - 1].name.localeCompare(n[i].name) <= 0); assert.deepStrictEqual(e.map((x) => x.id), ids, 'a copy is sorted');
  const t = L.sortEntries(e, 'tall'); for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].heightM >= t[i].heightM); const s = L.sortEntries(e, 'short').filter((x) => x.heightM); for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].heightM <= s[i].heightM);
  const la = L.sortEntries(e, 'latin').filter((x) => x.latin); for (let i = 1; i < la.length; i++) assert.ok(la[i - 1].latin.localeCompare(la[i].latin) <= 0);
  const fv = L.sortEntries(e, 'favs', new Set(['tree:wpine', 'fern:' + Object.keys(VF.FERN_PRESETS)[0]])); assert.deepStrictEqual(fv.slice(0, 2).map((x) => x.id).sort(), ['fern:' + Object.keys(VF.FERN_PRESETS)[0], 'tree:wpine'].sort()); assert.deepStrictEqual(fv.slice(2).map((x) => x.order), fv.slice(2).map((x) => x.order).slice().sort((a, b) => a - b));
});

test('the facets count what there is to filter by, the commonest first; chips say what a plant is', () => {
  const e = entries(), fc = L.facets(e);
  assert.equal(fc.mine, 1); assert.equal(Object.values(fc.kinds).reduce((a, b) => a + b, 0), e.length); assert.equal(fc.cats.reduce((a, c) => a + c[1], 0), e.length);
  for (const list of [fc.regions, fc.habitats, fc.cats]) for (let i = 1; i < list.length; i++) assert.ok(list[i - 1][1] >= list[i][1]);
  assert.equal(fc.regions.find((r) => r[0] === 'europe')[1], L.filterEntries(e, { region: 'europe' }).length);
  assert.equal(L.title('north-america'), 'North America'); assert.equal(L.title('usa'), 'USA'); assert.equal(L.title('rockies-and-high-plains'), 'Rockies and High Plains'); assert.equal(L.title(''), '');
  const c = L.chips(e.find((x) => x.id === 'tree:rspruce'), 4); assert.deepStrictEqual(c.shown.slice(0, 3), ['Tree', 'Conifer', 'North America']); assert.equal(c.shown.length, 4); assert.equal(c.more, c.all.length - 4); assert.equal(new Set(c.all).size, c.all.length);
  assert.equal(L.chips(e.find((x) => x.mine), 4).shown[0], 'Your definition'); assert.deepStrictEqual(L.chips(e.find((x) => x.kind === 'fern')).all, ['Fern']);
});

test('a folded group of the schema is summed up from the plant itself, whatever the group', () => {
  for (const id of ['rspruce', 'white_oak']) {
    const pl = VT.generateTree(id, { seed: 7, stage: 'mature', form: 'forest', quality: 1 }), get = (k) => VT.getPath(pl.params, k), groups = L.groupFields(VT.schemaFor(id));
    assert.deepStrictEqual(groups.map((g) => g[0]), [...new Set(VT.schemaFor(id).map((f) => f.group))], 'the groups are the schema’s own, in its order');
    for (const [g, fs] of groups) { const s = L.groupSummary(g, fs, get, pl.stats); assert.ok(typeof s === 'string' && s.length > 2 && s.length < 48, g + ': ' + s); assert.ok(!/undefined|NaN|null/.test(s), g + ': ' + s); assert.ok(L.ICONS[L.groupIcon(g)], g); }
    const by = Object.fromEntries(groups.map(([g, fs]) => [g, L.groupSummary(g, fs, get, pl.stats)]));
    assert.match(by.Trunk, /^\d+(\.\d+)? m · DBH \d+ cm$/); assert.ok(by.Branches.startsWith(pl.stats.branches.toLocaleString('en'))); assert.match(by.Foliage, /^Density \d/); assert.match(by.Crown, /m wide/);
  }
  // a group nobody has heard of reads as its first control; a Roots group reads as roots
  const get = (k) => ({ 'x.y': 3, 'trunk.flare': 0.65, 'trunk.roots': 5, 'trunk.buttresses': 0 }[k]);
  assert.equal(L.groupSummary('Lichens', [{ key: 'x.y', label: 'Cover (of the stem)', step: 1, unit: '%' }], get, {}), 'Cover 3 %'); assert.equal(L.groupSummary('Nothing', [], get, {}), ''); assert.equal(L.groupIcon('Lichens'), 'sliders');
  assert.equal(L.groupSummary('Roots', [{ key: 'trunk.flare', label: 'Root flare', step: 0.02 }], get, {}), 'Flare 0.65'); assert.equal(L.groupSummary('Roots', [{ key: 'trunk.roots', label: 'Surface roots', step: 1 }, { key: 'trunk.buttresses', label: 'Buttress ridges', step: 1 }, { key: 'trunk.flare', label: 'Root flare', step: 0.02 }], get, {}), '5 roots · Flare 0.65'); assert.equal(L.groupIcon('Roots'), 'roots');
  const fern = VF.generateFern(Object.keys(VF.FERN_PRESETS)[0], { seed: 1, stage: 'mature', quality: 1, season: 'summer' }); for (const [g, fs] of L.groupFields(VF.FERN_SCHEMA)) assert.ok(L.groupSummary(g, fs, (k) => VT.getPath(fern.params, k), fern.stats).length > 2, g);
  assert.equal(L.changedIn([{ key: 'trunk.dbh' }, { key: 'heightM' }, { key: 'branching.childDensity.1' }], { heightM: 30, branching: { childDensity: { 1: 2 } } }), 2); assert.equal(L.changedIn([{ key: 'a.b' }], {}), 0);
  assert.equal(L.fmtValue({ step: 1, unit: 'm' }, 12.4), '12 m'); assert.equal(L.fmtValue({ step: 0.002, unit: 'm' }, 0.018), '0.018 m'); assert.equal(L.fmtValue({ step: 0.05 }, 1.25), '1.25'); assert.equal(L.fmtValue({ step: 1 }, undefined), '—');
  assert.deepStrictEqual([10, 45, 46, 180, 181].map((d) => L.autoLod(d, [45, 180, Infinity])), [0, 0, 1, 1, 2]);
});

test('the levels of detail are read, not assumed: three today, and one more is listed as it comes', () => {
  assert.deepStrictEqual(L.lodLevels(3), { names: ['Near', 'Mid', 'Far'], auto: [0, 1, 2] });
  assert.deepStrictEqual(L.lodLevels(4), { names: ['Hero', 'Near', 'Mid', 'Far'], auto: [1, 2, 3] }, 'a fourth level with no names given is a closer one');
  assert.deepStrictEqual(L.lodLevels(4, ['near', 'mid', 'far', 'hero']), { names: ['Near', 'Mid', 'Far', 'Hero'], auto: [0, 1, 2] }, 'the engine’s own names win, wherever the new level sits');
  assert.deepStrictEqual(L.lodLevels(4, ['hero', 'near']).names, ['Hero', 'Near', 'Mid', 'Far'], 'too few names are not used');
  assert.deepStrictEqual(L.lodLevels(2).auto, [0, 1, 1]); assert.deepStrictEqual(L.lodLevels(1), { names: ['Near'], auto: [0, 0, 0] }); const six = L.lodLevels(6); assert.equal(six.names.length, 6); assert.deepStrictEqual(six.auto, [3, 4, 5]);
  const app = src('vegapp.js'); assert.match(app, /VL\.lodLevels\(pl\.lods\.length, pl\.lodNames \|\| VT\.LOD_NAMES/); assert.match(app, /pl\.triangles\.map\(\(t, i\) => `<div class="ozv-lod"/);
});

test('the styles: colours to numbers and back, tones to bands, tones to a palette of three', () => {
  assert.deepStrictEqual(L.hexToRgb('#ff0080'), [1, 0, 128 / 255]); assert.deepStrictEqual(L.hexToRgb('fff'), [1, 1, 1]); for (const bad of ['', '#12', 'green', '#12345g', null, undefined]) assert.equal(L.hexToRgb(bad), null);
  for (const h of ['#17375a', '#35a16c', '#e2f579', '#000000', '#ffffff']) assert.equal(L.rgbToHex(L.hexToRgb(h)), h); assert.equal(L.rgbToHex([2, -1, 0.5]), '#ff0080');
  assert.deepStrictEqual([0, 0.2, 0.34, 0.5, 0.67, 0.99, 1].map((t) => L.bandTone(t, 3)), [0, 0, 0.5, 0.5, 1, 1, 1]); assert.deepStrictEqual([0, 0.49, 0.5, 1].map((t) => L.bandTone(t, 2)), [0, 0, 1, 1]); assert.equal(L.bandTone(0.37, 0), 0.37); assert.equal(L.bandTone(7, 1), 1);
  const P = [[0, 0, 0], [0.5, 1, 0], [1, 1, 1]]; assert.deepStrictEqual(L.palette3(0, P), P[0]); assert.deepStrictEqual(L.palette3(0.5, P), P[1]); assert.deepStrictEqual(L.palette3(1, P), P[2]); assert.deepStrictEqual(L.palette3(0.25, P), [0.25, 0.5, 0]); assert.deepStrictEqual(L.palette3(-3, P), P[0]);
  assert.deepStrictEqual(L.palette3(0.3, P, 0.3), P[1], 'the midpoint moves the middle colour'); const lo = L.palette3(0.4, P, 0.8); assert.ok(Math.abs(lo[1] - 0.5) < 1e-9);
  assert.equal(L.STYLES[0].id, 'realism'); assert.ok(L.STYLES.length >= 4 && L.STYLES.length <= 6); assert.equal(L.styleUniforms('realism'), null); assert.equal(L.styleUniforms('no-such-style'), null);
  for (const s of L.STYLES.slice(1)) { const u = L.styleUniforms(s.id); assert.equal(u.leaf.length, 3); assert.equal(u.bark.length, 3); assert.equal(u.bg.length, 2); for (const c of [...u.leaf, ...u.bark, ...u.bg, u.floor]) assert.ok(c.length === 3 && c.every((v) => v >= 0 && v <= 1)); assert.ok(u.mix > 0 && u.mix <= 1 && u.lit >= 0 && u.lit <= 1 && u.mid > 0 && u.mid < 1 && (u.bands === 0 || u.bands >= 2));
    const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; assert.ok(lum(u.leaf[0]) < lum(u.leaf[1]) && lum(u.leaf[1]) < lum(u.leaf[2]), s.id + ': shadows are darker than lights'); }
  const u = L.styleUniforms('anime', { leaf: ['#000000', 'not a colour', '#ffffff'] }); assert.deepStrictEqual(u.leaf[0], [0, 0, 0]); assert.deepStrictEqual(u.leaf[1], L.hexToRgb(L.styleOf('anime').leaf[1])); assert.deepStrictEqual(u.leaf[2], [1, 1, 1]);
});

test('a style is kept with a definition only as far as it differs, and read back whatever is in the file', () => {
  assert.equal(L.packStyle('realism'), null); assert.deepStrictEqual(L.packStyle('ember'), { id: 'ember' }); assert.deepStrictEqual(L.packStyle('ember', { leaf: L.styleOf('ember').leaf.slice() }), { id: 'ember' });
  const p = L.packStyle('anime', { leaf: ['#000000', '#35a16c', '#e2f579'] }); assert.deepStrictEqual(p, { id: 'anime', leaf: ['#000000', '#35a16c', '#e2f579'] });
  assert.deepStrictEqual(L.readStyle(p), { id: 'anime', custom: { leaf: ['#000000', '#35a16c', '#e2f579'] } }); assert.deepStrictEqual(L.readStyle(JSON.parse(JSON.stringify(L.packStyle('woodcut')))), { id: 'woodcut', custom: {} });
  for (const bad of [null, undefined, 'anime', {}, { id: 'realism' }, { id: 'nope', leaf: ['#000', '#111', '#222'] }]) assert.deepStrictEqual(L.readStyle(bad), { id: 'realism', custom: {} });
  assert.deepStrictEqual(L.readStyle({ id: 'anime', leaf: ['#000', 'x', '#fff'], bark: ['#000', '#888', '#fff'] }), { id: 'anime', custom: { bark: ['#000000', '#888888', '#ffffff'] } });
});

test('the workbench is wired: loaded before the window, cached, styled, and drawn by the one viewport', () => {
  const html = src('index.html'), sw = src('sw.js'), app = src('vegapp.js'), lib = src('assetlib.js'), pre = src('veg/preview.js'), css = src('veglab.css'), at = (f) => html.indexOf(`<script src="${f}"`);
  assert.ok(at('veglab.js') > 0 && at('veglab.js') < at('vegapp.js') && at('vegapp.js') < at('assetlib.js')); assert.ok(html.indexOf('href="veglab.css"') > html.indexOf('href="shell.css"'));
  assert.ok(sw.includes("'./veglab.js'") && sw.includes("'./veglab.css'"));
  // every element the rest of the page and the older code reach for is still in the window
  for (const id of ['vegStudioHead', 'vegStudioTitle', 'vegHeadSeed', 'vegHeadSeedNo', 'vegStudioView', 'vegStudioMax', 'vegStudioClose', 'vegPreview', 'vegTurnOn', 'vegTurnOff', 'vegSpecStats', 'vegSpecies', 'vegStage', 'vegFormRow', 'vegForm', 'vegSeed', 'vegNewSeed', 'vegParams', 'vegReset', 'vegGlb', 'vegJson', 'vegJsonIn', 'vegSaveLib', 'vegJsonFile'])
    assert.ok(app.includes(`id="${id}"`), id); for (const a of ['data-veg-kind="tree"', 'data-veg-kind="shrub"', 'data-veg-kind="fern"', 'data-veg-lod="0"', 'data-veg-lod="1"', 'data-veg-lod="2"', 'data-veg-lod="auto"', 'class="veg-head-add" data-veg-mode="place"', 'class="veg-studio-body', 'class="eyebrow"']) assert.ok(app.includes(a), a);
  // the Inspector reads its groups from the schema, never from a list of its own
  assert.match(app, /VL\.groupFields\(schema\(\)\)/); assert.ok(!/['"](Trunk|Roots|Branches|Foliage|Crown|Wood)['"]/.test(app.slice(app.indexOf('function buildParamControls'), app.indexOf('function labMaterial'))), 'no group is named in the Inspector');
  // one thumbnail system: the Lab asks the Asset Library's
  assert.match(lib, /thumbs = \{/); assert.match(lib, /OzoneAssetsUI = \{[^}]*thumbs, favourites/); assert.match(app, /A\.thumbs\.want\(e\.entry/); assert.ok(!/toDataURL\('image\/webp', 0\.8\)/.test(app) && !/indexedDB/.test(app), 'the Lab keeps no cache of pictures of its own');
  assert.match(app, /A\.thumbs\.end\(\)/); assert.match(app, /A\.toggleFavourite\(id\)/);
  // the viewport's options are the preview's, and what it makes it frees
  for (const m of ['setView(o)', 'setStyle(st)', 'frame()', '_bounds(arr, H)', '_camera(asp)']) assert.ok(pre.includes(m), m); assert.match(pre, /this\._free\(this\.quad\); this\._free\(this\.figure\)/); assert.match(pre, /if \(this\.model\) this\.model\.forEach\(\(m\) => this\._free\(m\)\);\n\s+this\.model = plant\.lods/);
  assert.match(pre, /uniform vec3 uPal\[6\]/); assert.match(pre, /floor\(t\*uStyle\.y\),uStyle\.y-1\.\)\/\(uStyle\.y-1\.\)/, 'the shader bands a tone as bandTone does');
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(app.slice(app.indexOf('const VL = window.OzoneVegLab'), app.indexOf('/* ---- landscape */'))), 'the workbench draws its icons; no emoji or dingbats');
  for (const sel of css.match(/(^|[},])\s*([.#][^{}]+)\{/g) || []) assert.ok(/ozv|oz-asset|vegStudio|vegParams|vegChips/.test(sel), 'a rule outside the workbench: ' + sel.trim().slice(0, 60));
});
