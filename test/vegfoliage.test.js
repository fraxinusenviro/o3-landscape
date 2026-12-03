/* node --test test/  — foliage: pine shoot-tip tufts, the shade the foliage casts on itself, and the new pines. */
const test = require('node:test'), assert = require('node:assert');
const T = require('../veg/trees.js'), A = require('../veg/atlas.js'), E = require('../veg/ecology.js'), C = require('../veg/core.js');
const PINES = ['rpine', 'wpine', 'jpine'];
const sk = (sp, o = {}) => { const s = T.growTree(T.resolveTreeParams(sp, Object.assign({ seed: 11, stage: 'mature' }, o))); T.meshTree(s, 0); return s; };

test('the three pines are species with their own tuft pictures in the atlas', () => {
  for (const sp of PINES) {
    const p = T.TREE_PRESETS[sp];
    assert.ok(p && p.type === 'conifer' && p.foliage.kind === 'fascicle', sp);
    assert.ok(A.TUFTS[p.render.atlas], `${sp} draws tufts`);
    const regs = A.regionsFor(p.render.atlas);
    assert.equal(regs.length, 2, `${sp}: a shoot tip and a branch end`);
    for (const r of regs) assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u1 > r.u0 && r.v1 > r.v0);
    assert.ok(A.PINE_TUFTS[p.render.atlas].lengthM > 0 && A.PINE_TUFTS[p.render.atlas].cluster.lengthM > 0);
  }
  // no two atlas regions overlap
  const rects = []; for (const v of Object.values(A.PX)) for (const r of Array.isArray(v[0]) ? v : [v]) rects.push(r);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], `atlas regions ${a} and ${b} overlap`);
  }
  for (const r of rects) assert.ok(r[2] <= A.ATLAS_W && r[3] <= A.ATLAS_H);
});

test('pine foliage is tufts at the ends of the live shoots, and the limbs are bare toward the stem', () => {
  for (const sp of PINES) {
    const s = sk(sp), H = s.P.heightM;
    assert.ok(s.cards.length > 200 && s.cards.every((c) => c.tuft), `${sp}: ${s.cards.length} tufts`);
    // every live shoot of the last order ends in a tuft (one starts within a tuft's length of its tip)
    const tips = s.branches.filter((b) => !b.dead && b.level === 2 && b.length * H > 0.3);
    let near = 0;
    for (const b of tips) {
      const tip = b.pts[b.pts.length - 1];
      if (s.cards.some((c) => C.V.len(C.V.sub(c.o, tip)) * H < 1.4)) near++;
    }
    assert.ok(near / tips.length > 0.97, `${sp}: ${near} of ${tips.length} shoot tips carry a tuft`);
    // the inner part of the crown is wood: little foliage near the stem
    const inner = s.cards.filter((c) => Math.hypot(c.o[0], c.o[2]) * H < 0.6).length;
    assert.ok(inner / s.cards.length < 0.1, `${sp}: ${inner} of ${s.cards.length} tufts within 0.6 m of the stem`);
  }
});

test('tufts are crossed three ways up close, two at middle distance, one far off; near triangles stay within budget', () => {
  for (const sp of PINES) {
    const t = T.generateTree(sp, { seed: 3 });
    assert.ok(t.triangles[0] < 30000, `${sp}: ${t.triangles[0]} triangles up close`);
    assert.ok(t.triangles[1] < t.triangles[0] * 0.75 && t.triangles[2] < t.triangles[1] * 0.5, `${sp}: ${t.triangles}`);
  }
});

test('foliage shade comes from the foliage: in range, darker inside the crown than at its edge', () => {
  for (const sp of ['rpine', 'wpine', 'rspruce', 'smaple', 'wbirch']) {
    const s = sk(sp), a = s.cards.map((c) => c.ao).sort((x, y) => x - y);
    assert.ok(a[0] >= 0.12 && a[a.length - 1] <= 1, sp);
    const med = a[a.length >> 1];
    assert.ok(med > 0.4 && med < 0.7, `${sp}: median shade ${med.toFixed(2)}`);
    // the tree's own shade field: low in the middle of the crown, high above its top
    const mid = s.shade([0, s.cb + (1 - s.cb) * 0.45, 0]), above = s.shade([0, 1.06, 0]);
    assert.ok(mid < above, `${sp}: inside ${mid.toFixed(2)} vs above ${above.toFixed(2)}`);
  }
});

test('each card carries its age in the fraction of its part, which every reader still rounds to a card', () => {
  for (const sp of ['jpine', 'ybirch']) {
    const t = T.generateTree(sp, { seed: 4 });
    let n = 0;
    for (const a of t.lods) for (let o = 8; o < a.length; o += C.FLOATS) if (a[o] >= 2.5 && a[o] < 3.5) { n++; assert.ok(a[o] >= 3 && a[o] <= 3.4501, `part ${a[o]}`); assert.equal(Math.round(a[o]), C.PART.CARD); }
    assert.ok(n > 0);
  }
});

test('the pine forest community and the barrens use the new pines, and every species in a community exists', () => {
  const com = E.COMMUNITIES.pineland;
  assert.ok(com && com.canopy.species.rpine > 0 && com.canopy.species.jpine > 0);
  for (const c of Object.values(E.COMMUNITIES)) for (const layer of ['canopy', 'understorey']) for (const sp of Object.keys(c[layer].species)) assert.ok(T.TREE_PRESETS[sp], `${sp} in ${c.name}`);
  // jack pine is the driest-site species of the three, red pine between it and white pine
  const dry = { moisture: 0.12, tpi: 6, slope: 5, canopy: 2 }, moist = { moisture: 0.5, tpi: 0, slope: 5, canopy: 2 };
  const s = (sp, env) => E.suitability(sp, env).value;
  assert.ok(s('jpine', dry) > 0.8 && s('rpine', dry) > 0.8 && s('wpine', dry) > 0.8);
  assert.ok(s('jpine', moist) < s('rpine', moist) && s('rpine', moist) < s('wpine', moist), 'on moister ground: white pine > red pine > jack pine');
});
