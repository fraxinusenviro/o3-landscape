// The Scene Editor (sceneeditor.js): its pure core — the palette, the brush, scenes as projects, the layout — and how it is
// wired into the page, the shell, the Scene Designer and the world maker.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const C = require('../sceneeditor.js'), SH = require('../shell.js'), PW = require('../procworld.js'), PM = require('../project.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ENTRIES = [
  { id: 'tree:redmaple', name: 'Red Maple', latin: 'Acer rubrum', category: 'trees', species: 'redmaple', tags: ['deciduous'] },
  { id: 'tree:coconut_palm', name: 'Coconut Palm', latin: 'Cocos nucifera', category: 'trees', species: 'coconut_palm', tags: ['palm'] },
  { id: 'shrub:lowbush', name: 'Lowbush blueberry', category: 'shrubs', species: 'lowbush' },
  { id: 'fern:ostrich', name: 'Ostrich fern', category: 'herbs', species: 'ostrich', kind: 'fern' },
  { id: 'lib:boulder_01', name: 'Boulder', category: 'geology' }, { id: 'lib:moss_clump', name: 'Moss clump', category: 'bryophytes' },
  { id: 'rock:granite', name: 'Granite stone', category: 'geology' }, { id: 'structure:wind_turbine', name: 'Wind turbine', category: 'infrastructure' },
  { id: 'imp:abc', name: 'My shed', category: 'infrastructure', mine: true }, { id: 'def:d1', name: 'My tall spruce', category: 'trees', kind: 'tree', species: 'redspruce', mine: true },
  { id: 'sky:clear', name: 'Clear day', category: 'environment' }, { id: 'vehicle:truck', name: 'Truck', category: 'vehicles' }, { id: 'community:bog', name: 'Bog', category: 'assemblies' },
];
const META = { redmaple: { regions: 'north-america eastern' }, coconut_palm: { regions: 'tropical pacific' }, redspruce: { regions: 'north-america' } };

test('the palette: only what can be placed, on its shelves, searchable, by region and favourite', () => {
  const L = C.paletteEntries(ENTRIES, (s) => META[s] || null);
  assert.deepStrictEqual(L.map((e) => e.id), ['tree:redmaple', 'tree:coconut_palm', 'shrub:lowbush', 'fern:ostrich', 'lib:boulder_01', 'lib:moss_clump', 'rock:granite', 'structure:wind_turbine', 'imp:abc', 'def:d1'], 'skies, vehicles and communities are not placed by hand');
  const by = Object.fromEntries(L.map((e) => [e.id, e.cats]));
  assert.deepStrictEqual(by['lib:boulder_01'], ['rocks']); assert.deepStrictEqual(by['lib:moss_clump'], ['ground']); assert.deepStrictEqual(by['def:d1'], ['mine', 'trees']); assert.deepStrictEqual(by['imp:abc'], ['imported', 'structures']);
  assert.deepStrictEqual(C.filterPalette(L, { cat: 'trees' }).map((e) => e.id), ['tree:redmaple', 'tree:coconut_palm', 'def:d1'], 'a definition stands on its plant’s shelf too');
  assert.deepStrictEqual(C.filterPalette(L, { cat: 'rocks' }).map((e) => e.id), ['lib:boulder_01', 'rock:granite']);
  assert.deepStrictEqual(C.filterPalette(L, { q: 'acer' }).map((e) => e.id), ['tree:redmaple'], 'the Latin name is searched');
  assert.deepStrictEqual(C.filterPalette(L, { cat: 'trees', region: 'tropical' }).map((e) => e.id), ['tree:coconut_palm']);
  assert.deepStrictEqual(C.filterPalette(L, { cat: 'favs', favs: new Set(['rock:granite']) }).map((e) => e.id), ['rock:granite']);
  assert.strictEqual(C.filterPalette(L, { q: 'zzz' }).length, 0);
  assert.deepStrictEqual(C.regionsOf(C.filterPalette(L, { cat: 'trees' }))[0], ['north-america', 2]); assert.strictEqual(C.regionName('north-america'), 'North America');
  const n = C.catCounts(L, new Set(['tree:redmaple'])); assert.deepStrictEqual([n.all, n.trees, n.favs, n.mine], [10, 3, 1, 1]);
  assert.strictEqual(C.paletteEntries(ENTRIES, null, (id) => !id.startsWith('imp:')).some((e) => e.id === 'imp:abc'), false, 'one that cannot be placed yet is left out');
  for (const c of ['trees', 'shrubs', 'ferns', 'rocks', 'structures', 'imported', 'mine', 'favs']) assert.ok(C.CATS.some((x) => x.id === c), c);
});

