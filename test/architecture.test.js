'use strict';
// The architecture, held to the code (docs/ARCHITECTURE.md): every script belongs to exactly one layer of architecture.json, a
// script requires only its own layer or a lower one (the exceptions are named, with reasons), and docs/MODULES.md is what
// tools/build-architecture.mjs would write today.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), A = JSON.parse(fs.readFileSync(path.join(ROOT, 'architecture.json'), 'utf8'));
const layerOf = new Map(), twice = [];
for (const [id, L] of Object.entries(A.layers)) for (const m of [...(L.modules || []), ...Object.values(L.groups || {}).flatMap((g) => g.modules)]) { if (layerOf.has(m)) twice.push(m); layerOf.set(m, id); }
const scripts = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.js')).map((f) => (dir === '.' ? '' : dir + '/') + f.slice(0, -3));
// what is classified script by script: the root, the vegetation engine, the games' shared files. A game's own folder and
// windsim/ belong to Experiences whole (architecture.json "folders"), but for what is named from them.
const DISK = [...scripts('.'), ...scripts('veg'), ...scripts('games')];

test('the layers are the five of the vision, in rank order', () => {
  assert.deepEqual(Object.keys(A.layers).sort(), ['exchange', 'experiences', 'presentation', 'simulation', 'worlds']);
  const r = (k) => A.layers[k].rank; assert.ok(r('worlds') < r('simulation') && r('simulation') === r('exchange') && r('exchange') < r('presentation') && r('presentation') < r('experiences'));
  for (const L of Object.values(A.layers)) { assert.ok(L.title && L.about); assert.ok(!!L.modules !== !!L.groups, L.title + ' has modules or groups, not both'); }
});

test('every script is in exactly one layer, and every name in the file is a script', () => {
  assert.deepEqual(twice, [], 'in two layers');
  assert.deepEqual(DISK.filter((m) => !layerOf.has(m)), [], 'a script with no layer: add it to architecture.json');
  assert.deepEqual([...layerOf.keys()].filter((m) => !fs.existsSync(path.join(ROOT, m + '.js'))), [], 'named, but not on disk');
  for (const m of Object.keys(A.notes || {})) assert.ok(layerOf.has(m), 'a note for ' + m);
});

test('a script requires only its own layer or a lower one; the exceptions are named and still true', async () => {
  const { analyse } = await import('../tools/build-architecture.mjs'), now = analyse(ROOT);
  assert.deepEqual(now.requiresUp, Object.keys(A.exceptions).sort());
  for (const why of Object.values(A.exceptions)) assert.ok(why.length > 20, 'an exception says why');
});

test('what reaches up a layer by a global is recorded: nothing new unrecorded, nothing fixed left on the list', async () => {
  const { analyse } = await import('../tools/build-architecture.mjs'), now = analyse(ROOT), had = new Set(A.reaches);
  assert.deepEqual(now.reaches.filter((r) => !had.has(r)), [], 'a script names a global of a higher layer: move the script, lend it what it needs, or record it (node tools/build-architecture.mjs --accept)');
  assert.deepEqual(A.reaches.filter((r) => !now.reaches.includes(r)), [], 'no longer true: run node tools/build-architecture.mjs --accept');
  // Worlds and Simulation are what a game or another page takes without the application: they name nothing of Experiences but
  // what is listed here, and this list is not to grow
  const low = now.reaches.filter((r) => ['worlds', 'simulation'].includes(now.layerOf.get(r.split(' -> ')[0])) && now.layerOf.get(/\((.*)\)$/.exec(r)[1]) === 'experiences').map((r) => r.split(' -> ')[0]);
  assert.deepEqual([...new Set(low)], [], 'nothing below Presentation knows the application');
});

test('what each game uses is recorded, and a game names nothing of Studio', async () => {
  const { analyse } = await import('../tools/build-architecture.mjs'), now = analyse(ROOT);
  assert.deepEqual(now.games, A.games, 'run node tools/build-architecture.mjs --accept and read the diff');
  const studio = new Set(A.layers.experiences.groups.studio.modules);
  for (const [g, uses] of Object.entries(now.games)) for (const u of uses) assert.ok(!studio.has(/\((.*)\)$/.exec(u)[1]), g + ' uses ' + u);
});

test('no game\'s own file is named in a layer: a game belongs to Experiences whole', () => {
  for (const g of fs.readdirSync(path.join(ROOT, 'games'), { withFileTypes: true }).filter((d) => d.isDirectory())) for (const m of layerOf.keys()) assert.ok(!m.startsWith('games/' + g.name + '/'), m + ' is a game\'s own file');
});

test('the games stand on one stage and one nursery, not a copy each', () => {
  for (const g of ['deadfall', 'pigeoncity']) {
    const page = fs.readFileSync(path.join(ROOT, 'games', g, 'index.html'), 'utf8');
    assert.ok(page.includes(`<script src="games/stage.js" data-game="${g}"></script>`), g + ' stage'); assert.ok(page.includes('<script src="games/nursery.js" defer></script>'), g + ' nursery');
    assert.ok(!fs.existsSync(path.join(ROOT, 'games', g, 'stage.js')) && !fs.existsSync(path.join(ROOT, 'games', g, 'nursery.js')));
  }
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'); assert.ok(sw.includes("'./games/stage.js'") && sw.includes("'./games/nursery.js'"));
});

test('docs/MODULES.md is what the tool writes, and the documents the README names are there', async () => {
  const { render } = await import('../tools/build-architecture.mjs');
  assert.equal(fs.readFileSync(path.join(ROOT, 'docs', 'MODULES.md'), 'utf8'), render(), 'run node tools/build-architecture.mjs');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  for (const [, f] of readme.matchAll(/\]\((?!https?:|#)([^)#]+)/g)) assert.ok(fs.existsSync(path.join(ROOT, f)), 'README links to ' + f);
  assert.match(readme, /^# OZONE Landscape$/m);
});
