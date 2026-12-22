/* node --test test/  — the forest floor: the substrate weights, the field from trees, wood, water and trails, and the patches. */
const test = require('node:test'), assert = require('node:assert');
const C = require('../groundcover.js');

const flat = { height: () => 10, wet: () => 0.3 };
const fieldWith = (env, trees = [], wood = [], size = 60) => { const F = C.makeField(size, size, 0.5); C.splatTrees(F, trees); C.splatWood(F, wood); C.setBase(F, env); C.compose(F); return F; };

test('the weights are the Lab\'s: shares add to one; wet ground favours fern then moss, dry needle ground litter', () => {
  for (const [m, sl, ho, sh, nd, wd, dr] of [[0.1, 0, 0, 1, 1, 0, 0], [0.7, 0.1, 0.05, 0.6, 0, 0, 0.3], [1, 0, 0.2, 1.5, 0, 1, -1]]) {
    const w = C.weights(m, sl, ho, sh, nd, wd, dr); assert.ok(Math.abs(w.dry + w.damp + w.moss - 1) < 1e-9); assert.ok(w.wet >= 0 && w.wet <= 1); }
  const dry = C.weights(0.1, 0, 0, 1, 1, 0, 0), damp = C.weights(0.55, 0, 0, 0.5, 0, 0, 0), wood = C.weights(0.55, 0, 0, 0.5, 0, 1, 0);
  assert.ok(dry.dry > 0.5, 'dry ground under conifers is mostly litter: ' + dry.dry);
  assert.ok(damp.damp > dry.damp * 2, 'moist ground is fern ground');
  assert.ok(wood.moss > damp.moss && wood.damp < damp.damp, 'by wood, moss takes over from fern');
  assert.ok(C.weights(0.4, 0.6, 0, 0.5, 0, 0, 0).wet < C.weights(0.4, 0, 0.2, 0.5, 0, 0, 0).wet, 'slopes drain, hollows collect');
});

test('no trees, no forest floor; under a stand of spruce, needles; under maple, leaves', () => {
  const open = fieldWith(flat);
  assert.ok(C.sample(open, 0, 0).floor < 0.01, 'open ground is not forest floor');
  const stand = (con) => { const t = []; for (let x = -24; x <= 24; x += 4) for (let z = -24; z <= 24; z += 4) t.push(x, z, 16, con); return t; };
  const spruce = C.sample(fieldWith(flat, stand(1)), 2, 2), maple = C.sample(fieldWith(flat, stand(0)), 2, 2);
  assert.ok(spruce.floor > 0.9 && maple.floor > 0.9, 'a closed stand is all floor');
  assert.ok(spruce.needle > spruce.leaf * 2, 'spruce floor is needles: ' + JSON.stringify(spruce));
  assert.ok(maple.leaf > maple.needle * 2, 'maple floor is leaves: ' + JSON.stringify(maple));
  const upland = C.sample(fieldWith({ height: () => 10, wet: () => 0.15 }, stand(1)), 2, 2), moist = C.sample(fieldWith({ height: () => 10, wet: () => 0.5 }, stand(0)), 2, 2), bog = C.sample(fieldWith({ height: () => 10, wet: () => 0.9 }, stand(1)), 2, 2);
  assert.ok(upland.needle + upland.leaf > 0.5, 'upland under a closed stand is litter: ' + JSON.stringify(upland));
  assert.ok(moist.damp > 0.4, 'moist ground is fern ground: ' + JSON.stringify(moist));
  assert.ok(bog.moss > 0.5, 'wet ground is moss: ' + JSON.stringify(bog));
  const s = spruce.needle + spruce.leaf + spruce.damp + spruce.moss; assert.ok(Math.abs(s - 1) < 0.02);
});

test('moss gathers along a fallen log and round a stone, by its length and turn', () => {
  const t = []; for (let x = -24; x <= 24; x += 5) for (let z = -24; z <= 24; z += 5) t.push(x + 2.5, z + 2.5, 14, 0);
  const F = fieldWith(flat, t, [0, 0, 0, 10, 0, 0, 15, 2, 1.2, 0]); // a 10 m log along x at the centre; a 1.2 m stone at (0, 15)
  const on = C.sample(F, 3, 0.4), off = C.sample(F, 3, 5), across = C.sample(F, 0, 6.5);
  assert.ok(on.wood > 0.45 && off.wood < 0.1, 'wood beside the log, not 5 m off it: ' + on.wood + ' ' + off.wood);
  assert.ok(on.moss > off.moss, 'more moss by the log');
  assert.ok(across.wood < 0.1, 'the log lies along x, not z');
  assert.ok(C.sample(F, 0.8, 15).wood > 0.4, 'and round the stone');
  const turned = fieldWith(flat, t, [0, 0, 0, 10, Math.PI / 2]);
  assert.ok(C.sample(turned, 0, 4).wood > 0.5 && C.sample(turned, 4, 0.5).wood < 0.2, 'turned a quarter, it lies along z');
});

