'use strict';
/* 4.7: glass and concrete, more roof lines, planted roofs (buildforms.js, built by osm.js buildMesh, drawn by buildings.js).
 * Every roof line meshes soundly and leaves no hole over its plan; what a building is to be is a hash of its own id, so the
 * same seed is the same city, lot for lot, and a podium and its tower agree; a roof that is used stays flat. */
const test = require('node:test'), assert = require('node:assert/strict');
const I = require('../island'), O = require('../osm'), BF = require('../buildforms'), BK = require('../buildings');
global.OzoneIsland = I;
const sq = (cx, cz, w, d, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]); };
const cache = new Map(), city = (preset) => { if (!cache.has(preset)) cache.set(preset, I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset } }) })); return cache.get(preset); };
const inside = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const WAS = { village: -3511150 }; // 4.6's city of seed 42: three times every corner's x, seven times its z, and its building's height
const S = 13, ground = (x, z) => 2 + .03 * x - .02 * z;
function sound(m, what) {
  assert.equal(m.verts.length % S, 0, what); for (const v of m.verts) assert.ok(Number.isFinite(v), what + ': a number that is not one');
  const n = m.verts.length / S; assert.equal(m.indices.length % 3, 0); for (const i of m.indices) assert.ok(i < n, what + ': an index past the end');
  for (let i = 0; i < m.verts.length; i += S) { const l = Math.hypot(m.verts[i + 3], m.verts[i + 4], m.verts[i + 5]); assert.ok(l > .98 && l < 1.02, what + ': a normal of length ' + l); assert.ok([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].includes(m.verts[i + 9]), what + ': part ' + m.verts[i + 9]); }
}
/** The highest of the mesh over (x, z), or -Infinity where nothing is over it. */
function over(m, x, z) {
  let top = -Infinity; const V = m.verts;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = m.indices[t] * S, b = m.indices[t + 1] * S, c = m.indices[t + 2] * S, x0 = V[a], z0 = V[a + 2], x1 = V[b], z1 = V[b + 2], x2 = V[c], z2 = V[c + 2], d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(d) < 1e-9) continue;
    const u = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d, v = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / d, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    top = Math.max(top, u * V[a + 1] + v * V[b + 1] + w * V[c + 1]);
  }
  return top;
}
/** No hole in the roof: over every point within the plan there is something, and it is up at the walls' top or above it. */
function closed(m, ring, least, what) {
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; for (const p of ring) { lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])]; }
  let n = 0; for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) { const x = lo[0] + (hi[0] - lo[0]) * i / 14 + .013, z = lo[1] + (hi[1] - lo[1]) * j / 14 + .017; if (![[.4, 0], [-.4, 0], [0, .4], [0, -.4]].every(([a, b]) => inside(ring, x + a, z + b))) continue; n++; const y = over(m, x, z); assert.ok(y >= least, what + ': a hole in the roof at ' + x.toFixed(1) + ', ' + z.toFixed(1) + ' (' + y + ' under ' + least + ')'); }
  assert.ok(n > 40, what + ': the roof was looked at');
}
const HOUSE = { id: 'h', source: 'City', district: 'residential', facade: 1, height: 7, colour: '#e2ded3' }, BLOCK = { id: 'b', source: 'City', district: 'centre', facade: 4, height: 15, colour: '#93a3ab' };

test('every roof line of a house meshes soundly, with no hole in it, and is counted', () => {
  for (const roof of BF.ROOFS.house) for (const [w, d, a] of [[11, 8, 0], [9, 9, .7], [16, 7, 2.1]]) {
    const ring = sq(5, -3, w, d, a), m = O.buildMesh([{ ...HOUSE, id: roof + w, rings: [ring], roof }], ground), what = roof + ' ' + w + '×' + d;
    sound(m, what); assert.deepEqual(m.roofs, { [roof]: 1 }, what); assert.equal(m.count, 1); assert.ok(['gable', 'hip', 'gambrel'].includes(Object.keys(m.forms)[0]), what + ': still a house');
    closed(m, ring, ground(5, -3) + 2, what);
    // Roofs face up, and none of it is higher than a house of that height could be.
    let top = -Infinity; for (let i = 0; i < m.verts.length; i += S) { top = Math.max(top, m.verts[i + 1]); if (m.verts[i + 9] === 2 || m.verts[i + 9] === 3) assert.ok(m.verts[i + 4] > 0, what + ': a roof that faces down'); }
    assert.ok(top < ground(5, -3) + 7 + 6, what + ': ' + top);
  }
});