test('the scatter brush: values in range, and the Scene Designer’s rules made from it', () => {
  assert.deepStrictEqual(C.normBrush({}), C.BRUSH);
  const b = C.normBrush({ radius: 500, density: -1, spacing: 'x', scaleMin: 2, scaleMax: 0.5, turn: false });
  assert.deepStrictEqual(b, { radius: 80, density: 0.2, spacing: 2, scaleMin: 0.5, scaleMax: 2, turn: false });
  assert.deepStrictEqual(C.rulesOf(b), { spacing: 2, scaleMin: 0.5, scaleMax: 2, yawMin: 0, yawMax: 0 });
  assert.deepStrictEqual(C.rulesOf({ turn: true }, [{ key: 'tree:redmaple', weight: 1 }]).palette, [{ key: 'tree:redmaple', weight: 1 }]);
  const SC = require('../sceneobjects.js'), R = SC.normRules(C.rulesOf(C.normBrush({ spacing: 3 }))); assert.strictEqual(R.spacing, 3); assert.strictEqual(R.yawMax, 360);
});

test('scenes are projects: marked in meta, kept by the project format at VERSION 1, listed apart on Home', () => {
  const p = PM.create({ source: 'proc:flat:9:1:0:mixed', origin: [0, 0], width: 250, depth: 250 }, 'Glade');
  assert.ok(!C.isScene(p)); const m = C.markScene({ ...p, meta: { ground: 'sand' } }); assert.ok(C.isScene(m)); assert.strictEqual(m.meta.ground, 'sand', 'what else meta holds is kept');
  const back = PM.unpack(JSON.parse(JSON.stringify(PM.pack(m)))); assert.strictEqual(PM.VERSION, 1); assert.ok(C.isScene(back.project), 'the flag survives a project file');
  assert.ok(C.isSiteSource('proc:flat:9:1:0:mixed') && C.isSiteSource('proc:gentle:3:1:0:mixed') && !C.isSiteSource('proc:hills:3:1:0:mixed') && !C.isSiteSource('hrdem'));
  const other = PM.create({ source: 'hrdem', origin: [45, -63], width: 500, depth: 500 }, 'Brook'); other.opened = 5; m.opened = 9;
  assert.deepStrictEqual(C.scenesOf([other, m]).map((x) => x.name), ['Glade']);
  const r = SH.recents([m, other], []); assert.deepStrictEqual(r.map((x) => x.env), ['scene', 'studio']); assert.match(r[0].sub, /Scene/);
  assert.strictEqual(C.nextName(['Scene', 'scene 2']), 'Scene 3'); assert.strictEqual(C.nextName([], 'Glade copy'), 'Glade copy');
});