test('water and roofs are not floor; a trail wears to grit at its bed and edges; wet hollows go to fern and moss', () => {
  const t = []; for (let x = -28; x <= 28; x += 4) for (let z = -28; z <= 28; z += 4) t.push(x, z, 15, 1);
  const env = { height: (x, z) => 10 - 0.6 * Math.exp(-(x * x + (z + 15) ** 2) / 30), wet: (x, z) => (z > 18 ? 0.9 : 0.25), path: (x, z) => Math.abs(z) - 1, blocked: (x, z) => x > 20 };
  const F = fieldWith(env, t);
  const w = C.sample(F, 25, 5); assert.equal(w.floor, 0); assert.equal(w.needle + w.leaf + w.damp + w.moss, 0);
  assert.ok(C.sample(F, 0, 0).shoulder < 0.15, 'the trail bed'); assert.ok(C.sample(F, 0, 4).shoulder > 0.95, 'off the trail');
  const hollow = C.sample(F, 0, -15), level = C.sample(F, -10, -6), wet = C.sample(F, -10, 22);
  assert.ok(hollow.wet > level.wet + 0.05, 'a hollow holds water: ' + hollow.wet + ' vs ' + level.wet);
  assert.ok(wet.damp + wet.moss > level.damp + level.moss, 'wet ground has more fern and moss');
});

test('with no trees given, the canopy model stands in (plant communities, the LiDAR cloud)', () => {
  const F = fieldWith(Object.assign({ canopy: (x) => (x < 0 ? 1 : 0), conifer: () => 1 }, flat));
  assert.ok(C.sample(F, -10, 0).floor > 0.9 && C.sample(F, 10, 0).floor < 0.05);
  assert.ok(C.sample(F, -10, 0).needle > C.sample(F, -10, 0).leaf * 3, 'a conifer canopy drops needles');
});

test('probe works out a cell on the spot, as compose would', () => {
  const t = [0, 0, 18, 1, 6, 6, 18, 0], F = C.makeField(40, 40, 0.5); C.splatTrees(F, t); C.setBase(F, flat, 0, -1);
  const p = C.probe(F, 1.1, 0.9); assert.ok(p && p.floor > 0.5);
  C.compose(F); const s = C.sample(F, 1.1, 0.9); assert.ok(Math.abs(p.needle - s.needle) < 0.05 && Math.abs(p.floor - s.floor) < 0.1);
});

test('compose in row ranges gives the same field as in one go', () => {
  const t = [0, 0, 18, 1, 6, 6, 18, 0], a = C.makeField(30, 30, 0.5), b = C.makeField(30, 30, 0.5);
  for (const F of [a, b]) { C.splatTrees(F, t); C.setBase(F, flat); }
  C.compose(a); for (let j = 0; j < b.nz; j += 7) C.compose(b, j, Math.min(b.nz - 1, j + 6));
  assert.deepEqual(a.a, b.a); assert.deepEqual(a.b, b.b);
});

test('the ground plants follow the floor, and are left alone off it', () => {
  assert.equal(C.plantBias(null, 'fern'), 1); assert.equal(C.plantBias({ floor: 0 }, 'moss'), 1);
  const damp = { floor: 1, needle: 0.1, leaf: 0.1, damp: 0.6, moss: 0.2, wood: 0, wet: 0.7, shoulder: 1 }, dry = { floor: 1, needle: 0.7, leaf: 0.1, damp: 0.05, moss: 0.15, wood: 0, wet: 0.2, shoulder: 1 };
  assert.ok(C.plantBias(damp, 'fern') > 1.5 && C.plantBias(dry, 'fern') < 0.5);
  assert.ok(C.plantBias(dry, 'grass') < C.plantBias(damp, 'grass'), 'grass thins on needle litter');
  assert.ok(C.plantBias(Object.assign({}, dry, { wood: 1, moss: 0.6 }), 'moss') > C.plantBias(dry, 'moss'));
  assert.equal(C.plantBias(damp, 'cattail'), 1);
});

test('the floor patches: every kind, small, finite, indices in range, unit-scale and lying low', () => {
  for (const k of C.KINDS.filter((k) => !C.PLANTS.includes(k))) {
    const P = C.patch(k); assert.ok(P.verts > 10 && P.verts < 65536 && P.tris > 5, k);
    for (const v of P.v) assert.ok(Number.isFinite(v), k);
    for (const i of P.i) assert.ok(i < P.verts, k);
    let maxR = 0, maxY = 0; for (let q = 0; q < P.v.length; q += 8) { maxR = Math.max(maxR, Math.hypot(P.v[q], P.v[q + 2])); maxY = Math.max(maxY, P.v[q + 1]); }
    assert.ok(maxR < 0.42 && maxY < 0.08, `${k}: within a ~0.3 m patch, close to the ground (${maxR.toFixed(3)}, ${maxY.toFixed(3)})`);
    assert.deepEqual(C.patch(k).v, P.v, k + ' is the same each time');
  }
});