test('every roof line of a block meshes soundly, with no hole in it, on a rectangle and on an L', () => {
  const L = [[0, 0], [30, 0], [30, 12], [14, 12], [14, 26], [0, 26], [0, 0]];
  for (const roof of BF.ROOFS.block) for (const [ring, name] of [[sq(0, 0, 30, 20, .3), 'box'], [L, 'L']]) {
    const m = O.buildMesh([{ ...BLOCK, facade: roof === 'hipped' ? 5 : 1, district: roof === 'dome' ? 'civic' : 'port', rings: [ring], roof }], ground), what = roof + ' on ' + name;
    sound(m, what); assert.deepEqual(Object.keys(m.forms), ['block']); closed(m, ring, 2 + 15 - 4.5, what);
    if (name === 'box') assert.equal(m.roofs[roof], 1, what + ': ' + JSON.stringify(m.roofs)); // an L takes what its plan allows
  }
  // The crowns of a tower, on its top tier.
  for (const roof of BF.ROOFS.crown) for (const skin of ['glass', 'concrete', undefined]) {
    const ring = sq(0, 0, 18, 15), tower = { ...BLOCK, id: 'b-1', parcel: 'p', part: true, minHeight: 11, height: 60, rings: [ring], roof, skin }, m = O.buildMesh([{ ...BLOCK, parcel: 'p', rings: [sq(0, 0, 26, 22)], height: 12, skin, roof: 'flat' }, tower], () => 0), what = roof + ' in ' + skin;
    sound(m, what); assert.equal(m.roofs[roof], 1, what); closed(m, ring, 60 - 9.5, what);
  }
});

test('a planted roof lies at the height of the flat roof it is on, within a margin of gravel', () => {
  for (const green of [1, 2, 3]) {
    const ring = sq(0, 0, 28, 20), m = O.buildMesh([{ ...BLOCK, rings: [ring], green, roof: 'flat' }], () => 0), what = 'green ' + green, top = 15;
    sound(m, what); closed(m, ring, top - .01, what); assert.equal(m.roofs[green === 3 ? 'garden' : 'green'], 1);
    let n = 0, lo = Infinity, hi = -Infinity, edge = Infinity; for (let i = 0; i < m.verts.length; i += S) if (m.verts[i + 9] === 9 && m.verts[i + 12] < 2.5) { n++; lo = Math.min(lo, m.verts[i + 1]); hi = Math.max(hi, m.verts[i + 1]); edge = Math.min(edge, 14 - Math.abs(m.verts[i]), 10 - Math.abs(m.verts[i + 2])); }
    assert.ok(n >= 4 && lo > top && hi < top + .2, what + ': the planting at ' + lo + ' to ' + hi); assert.ok(edge > .5 && edge < 1, what + ': a margin of ' + edge);
    if (green === 3) { let leaves = 0, tall = 0; for (let i = 0; i < m.verts.length; i += S) if (m.verts[i + 9] === 9 && m.verts[i + 12] === 3) { leaves++; tall = Math.max(tall, m.verts[i + 1]); } assert.ok(leaves > 20 && tall > top + .5 && tall < top + 5, 'a garden has shrubs or trees: ' + leaves + ', to ' + tall); }
  }
  // Nothing asked for, nothing planted; and opts.simple is what it was.
  const plain = O.buildMesh([{ ...BLOCK, rings: [sq(0, 0, 28, 20)], green: 0, roof: 'flat', skin: 'none' }], () => 0); assert.deepEqual(plain.roofs, {});
  const simple = O.buildMesh([{ ...BLOCK, rings: [sq(0, 0, 28, 20)], green: 3, roof: 'dome', skin: 'glass' }], () => 0, { simple: true }); assert.deepEqual(simple.roofs, {}); for (let i = 9; i < simple.verts.length; i += S) assert.ok(simple.verts[i] < 6.5);
});