test('the gentle site: an empty site of its own, rolling a little, that parses back', () => {
  assert.ok(PW.SITES.gentle && !PW.LANDFORMS.gentle); const p = PW.normalize({ landform: 'gentle', seed: 4, size: 250 }), id = PW.sourceId(p);
  assert.match(id, /^proc:gentle:4:/); assert.ok(PW.isFlat(p)); assert.deepStrictEqual(PW.parseSource(id, 250), p); assert.strictEqual(PW.nameFor(p), 'Empty scene');
  const w = PW.make(p); let lo = Infinity, hi = -Infinity; for (let x = -120; x <= 120; x += 12) for (let z = -120; z <= 120; z += 12) { const h = w.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  assert.ok(hi - lo > 0.3 && hi - lo < 6, 'low swells: ' + (hi - lo).toFixed(2) + ' m'); assert.strictEqual(w.level, null); assert.strictEqual(w.stream(10), null);
});

test('layout, status and the other small parts', () => {
  assert.strictEqual(C.layoutOf(390, 844), 'phone'); assert.strictEqual(C.layoutOf(1024, 768), 'tablet'); assert.strictEqual(C.layoutOf(1366, 1024), 'desk'); assert.strictEqual(C.layoutOf(900, 400), 'phone');
  assert.strictEqual(C.statusText({}), 'Nothing placed yet'); assert.strictEqual(C.statusText({ n: 1200, kinds: 3, sel: 2, size: 250 }), '1,200 objects · 3 kinds · 2 selected · 250 m site');
  assert.match(C.statusText({ n: 1, tris: 2.4e6 }), /2\.4 M triangles/); assert.strictEqual(C.hourText(9.5), '09:30'); assert.strictEqual(C.groundFile('sand'), 'textures/ground_sand.jpg'); assert.strictEqual(C.groundFile('nope'), 'textures/ground_grass.jpg');
  for (const g of C.GROUNDS) assert.ok(fs.existsSync(path.join(__dirname, '..', C.groundFile(g.id))), g.id + ' has a picture');
  const AM = require('../atmosphere.js'); for (const L of C.LIGHTS) assert.ok(AM.byId(L.sky), L.sky + ' is a sky');
  for (const t of ['select', 'move', 'rotate', 'scale', 'place', 'scatter', 'erase']) assert.ok(C.TOOL_HINT[t], t);
});

test('Home: three environments, then the two Labs, the City Creator, the Library, the Scene Editor and Wetland Scene as a second tier with pictures', () => {
  assert.deepStrictEqual(SH.ENVIRONMENTS.map((e) => e.id), ['studio', 'island', 'planet']);
  assert.deepStrictEqual(SH.HOME_TOOLS.map((t) => t.id), ['veglab', 'terrainlab', 'city', 'assets', 'scene', 'wetland']);
  for (const t of SH.HOME_TOOLS) { const f = path.join(__dirname, '..', t.pic); assert.ok(fs.existsSync(f), t.pic); assert.ok(fs.statSync(f).size < 70000, t.pic + ' is small'); assert.ok(read('sw.js').includes(`'./${t.pic}'`), t.pic + ' is cached'); assert.ok(t.action && t.about && t.tag); }
  assert.strictEqual(SH.environmentOf({ scene: true }), 'scene'); assert.strictEqual(SH.environmentOf({ scene: true, home: true }), 'home'); assert.strictEqual(SH.environmentOf({ scene: true, lab: true }), 'lab');
  const sh = read('shell.js'); assert.ok(sh.includes("scene: document.body.classList.contains('oz-scene')") && sh.includes('OzoneSceneEditor.openProject(r.id)') && sh.includes("SH.HOME_TOOLS.map(tool)"));
  const css = read('shell.css'); assert.ok(/\.oz-tools\{[^}]*repeat\(6/.test(css) && /\.oz-env\{[^}]*min-height:clamp\(300px/.test(css), 'the second tier is six across and smaller than the environments');
});

test('wiring: loaded after the Scene Designer, cached, off in a game page; reuses Studio and OzoneScene, no renderer of its own', () => {
  const html = read('index.html'), sw = read('sw.js'), src = read('sceneeditor.js'), at = (f) => html.indexOf('src="' + f + '"');
  assert.ok(at('sceneeditor.js') > at('sceneobjects.js') && at('sceneobjects.js') > at('shell.js')); assert.ok(html.includes('href="sceneeditor.css"'));
  assert.ok(sw.includes("'./sceneeditor.js'") && sw.includes("'./sceneeditor.css'"));
  assert.ok(src.includes('!document.documentElement.dataset.kiosk && !window.OZONE_GAME'), 'a game page gets the core only'); assert.ok(read('sceneeditor.css').includes('body[data-play] .ozse'));
  assert.ok(!/getContext\(['"]webgl/.test(src) && !src.includes('createProgram'), 'no renderer of its own');
  for (const s of ['so.place(', 'so.arm(', 'so.select(', 'so.duplicate(', 'so.remove(', 'undoAny()', 'redoAny()', 'so.setRules(', 'so.setErase(', 'so.frame(', 'U.emptyScene(', 'A.thumbs.begin(', 'A.thumbs.want(', 'P.exportFile(', "SH.register({ id: 'scene'"]) assert.ok(src.includes(s), s);
  for (const g of ['botanyblast', 'acornalley']) assert.ok(read('games/' + g + '/index.html').includes('src="sceneeditor.js"'), g + ' page is in step');
  const so = read('sceneobjects.js'); assert.ok(so.includes("document.body.dataset.env === 'scene'") && so.includes('SE.takeAsset(asset)'));
  const pw = (read('procworld.js') + read('procworldui.js')); assert.ok(pw.includes("o.landform === 'gentle' ? 'gentle' : 'flat'") && pw.includes('!editor) SH.setDesignEnvironment(\'objects\''));
  assert.ok(read('shell.js').includes("{ label: 'Scene Editor', act: () => OzoneSceneEditor.enter() }"), 'Studio’s environment menu reaches it');
});

test('1.86.2 polish: toolbar fits, previews for every asset, tools toggle, stream points shown, Grid-only surface', () => {
  const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const se = rd('sceneeditor.js'), css = rd('sceneeditor.css'), al = rd('assetlib.js'), so = rd('sceneobjects.js'), sl = rd('sceneland.js'), app = rd('app.js');
  // 1. the toolbar never spills over the title: it scrolls, and closes up when it would not fit
  assert.ok(/\.ozse-tools\{[^}]*overflow-x:auto/.test(css) && !/\.ozse-tools\{[^}]*justify-content:flex-end/.test(css), 'tools scroll, not spill left');
  assert.ok(se.includes("root.classList.add('tight')") && se.includes("root.classList.add('tighter')"), 'layout() closes the toolbar up');
  // 2. stones, structures and other meshes get pictures in the palette too, while the Asset Library itself is closed
  assert.ok(/want\(e, img, pic\) \{ if \(e && e\.id\) wantThumb/.test(al), 'thumbs.want takes every kind of entry');
  assert.ok(!/meshOf\(e, 'thumb'\); if \(box\.hidden\)/.test(al) && al.includes("meshOf(e, 'thumb'); if (!thumbLive())"), 'mesh pictures go on while any list wants them');
  // 3. a second click on the tool in use puts it down
  assert.ok(se.includes("toolNow() === a ? 'select' : a"), 'tool toggles off');
  // 4. the stream being drawn shows its points on the view
  assert.ok(sl.includes('window.sceneDraftCourse') && so.includes('window.sceneDraftCourse()'), 'draft course drawn by the marker layer');
  // 5. a surface menu with Grid only
  assert.strictEqual(C.GROUNDS[0].id, 'grid'); assert.ok(se.includes("case 'surface': showMenu(b, surfaceMenu())"));
  assert.ok(app.includes('uniform vec3 uGridOnly') && app.includes('S.groundGrid?1:0') && app.includes('!S.groundGrid&&typeof drawGrass'), 'the shader rules the ground and the grass stays off');
});

test('1.86.3 touch: a finger on an object (or the selection, with Move/Turn/Resize) holds it and the view stays still', () => {
  const so = read('sceneobjects.js'), app = read('app.js');
  assert.ok(so.includes('window.sceneHolding = () => !!(SC.press && !SC.press.view)'), 'the scene says when a finger holds something');
  assert.ok(so.includes("const view = touch && !p.id && !(SC.mode !== 'select' && SC.sel.size)"), 'empty ground with plain Select is left to the view');
  assert.ok(so.includes('if (P.view) { SC.press = null; return; }'), 'a drag on empty ground becomes the view’s pan');
  assert.ok(/navToolHasLeft=\(\)=>[^;]*sceneHolding\(\)/.test(app), 'grab navigation leaves a held finger alone');
  assert.ok(app.includes('if(navToolHasLeft())return; // one finger paints'), 'and so does the one-finger look');
  assert.ok(so.includes("e.pointerType === 'touch') { // a fingertip covers more than a cursor"), 'touch picks within ~32 px on screen');
});

test('1.87 TreeGen layout: tool rail on the view, move gizmo, asset shelf, grid over any surface, axis gizmo, scene inspector', () => {
  const se = read('sceneeditor.js'), css = read('sceneeditor.css'), so = read('sceneobjects.js'), app = read('app.js'), SO = require('../sceneobjects.js');
  // 1. the object tools on a rail floating on the view; the top bar keeps the scene's own actions
  assert.ok(se.includes("const rail = el('nav', { class: 'ozse-rail'") && /rail = [^;]*tb\('select'[^;]*tb\('move'[^;]*tb\('place'[^;]*tb\('sculpt'[^;]*tb\('water'/.test(se), 'the tools are on the rail');
  assert.ok(!/const top = [^;]*tb\('select'/.test(se), 'and not in the top bar'); assert.ok(se.includes('rail.addEventListener(\'click\', onAct)') && se.includes("toolNow() === a ? 'select' : a"), 'a second tap puts a tool down');
  assert.ok(/\.ozse-rail\{[^}]*left:calc\(var\(--ozse-l/.test(css) && /\.ozse-rail \.ozse-tb\{[^}]*width:42px;height:42px/.test(css), 'finger-sized, on the view');
  assert.ok(/\.ozse-opts\{[^}]*left:calc\(var\(--ozse-l,240px\) \+ 72px\)/.test(css), 'the tool options beside the rail');
  // 2. the move gizmo: arrows for X and Z, a square for the plane, hit with a finger's reach, one undo step a drag
  const gz = { c: [100, 100], axes: { x: { u: [1, 0], ppm: 10, len: 78, on: true }, z: { u: [0, 1], ppm: 10, len: 78, on: true } }, sq: [14, 34] };
  assert.strictEqual(SO.gizmoHit(gz, 160, 103), 'x'); assert.strictEqual(SO.gizmoHit(gz, 104, 150), 'z'); assert.strictEqual(SO.gizmoHit(gz, 124, 124), 'xz'); assert.strictEqual(SO.gizmoHit(gz, 100, 100), 'xz');
  assert.strictEqual(SO.gizmoHit(gz, 160, 125), null, 'a cursor misses an arrow 25 px off'); assert.strictEqual(SO.gizmoHit(gz, 160, 120, 24), 'x', 'a finger reaches it'); assert.strictEqual(SO.gizmoHit(gz, 300, 300), null);
  assert.strictEqual(SO.gizmoHit({ ...gz, axes: { ...gz.axes, x: { ...gz.axes.x, on: false } } }, 160, 103), null, 'an arrow seen end-on is left out');
  assert.strictEqual(SO.axisDelta(gz.axes.x, 30, 7), 3); assert.strictEqual(SO.axisDelta({ u: [0, 1], ppm: 0 }, 5, 5), 0);
  assert.ok(so.includes("C.gizmoHit(gz, e.clientX - rr.left, e.clientY - rr.top, touch ? 24 : 14)") && so.includes('view: view && !axis'), 'a finger on the gizmo holds (the view stays still)');
  assert.ok(so.includes('C.axisDelta(D.ax, e.clientX - D.x0, e.clientY - D.y0px)') && so.includes('drawGizmo(g, gz,'), 'an arrow drags along its axis, drawn on the marker layer');
  // 3. the asset shelf under the view, in the view's inset; outliner left, inspector right
  assert.ok(se.includes("const shelf = el('section', { class: 'ozse-shelf'") && se.includes("s.setProperty('--ozse-b', Math.round(sH + bH) + 'px')"), 'the view stops above the shelf');
  assert.ok(se.includes('A.thumbs.want(e.entry') && se.includes("SE.view === 'list'") && se.includes("q('ozseCard')") && se.includes('SE.shelfShut') && se.includes("shelf.querySelector('.ozse-grip')"), 'pictures, list, size, fold, resize');
  assert.ok(/\.ozse-grid\{[^}]*minmax\(var\(--ozse-card/.test(css) && /\.ozse-outl\{[^}]*left:0/.test(css) && /\.ozse-side\{[^}]*bottom:var\(--ozse-s/.test(css));
  assert.ok(/\.ozse\[data-layout=phone\]\.drawer \.ozse-shelf\{transform:none\}/.test(css) && se.includes('if (L === \'phone\' && outSec.parentNode !== side) side.prepend(outSec)'), 'a phone: the shelf a drawer, the outliner in the sheet');
  // 4. Show grid over any surface, kept with the scene
  assert.ok(app.includes('uniform float uGridLines') && app.includes('(uGridOnly.x>.5||uGridLines>.5)') && app.includes('S.gridLines?1:0'), 'the shader rules lines over any surface');
  assert.ok(se.includes('p.meta.grid = true') && se.includes('S.gridLines = !!(p && p.meta && p.meta.grid)') && se.includes("'Show grid'"), 'in the project, the Surface menu and the view');
  // 5. the axis gizmo and Top and 3D views (perspective only: no orthographic camera)
  assert.ok(se.includes('function lookAlong(k, pos)') && se.includes('TOP_PITCH') && se.includes("class: 'ozse-axis'") && se.includes("'data-view': 'top'"));
  // 6. with nothing selected the inspector is the scene's: terrain, water, light
  assert.ok(se.includes("sec('terrain', 'Terrain'") && se.includes("sec('water', 'Water'") && se.includes("sec('light', 'Light'") && se.includes('LAND().setGroundwater(') && se.includes("data-do=\"shuffle\""));
});
