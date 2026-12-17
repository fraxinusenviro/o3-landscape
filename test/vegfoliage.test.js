/* node --test test/*.test.js  — foliage: pine shoot-tip tufts, spruce and fir shoots, the shade the foliage casts on itself, the new pines. */
const test = require('node:test'), assert = require('node:assert');
const T = require('../veg/trees.js'), A = require('../veg/atlas.js'), E = require('../veg/ecology.js'), C = require('../veg/core.js');
const PINES = ['rpine', 'wpine', 'jpine'], SHOOTED = ['rspruce', 'wspruce', 'bspruce', 'bfir', 'hemlock', 'tamarack'];
const G = require('../veg/glb.js');
const sk = (sp, o = {}) => { const s = T.growTree(T.resolveTreeParams(sp, Object.assign({ seed: 11, stage: 'mature' }, o))); T.meshTree(s, 0); return s; };

test('the three pines are species with their own tuft pictures in the atlas', () => {
  for (const sp of PINES) {
    const p = T.TREE_PRESETS[sp];
    assert.ok(p && p.type === 'conifer' && p.foliage.kind === 'fascicle', sp);
    assert.ok(A.TUFTS[p.render.atlas], `${sp} draws tufts`);
    const regs = A.regionsFor(p.render.atlas);
    assert.equal(regs.length, 2, `${sp}: a shoot tip and a branch end`);
    for (const r of regs) assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u1 > r.u0 && r.v1 > r.v0);
    const tf = A.PINE_TUFTS[p.render.atlas];
    // 1.84: needle brushes (side-on and end-on pictures) after TreeGen Studio; the older tuft specs carry a cluster
    assert.ok(tf.lengthM > 0 && (tf.brush ? tf.needleM > 0 && A.NEEDLE_BRUSHES[p.render.atlas] : tf.cluster.lengthM > 0), sp);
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

test('spruces, fir, hemlock and tamarack have their own shoot and branchlet pictures in the atlas', () => {
  for (const sp of SHOOTED) {
    const p = T.TREE_PRESETS[sp];
    assert.ok(A.SHOOTS[p.render.atlas] && A.SHOOT_SPRAYS[p.render.atlas], `${sp} draws shoots`);
    const regs = A.regionsFor(p.render.atlas), spec = A.SHOOT_SPRAYS[p.render.atlas];
    assert.equal(regs.length, 2, `${sp}: a shoot and a branchlet`);
    assert.ok(spec.lengthM[0] < spec.lengthM[1] && spec.needle[0] < spec.needle[1]);
    // the picture's shape matches the card's (twice as long as it is wide), so the needles are not stretched
    for (const k of [0, 1]) { const r = A.PX[p.render.atlas][k]; assert.equal((r[2] - r[0]) / (r[3] - r[1]), 2, `${sp} region ${k}`); }
  }
  assert.ok(A.SHOOT_SPRAYS.bfir.ranks > 0, 'a fir lays its needles in two ranks');
});

test('spruce, fir, hemlock and tamarack foliage follows the skeleton: every live secondary branch carries a picture set along it', () => {
  for (const sp of SHOOTED) {
    const s = sk(sp), H = s.P.heightM;
    assert.ok(s.cards.length > 300 && s.cards.every((c) => c.shoot && c.vee > 0), `${sp}: ${s.cards.length} shoot cards`);
    const sec = s.branches.filter((b) => !b.dead && b.level === 2 && b.length * H > 0.08);
    let carried = 0;
    for (const b of sec) {
      // its first picture starts within a few per cent of its length of the base, and runs out along the first stretch of it
      const lenM = b.length * H, base = b.pts[0], dir = C.V.norm(C.V.sub(b.pts[Math.max(1, Math.round((b.pts.length - 1) * Math.min(1, 0.6 / lenM)))], base));
      if (s.cards.some((c) => C.V.len(C.V.sub(c.o, base)) * H < Math.max(0.05, lenM * 0.04) && C.V.dot(c.y, dir) > 0.6)) carried++;
    }
    assert.ok(carried / sec.length > 0.97, `${sp}: ${carried} of ${sec.length} secondaries carry a picture from their base`);
    // every limb's leading end is clothed
    const limbs = s.branches.filter((b) => !b.dead && b.level === 1 && b.length * H > 0.2);
    const clothed = limbs.filter((b) => { const tip = b.pts[b.pts.length - 1]; return s.cards.some((c) => C.V.len(C.V.sub(C.V.add(c.o, C.V.mul(c.y, c.size)), tip)) * H < Math.max(0.25, c.size * H * 0.6)); }).length;
    assert.ok(clothed / limbs.length > 0.95, `${sp}: ${clothed} of ${limbs.length} limb ends clothed`);
  }
});

test('spruce, fir, hemlock and tamarack: two cards in a V up close, one beyond; triangles within budget; the mesh is valid', () => {
  for (const sp of SHOOTED) for (const stage of ['juvenile', 'mature']) {
    const t = T.generateTree(sp, { seed: 3, stage });
    assert.ok(t.triangles[0] < 30000, `${sp} ${stage}: ${t.triangles[0]} triangles up close`);
    assert.ok(t.triangles[1] < t.triangles[0] * 0.6 && t.triangles[2] < t.triangles[1] * 0.6, `${sp} ${stage}: ${t.triangles}`);
    for (const a of t.lods) assert.deepEqual(C.validateMesh(a), [], `${sp} ${stage}`);
  }
});

test('a GLB export keeps the foliage cards, whatever age fraction their part carries', () => {
  for (const sp of ['rspruce', 'rpine']) {
    const out = G.exportPlant(T.generateTree(sp, { seed: 3 }), T.treeMaterial(sp), {});
    const glb = G.readGLB(out.glb || out);
    assert.ok(glb.json.materials.some((m) => m.name === 'Foliage cards'), sp);
  }
});

test('every conifer picture file exists at its atlas region size, with a depth map of the same size', () => {
  const fs = require('fs'), path = require('path');
  const pngSize = (f) => { const b = fs.readFileSync(f); assert.equal(b.toString('ascii', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; };
  for (const [k, c] of Object.entries(A.CONIFER_PICTURES)) {
    assert.equal(c.files.length, A.PX[k].length, k);
    assert.ok(c.tone > 0.3 && c.tone <= 1, k);
    c.files.forEach((f, i) => {
      const r = A.PX[k][i], dir = path.join(__dirname, '..', 'textures', 'conifers');
      const [w, h, type] = pngSize(path.join(dir, f + '.png'));
      // a glaucous picture reuses another species' files, drawn scaled into its own regions
      if (c.glaucous) assert.ok(Math.abs(w / h - (r[2] - r[0]) / (r[3] - r[1])) < 0.01, f); else assert.deepEqual([w, h], [r[2] - r[0], r[3] - r[1]], f);
      assert.equal(type, 6, `${f}: RGBA`);
      assert.deepEqual(pngSize(path.join(dir, f + '_depth.png')).slice(0, 2), [w, h], f + '_depth');
    });
  }
});
