/* node --test test/  — the tree mesher's limbs (veg/trees.js): junction collars and sockets, bark by girth, closed tips,
 * buttress ridges and surface roots. */
const test = require('node:test'), assert = require('node:assert');
const T = require('../veg/trees.js'), C = require('../veg/core.js');
const V = C.V, TAU = Math.PI * 2;
const HAND = Object.keys(T.TREE_PRESETS).filter((k) => !T.TREE_PRESETS[k].cactus && !T.TREE_PRESETS[k].palm);
const skel = (sp, o = {}) => T.growTree(T.resolveTreeParams(sp, Object.assign({ seed: 11, stage: 'mature' }, o)));
// distance from a point to a polyline, and the polyline's radius at the nearest point
function nearest(par, p) {
  let best = Infinity, r = 0;
  for (let i = 0; i < par.pts.length - 1; i++) {
    const a = par.pts[i], b = par.pts[i + 1], ab = V.sub(b, a), u = Math.min(1, Math.max(0, V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1e-12))), d = V.len(V.sub(p, V.add(a, V.mul(ab, u))));
    if (d < best) { best = d; r = par.rad[i] + (par.rad[i + 1] - par.rad[i]) * u; }
  }
  return { d: best, r };
}
// bark triangles of a level of detail, as [{p, uv}] triples
function barkTris(arr) { const out = []; for (let o = 0; o + 30 <= arr.length; o += 30) { if (arr[o + 8] > 1.5) continue; out.push([0, 10, 20].map((k) => ({ p: [arr[o + k], arr[o + k + 1], arr[o + k + 2]], u: arr[o + k + 6], v: arr[o + k + 7] }))); } return out; }

test('collar: a branch base swells toward its parent and eases back within a few radii; levels 1 and 2 only', () => {
  for (const lvl of [1, 2]) {
    const r = 0.04, len = 4, at = (s) => T.collarProfile(s, r, len, lvl);
    assert.ok(at(0) > 1.2 && at(0) < 1.5, `level ${lvl}: ${at(0)} at the base`);
    let prev = at(0); for (let s = 0.01; s < 1; s += 0.01) { const v = at(s); assert.ok(v <= prev + 1e-12 && v >= 1, 'falls steadily, never under 1'); prev = v; }
    assert.ok(at(Math.max(5 * r, 0.1 * len)) < 1.02, `gone within a few radii: ${at(Math.max(5 * r, 0.1 * len))}`);
    assert.ok(at(0.03 * len) < 1 + 0.6 * (at(0) - 1), 'most of it within the first few percent of the branch');
  }
  assert.ok(T.collarProfile(0, 0.04, 4, 1) > T.collarProfile(0, 0.04, 4, 2), 'a limb off the trunk has the stronger collar');
  assert.equal(T.collarProfile(0, 0.04, 4, 0), 1); assert.equal(T.collarProfile(0, 0.04, 4, 3), 1);
});

test('socket: a branch leaving a cylinder is seated on its surface, all the way round', () => {
  const par = { pts: [[0, 0, 0], [0, 1, 0], [0, 2, 0]], rad: [0.1, 0.1, 0.1] };
  for (const ang of [90, 60, 35, 120]) for (const rc of [0.02, 0.06, 0.092]) {
    const a = ang * Math.PI / 180, d = [Math.sin(a), Math.cos(a), 0], pts = [[0, 0.8, 0], V.add([0, 0.8, 0], V.mul(d, 0.6)), V.add([0, 0.8, 0], V.mul(d, 1.2))];
    const so = T.limbSocket(par, pts, [rc, rc * 0.9, rc * 0.8], 8, 0.3);
    assert.ok(so, `${ang}° r ${rc}: seated`);
    assert.equal(so.ring.length, 9); assert.equal(so.ring[8], so.ring[0]);
    for (const s of so.ring) {
      const q = nearest(par, s.p);
      assert.ok(q.d <= 0.1 + 1e-9, `${ang}° r ${rc}: ring vertex outside the parent by ${(q.d - 0.1).toExponential(2)}`);
      assert.ok(q.d >= 0.1 * 0.9, `${ang}° r ${rc}: ring vertex ${(q.d / 0.1).toFixed(3)} of the way out: just under the bark, not buried`);
      assert.ok(Math.abs(V.len(s.n) - 1) < 1e-6, 'unit normal');
      assert.ok(V.dot(s.n, V.norm([s.p[0], 0, s.p[2]])) > 0.55, 'the normal is turned most of the way to the parent\'s');
    }
    assert.ok(so.rS <= 0.94 * 0.1 + 1e-12 && so.rS >= Math.min(rc, 0.094), 'the seated ring carries the collar, and never outgrows the parent');
    assert.ok(so.tmax < so.dl && so.tmin > 0, 'the ring lies between the parent\'s axis and the branch\'s next point');
  }
  // nothing to seat: off the parent's end, along it, or never out of it
  assert.equal(T.limbSocket(par, [[0, 2, 0], [0.1, 2.5, 0]], [0.05, 0.04], 6, 0.3), null, 'a branch off the end (a fork) is not socketed');
  assert.equal(T.limbSocket(par, [[0, 1, 0], [0.02, 1.6, 0]], [0.03, 0.02], 6, 0.3), null, 'a branch running along its parent');
  assert.equal(T.limbSocket(par, [[0, 1, 0], [0.05, 1.0, 0]], [0.03, 0.02], 6, 0.3), null, 'a branch that never leaves its parent');
});

