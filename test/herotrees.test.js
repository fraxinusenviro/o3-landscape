/* node --test test/  — hero trees in Studio (herotrees.js, app.js HERO): which placed trees are drawn at the hero level, how
 * many by quality, that forests and communities never are, the wiring in app.js and vegapp.js, and the back-lit leaf fix in
 * the Studio and Planet plant shaders. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const H = require('../herotrees.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('budget: by quality preset, fewer on a touch device or iPad, halved while the governor holds the resolution low', () => {
  assert.deepEqual(H.budget({ preset: 'battery' }), { n: 0, range: 0, cap: H.CAP_BYTES });
  assert.equal(H.budget({ preset: 'balanced' }).n, 4); assert.equal(H.budget({ preset: 'quality' }).n, 6); assert.equal(H.budget({ preset: 'ultra' }).n, 8);
  assert.equal(H.budget({ preset: 'quality' }).range, 30);
  assert.equal(H.budget({ preset: 'custom', lod: 1 }).n, 6); assert.equal(H.budget({ preset: 'custom', lod: 0.5 }).n, 0);
  assert.equal(H.budget({ preset: 'ultra', lowPower: true }).n, 2); assert.equal(H.budget({ preset: 'battery', lowPower: true }).n, 0);
  assert.equal(H.budget({ preset: 'quality', adaptive: true, adapt: 0.55 }).n, 3); assert.equal(H.budget({ preset: 'quality', adaptive: true, adapt: 0.9 }).n, 6);
  assert.equal(H.budget({ preset: 'quality', adaptive: false, adapt: 0.5 }).n, 6, 'the governor only counts when it governs');
  assert.ok(H.CAP_BYTES >= 50 * 1048576 && H.CAP_BYTES <= 64 * 1048576);
});

test('select: the nearest N in view within range', () => {
  const c = (key, dist, inView = true) => ({ key, dist, inView });
  const cands = [c('a', 25), c('b', 5), c('c', 12), c('d', 8, false), c('e', 31), c('f', 18)];
  assert.deepEqual([...H.select(cands, null, { n: 3, range: 30 })].sort(), ['b', 'c', 'f']);
  assert.deepEqual([...H.select(cands, null, { n: 10, range: 30 })].sort(), ['a', 'b', 'c', 'f'], 'out of view and out of range never');
  assert.equal(H.select(cands, null, { n: 0, range: 30 }).size, 0); assert.equal(H.select([], null, { n: 4, range: 30 }).size, 0);
});

test('select: hysteresis, so a tree at the boundary of the range or of the count does not flicker', () => {
  const c = (key, dist) => ({ key, dist, inView: true });
  // range: a hero at 32 m (just out) stays one; a new tree at 32 m does not become one
  assert.ok(H.select([c('a', 32)], new Set(['a']), { n: 4, range: 30 }).has('a'));
  assert.ok(!H.select([c('a', 32)], new Set(), { n: 4, range: 30 }).has('a'));
  assert.ok(!H.select([c('a', 30 + H.MARGIN + 0.1)], new Set(['a']), { n: 4, range: 30 }).has('a'), 'past the margin it goes');
  // count: two trees swapping places by a metre or two do not swap the one hero
  let prev = H.select([c('a', 10), c('b', 11)], null, { n: 1, range: 30 }); assert.deepEqual([...prev], ['a']);
  prev = H.select([c('a', 11.5), c('b', 10)], prev, { n: 1, range: 30 }); assert.deepEqual([...prev], ['a'], 'kept');
  prev = H.select([c('a', 16), c('b', 10)], prev, { n: 1, range: 30 }); assert.deepEqual([...prev], ['b'], 'clearly nearer: changed');
});

test('eligible: placed trees only, never a community forest, a generated forest, a shrub or a fern', () => {
  const data = new Float32Array(8 * 5);
  const forest = { veg: { species: 'smaple' }, tree: true, data, n: 5, placedFrom: 3, placedData: data };
  assert.ok(H.eligible(forest));
  assert.ok(!H.eligible({ ...forest, placedFrom: 5 }), 'no placed instance: the forest alone');
  assert.ok(!H.eligible({ ...forest, placedData: new Float32Array(40) }), 'instances replaced since the placed ones were laid out');
  assert.ok(!H.eligible({ ...forest, tree: false }), 'a shrub or fern group');
  assert.ok(!H.eligible({ name: 'rock', data, n: 5, placedFrom: 3, placedData: data }), 'a library model');
  const pv = { pv: true, kind: 'tree', desc: { species: 'northern_red_oak', stage: 'mature', seed: 7 }, data, n: 5, placedFrom: 4, placedData: data };
  assert.ok(H.eligible(pv)); assert.ok(!H.eligible({ ...pv, placedFrom: 5 }), 'a community prototype with no plant added by hand');
  assert.ok(!H.eligible({ ...pv, kind: 'fern' }));
  assert.deepEqual(H.heroDesc(pv), { species: 'northern_red_oak', stage: 'mature', seed: 7, detail: 'hero' });
  assert.equal(H.heroDesc(forest).detail, 'hero'); assert.equal(forest.veg.detail, undefined, 'the group\'s own description is not changed');
});

test('wiring: app.js builds hero models lazily in the worker pool, draws them in the main pass, the near level in the shadow pass, and frees them', () => {
  const a = src('app.js');
  assert.match(a, /function requestHero\(g\)\{[^]*?VEGPOOL\.build\(desc,/, 'off the main thread, through the shared pool');
  assert.match(a, /for\(const g of todo\)VEGPOOL\.build\(g\.veg,/, 'the forest models use the same pool');
  assert.match(a, /const heroKeys=chooseHeroes\(c,fw,half\)/, 'updateLOD chooses the heroes');
  assert.match(a, /if\(H&&i>=g\.placedFrom&&heroKeys\.has\(heroKey\(g,d,o\)\)\)\{g\.heroBuf\.set\([^\n]*ht\[li\]\.push\(o\);continue;\}/, 'a hero leaves its ordinary bucket\'s visible part');
  assert.match(a, /if\(ht&&ht\[i\]\.length\)for\(const o of ht\[i\]\)\{g\.buckets\[i\]\.set\(d\.subarray\(o,o\+8\),m\.count\*8\);m\.count\+\+;\}/, '…and stays in its tail, for the shadow pass');
  assert.match(a, /if\(!SHADOW\.pass\)for\(const g of forestGroups\)\{const m=g\.hero;if\(!m\|\|!m\.vis[^\n]*drawGroup\(g,m,m\.vis,3,st\);\}/, 'main pass only (as lod 3: the level-of-detail tint tells it apart)');
  assert.match(a, /function releaseHero\(g\)\{const m=g\.hero;if\(!m\)return;gl\.deleteVertexArray\(m\.vao\);gl\.deleteBuffer\(m\.vb\);gl\.deleteBuffer\(m\.ib\);HERO\.bytes-=/);
  assert.match(a, /if\(HERO\.bytes\+need>HERO\.cap\)/, 'GPU memory capped');
  assert.match(a, /if\(g\.hero\)g\.hero\.vis=g\.hero\.count=0;/, 'the view from above draws every plant once');
  assert.match(a, /g\.placedFrom=g\.site\.length\/8;g\.placedData=g\.data;/, 'the Scene Designer\'s placed layer marks where its instances start');
  const v = src('vegapp.js');
  assert.match(v, /g\.placedFrom = g\.n - nu; g\.placedData = data;/, 'plants added by hand go last in a prototype\'s instances');
  assert.match(v, /releaseHero\(g\)/, 'a disposed prototype frees its hero model');
  assert.match(v, /g\.hero && g\.hero\.vis\) tris \+= g\.hero\.vis \* g\.hero\.vertexCount \/ 3/, 'hero triangles are counted');
  // loaded before app.js, and cached
  const ix = src('index.html'); assert.ok(ix.indexOf('src="herotrees.js"') > 0 && ix.indexOf('src="herotrees.js"') < ix.indexOf('src="app.js"'));
  assert.match(src('sw.js'), /'\.\/herotrees\.js'/);
});

test('shaders: a leaf card seen from behind is lit through, in Studio and on the Planet, as in the preview', () => {
  const a = src('app.js'), p = src('naturekit.js'), v = src('veg/preview.js');
  assert.match(v, /if\(back\)diff=max\(diff,\.78\*clamp\(\(\.45-ndl\)\/1\.45,0\.,1\.\)\);/);
  assert.match(a, /bool back=leaf&&vPart>2\.5&&vPart<5\.5&&dot\(n,V\)<0\.;if\(back\)n=-n;\n float ao=vAO,ndl=dot\(n,L\);\n float diff=leaf\?clamp\(\(ndl\+\.45\)\/1\.45,0\.,1\.\):max\(ndl,0\.\);\n if\(back\)diff=max\(diff,\.78\*clamp\(\(\.45-ndl\)\/1\.45,0\.,1\.\)\);/);
  assert.match(p, /bool back=leaf&&dot\(n,V\)<0\.&&vPart>2\.5;if\(back\)n=-n;/);
  assert.match(p, /float ndl=dot\(n,uSunDir\),diff=[^\n]*;if\(back\)diff=max\(diff,\.78\*clamp\(\(\.45-ndl\)\/1\.45,0\.,1\.\)\);/);
});

test('Pigeon City keeps close trees at canopy height and respects the mobile budget', () => {
  const city = H.flightBudget('pigeoncity', false), phone = H.flightBudget('pigeoncity', true);
  assert.ok(city.canopy && city.n === 6 && city.cap >= 6 * 190000 * 120);
  assert.ok(phone.canopy && phone.n === 2 && phone.cap === H.CAP_BYTES);
  assert.deepEqual(H.flightBudget('deadfall', false), H.budget({preset:'quality'}));
  const distances = [H.treeDistance(3, -17, 4, 21), H.treeDistance(3, -32, 4, 20), H.treeDistance(3, 12, 4, 20), H.treeDistance(0, -60, 0, 10)];
  assert.deepEqual(distances, [5, 13, 13, 50]);
  assert.deepEqual([...H.select(distances.map((dist, key) => ({ key, dist, inView: true })), null, city)], [0, 1, 2]);
});
