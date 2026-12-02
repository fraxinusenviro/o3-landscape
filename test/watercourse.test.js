/* node --test test/*.test.js — the watercourse design engine on synthetic ground with known answers. */
const test = require('node:test'), assert = require('node:assert');
const S = require('../sculpt.js'), W = require('../watercourse.js');
const N = 201, SIZE = 200; // 1 m cells
const plane = (fn) => { const v = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[j * N + i] = fn((i / (N - 1) - 0.5) * SIZE, (j / (N - 1) - 0.5) * SIZE); return v; };
const G = (v) => S.makeGrid(v, N, N, SIZE, SIZE);
const tilt = (g = 0.01) => plane((x) => 100 - g * x); // falls g toward the east
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const run = (v, params, pts = [[-90, 0], [90, 0]]) => { const g = G(v), op = { type: 'watercourse', pts, params }, r = S.evaluate(g, v, op, {}), out = v.slice(); if (r.box) S.writeBox(g, out, r.box, r.out); return { g, op, r, out, res: W.result(op) }; };
const codes = (r, level) => r.warnings.filter((w) => !level || w.level === level).map((w) => w.code);

test('registered with the sculpt engine as a line operation', () => {
  assert.equal(S.KIND.watercourse, 'line'); assert.equal(S.LABEL.watercourse, 'Watercourse');
});
test('trapezoidal section: bed below the bank tops by the bankfull depth, banks at their slopes', () => {
  const { g, r, out } = run(tilt(), { bankfullWidth: 5, bankfullDepth: 0.8, leftHV: 1.5, rightHV: 2.5, bedCurve: 0 });
  assert.deepEqual(r.errors, []); assert.equal(r.stats.fillM3 < 0.5, true, 'a channel cut on a plane is cut');
  near(S.sample(g, out, 0, 0), 100 - 0.8, 0.03, 'thalweg'); // ground 100 at x = 0
  // left looking downstream (east) is north (−z). Left top 2.5 m out at 100; the bank starts 1.5 × 0.8 = 1.2 m inside it
  near(S.sample(g, out, 0, -2.5 + 0.6), 100 - 0.4, 0.06, 'left bank half-way up at 1.5:1');
  near(S.sample(g, out, 0, 2.5 - 1.0), 100 - 0.4, 0.06, 'right bank half-way up at 2.5:1');
  near(S.sample(g, out, 0, 4), 100, 0.01, 'beyond the top the ground is untouched');
});
test('replace semantics: the design evaluated on its own result changes nothing', () => {
  for (const p of [{ bankfullWidth: 4, bankfullDepth: 0.7 }, { template: 'compound', bankfullWidth: 4, bankfullDepth: 0.7, lowFlowWidth: 1.2, benchWidth: 3 }, { bankfullWidth: 4, bankfullDepth: 0.7, units: [{ id: 'p', type: 'pool', s0: 40, s1: 60 }] }]) {
    const a = run(tilt(), p, [[-80, 10], [0, -5], [80, 0]]), b = run(a.out, p, [[-80, 10], [0, -5], [80, 0]]);
    assert.ok(a.r.stats.cutM3 > 50); near(b.r.stats.cutM3 + b.r.stats.fillM3, 0, 0.5, 'second pass volume ' + JSON.stringify(p));
  }
});
test('centreline preparation: drawn uphill, it is turned to run downstream; smoothed and thinned', () => {
  const v = tilt(), g = G(v), pts = W.prepareCentreline(g, v, [[60, 0], [20, 3], [-20, -3], [-60, 0]]);
  assert.ok(pts[0][0] < pts[pts.length - 1][0], 'upstream (west, higher) first');
  const kept = W.prepareCentreline(g, v, [[60, 0], [-60, 0]], { keepDirection: true }); assert.ok(kept[0][0] > 0);
});
test('profile modes: a constant grade, and control points', () => {
  const v = plane(() => 100), gr = run(v, { profile: 'grade', zStart: 99.5, gradePct: 0.5, bankfullWidth: 3, bankfullDepth: 0.5 });
  near(gr.res.A.bed[0], 99.5, 1e-6); near(gr.res.A.bed[0] - gr.res.A.bed[gr.res.A.n - 1], 180 * 0.005, 0.01, '0.5 % over 180 m');
  const ct = run(v, { profile: 'controls', controls: [{ s: 0, z: 99.4 }, { s: 90, z: 99.2 }, { s: 180, z: 98.4 }], bankfullWidth: 3, bankfullDepth: 0.5 });
  near(W.result(ct.op).A.bed[Math.round(90 / ct.res.A.ds)], 99.2, 0.01, 'grade break held');
  near(S.sample(ct.g, ct.out, 0, 0), 99.2, 0.03, 'surface at the grade break');
});
test('pools: the bed is deepened by the pool depth, the rise at its exit is intended; a rise elsewhere is reported', () => {
  const p = run(tilt(0.005), { bankfullWidth: 4, bankfullDepth: 0.6, units: [{ id: 'p1', type: 'pool', s0: 80, s1: 100, depth: 0.5, entry: 0.3, exit: 0.3 }] }), A = p.res.A, i = Math.round(90 / A.ds);
  near(A.base[i] - A.bed[i], 0.5, 1e-6, 'pool depth at the middle');
  assert.ok(codes(p.r).includes('adverse-intended')); assert.ok(!codes(p.r, 'geometry').includes('adverse'));
  assert.ok(codes(p.r).includes('pools-hold'), 'residual pool noted'); assert.ok(!codes(p.r, 'geometry').includes('sink'), 'the pool is not an unintended depression');
  const hump = run(plane(() => 100), { profile: 'controls', controls: [{ s: 0, z: 99.4 }, { s: 90, z: 99.6 }, { s: 180, z: 99 }], bankfullWidth: 3, bankfullDepth: 0.4 });
  assert.ok(codes(hump.r, 'geometry').includes('adverse'), 'unintended rise reported');
  const acc = run(plane(() => 100), { profile: 'controls', controls: [{ s: 0, z: 99.4 }, { s: 90, z: 99.6 }, { s: 180, z: 99 }], bankfullWidth: 3, bankfullDepth: 0.4, accept: ['adverse'] });
  assert.equal(acc.r.warnings.find((w) => w.code === 'adverse').level, 'accepted', 'a deliberate exception is kept but marked accepted');
});
test('riffle raises its crest; step–pool makes a staircase', () => {
  const r = run(tilt(0.01), { bankfullWidth: 4, bankfullDepth: 0.6, units: [{ id: 'r1', type: 'riffle', s0: 60, s1: 80, crest: 0.15, entry: 0.3, exit: 0.3 }] }), A = r.res.A;
  near(A.bed[Math.round(70 / A.ds)] - A.base[Math.round(70 / A.ds)], 0.15, 1e-6);
  const st = run(tilt(0.05), { bankfullWidth: 2.5, bankfullDepth: 0.5, units: [{ id: 's1', type: 'step', s0: 40, s1: 80, spacing: 10, poolDepth: 0, poolLength: 0.4 }] }), B = st.res.A;
  const z = (s) => B.bed[Math.round(s / B.ds)];
  near(z(42) - z(48), 0, 0.05, 'a tread is level'); assert.ok(z(49.5) - z(50.5) > 0.3, 'drop at the lip ' + (z(49.5) - z(50.5)));
});
test('substrate: mixtures normalise to 100 %, and D50 comes from the class shares', () => {
  const n = W.normalise({ gravel: 45, cobble: 45 }); near(n.mix.gravel, 50, 1e-9); assert.ok(n.scaled);
  near(W.grain({ gravel: 100 }).d50, Math.sqrt(2 * 64), 1e-6, 'log-uniform gravel');
  const g = W.grain({ gravel: 50, sand: 50 }); near(g.d50, 2, 1e-6, 'the class boundary'); near(W.grain({ bedrock: 50, gravel: 50 }).d50, Math.sqrt(2 * 64), 1e-6, 'bedrock left out of the size statistics');
  const P = W.norm({ units: [{ type: 'riffle', s0: 10, s1: 20 }], substrate: [{ s0: 15, s1: 18, zone: 'bed', mix: { boulder: 100 } }] });
  assert.equal(W.mixAt(P, null, 12, 'bed'), W.UNIT_MIX.riffle); assert.deepEqual(W.mixAt(P, null, 16, 'bed'), { boulder: 100 }); assert.equal(W.mixAt(P, null, 50, 'bed'), P.bedMix);
  near(W.stricklerN(32), Math.pow(0.032, 1 / 6) / 21.1, 1e-9);
});
test("hydraulics: Manning's normal depth in a wide rectangular channel", () => {
  const S0 = 0.01, n = 0.035, B = 20, Q = 12, r = run(tilt(S0), { template: 'rect', bankfullWidth: B, bankfullDepth: 2, scenario: 'custom', Q, n }), H = r.res.hyd;
  // analytic: Q = (1/n) B y (By/(B+2y))^(2/3) S^½
  let lo = 0, hi = 2; for (let k = 0; k < 60; k++) { const y = (lo + hi) / 2, A = B * y, q = A * Math.pow(A / (B + 2 * y), 2 / 3) * Math.sqrt(S0) / n; if (q < Q) lo = y; else hi = y; }
  const mid = H.rows[H.rows.length >> 1]; near(mid.depth, (lo + hi) / 2, 0.04, 'normal depth'); near(mid.V, Q / mid.A, 1e-9, 'velocity'); near(mid.A, B * mid.depth, 0.08 * B * mid.depth, 'area (the 1 m grid softens vertical walls)');
  near(mid.tau, 1000 * 9.81 * mid.R * mid.S, 1e-6, 'shear stress = ρgRS'); assert.ok(H.assumptions.length >= 5);
  for (const row of H.rows) assert.ok(row.wse >= row.zbed - 1e-9);
});
test('flow scenarios scale with the bankfull capacity; a change of flow needs no terrain work', () => {
  const r = run(tilt(0.005), { bankfullWidth: 4, bankfullDepth: 0.7, scenario: 'bankfull' }), H = W.hydraulics(r.res, { scenario: 'low' });
  near(H.Q, 0.1 * H.Qbf, 1e-9); const Hb = W.hydraulics(r.res, { scenario: 'bankfull' }); near(Hb.Q, Hb.Qbf, 1e-9);
  const mid = Hb.rows[Hb.rows.length >> 1]; near(mid.wse, r.res.A.zBF[mid.i], 0.08, 'bankfull flow reaches the bankfull elevation');
});
test('a pool holds a level surface behind the riffle crest downstream of it', () => {
  const r = run(tilt(0.005), { bankfullWidth: 4, bankfullDepth: 0.7, scenario: 'low', units: [{ id: 'p', type: 'pool', s0: 70, s1: 90, depth: 0.6 }, { id: 'r', type: 'riffle', s0: 92, s1: 104, crest: 0.2 }] }), H = r.res.hyd;
  const inPool = H.rows.filter((q) => q.X.s > 78 && q.X.s < 86); assert.ok(inPool.length && inPool.every((q) => q.pooled), 'pooled behind the crest');
  const lvl = inPool.map((q) => q.wse); near(Math.max(...lvl) - Math.min(...lvl), 0, 1e-6, 'level water');
});
test('volumes by zone and by unit add up to the operation', () => {
  const r = run(tilt(), { template: 'compound', profile: 'grade', zStart: 99.3, gradePct: 1, bankfullWidth: 4, bankfullDepth: 0.7, benchWidth: 2, units: [{ id: 'p', type: 'pool', s0: 40, s1: 60 }, { id: 'f', type: 'riffle', s0: 70, s1: 80 }] });
  const z = r.r.meta.byZone, u = r.r.meta.byUnit, tz = Object.values(z).reduce((s, q) => s + q.cutM3 - q.fillM3, 0), tu = Object.values(u).reduce((s, q) => s + q.cutM3 - q.fillM3, 0);
  near(tz, -r.r.stats.netM3, 2, 'zones'); near(tu, -r.r.stats.netM3, 2, 'units'); assert.ok(z.bench.cutM3 > 10 && u.p.cutM3 > 5);
});
test('validation: impossible sections are refused with a reason', () => {
  const g = G(tilt()), err = (params) => S.validate(g, { type: 'watercourse', pts: [[-50, 0], [50, 0]], params });
  assert.ok(err({ bankfullWidth: 0 }).length); assert.ok(err({ bankfullWidth: 2, bankfullDepth: 1, leftHV: 2, rightHV: 2 }).some((e) => /widen/.test(e)));
  assert.ok(err({ bankfullWidth: 4, bankfullDepth: 0.5, leftHV: 1, rightHV: 1, lowFlowWidth: 3 }).some((e) => /low-flow/.test(e)));
  assert.ok(err({ units: [{ type: 'pool', s0: 10, s1: 5 }] }).length); assert.ok(err({ n: 0.5 }).length); assert.deepEqual(err({}), []);
  assert.ok(S.validate(g, { type: 'watercourse', pts: [[-50, 0], [50, 0], [0, 20], [0, -20]], params: {} }).some((e) => /crosses itself/.test(e)));
});
test('a channel ending below the ground beyond it is reported as a blocked outlet', () => {
  const r = run(tilt(), { bankfullWidth: 3, bankfullDepth: 0.8 }, [[-60, 0], [40, 0]]);
  assert.ok(codes(r.r, 'geometry').includes('outlet')); assert.ok(!codes(r.r, 'geometry').includes('sink'), 'the backed-up reach is the outlet, not a second warning');
});
test('replay: a watercourse in an operation list gives the same design every time', () => {
  const v = tilt(), g = G(v), ops = [{ type: 'grade', pts: [[-20, 20], [20, 20], [20, 40], [-20, 40]], params: { mode: 'offset', value: -0.3, tieHV: 3 } }, { type: 'watercourse', pts: [[-80, 0], [80, 30]], params: { bankfullWidth: 3, bankfullDepth: 0.6 } }];
  const a = S.replay(g, v, ops), b = S.replay(g, v, ops); assert.deepEqual(Array.from(a.values), Array.from(b.values)); assert.ok(a.results[1].stats.cutM3 > 50);
});
test('the reach for the renderer: stations with the design section and a water surface', () => {
  const r = run(tilt(0.005), { bankfullWidth: 4, bankfullDepth: 0.7, units: [{ id: 'p', type: 'pool', s0: 70, s1: 90 }] }), R = W.channelReach(r.res);
  assert.ok(R.st.length > 100); const q = R.st[R.st.length >> 1]; assert.equal(q.secZ.length, q.secO.length); assert.ok(q.wet && q.zw > q.zbed && q.wL > q.wR);
  assert.ok(R.st.some((s) => s.unit === 0), 'pool stations coded as pools');
});
test('procedural morphology: a deterministic pool–riffle sequence within the reach', () => {
  const r = run(tilt(0.01), { bankfullWidth: 3, bankfullDepth: 0.5 }, [[-90, 0], [-30, 15], [30, -15], [90, 0]]);
  const a = W.generate(r.res, { kind: 'pool-riffle', seed: 7 }), b = W.generate(r.res, { kind: 'pool-riffle', seed: 7 });
  assert.deepEqual(a, b); assert.ok(a.filter((u) => u.type === 'pool').length >= 3 && a.some((u) => u.type === 'riffle'));
  for (const u of a) assert.ok(u.s0 >= 0 && u.s1 <= r.res.A.L + 1e-6 && u.s1 > u.s0);
  const sp = W.generate(r.res, { kind: 'step-pool' }); assert.equal(sp[0].type, 'step');
});
test('channel.js draws a designed reach from its own section, and a sketched line at its own width', () => {
  const C = require('../channel.js'), v = tilt(0.01), r = run(v, { bankfullWidth: 4, bankfullDepth: 0.7 }), R = W.channelReach(r.res), g = r.g;
  const env = { height: (x, z) => S.sample(g, r.out, x, z), area: () => 1e6 };
  const net = C.buildNetwork([{ reach: R, source: 'design' }, { pts: [[-80, 50], [80, 60]], source: 'sketch', width: 6, depth: 0.9, snap: false, meander: 0, stage: 0.5 }], env, { seed: 3 });
  assert.equal(net.reaches.length, 2); const d = net.reaches[0], q = d.st[d.st.length >> 1];
  near(C.profile(q, 0), S.sample(g, r.out, q.x, q.z), 0.08, 'the bed mesh is the design surface'); assert.equal(C.profile(q, q.hwL + 1), null);
  const sk = net.reaches[1], mid = sk.st[sk.st.length >> 1]; near(mid.W, 6, 6 * 0.3, 'sketch width'); near(mid.zw - mid.ztm, 0.5 * mid.D, 1e-6, 'its own stage');
  const zw = q.zw; C.setWater(d, net.o); assert.equal(q.zw, zw, 'restaging leaves designed water alone');
  const M = C.meshes(net); assert.ok(M.water && M.bed && M.banks); const Z = C.query(net, q.x, q.z); assert.equal(Z.zone, 'water');
});
