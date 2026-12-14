/* node --test test/  — the tree generator's wood model: pipe-model thickness and sag under load (veg/trees.js). */
const test = require('node:test'), assert = require('node:assert');
const T = require('../veg/trees.js'), C = require('../veg/core.js');
const SPECIES = Object.keys(T.TREE_PRESETS);
const grow = (sp, o = {}) => { const P = T.resolveTreeParams(sp, Object.assign({ seed: 11, stage: 'mature' }, o)); return T.growTree(P); };
const byId = (sk) => new Map(sk.branches.map((b) => [b.id, b]));
const radAt = (b, u) => { const f = u * (b.radii.length - 1), i = Math.min(b.radii.length - 2, Math.floor(f)); return b.radii[i] + (b.radii[i + 1] - b.radii[i]) * (f - i); };
const chordDeg = (b) => { const p = b.pts[0], q = b.pts[b.pts.length - 1]; return Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2])) * 180 / Math.PI; };

test('every species and stage grows a finite, valid tree with the wood model on', () => {
  for (const sp of SPECIES) for (const stage of T.STAGES) {
    const t = T.generateTree(sp, { seed: 5, stage });
    for (const a of t.lods) {
      assert.ok(a.length > 0, `${sp} ${stage} has geometry`);
      for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) assert.fail(`${sp} ${stage}: non-finite value`);
    }
    assert.ok(t.params.wood.physics, 'the wood model is on by default');
  }
});

test('the wood model is deterministic', () => {
  for (const sp of ['rspruce', 'smaple']) {
    const a = T.generateTree(sp, { seed: 9 }), b = T.generateTree(sp, { seed: 9 });
    for (let l = 0; l < 3; l++) assert.ok(C.sameArray ? C.sameArray(a.lods[l], b.lods[l]) : a.lods[l].every((v, i) => v === b.lods[l][i]), `${sp} lod ${l}`);
  }
});

test('physiology: false is the shape-only skeleton: the wood parameters do nothing to it', () => {
  for (const sp of ['bfir', 'ybirch']) {
    const a = grow(sp, { physiology: false }), b = grow(sp, { physiology: false, params: { wood: { stiffness: 0.01, leafLoad: 3, evenness: 1 } } });
    assert.equal(a.P.wood.physics, false);
    assert.deepEqual(b.branches.map((x) => [x.pts, x.radii]), a.branches.map((x) => [x.pts, x.radii]));
    const on = grow(sp);
    assert.notDeepEqual(on.branches.map((x) => x.radii), a.branches.map((x) => x.radii), 'the wood model changes the tree');
  }
});

test('DBH is still the allometric diameter at breast height', () => {
  for (const sp of SPECIES) {
    const sk = grow(sp), H = sk.P.heightM, trunk = sk.branches[0];
    // breast height is 1.3 m; find the trunk radius there along its polyline parameter
    const nT = trunk.pts.length - 1, tBH = Math.min(0.5, 1.3 / H), top = trunk.pts[nT][1];
    const r = radAt(trunk, Math.min(1, tBH / top)) * H, flare = 1 + sk.P.trunk.flare * Math.exp(-tBH * H / 0.55);
    assert.ok(Math.abs(r / flare - sk.P.trunk.dbh / 2) / (sk.P.trunk.dbh / 2) < 0.08, `${sp}: r ${r.toFixed(3)} vs dbh/2 ${(sk.P.trunk.dbh / 2).toFixed(3)}`);
  }
});

test('pipe model: no branch is thicker than the stem it leaves, and radii never grow toward the tip', () => {
  for (const sp of SPECIES) {
    const sk = grow(sp), ids = byId(sk);
    for (const b of sk.branches) {
      for (let i = 1; i < b.radii.length; i++) assert.ok(b.radii[i] <= b.radii[i - 1] + 1e-12, `${sp} branch ${b.id} thickens toward its tip`);
      if (b.level === 0 || b.dead) continue;
      const par = ids.get(b.parent);
      assert.ok(b.radii[0] <= radAt(par, b.attach) * 0.92 + 1e-9, `${sp} branch ${b.id} is thicker than its parent`);
    }
  }
});

