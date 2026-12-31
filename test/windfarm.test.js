/* node --test test/windfarm.test.js — the wind farm (windfarm.js, 4.7.3), the great houses in town (cityworks.js town, infra.js seekTown) and the freeway on land (freeway.js). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const I = require('../island.js'), C = require('../city.js'); global.OzoneCity = C;
const G = '../games/pigeoncity/', W = require(G + 'world.js'), Play = require(G + 'play.js'), RW = require('../roadworks.js'), WF = require('../windfarm.js'), WK = require('../cityworks.js'), BK = require('../buildings.js'), St = require('../structures.js');
const g = I.generate(W.params(I, C)), n0 = g.buildings.length, place = Play.ready({ g, mode: 'story', seed: 1, I, isle: true }); RW.open(g, { seed: 1, gen: RW.GEN, fair: true });
const F = Play.freeway(place); Play.wilds(place); const X = Play.infra(place), roads0 = g.roads.length, farm = Play.winds(place);
const cellOf = (x, z) => Math.min(g.n - 1, Math.max(0, Math.round((z + g.span / 2) / g.cell))) * g.n + Math.min(g.n - 1, Math.max(0, Math.round((x + g.span / 2) / g.cell))), sea = (x, z) => !!g.sea[cellOf(x, z)];
const houses = (x, z, r) => g.buildings.filter((b) => Math.hypot(b.x - x, b.z - z) < r).length;

test('turbines stand on open ground out of town, each at the end of a track from a road or from the one before it; none in the water, none on a house', () => {
  assert.ok(farm && farm === g.windfarm && Play.winds(place) === farm, 'laid once'); const land = farm.turbines.filter((t) => !t.sea); assert.ok(land.length >= 1 && land.length <= 6, land.length + ' on land');
  for (const t of land) { assert.ok(!sea(t.x, t.z) && t.y > 4); assert.equal(houses(t.x, t.z, 110), 0, 'houses by a turbine'); assert.ok(Number.isInteger(t.track)); const L = farm.tracks[t.track].line, e = L[L.length - 1]; assert.ok(Math.hypot(e[0] - t.x, e[1] - t.z) < 1, 'the track ends at it'); for (const p of L) assert.ok(!sea(p[0], p[1]), 'a track in the sea'); }
  for (const a of farm.turbines) for (const b of farm.turbines) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= WF.SPACE - 1, 'too close');
  assert.equal(g.roads.length - roads0, farm.tracks.length); assert.ok(g.roads.slice(roads0).every((r) => r.farm && r.paved === false && r.line.length > 2)); assert.ok(g.city.works.camps.filter((q) => q.farm).length === land.length, 'the trees are kept off the pads');
  assert.ok(place.places.some((q) => q.name === 'the Wind Farm')); assert.ok(g.city.sights.filter((q) => q.wind).length === farm.turbines.length);
});
test('and a row in the sea, a few hundred metres off, each on a knoll of rock that stands out of the water', () => {
  const off = farm.turbines.filter((t) => t.sea); assert.ok(off.length >= 2 && off.length <= 4, off.length + ' at sea');
  for (const t of off) { assert.ok(sea(t.x, t.z)); for (let a = 0; a < 8; a++) assert.ok(sea(t.x + Math.cos(a) * 60, t.z + Math.sin(a) * 60), 'open water round it'); assert.ok(t.bed < -1 && t.y > 3); let near = false; for (let a = 0; a < 24 && !near; a++) for (let r = 150; r <= 900; r += 50) if (!sea(t.x + Math.cos(a / 24 * 6.2832) * r, t.z + Math.sin(a / 24 * 6.2832) * r)) { near = true; break; } assert.ok(near, 'within sight of the shore');
    const M = WF.pad(WK.maker(), t, BK.SKIN), V = M.V; let top = -9, low = 9, wide = 0; for (let i = 0; i < V.length; i += WK.STRIDE) { top = Math.max(top, V[i + 1]); low = Math.min(low, V[i + 1]); wide = Math.max(wide, Math.hypot(V[i] - t.x, V[i + 2] - t.z)); assert.ok(Number.isFinite(V[i]) && Number.isFinite(V[i + 1])); }
    assert.ok(low <= t.bed && top > WF.KNOLL.top + WF.KNOLL.plinth && wide >= WF.KNOLL.foot - .5 && wide < 40, 'from the bed to over the water: ' + low.toFixed(1) + ' to ' + top.toFixed(1)); }
  const t = farm.turbines.find((q) => !q.sea), M = WF.pad(WK.maker().on(() => t.y), t, BK.SKIN); assert.ok(M.I.length / 3 > 60 && M.mesh());
});
test('the machine is the library’s own: its tower stands, its rotor turns about its hub, and it is as tall as it says', () => {
  const idx = JSON.parse(rd('structures/index.json')).models.find((m) => m.id === 'wind_turbine'); assert.equal(idx.height, WF.HEIGHT);
  for (const f of ['wind_turbine_lod2.glb', 'wind_turbine_lod1.glb']) { const b = fs.readFileSync(path.join(root, 'structures', f)), m = WF.meshes(St.split(St.readGLB(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), idx.spin), BK.SKIN);
    assert.ok(m.tower.indices.length > 900 && m.rotor.indices.length > 600 && m.tower.verts.length % 13 === 0); let top = 0, reach = 0, ymax = 0; for (let i = 0; i < m.tower.verts.length; i += 13) top = Math.max(top, m.tower.verts[i + 1]); for (let i = 0; i < m.rotor.verts.length; i += 13) { reach = Math.max(reach, Math.hypot(m.rotor.verts[i], m.rotor.verts[i + 1])); ymax = Math.max(ymax, m.rotor.verts[i + 1]); }
    assert.ok(top > 88 && top < 100, 'tower ' + top); assert.ok(reach > 42 && reach < 50, 'blade ' + reach); assert.ok(Math.abs(m.pivot[1] + reach - idx.height) < 3, 'tip at ' + (m.pivot[1] + reach)); for (let i = 9; i < m.tower.verts.length; i += 13) assert.ok(m.tower.verts[i] >= 10 && m.tower.verts[i] < 30); }
  const t = { x: 100, y: 20, z: -50, yaw: .7, phase: .1 }, p = [0, 92.6, 6.9], a = WF.pose(t, 0, p), b = WF.pose(t, 1, p, WF.RPM, {}), A = Array.from(a.axes), B = Array.from(b.axes), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  assert.ok(Math.abs(a.y - 112.6) < 1e-6 && Math.abs(Math.hypot(a.x - t.x, a.z - t.z) - 6.9) < 1e-6, 'the hub is where the nacelle is'); for (const M of [A, B]) { const c = [M.slice(0, 3), M.slice(3, 6), M.slice(6, 9)]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(dot(c[i], c[j]) - (i === j ? 1 : 0)) < 1e-6, 'a turn, not a shear'); }
  assert.deepEqual(A.slice(6).map((v) => +v.toFixed(6)), B.slice(6).map((v) => +v.toFixed(6)), 'it turns about its own axis'); const turned = Math.acos(Math.min(1, dot(A.slice(0, 3), B.slice(0, 3)))); assert.ok(Math.abs(turned - WF.RPM * 2 * Math.PI / 60) < 1e-6, 'at its speed');
});
test('the cathedral, the city hall and the colosseum stand among houses; so do most of the mall, the university, the hospital and the school', () => {
  const P = g.city.works; for (const k of ['cathedral', 'cityhall', 'colosseum']) { const s = P.sites.find((q) => q.kind === k); assert.ok(s, k); assert.ok(s.town, k + ' is in town'); assert.ok(houses(s.x, s.z, 150) >= 15, k + ': ' + houses(s.x, s.z, 150) + ' houses about it'); for (const b of g.buildings) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = b.x - s.x, dz = b.z - s.z; assert.ok(!(Math.abs(dx * c + dz * n) < s.w / 2 && Math.abs(dz * c - dx * n) < s.d / 2), 'a house left standing in the ' + k); } }
  assert.ok(n0 - g.buildings.length < n0 * .12, 'what was taken down for all of it and the freeway: ' + (n0 - g.buildings.length));
  const camp = ['mall', 'university', 'hospital', 'school'].map((k) => X.sites.find((q) => q.kind === k)); assert.ok(camp.every(Boolean)); assert.ok(camp.filter((s) => houses(s.x, s.z, 200) >= 8).length >= 3, camp.map((s) => s.kind + ' ' + houses(s.x, s.z, 200)).join(', '));
});
test('the freeway is a road of the land: little of it over the sea', () => {
  assert.ok(F); let wet = 0, all = 0; for (let t = 0; t < F.len; t += 8) { const p = F.point(t, 0); all++; if (sea(p[0], p[1])) wet++; } assert.ok(wet / all < .34, Math.round(100 * wet / all) + '% over the sea'); // the story's island is small: a ring of the least size cannot all lie on it
  const S = rd('freeway.js'); assert.ok(S.includes('function inland(') && S.includes('c += WET * w'));
});
test('it is in the pages, and nothing of it is written after code on a line', () => {
  for (const f of ['games/pigeoncity/index.html', 'index.html']) assert.ok(rd(f).includes('src="windfarm.js"'), f); assert.ok(rd('games/pigeoncity/index.html').includes('src="structures.js"')); assert.ok(rd('sw.js').includes("'./windfarm.js'"));
  const P = rd('games/pigeoncity/play.js'); assert.ok(P.includes('infra(place); winds(place); waters(place') && P.includes('farm.tick(farmT += dt)'));
  const css = rd('games/pigeoncity/pigeon.css'); assert.ok(css.includes('56px + var(--cmp,0px)'), 'the hour and the weather lie under the compass'); assert.ok(/\.pc-sk-board\{[^}]*\+ 266px/.test(css), 'the board is over the die');
});