test('sockets on grown trees: every seated ring lies on or just inside the parent as it is drawn, round the parent\'s own axis', () => {
  for (const sp of ['rspruce', 'wpine', 'hemlock', 'smaple', 'ybirch', 'wbirch']) {
    const sk = skel(sp); sk.probe = []; T.meshTree(sk, 0, 1);
    const near = sk.probe.filter((j) => j.lod === 0);
    assert.ok(near.length > 12, `${sp}: ${near.length} junctions seated`);
    assert.ok(near.some((j) => j.level === 1), `${sp}: limbs off the trunk`);
    if (!T.isConifer(sp)) assert.ok(near.some((j) => j.level === 2), `${sp}: second-order branches`); // (a spruce's are too fine to be geometry)
    for (const j of near) {
      const c = j.ring.slice(0, -1).reduce((a, p) => V.add(a, p), [0, 0, 0]).map((v) => v / (j.ring.length - 1)), q = nearest(j.par, c);
      assert.ok(q.d <= q.r * 1.02, `${sp} branch ${j.id}: socket centre ${(q.d / q.r).toFixed(2)} parent radii off the parent's axis`);
      for (const p of j.ring) { const e = nearest(j.par, p); assert.ok(e.d <= e.r * 1.03 + 1e-7, `${sp} branch ${j.id}: a base vertex stands ${((e.d / e.r - 1) * 100).toFixed(1)}% outside its parent`); }
      assert.ok(j.rS <= 0.94 * j.Rp + 1e-12, 'the ring fits the parent');
    }
    // the far level is as it was: nothing is seated there
    sk.probe = []; T.meshTree(sk, 2, 1); assert.equal(sk.probe.length, 0, `${sp}: no sockets at the far level`);
  }
});