test('pipe model: a branch carrying more foliage is thicker (Leonardo through the broadleaf fork)', () => {
  const sk = grow('smaple', { params: { wood: { evenness: 0 } } }), trunk = sk.branches[0];
  const stems = sk.branches.filter((b) => b.tag === 'stem');
  assert.ok(stems.length >= 2);
  // With e = 2 the area of the trunk at the fork is the sum of the stems' areas (other limbs leave below the fork).
  const top = trunk.radii[trunk.radii.length - 1], sum = stems.reduce((s, b) => s + b.radii[0] * b.radii[0], 0);
  assert.ok(Math.abs(sum - top * top) / (top * top) < 0.35, `area kept through the fork: ${sum.toExponential(2)} vs ${(top * top).toExponential(2)}`);
});

test('bending: branches sag below where they grew, thick limbs far less than thin shoots, the trunk not at all', () => {
  for (const sp of ['rspruce', 'hemlock', 'smaple']) {
    const off = grow(sp, { physiology: false }), on = grow(sp);
    assert.deepEqual(on.branches[0].pts.map((p) => p.map((v) => +v.toFixed(9))), off.branches[0].pts.map((p) => p.map((v) => +v.toFixed(9))), `${sp}: the trunk does not move`);
  }
  // Sag measured against the same skeleton with the load switched off (stiffness huge), so the grown direction cancels.
  const stiff = grow('smaple', { params: { wood: { stiffness: 1e9 } } }), soft = grow('smaple');
  const drop = (lvl) => { const d = []; soft.branches.forEach((b, i) => { if (b.level === lvl && !b.dead && b.pts.length > 2) d.push(chordDeg(stiff.branches[i]) - chordDeg(b)); }); d.sort((a, b) => a - b); return d[d.length >> 1]; };
  const d1 = drop(1), d3 = drop(3);
  assert.ok(d3 > 2, `twigs sag: ${d3.toFixed(1)}°`);
  assert.ok(d1 < d3, `thick limbs sag less than twigs: ${d1.toFixed(1)}° vs ${d3.toFixed(1)}°`);
  assert.ok(d3 < 45, `twigs do not hang straight down: ${d3.toFixed(1)}°`);
});

test('bending keeps every branch attached to its parent', () => {
  for (const sp of ['wpine', 'rmaple', 'hemlock']) {
    const sk = grow(sp), ids = byId(sk), H = sk.P.heightM;
    for (const b of sk.branches) {
      if (b.level === 0) continue;
      const par = ids.get(b.parent), f = b.attach * (par.pts.length - 1), i = Math.min(par.pts.length - 2, Math.floor(f)), k = f - i;
      const at = C.V.lerp(par.pts[i], par.pts[i + 1], k);
      assert.ok(C.V.len(C.V.sub(at, b.pts[0])) * H < 0.02, `${sp} branch ${b.id} came off its parent by ${(C.V.len(C.V.sub(at, b.pts[0])) * H).toFixed(3)} m`);
    }
  }
});

test('heavier foliage sags further; stiffer wood sags less', () => {
  const mean = (sk) => { const d = sk.branches.filter((b) => b.level === 1 && !b.dead).map(chordDeg); return d.reduce((a, b) => a + b, 0) / d.length; };
  const base = mean(grow('bfir')), heavy = mean(grow('bfir', { params: { wood: { leafLoad: 3 } } })), stiff = mean(grow('bfir', { params: { wood: { stiffness: 20 } } }));
  assert.ok(heavy < base, `heavier foliage hangs lower: ${heavy.toFixed(1)}° vs ${base.toFixed(1)}°`);
  assert.ok(stiff > base, `stiffer wood holds higher: ${stiff.toFixed(1)}° vs ${base.toFixed(1)}°`);
});

