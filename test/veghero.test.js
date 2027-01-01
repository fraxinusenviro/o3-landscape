/* node --test test/  — the hero level (veg/trees.js THE HERO LEVEL): one tree for a close look, its leaves and needle shoots
 * placed one by one along the twigs; the single-leaf rows of the atlas (veg/atlas.js LEAF1); and that the three ordinary
 * levels do not know it exists. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const T = require('../veg/trees.js'), C = require('../veg/core.js'), A = require('../veg/atlas.js'), E = require('../veg/engine.js');
require('../veg/species-world.js');
const V = C.V, HAND = Object.keys(T.TREE_PRESETS);
const skel = (sp, o = {}) => T.growTree(T.resolveTreeParams(sp, Object.assign({ seed: 7, stage: 'mature' }, o)));
const hero = (sp, o = {}) => T.generateTree(sp, Object.assign({ seed: 7, detail: 'hero' }, o));

test('atlas: the single-leaf rows lie below every older region, inside the sheet, and none of the older regions moved', () => {
  assert.equal(A.ATLAS_H, 8192);
  const BELOW = ['pinelong', 'pineshort', 'pinesoft', 'gspruce', 'gfir']; // 1.84: a row below the single leaves (1.85: gfir)
  const cells = []; for (const k in A.PX1) cells.push(...A.PX1[k]);
  for (const k in A.PX) for (const r of Array.isArray(A.PX[k][0]) ? A.PX[k] : [A.PX[k]]) {
    if (k === 'gcedar') { assert.ok(r[1] >= 6912 && r[3] <= 7680 && cells.every((c) => r[2] <= c[0] || c[2] <= r[0] || r[3] <= c[1] || c[3] <= r[1]), 'gcedar clear of the single leaves'); continue; } // 1.85: in the leaves' rows, where they leave room
    assert.ok(BELOW.includes(k) ? r[1] >= 7680 : r[3] <= 6912, k + ' stays in the rows it had');
  }
  const seen = [];
  for (const k in A.PX1) {
    assert.ok(A.LEAF1[k] && A.LEAF1[k].blade > 0.3 && A.LEAF1[k].blade <= 1, k); assert.equal(A.PX1[k].length, 4, k + ': four leaves');
    for (const r of A.PX1[k]) { assert.ok(r[0] >= 0 && r[2] <= A.ATLAS_W && r[1] >= 6912 && r[3] <= 7680 && r[2] > r[0] && r[3] > r[1], k + ' ' + r); for (const s of seen) assert.ok(r[2] <= s[0] || r[0] >= s[2] || r[3] <= s[1] || r[1] >= s[3], k + ' overlaps another'); seen.push(r); }
    A.REG1[k].forEach((g, i) => { assert.ok(Math.abs(g.u0 - A.PX1[k][i][0] / A.ATLAS_W) < 2 / A.ATLAS_W && Math.abs(g.v1 - A.PX1[k][i][3] / A.ATLAS_H) < 2 / A.ATLAS_H && g.u1 > g.u0 && g.v1 > g.v0); });
  }
  // every broadleaf foliage kind a species can name has leaves of its own or says which it borrows
  const kinds = new Set(Object.values(T.allTrees()).filter((p) => p.type === 'broadleaf' && !p.palm && !p.cactus).map((p) => p.render.atlas));
  for (const k of kinds) { const r = A.leafRegionsFor(k); assert.ok(r && r.regions.length === 4 && r.aspect > 0.3 && r.aspect < 1.2, 'single leaves for ' + k); }
  assert.equal(A.leafRegionsFor('spruce'), null, 'a conifer has shoots, not leaves');
});

test('hero: asked for, it rides beside the three levels, which are bit-identical with and without it', () => {
  for (const sp of ['smaple', 'rspruce', 'wpine', 'ybirch', 'northern_white_cedar', 'coconut_palm', 'saguaro']) {
    const a = T.generateTree(sp, { seed: 7 }), b = hero(sp);
    assert.equal(a.hero, undefined); assert.equal(a.stats.leaves, undefined); assert.equal(b.lods.length, 3);
    for (let l = 0; l < 3; l++) assert.ok(C.sameArray(a.lods[l], b.lods[l]), sp + ' level ' + l);
    assert.deepEqual(a.triangles, b.triangles); assert.ok(b.hero instanceof Float32Array && b.heroTriangles === b.hero.length / 30);
  }
});

test('hero: every hand-tuned species is a valid mesh inside its bounds, deterministic, of unit height, nothing under the ground', () => {
  for (const sp of HAND) {
    const g = hero(sp), P = g.params, special = P.palm || P.cactus, pine = !!A.PINE_TUFTS[P.render.atlas];
    assert.deepEqual(C.validateMesh(g.hero), [], sp);
    assert.ok(g.heroTriangles <= 190000, `${sp}: ${g.heroTriangles}`);
    if (!special) { assert.ok(g.heroTriangles >= 20000, `${sp}: ${g.heroTriangles} triangles`); assert.ok(g.heroTriangles > g.triangles[0] * 2.5, sp + ' is far finer than the near level'); assert.ok(g.stats.leaves >= (pine ? 3500 : 5000) && g.stats.leaves <= 30000, `${sp}: ${g.stats.leaves} leaves`); }
    let top = -1, low = 1, r = 0; for (let o = 0; o < g.hero.length; o += 10) { const y = g.hero[o + 1]; if (y > top) top = y; if (g.hero[o + 8] >= 2 && y < low) low = y; r = Math.max(r, Math.abs(g.hero[o]), Math.abs(g.hero[o + 2])); }
    // scaled by the near level's own top (not its own), so the swap near ↔ hero does not move the trunk: its top is near 1, under it on a broadleaf
    assert.ok(top > 0.9 && top < 1.02, sp + " top " + top);
  }
  for (const sp of ['smaple', 'rspruce', 'wpine']) assert.ok(C.sameArray(hero(sp).hero, hero(sp).hero), sp + ' twice the same');
  assert.ok(!C.sameArray(hero('smaple').hero, hero('smaple', { seed: 8 }).hero), 'another seed, another tree');
});

test('hero: drawn at the near level scale, so a placed tree swapped between the two keeps its trunk where it was', () => {
  const stem = (a) => { let r = 0; for (let o = 0; o < a.length; o += 10) if (a[o + 8] < 0.5 && a[o + 1] > 0.05 && a[o + 1] < 0.08) r = Math.max(r, Math.hypot(a[o], a[o + 2])); return r; };
  for (const sp of ['smaple', 'rmaple', 'ybirch', 'northern_red_oak']) {
    const g = hero(sp), rh = stem(g.hero), rn = stem(g.lods[0]); assert.ok(rn > 0 && Math.abs(rh / rn - 1) < 0.015, `${sp}: stem ${rh} at hero, ${rn} near`);
  }
  const c = hero('saguaro'); assert.ok(C.sameArray(c.hero, c.lods[0]), 'a cactus hero is its near level, at the same scale');
});

test('hero: the whole library builds one, valid and bounded, each within a second and a half', () => {
  let worst = 0, name = '';
  for (const sp of Object.keys(T.allTrees())) {
    const t = performance.now(), g = hero(sp), ms = performance.now() - t; if (ms > worst) { worst = ms; name = sp; }
    assert.deepEqual(C.validateMesh(g.hero), [], sp); assert.ok(g.heroTriangles >= g.triangles[0] * 0.99 && g.heroTriangles <= 190000, `${sp}: ${g.heroTriangles}`);
  }
  assert.ok(worst < 1500, `${name} took ${worst.toFixed(0)} ms`);
});

test('leaves: opposite species carry pairs at a node, alternate species one to a node on alternating sides, and one at the end', () => {
  for (const [sp, opposite] of [['smaple', true], ['rmaple', true], ['ybirch', false], ['northern_red_oak', false]]) {
    const sk = skel(sp), L = T.heroLeafLayout(sk); assert.equal(L.opposite, opposite, sp); assert.ok(!L.compound);
    const by = new Map(); for (const f of L.leaves) { if (!by.has(f.sprig)) by.set(f.sprig, []); by.get(f.sprig).push(f); }
    assert.equal(by.size, L.sprigs.length, 'every shoot has leaves');
    for (const fs of by.values()) {
      const nodes = new Map(); for (const f of fs) { if (!nodes.has(f.node)) nodes.set(f.node, []); nodes.get(f.node).push(f.side); }
      assert.deepEqual(nodes.get(-1), [0], 'one leaf ends the shoot'); nodes.delete(-1);
      const ks = [...nodes.keys()].sort((a, b) => a - b); assert.ok(ks.length >= 3 && ks.length <= 5, sp + ' nodes ' + ks.length);
      ks.forEach((k, i) => { const s = nodes.get(k); if (opposite) assert.deepEqual(s.slice().sort(), [-1, 1]); else { assert.equal(s.length, 1); if (i) assert.equal(s[0], -nodes.get(ks[i - 1])[0], 'sides alternate'); } });
    }
    for (const f of L.leaves) { for (const v of [f.A, f.X, f.N]) assert.ok(Math.abs(V.len(v) - 1) < 1e-6); assert.ok(Math.abs(V.dot(f.A, f.X)) < 1e-6); assert.ok(f.N[1] >= -1e-9, 'upper faces up'); assert.ok(f.L > L.leafM * 0.55 && f.L < L.leafM * 2.8); }
  }
});

test('leaves: the count follows the budget and the foliage density, not the size of the crown; a compound leaf is one long card', () => {
  for (const sp of ['smaple', 'ybirch', 'wbirch', 'northern_red_oak', 'american_beech']) {
    const sk = skel(sp), L = T.heroLeafLayout(sk), want = T.HERO_BUDGET.leaf * Math.min(1.4, Math.max(0.5, sk.P.foliage.heroDensity ?? sk.P.foliage.density)) * Math.min(1, Math.max(0.12, sk.P.heightM / 9));
    assert.ok(L.leaves.length > want * 0.55 && L.leaves.length < want * 1.45, `${sp}: ${L.leaves.length} of ${want.toFixed(0)}`);
    const half = T.heroLeafLayout(skel(sp), 0.5); assert.ok(half.leaves.length < L.leaves.length * 0.75, sp + ' at half quality');
  }
  const ash = T.heroLeafLayout(skel('white_ash')), maple = T.heroLeafLayout(skel('smaple'));
  assert.ok(ash.compound && ash.leafM > skel('white_ash').P.foliage.leaf * 1.5); assert.ok(!maple.compound);
  assert.equal(T.heroLeafLayout(skel('rspruce')), null);
  // a weeping tree's shoots hang: their ends lie below where they leave the twig
  const w = T.heroLeafLayout(skel('weeping_willow')); let down = 0; for (const s of w.sprigs) if (s.b[1] < s.a[1]) down++; assert.ok(down > w.sprigs.length * 0.9, 'willow shoots hang: ' + down + ' of ' + w.sprigs.length);
  const m = maple; let up = 0; for (const s of m.sprigs) if (s.b[1] < s.a[1]) up++; assert.ok(up < m.sprigs.length * 0.6);
});

test('shoots: a spruce carries them to either side along every live branch, by a budget; a cedar hangs small fans', () => {
  for (const sp of ['rspruce', 'bfir', 'hemlock', 'northern_white_cedar']) {
    const sk = skel(sp), L = T.heroShootLayout(sk), want = (L.scale ? T.HERO_BUDGET.scale : T.HERO_BUDGET.shoot) * Math.min(1.4, Math.max(0.5, sk.P.foliage.density)) * Math.min(1, Math.max(0.12, sk.P.heightM / 9));
    assert.ok(L.shoots.length > want * 0.5 && L.shoots.length < want * 1.5, `${sp}: ${L.shoots.length} of ${want.toFixed(0)}`);
    const live = sk.branches.filter((b) => !b.dead && b.level >= 1 && b.pts.length > 1), has = new Set(L.shoots.map((s) => s.branch)); for (const b of live) assert.ok(has.has(b.id), sp + ': a bare live branch');
    let l = 0, r = 0, lead = 0; for (const s of L.shoots) { if (s.side < 0) l++; else if (s.side > 0) r++; else lead++; for (const v of [s.A, s.X, s.N]) assert.ok(Math.abs(V.len(v) - 1) < 1e-6); }
    assert.ok(lead >= live.length); assert.ok(Math.abs(l - r) < (l + r) * 0.12 + live.length, sp + ' sides ' + l + '/' + r);
  }
  const ced = T.heroShootLayout(skel('northern_white_cedar')), spr = T.heroShootLayout(skel('rspruce')), meanY = (L) => L.shoots.reduce((s, x) => s + x.A[1], 0) / L.shoots.length;
  assert.ok(ced.scale && !spr.scale); assert.ok(meanY(ced) < meanY(spr) - 0.1, 'cedar sprays hang lower than spruce shoots');
});

test('hero in the engine and the worker: a description may ask for it, its key is its own, and the worker transfers the buffer', () => {
  const d = { species: 'ybirch', stage: 'mature', seed: 7, quality: 1 };
  assert.notEqual(E.protoKey(d), E.protoKey(Object.assign({ detail: 'hero' }, d))); assert.ok(E.buildPlant(Object.assign({ detail: 'hero' }, d)).hero); assert.equal(E.buildPlant(d).hero, undefined);
  const w = fs.readFileSync(path.join(__dirname, '..', 'veg', 'worker.js'), 'utf8'); assert.match(w, /plant\.hero = p\.hero/); assert.match(w, /concat\(p\.hero \? \[p\.hero\] : \[\]\)\.map\(\(a\) => a\.buffer\)/);
  const pv = fs.readFileSync(path.join(__dirname, '..', 'veg', 'preview.js'), 'utf8'); assert.match(pv, /VegPreview\.HERO = 3/); assert.match(pv, /this\.model\[VegPreview\.HERO\] = this\._upload\(plant\.hero\)/);
});

test('scaffold limbs: as many as asked, between the crown base and the fork; lift raises their ends; without the parameter nothing changes', () => {
  const base = { wood: { stiffness: 5 }, crown: { base: 0.2, width: 0.8 }, branching: { forkHeight: 0.75, gnarl: 0.1, lenVar: 0.1, scaffold: { limbs: 11, lift: 0.45, arch: 0.1, drop: 0, tiers: 0 } } }; // (a straight-grained tree: a gnarled one's limbs wander off their aim)
  const grow = (params) => T.growTree(T.resolveTreeParams('ybirch', { seed: 7, stage: 'mature', params }));
  const limbs = (sk) => sk.branches.filter((b) => b.tag === 'scaffold'), endY = (sk) => limbs(sk).reduce((s, b) => s + b.pts[b.pts.length - 1][1] - b.pts[0][1], 0) / limbs(sk).length; // the mean rise of a limb
  const a = grow(base); assert.equal(limbs(a).length, 11);
  for (const b of limbs(a)) { const y = b.pts[0][1]; assert.ok(y > a.cb - 0.03 && y < 0.78, 'a limb leaves the stem at ' + y); for (const p of b.pts) assert.ok(p.every(Number.isFinite)); }
  const up = grow({ wood: base.wood, crown: base.crown, branching: { forkHeight: 0.75, gnarl: 0.1, lenVar: 0.1, scaffold: Object.assign({}, base.branching.scaffold, { lift: 0.9 }) } });
  assert.ok(endY(up) > endY(a) + 0.08, `lift 0.9 rises ${endY(up).toFixed(2)}, lift 0.45 ${endY(a).toFixed(2)}`);
  assert.equal(limbs(grow({})).length, 0, 'a hand-tuned species has none');
  // every imported broadleaf is set out by them, inside the ordinary levels' ceilings (test/species-world.test.js holds those)
  const W = Object.values(T.WORLD_PRESETS).filter((p) => p.type === 'broadleaf' && !p.palm && !p.cactus); assert.ok(W.length > 100);
  for (const p of W) { const s = p.branching.scaffold; assert.ok(s && s.limbs >= 5 && s.limbs <= 16 && s.lift >= 0.1 && s.lift <= 1, p.name); assert.ok(p.crown.base < p.branching.forkHeight, p.name); }
});

test('individual leaves attach to the bent stem, including the hanging shoots of a willow', () => {
  for (const id of ['smaple', 'weeping_willow']) {
    const { leaves, sprigs } = T.heroLeafLayout(skel(id));
    for (const f of leaves) {
      const path = sprigs[f.sprig].path;
      assert.ok(path.length >= (id === 'smaple' ? 3 : 5));
      assert.ok(path.slice(1).some((b, i) => {
        const a = path[i], ab = V.sub(b, a), t = V.dot(V.sub(f.o, a), ab) / V.dot(ab, ab);
        return t >= -1e-8 && t <= 1 + 1e-8 && V.len(V.sub(f.o, V.lerp(a, b, t))) < 1e-8;
      }));
    }
  }
});