test('bark by girth: whole turns from the circumference, held along a limb; grain in proportion from trunk to twig', () => {
  assert.equal(T.barkLoops(0.05), 1); assert.equal(T.barkLoops(T.BARK_TILE_M), 1); assert.equal(T.barkLoops(2 * T.BARK_TILE_M), 2); assert.equal(T.barkLoops(3.1 * T.BARK_TILE_M), 3);
  assert.equal(T.barkLoops(2 * T.BARK_TILE_M, 2), 1, 'a coarser bark (bark.scale) takes fewer turns');
  for (const c of [0.03, 0.2, 0.7, 1.5, 3, 5]) { const n = T.barkLoops(c), tile = T.barkTile(c, n); assert.ok(Number.isInteger(n) && n >= 1); assert.ok(tile >= 0.04 && tile <= 1.15 * T.BARK_TILE_M + 1e-12, `tile ${tile}`); }
  for (const sp of ['rspruce', 'smaple', 'wpine', 'wbirch']) {
    const t = T.generateTree(sp, { seed: 4 }), H = t.params.heightM, tris = barkTris(t.lods[0]);
    // The renderer's rule: texture u = 2 × uv.x, texture v = uv.y / 30 × height × 0.7. Per triangle, how many metres one repeat
    // covers round the limb and along it (from the uv gradient), on triangles big enough to measure.
    let n = 0; const ratios = [], along = [];
    for (const tr of tris) {
      const [a, b, c] = tr, e1 = V.sub(b.p, a.p), e2 = V.sub(c.p, a.p), du1 = (b.u - a.u) * 2, du2 = (c.u - a.u) * 2, dv1 = (b.v - a.v) / 30 * H * 0.7, dv2 = (c.v - a.v) / 30 * H * 0.7, det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) < 1e-9) continue;
      // dP/du and dP/dv in metres per repeat
      const pu = V.mul(V.sub(V.mul(e1, dv2), V.mul(e2, dv1)), H / det), pv = V.mul(V.sub(V.mul(e2, du1), V.mul(e1, du2)), H / det), wu = V.len(pu), wv = V.len(pv);
      if (!(wu > 0 && wv > 0)) continue; n++; ratios.push(wv / wu); along.push(wv);
    }
    assert.ok(n > 500, `${sp}: ${n} bark triangles measured`);
    ratios.sort((x, y) => x - y); along.sort((x, y) => x - y);
    const q = (arr, f) => arr[Math.floor((arr.length - 1) * f)];
    // grain about as long as wide on most of the wood, and under 5 times on 90% of it (the median was 6–50 times, the 90th percentile ~140), and never wider than long by much
    assert.ok(q(ratios, 0.05) > 0.6, `${sp}: 5th percentile of along/across ${q(ratios, 0.05).toFixed(2)}`);
    assert.ok(q(ratios, 0.5) < 2, `${sp}: median along/across ${q(ratios, 0.5).toFixed(2)}`);
    assert.ok(q(ratios, 0.9) < 5, `${sp}: 90th percentile of along/across ${q(ratios, 0.9).toFixed(2)}`);
    // one repeat never covers more than the nominal tile (+15%) along a limb, nor less than the twig floor
    assert.ok(q(along, 0.98) < 1.3 * T.BARK_TILE_M, `${sp}: longest tile ${q(along, 0.98).toFixed(2)} m`);
    assert.ok(q(along, 0.02) > 0.03, `${sp}: shortest tile ${q(along, 0.02).toFixed(3)} m`);
  }
});

test('bark by girth: every ring closes on a whole number of turns (no seam jump), the same number all along a limb', () => {
  const sk = skel('smaple'), M = T.meshTree(sk, 0, 1).array(), H = sk.P.heightM;
  // the trunk is drawn first: its rings are runs of quads; collect uv.x extremes per triangle strip of the trunk by height
  // rings are the rows of vertices sharing a v that start at u = 0 (apex and cap vertices carry a mid-triangle u of their own)
  const rows = new Map();
  for (let o = 0; o < M.length; o += 10) { if (M[o + 8] > 0.5) continue; const turns = M[o + 6] * 2; assert.ok(turns >= -1e-6, 'u is not negative'); const key = M[o + 7].toFixed(4), r = rows.get(key) || [Infinity, 0]; r[0] = Math.min(r[0], turns); r[1] = Math.max(r[1], turns); rows.set(key, r); }
  let rings = 0; const maxU = new Map();
  for (const [k, [lo, hi]] of rows) { if (lo > 1e-9) continue; rings++; maxU.set(k, hi); assert.ok(hi >= 1 - 1e-4 && Math.abs(hi - Math.round(hi)) < 1e-4, `a ring ends at ${hi} turns`); }
  assert.ok(rings > 200, `${rings} rings checked`);
  // the trunk of this maple (≈0.55 m through) carries two turns, a twig one
  const trunkTurns = Math.max(...[...maxU.values()]); assert.equal(Math.round(trunkTurns), T.barkLoops(TAU * sk.P.trunk.dbh / 2));
});