test('the wood parameters are in the editable schema and resolve from overrides', () => {
  for (const k of ['wood.evenness', 'wood.stiffness', 'wood.leafLoad']) assert.ok(T.TREE_SCHEMA.some((f) => f.key === k), k);
  const P = T.resolveTreeParams('wbirch', { seed: 1, params: { wood: { stiffness: 2.5 } } });
  assert.equal(P.wood.stiffness, 2.5);
  assert.equal(P.wood.evenness, T.TREE_PRESETS.wbirch.wood.evenness, 'species values not overridden are kept');
});

test('shrubs grow with the same engine: valid at every stage, many-stemmed, and kept out of the tree list', () => {
  for (const sp of Object.keys(T.SHRUB_PRESETS)) {
    assert.ok(!T.TREE_PRESETS[sp], sp + ' is not listed as a tree'); assert.equal(T.presetOf(sp), T.SHRUB_PRESETS[sp]);
    for (const stage of T.STAGES) {
      const t = T.generateTree(sp, { seed: 7, stage });
      for (const a of t.lods) { assert.ok(a.length > 0, `${sp} ${stage}`); for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) assert.fail(`${sp} ${stage}: non-finite value`); }
      assert.ok(t.triangles[0] < 4000, `${sp} ${stage}: ${t.triangles[0]} triangles`);
    }
    const sk = grow(sp), stems = sk.branches.filter((b) => b.tag === 'stem').length; assert.ok(stems >= 3, `${sp} has ${stems} stems`);
    const P = T.resolveTreeParams(sp, { seed: 1, stage: 'mature' }); assert.ok(P.heightM < 5 && P.branching.forkHeight < 0.15, sp);
  }
  assert.equal(T.presetOf('rspruce'), T.TREE_PRESETS.rspruce);
});
test('a stunted tree is shorter, thicker for its height and green lower than a stand-grown one of the same age', () => {
  for (const sp of ['bspruce', 'jpine', 'wbirch']) {
    const a = T.resolveTreeParams(sp, { seed: 3, stage: 'juvenile' }), b = T.resolveTreeParams(sp, { seed: 3, stage: 'juvenile', form: 'stunted' });
    assert.ok(b.heightM < a.heightM * 0.7, sp); assert.ok(b.trunk.dbh / b.heightM > a.trunk.dbh / a.heightM, sp); assert.ok(b.crown.base <= a.crown.base && b.crown.width > a.crown.width, sp);
    const t = T.generateTree(sp, { seed: 3, stage: 'juvenile', form: 'stunted' }); assert.ok(t.lods[0].length > 0);
  }
});

test('cacti: a saguaro is a ribbed column with arms once it is tall, a barrel cactus a short one without; no foliage', () => {
  const arms = (sp, stage, seed) => T.generateTree(sp, { seed, stage }).stats.branches - 1;
  let withArms = 0; for (let s = 1; s <= 12; s++) { const t = T.generateTree('saguaro', { seed: s, stage: 'mature' }); assert.ok(t.stats.heightM > 6 && t.stats.heightM < 13, `${t.stats.heightM}`); assert.equal(t.stats.cards, 0);
    for (const a of t.lods) for (let o = 0; o < a.length; o++) assert.ok(Number.isFinite(a[o])); if (arms('saguaro', 'mature', s) > 0) withArms++; }
  assert.ok(withArms >= 8, `${withArms} of 12 mature saguaros have arms`);
  for (let s = 1; s <= 6; s++) { assert.equal(arms('saguaro', 'sapling', s), 0); assert.equal(arms('barrel', 'mature', s), 0); }
  const t = T.generateTree('saguaro', { seed: 3, stage: 'mature' }), a = t.lods[0]; let top = 0; for (let o = 1; o < a.length; o += 10) top = Math.max(top, a[o]); assert.ok(Math.abs(top - 1) < 1e-6, 'unit height');
  assert.ok(t.triangles[0] > t.triangles[1] && t.triangles[1] > t.triangles[2]);
});