test('glass and concrete: the walls carry their part and which of its kind, the roof stays where it was', () => {
  for (const [skin, part] of [['glass', 7], ['concrete', 8]]) for (let variant = 0; variant < 4; variant++) {
    const ring = sq(0, 0, 26, 20), b = { ...BLOCK, rings: [ring], skin, variant, roof: 'flat', green: 0 }, m = O.buildMesh([b], () => 0), was = O.buildMesh([{ ...b, skin: 'none' }], () => 0), what = skin + ' ' + variant;
    sound(m, what); assert.equal(m.roofs[skin], 1); closed(m, ring, 14.99, what);
    let walls = 0, wallTop = 0, oldTop = 0; for (let i = 0; i < m.verts.length; i += S) { const p = m.verts[i + 9]; assert.ok(p !== 0 && p !== 6, what + ': no wall or trim of the old kind'); if (p === part) { walls++; assert.equal(m.verts[i + 12], variant, what); wallTop = Math.max(wallTop, m.verts[i + 1]); } }
    for (let i = 0; i < was.verts.length; i += S) if (was.verts[i + 9] === 0) oldTop = Math.max(oldTop, was.verts[i + 1]);
    assert.equal(walls, 16, what + ': four walls'); assert.ok(Math.abs(wallTop - oldTop) < 1e-6, what + ': the parapet is where it was');
  }
  // An empty one carries 64 more, a tier 8 more (it has no ground floor).
  const shut = O.buildMesh([{ ...BLOCK, rings: [sq(0, 0, 26, 20)], skin: 'glass', variant: 2, derelict: 1 }], () => 0), tier = O.buildMesh([{ ...BLOCK, rings: [sq(0, 0, 26, 20)], skin: 'concrete', variant: 3, minHeight: 9, height: 30 }], () => 0);
  const z = (m, part) => { const s = new Set(); for (let i = 0; i < m.verts.length; i += S) if (m.verts[i + 9] === part) s.add(m.verts[i + 12]); return [...s]; };
  assert.deepEqual(z(shut, 7), [66]); assert.deepEqual(z(tier, 8), [11]);
});

test('the same seed is the same city: footprints, heights and ids as they were, and meshing changes none of it', () => {
  const g = city('village'), again = I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset: 'village' } }) });
  const print = (bs) => bs.map((b) => [b.id, b.parcel, b.height, b.minHeight || 0, b.district, b.facade, b.rings[0].map((p) => p.join(',')).join(' ')].join('|'));
  assert.deepEqual(print(again.buildings), print(g.buildings));
  // What 4.6 made of this seed (city.js is not touched by any of 4.7): the count, and a sum over every corner. Since 4.8 that is
  // the city with its massing at 0; a new city's buildings are given more shape (buildgen.js; test/buildgen.test.js).
  const old = I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset: 'village', massing: 0 } }) });
  let sum = 0; const town = old.buildings.filter((b) => !b.farm); /* (4.15) the farms about it are new: test/ruralworlds.test.js */ for (const b of town) for (const p of b.rings[0]) sum += p[0] * 3 + p[1] * 7 + (b.height || 0);
  assert.equal(town.length, 625); assert.equal(Math.round(sum), WAS.village);
  const before = JSON.stringify(g.buildings), m = O.buildMesh(g.buildings, () => 3); assert.equal(JSON.stringify(g.buildings), before, 'buildMesh leaves the buildings alone');
  sound(O.buildMesh(g.buildings.filter((b) => !b.farm), () => 3), 'village'); const twice = O.buildMesh(again.buildings, () => 3); assert.deepEqual(twice.verts, m.verts); assert.deepEqual(twice.roofs, m.roofs);
});

test('which buildings are glass or concrete is theirs alone: the same whatever the order, one answer to a lot, and by district', () => {
  const g = city('metro'), lots = BF.survey(g.buildings), of = (b) => BF.family(b, lots.top.get(String(b.parcel ?? b.id))), key = (s) => s ? s.skin + '/' + s.variant + '/' + s.mixed : '';
  const first = new Map(g.buildings.map((b) => [b.id, key(of(b))])), back = g.buildings.slice().reverse(), lots2 = BF.survey(back);
  for (const b of back) assert.equal(key(BF.family(b, lots2.top.get(String(b.parcel ?? b.id)))), first.get(b.id));
  const byLot = new Map(); for (const b of g.buildings) { const k = key(of(b)); if (byLot.has(b.parcel)) assert.equal(k, byLot.get(b.parcel), 'a podium and its tower'); byLot.set(b.parcel, k); }
  const share = (d, skin, f = () => true) => { const L = g.buildings.filter((b) => !b.part && b.district === d && f(b)); return L.filter((b) => (of(b) || {}).skin === skin).length / Math.max(1, L.length); };
  const tall = (b) => lots.top.get(b.parcel) > 28;
  assert.ok(share('centre', 7, tall) > .3 && share('centre', 7, tall) < .6, 'towers of glass: ' + share('centre', 7, tall)); assert.ok(share('centre', 8, tall) > .06, 'and of concrete');
  assert.ok(share('civic', 8) > .2, 'civic concrete: ' + share('civic', 8)); assert.equal(share('residential', 7, (b) => b.height < 10), 0, 'no glass houses');
  // Only a city's own buildings, and only where they have a facade family; a ruin is a ruin.
  assert.equal(BF.family({ id: 1, height: 80, district: 'centre' }), null); assert.equal(BF.family({ id: 1, source: 'City', district: 'centre', height: 80, facade: 4, derelict: 2 }), null);
  // In the mesh: the towers downtown that are glass have glass walls, their lots' ids and nothing else deciding it.
  const m = O.buildMesh(g.buildings.filter((b) => !b.farm), () => 3); assert.ok(m.roofs.glass > 300 && m.roofs.concrete > 200, JSON.stringify(m.roofs));
  for (const name of ['sawtooth', 'barrel', 'dome', 'mansard', 'hipped', 'slant', 'taper', 'ziggurat', 'mast', 'green', 'garden', 'dormer', 'halfhip']) assert.ok(m.roofs[name] > 0, name + ' is somewhere in a metropolis: ' + JSON.stringify(m.roofs));
  // What it costs: a city's mesh stays within what it was by a sixth (700,942 triangles at 4.6) with its massing at 0, and by a
  // quarter with the corners, terraces, courts and crowns of 4.8 (buildgen.js) at their usual share.
  const plain = O.buildMesh(I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset: 'metro', massing: 0 } }) }).buildings.filter((b) => !b.farm), () => 3);
  assert.ok(plain.indices.length / 3 < 700942 * 1.17, 'triangles, massing 0: ' + plain.indices.length / 3);
  assert.ok(m.indices.length / 3 < 700942 * 1.25, 'triangles: ' + m.indices.length / 3);
});