test('texel density: the bark is drawn at a like scale on the trunk and on a limb a quarter its girth', () => {
  // along-limb tile height from the profile itself: trunk and limbs thick enough for a whole tile agree within the grain's allowance
  const trunkC = 1.7, limbC = 0.42, twigC = 0.06;
  const tt = T.barkTile(trunkC, T.barkLoops(trunkC)), tl = T.barkTile(limbC, T.barkLoops(limbC)), tw = T.barkTile(twigC, T.barkLoops(twigC));
  assert.ok(tt / tl < 2 && tt / tl > 1, `trunk ${tt.toFixed(2)} m, limb ${tl.toFixed(2)} m per repeat`);
  assert.ok(tw >= 0.04 && tw <= 1.3 * twigC + 1e-9, 'a twig\'s repeat follows its girth, with a floor');
  // across: metres per repeat round the stem
  const across = (c) => c / T.barkLoops(c);
  for (const c of [0.5, 0.9, 1.3, 2.2, 3.5]) assert.ok(across(c) >= T.BARK_TILE_M * 0.62 && across(c) <= T.BARK_TILE_M * 1.5, `${c} m round: ${across(c).toFixed(2)} m per turn`);
});

test('tips: live shoots end in a point, cut ends are capped; no open ring is left on dead wood', () => {
  const t = T.generateTree('rspruce', { seed: 5 });
  assert.deepEqual(C.validateMesh(t.lods[0]), []); assert.deepEqual(C.validateMesh(t.lods[1]), []); assert.deepEqual(C.validateMesh(t.lods[2]), []);
  const dead = barkTris(t.lods[0]).length; assert.ok(dead > 0);
  // a senescent conifer with a broken top: the break is closed in dead wood
  let broken = null; for (let s = 1; s < 40 && !broken; s++) { const x = T.generateTree('rspruce', { seed: s, stage: 'senescent' }); if (x.stats.brokenTop) broken = x; }
  assert.ok(broken, 'a broken-topped spruce'); assert.deepEqual(C.validateMesh(broken.lods[0]), []);
});

test('buttresses and roots are off unless a species opts in, and then the trunk is the plain one', () => {
  for (const sp of ['rspruce', 'bfir', 'wpine', 'hemlock', 'wbirch', 'tamarack']) {
    const P = T.resolveTreeParams(sp, { seed: 3, stage: 'senescent' }), sk = T.growTree(P), R = T.rootPlan(sk);
    assert.equal(P.trunk.buttresses, 0); assert.equal(P.trunk.roots, 0); assert.equal(R.S, 0); assert.equal(R.roots.length, 0);
    for (const a of [0, 1, 2.5]) for (const h of [0, 0.3, 2]) assert.equal(R.at(a, h), 1);
    // the trunk's rings are circles about its axis with the skeleton's own radii (no ridges, no added rings): ground ring
    const M = T.meshTree(sk, 0, 1).array(), c = sk.branches[0].pts[0], r0 = sk.branches[0].radii[0]; let n = 0;
    for (let o = 0; o < M.length && n < 12; o += 10) { const d = Math.hypot(M[o] - c[0], M[o + 1] - c[1], M[o + 2] - c[2]); if (Math.abs(M[o + 1]) < r0 && d < r0 * 1.2 && M[o + 7] === 0) { assert.ok(Math.abs(d - r0) < r0 * 1e-4, `${sp}: ground ring radius ${d} vs ${r0}`); n++; } }
    assert.ok(n > 0, sp);
    let low = 0; for (let o = 1; o < M.length; o += 10) if (M[o + 7] < 1.5 && M[o] < low) low = M[o]; assert.ok(low * P.heightM > -0.12, `${sp}: no wood dives into the ground (${(low * P.heightM).toFixed(3)} m)`);
  }
  // overrides switch them on for any species
  const a = T.generateTree('wbirch', { seed: 3 }), b = T.generateTree('wbirch', { seed: 3, params: { trunk: { buttresses: 5, buttress: 0.4, roots: 5, rootLength: 1.2 } } });
  assert.ok(b.triangles[0] > a.triangles[0], 'ridges and roots add geometry near'); assert.equal(b.triangles[2], a.triangles[2], 'and none far off');
});