test('the understorey plants: finite, indices in range, each its height, with its parts (leaf, stem, flower, berry)', () => {
  // [kind, lowest top, highest top (m)]: bunchberry and sorrel low, the ferns knee-high, sedge between
  const H = { bunchberry: [0.08, 0.2], sorrel: [0.06, 0.15], nyfern: [0.22, 0.45], woodfern: [0.25, 0.5], sedge: [0.1, 0.3] };
  for (const k of C.PLANTS) {
    const P = C.patch(k); assert.ok(C.KINDS.includes(k) && P.verts < 65536 && P.tris > 50, k);
    for (const v of P.v) assert.ok(Number.isFinite(v), k);
    for (const i of P.i) assert.ok(i < P.verts, k);
    let top = 0, low = 1, maxR = 0; const parts = new Set();
    for (let q = 0; q < P.v.length; q += 8) { top = Math.max(top, P.v[q + 1]); low = Math.min(low, P.v[q + 1]); maxR = Math.max(maxR, Math.hypot(P.v[q], P.v[q + 2])); parts.add(Math.floor(P.v[q + 7]));
      assert.ok(Math.abs(Math.hypot(P.v[q + 3], P.v[q + 4], P.v[q + 5]) - 1) < 1e-3, k + ' normals are unit'); }
    assert.ok(top >= H[k][0] && top <= H[k][1], `${k} stands ${top.toFixed(3)} m`);
    assert.ok(low > -0.01 && maxR < 0.6, `${k} roots at the ground and keeps to its patch (${maxR.toFixed(2)} m)`);
    assert.ok(parts.has(0), k + ' has leaves');
    assert.deepEqual(C.patch(k).v, P.v, k + ' is the same each time');
  }
  const parts = (k) => new Set(Array.from({ length: C.patch(k).verts }, (_, q) => Math.floor(C.patch(k).v[q * 8 + 7])));
  assert.ok(parts('bunchberry').has(2) && parts('bunchberry').has(3), 'bunchberry has bracts and berries');
  assert.ok(parts('sorrel').has(2), 'wood sorrel has flowers');
});

test('the understorey follows the Lab\'s moisture niches and the ground each grows in', () => {
  const at = (wet, o = {}) => Object.assign({ needle: 0.3, leaf: 0.3, damp: 0.2, moss: 0.2, floor: 1, shoulder: 1, wood: 0, wet }, o), U = C.understorey;
  for (const k of C.PLANTS) { for (const w of [0, 0.3, 0.6, 0.9, 1]) { const v = U(k, at(w)); assert.ok(v >= 0 && v <= 1, k); } assert.equal(U(k, null), 0); }
  // along the wetness: bunchberry first, then sorrel and the wood fern, then New York fern, sedge wettest
  const peak = (k) => { let b = 0, w0 = 0; for (let w = 0; w <= 1.0001; w += 0.02) { const v = U(k, at(w)); if (v > b) { b = v; w0 = w; } } return w0; };
  assert.ok(peak('bunchberry') < peak('sorrel') && peak('sorrel') < peak('nyfern') && peak('woodfern') < peak('sedge'), C.PLANTS.map((k) => k + ' ' + peak(k).toFixed(2)).join(', '));
  assert.ok(U('sedge', at(0.3)) < 0.01 && U('sedge', at(0.9)) > 0.4, 'sedge only in the wet');
  // what they grow in: sorrel under conifers, New York fern on leaf litter
  assert.ok(U('sorrel', at(0.6, { needle: 0.6, leaf: 0 })) > U('sorrel', at(0.6, { needle: 0, leaf: 0.6 })));
  assert.ok(U('nyfern', at(0.7, { needle: 0, leaf: 0.6 })) > U('nyfern', at(0.7, { needle: 0.6, leaf: 0 })));
  // not off the forest floor, not on a trail's tread, not on a log
  for (const k of C.PLANTS) { const best = at(peak(k));
    assert.equal(U(k, Object.assign({}, best, { floor: 0 })), 0, k + ' off the floor');
    assert.ok(U(k, Object.assign({}, best, { shoulder: 0.1 })) < 0.01, k + ' on the tread');
    assert.ok(U(k, Object.assign({}, best, { wood: 1 })) < 0.25 * U(k, best), k + ' on a log'); }
});

test('gravel follows the designed crossfall and excludes paved lanes and kerbs', () => {
  const vertices = [];
  for (const [x,z] of [[-2,-2],[2,-2],[-2,2]]) vertices.push(x,5+x*.04-z*.03,z,0,1,0,0,0,2,0,0,2);
  const bins = C.roadGrit(vertices,[0,1,2]);
  assert.deepEqual(C.roadGrit(vertices,[0,1,2]),bins);
  assert.ok(bins.size >= 2);
  for (const batch of bins.values()) for (let i=0;i<batch.length;i+=6) {
    const [x,y,z,scale,dx,dz] = batch.slice(i,i+6);
    assert.ok(Math.abs(y-(5+x*.04-z*.03)) < 1e-6 && x+z <= 0 && scale > 0);
    assert.ok(Math.abs(dx-.04) < 1e-6 && Math.abs(dz+.03) < 1e-6);
  }
  for (const code of [1,2,3,12]) {
    vertices[9] = code;
    assert.equal(C.roadGrit(vertices,[0,1,2]).size,0);
  }
});