test('a roof something stands on stays flat, and a tower\'s crown is only on its top tier', () => {
  const o = { form: 'block', area: 600, hgt: 11, minH: 0, rect: 1, ob: O.orientedRect(sq(0, 0, 30, 20).slice(0, 4)), pts: sq(0, 0, 30, 20).slice(0, 4) };
  let lines = 0, kept = 0; for (let i = 0; i < 300; i++) { const b = { id: 'city-' + i, parcel: 'p' + i, source: 'City', district: 'port', facade: 4, height: 11 }; if (BF.roofLine(b, o, 11, 0)) lines++; if (BF.roofLine({ ...b, roofUse: 1 }, o, 11, 0)) kept++; assert.notEqual(BF.greenRoof({ ...b, roofUse: 1 }, o, 1, 0), 3, 'no garden where a goat is'); }
  assert.ok(lines > 100 && lines < 200, 'about half the sheds of a port: ' + lines); assert.equal(kept, 0);
  const g = city('metro'), lots = BF.survey(g.buildings);
  for (const b of g.buildings) { if (!b.part) continue; const ring = b.rings[0].slice(0, -1), ob = O.orientedRect(ring), fx = BF.pick(b, { form: 'block', area: b.w * b.depth, hgt: b.height, minH: b.minHeight, rect: 1, ob, pts: ring }, lots); if (fx.roof) assert.ok(BF.ROOFS.crown.includes(fx.roof) && b.height === lots.top.get(b.parcel) && b.height > 40, b.id + ': ' + fx.roof); }
});

test('the shaders are put in before facade() and called at its head, and no note in them cuts a line short', () => {
  assert.ok(BK.GLSL.includes('vec3 bfSkin(') && BK.GLSL.includes(BF.HEAD + BF.HOOK), 'buildings.js carries them');
  assert.ok(BK.GLSL.indexOf('vec3 bfSkin(') < BK.GLSL.indexOf(BF.HEAD) && BK.GLSL.indexOf('vec4 roomIn(') < BK.GLSL.indexOf('vec3 bfSkin('));
  assert.equal(BK.GLSL.split(BF.HEAD).length, 2, 'one facade()');
  let depth = 0, round = 0; for (const line of BF.GLSL.split('\n')) { const at = line.indexOf('//'); assert.ok(at < 0 || !line.slice(0, at).trim(), 'a note with code before it: ' + line.trim().slice(0, 80)); if (at >= 0) continue; for (const ch of line) { if (ch === '{') depth++; if (ch === '}') depth--; if (ch === '(') round++; if (ch === ')') round--; } assert.ok(depth >= 0); assert.equal(round, 0, 'brackets on one line: ' + line.trim().slice(0, 80)); }
  assert.equal(depth, 0);
  for (const name of ['bfGlass', 'bfConcrete', 'bfGreen', 'bfSky']) assert.ok(BF.GLSL.includes(name + '('));
  // The page and the Studio load it before what uses it, and it is kept for offline.
  const fs = require('node:fs'), path = require('node:path'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  for (const page of ['index.html', 'games/pigeoncity/index.html']) { const s = read(page), at = s.indexOf('src="buildforms.js"'); assert.ok(at > 0 && at < s.indexOf('src="osm.js"') && at < s.indexOf('src="buildings.js"'), page); }
  assert.ok(read('sw.js').includes("'./buildforms.js'"));
});