test('buttresses and roots: grown in with age, ridges that decay with height, roots that leave the foot and dive; near level only', () => {
  for (const k of ['trunk.buttresses', 'trunk.buttress', 'trunk.roots', 'trunk.rootLength']) assert.ok(T.TREE_SCHEMA.some((f) => f.key === k && f.group === 'Trunk'), k);
  for (const sp of ['smaple', 'rmaple', 'ybirch']) {
    assert.ok(T.TREE_PRESETS[sp].trunk.buttresses >= 3 && T.TREE_PRESETS[sp].trunk.roots >= 3, sp);
    const young = T.rootPlan(skel(sp, { stage: 'sapling' })), old = T.rootPlan(skel(sp, { stage: 'senescent' })), mid = T.rootPlan(skel(sp));
    assert.equal(young.S, 0); assert.equal(young.roots.length, 0, `${sp}: a sapling has neither`);
    assert.ok(old.S > mid.S && mid.S > 0, `${sp}: stronger with age`); assert.ok(old.roots.length >= mid.roots.length && mid.roots.length >= 2);
    // a ridge is strongest at the ground on its own azimuth, gone by the buttress height, and never a hollow
    const N = old.N, peak = old.at(0, 0);
    assert.ok(peak > 1.3, `${sp}: a ridge stands ${peak.toFixed(2)}× the stem's radius at the ground`);
    let prev = peak; for (let h = 0; h <= old.hB + 0.2; h += 0.05) { const v = old.at(0, h); assert.ok(v <= prev + 1e-9 && v >= 1); prev = v; }
    assert.equal(old.at(0, old.hB + 0.01), 1); assert.ok(old.at(Math.PI / N, 0) < 1 + 1e-9, 'nothing between two ridges');
    for (let a = 0; a < TAU; a += 0.1) assert.ok(old.at(a, 0.2) >= 1);
    const t = T.generateTree(sp, { seed: 11, stage: 'senescent' }), plain = T.generateTree(sp, { seed: 11, stage: 'senescent', params: { trunk: { buttresses: 0, buttress: 0, roots: 0 } } }), H = t.params.heightM;
    assert.deepEqual(C.validateMesh(t.lods[0]), []);
    // wood reaches out along the ground beyond the plain tree's foot, and a little under it; only at the near level
    const reach = (arr) => { let r = 0, low = 0; for (let o = 0; o < arr.length; o += 10) { if (arr[o + 8] > 0.5 || arr[o + 1] * H > 0.4) continue; r = Math.max(r, Math.hypot(arr[o], arr[o + 2]) * H); low = Math.min(low, arr[o + 1] * H); } return { r, low }; };
    const A = reach(t.lods[0]), B = reach(plain.lods[0]);
    assert.ok(A.r > B.r + 0.5, `${sp}: roots reach ${A.r.toFixed(2)} m against a ${B.r.toFixed(2)} m foot`); assert.ok(A.low < -0.02 && A.low > -0.6, `${sp}: they dive (${A.low.toFixed(2)} m)`);
    assert.ok(reach(t.lods[2]).r < B.r * 1.6 + 0.2, 'no roots far off'); assert.equal(t.triangles[2], plain.triangles[2]);
    assert.ok(t.triangles[0] - plain.triangles[0] < 0.08 * plain.triangles[0], `${sp}: ${t.triangles[0] - plain.triangles[0]} triangles for the roots and ridges`);
  }
});

test('limbs are deterministic per seed and differ between seeds', () => {
  for (const sp of ['smaple', 'rspruce']) {
    const a = T.generateTree(sp, { seed: 21, stage: 'senescent' }), b = T.generateTree(sp, { seed: 21, stage: 'senescent' }), c = T.generateTree(sp, { seed: 22, stage: 'senescent' });
    for (let l = 0; l < 3; l++) assert.ok(C.sameArray(a.lods[l], b.lods[l]), `${sp} lod ${l}`);
    assert.ok(!C.sameArray(a.lods[0], c.lods[0]));
  }
  const p = T.rootPlan(skel('smaple', { stage: 'senescent', seed: 5 })), q = T.rootPlan(skel('smaple', { stage: 'senescent', seed: 5 }));
  assert.deepEqual(p.amp, q.amp); assert.deepEqual(p.roots, q.roots);
});

test('every hand-tuned species meshes validly at every stage with the new limbs, within the triangle ceilings', () => {
  for (const sp of HAND) for (const stage of T.STAGES) {
    const t = T.generateTree(sp, { seed: 6, stage });
    for (let l = 0; l < 3; l++) assert.deepEqual(C.validateMesh(t.lods[l]), [], `${sp} ${stage} lod ${l}`);
    assert.ok(t.triangles[0] <= 20000 && t.triangles[1] <= 9500 && t.triangles[2] <= 2600, `${sp} ${stage}: ${t.triangles}`);
  }
});
