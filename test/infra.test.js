'use strict';
/* INFRASTRUCTURE (4.7): the waterfront, the canal, the campuses, the golf course, the landfill, the bridges' structure and the retaining walls
 * (infra.js), laid last of all in the story's city: where they stand, that they move nothing, that they are the same each time, and their meshes. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), r = (m) => require(path.join(R, m));
const I = r('island.js'), C = r('city.js'), WK = r('cityworks.js'), W = r('games/pigeoncity/world.js'), Play = r('games/pigeoncity/play.js'), RW = r('roadworks.js'), IF = r('infra.js'), PL = r('places.js');
/** The story's city as the game makes it, up to the moment the infrastructure is laid; then with it. */
function city() {
  const g = I.generate(W.params(I, C)), place = Play.ready({ g, mode: 'story', seed: 1, I, isle: true }), { L } = place, kept = [...L.sites, ...Object.values(L.at), ...L.items].filter((q) => Number.isFinite(q.x)).map((q) => ({ x: q.x, z: q.z, r: Math.min(q.r || 2, 14) }));
  RW.open(g, { seed: 1, gen: RW.GEN, fair: true, keep: kept }); const F = Play.freeway(place), wl = Play.wilds(place), P = WK.plan(g);
  const was = () => JSON.stringify([g.roads.map((q) => [q.name, q.half, q.line]), P.sites.map((s) => [s.kind, s.x, s.z, s.yaw, s.w, s.d, s.y]), P.towers.map((t) => t.row.map((q) => [q.x, q.z])), P.poles.map((q) => q.length), F && F.line, wl.map((w) => [w.x, w.z, w.r]), L.sites.map((q) => [q.x, q.z]), L.items.map((q) => [q.x, q.z]), (P.camps || []).map((q) => [q.x, q.z])]);
  const before = was(), blocks = P.blocks.length, doors = P.doors.length, sights = g.city.sights.length, stood = g.buildings.slice(), X = Play.infra(place);
  return { g, place, P, F, wl, X, before, after: was(), blocks, doors, sights, stood };
}
const A = city(), { g, P, X } = A, at = (x, z) => { const { n, span, cell, H } = g, i = Math.min(n - 1.001, Math.max(0, (x + span / 2) / cell)), j = Math.min(n - 1.001, Math.max(0, (z + span / 2) / cell)), k = Math.floor(i) + n * Math.floor(j), a = i % 1, b = j % 1; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + n] * (1 - a) + H[k + n + 1] * a) * b; };
const of = (k) => X.sites.find((s) => s.kind === k), local = (s, x, z) => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z; return [dx * c + dz * n, dz * c - dx * n]; }, world = (s, u, v) => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); return [s.x + u * c - v * n, s.z + u * n + v * c]; };
const inside = (s, x, z, m = 0) => { const [u, v] = local(s, x, z); return Math.abs(u) <= s.w / 2 + m && Math.abs(v) <= s.d / 2 + m; }, PADS = ['terminal', 'harbour', 'pier', 'canal', 'mall', 'university', 'hospital', 'school', 'golf', 'landfill'];
const sea = (x, z) => { const { n, span, cell } = g; return !!g.sea[Math.min(n - 1, Math.max(0, Math.round((z + span / 2) / cell))) * n + Math.min(n - 1, Math.max(0, Math.round((x + span / 2) / cell)))]; };

test('the story’s city has all of it: a terminal, a harbour, a pier, a canal, a mall, a university, a hospital, a school, a golf course, a landfill, its bridge dressed', () => {
  for (const k of PADS.concat('bridge')) assert.ok(of(k), 'no ' + k); assert.equal(Play.infra(A.place), X, 'laid once'); assert.equal(P.infra, X);
  for (const k of PADS) assert.ok(X.places.some((q) => q.name === of(k).name && q.kind === 'works'), k + ' is on the map'); assert.equal(new Set(X.places.map((q) => q.name)).size, X.places.length);
  assert.ok(g.city.sights.length - A.sights >= X.sites.length, 'each is drawn when it is near'); for (const k of IF.KINDS) assert.ok(IF.FAR[k] > 300, k);
});
test('laying it moves nothing the city had: streets, buildings, works, pylons, the game’s places, the freeway, the country', () => {
  assert.equal(A.after, A.before); { const now = new Set(g.buildings), gone = A.stood.filter((b) => !now.has(b)), town = X.sites.filter((s) => s.town); assert.equal(g.buildings.filter((b) => !A.stood.includes(b)).length, 0); assert.ok(gone.length <= A.stood.length * .03, gone.length + ' taken down'); // (4.7.3) but the houses of a block a campus takes in town
    for (const b of gone) assert.ok(b.part || town.some((s) => inside(s, b.x, b.z, Math.max(b.w, b.depth) / 2 + 5)), 'a house gone from nowhere near a campus'); }
  assert.ok(P.blocks.length > A.blocks + 100, 'what stands on it is solid'); assert.ok(P.blocks.slice(0, A.blocks).every((b) => !b.infra)); assert.ok(P.blocks.slice(A.blocks).every((b) => b.infra && b.rings[0].length === 5 && b.rings[0].every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) && b.height > 0));
});
test('each stands clear of the streets, the buildings, the works, the track, the freeway, the country’s places, and of the others', () => {
  const L = PADS.map(of), T = A.place.track;
  for (const s of L) { const dry = (x, z) => inside(s, x, z, 3) && !(s.land !== undefined && local(s, x, z)[1] > -s.d / 2 + s.land + 4);
    for (const b of g.buildings) assert.ok(!inside(s, b.x, b.z, Math.min(b.w, b.depth) / 2), s.kind + ' on a building');
    for (const q of g.roads) for (let i = 1; i < q.line.length; i++) { const a = q.line[i - 1], b = q.line[i], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let j = 0; j <= m; j++) assert.ok(!inside(s, a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m, q.half), s.kind + ' on ' + q.name); }
    for (const q of P.sites) assert.ok(!inside(s, q.x, q.z, Math.min(q.w, q.d) / 2), s.kind + ' on the ' + q.kind); for (const t of P.towers) for (const q of t.row) assert.ok(!inside(s, q.x, q.z, 4), s.kind + ' under a pylon');
    for (const q of [...A.place.L.sites, ...A.place.L.items, ...A.wl]) if (Number.isFinite(q.x)) assert.ok(!inside(s, q.x, q.z, 2), s.kind + ' on a place of the game');
    if (T) for (let d = 0; d < T.len; d += 6) { const p = T.at(d); assert.ok(!inside(s, p.x, p.z, 12), s.kind + ' on the track'); } if (A.F) for (const p of A.F.line) assert.ok(!inside(s, p[0], p[1], 20), s.kind + ' under the freeway');
    for (const o of L) if (o !== s) for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5], [0, 0]]) { const p = world(o, u * o.w, v * o.d); assert.ok(!inside(s, p[0], p[1], 4), s.kind + ' and ' + o.kind); }
    // On dry land where it should be, over the sea where it should be.
    if (s.land === undefined) for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5], [0, 0]]) { const p = world(s, u * s.w, v * s.d); assert.ok(!sea(p[0], p[1]) && at(p[0], p[1]) > .3, s.kind + ' in the water'); }
    else { const back = world(s, 0, -s.d / 2 + 2), front = world(s, 0, s.d / 2 - 2); assert.ok(!sea(back[0], back[1]), s.kind + ' has no shore'); assert.ok(sea(front[0], front[1]), s.kind + ' does not reach the water'); } void dry; }
  const lf = of('landfill'), c = g.centres[0]; assert.ok(Math.hypot(lf.x - c.x, lf.z - c.z) > 600, 'the landfill is out of town'); for (const b of g.buildings) assert.ok(Math.hypot(b.x - lf.x, b.z - lf.z) > Math.hypot(lf.w, lf.d) / 2 + 30, 'a building by the landfill');
  for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { const p = world(lf, u * lf.w, v * lf.d); for (let a = 0; a < 8; a++) assert.ok(!sea(p[0] + Math.cos(a) * 40, p[1] + Math.sin(a) * 40), 'the landfill is on the shore'); }
});
test('the same city gives the same infrastructure', () => {
  const B = city(), key = (S) => JSON.stringify(S.X.sites.map((s) => [s.kind, s.type, s.x, s.z, s.yaw, s.w, s.d, s.y, s.name, s.blocks.length])); assert.equal(key(B), key(A)); assert.equal(JSON.stringify(B.X.doors), JSON.stringify(X.doors)); assert.deepEqual(B.X.gulls, X.gulls);
  const a = IF.build(of('mall'), { y: at }), b = IF.build(B.X.sites.find((s) => s.kind === 'mall'), { y: at }); assert.equal(a.verts.length, b.verts.length); assert.deepEqual(Array.from(a.verts.slice(0, 2600)), Array.from(b.verts.slice(0, 2600)));
});
test('each kind meshes soundly, within what a site may cost', () => {
  for (const s of X.sites) { const m = IF.build(s, { y: at }), n = m.verts.length / WK.STRIDE; assert.ok(n > 30 && Number.isInteger(n), s.kind); assert.equal(m.indices.length % 3, 0); assert.ok(m.indices.length / 3 < 14000, s.kind + ': ' + m.indices.length / 3 + ' triangles');
    let top = 0; for (let i = 0; i < m.indices.length; i++) if (m.indices[i] > top) top = m.indices[i]; assert.ok(top < n, s.kind + ': an index past the end'); for (let i = 0; i < m.verts.length; i++) assert.ok(Number.isFinite(m.verts[i]), s.kind + ': a vertex that is no number');
    // What is drawn stays by its site, and above the bed of the sea.
    const reach = Math.hypot(s.w, s.d) / 2 + 90; for (let i = 0; i < m.verts.length; i += WK.STRIDE) { assert.ok(Math.hypot(m.verts[i] - s.x, m.verts[i + 2] - s.z) < reach, s.kind + ': drawn far from itself'); assert.ok(m.verts[i + 1] > -45 && m.verts[i + 1] < 260, s.kind + ': drawn at ' + m.verts[i + 1]); } }
});
test('every structure a bridge may be given, and every wall, can be made', () => {
  const b = of('bridge'); for (const [type, len] of [['arch', 28], ['arch', 60], ['truss', 52], ['truss', 96], ['girder', 30], ['stayed', 110], ['suspension', 180]]) { const m = IF.build({ ...b, type, len }, { y: at }); assert.ok(m.indices.length > 200, type); for (const v of m.verts) assert.ok(Number.isFinite(v), type); }
  assert.ok(['arch', 'truss', 'girder', 'stayed', 'suspension'].includes(b.type)); assert.ok(g.roads.some((q) => q.bridge && q.name === b.road));
  for (const type of IF.WALLS) { const s = { kind: 'walls', x: 0, z: 0, yaw: 0, y: 0, w: 320, d: 320, runs: [{ type, nx: 0, nz: 1, rail: true, pts: [[0, 0, 3, 2.9], [5, 0, 3.2, 3.1], [10, 0, 2.6, 2.5], [15, 0, 2, 1.9]] }] }, m = IF.build(s, { y: () => .5 }); assert.ok(m.indices.length > 30, type); for (const v of m.verts) assert.ok(Number.isFinite(v), type); }
  assert.equal(IF.WALLS.length, 4); const walled = PADS.map(of).filter((s) => s.edges.some((e) => e[6] === 1)); assert.ok(walled.length >= 2, 'campuses above the ground beside them are walled'); for (const s of walled) assert.ok(IF.WALLS.includes(s.wall));
});
test('one can stand on them: the pads, the quay, the pier out over the water, the benches of the landfill; and nothing grows through them', () => {
  for (const k of ['terminal', 'mall', 'university', 'hospital', 'school']) { const s = of(k); assert.ok(Math.abs(X.deck(s.x, s.z) - s.y) < 1e-6, k); assert.ok(s.y >= at(s.x, s.z), k + ' is under the ground'); assert.equal(X.cleared(s.x, s.z), 2); }
  const pr = of('pier'), head = world(pr, 0, pr.d / 2 - 3); assert.ok(sea(head[0], head[1])); assert.ok(Math.abs(X.deck(head[0], head[1]) - pr.y) < 1e-6, 'the head of the pier'); const off = world(pr, pr.w / 2 - 2, 0); assert.equal(X.deck(off[0], off[1]), -Infinity, 'beside the pier is the sea');
  const tm = of('terminal'), quay = world(tm, 0, tm.d / 2 - 2); assert.ok(sea(quay[0], quay[1]) && X.deck(quay[0], quay[1]) > 1.5, 'the quay stands in the sea');
  const lf = of('landfill'), cap = lf.cells[0], mid = world(lf, (cap[0] + cap[1]) / 2, (cap[2] + cap[3]) / 2), foot = world(lf, cap[0] + 1, (cap[2] + cap[3]) / 2); assert.ok(X.deck(mid[0], mid[1]) > lf.y + 5, 'the capped cell is a hill'); assert.ok(X.deck(foot[0], foot[1]) < lf.y + 1); assert.ok(IF.tipped(lf, cap[0] - 2, 0) === 0);
  for (let u = cap[0]; u < cap[1]; u += 1.5) assert.ok(Math.abs(IF.tipped(lf, u + 1.5, (cap[2] + cap[3]) / 2) - IF.tipped(lf, u, (cap[2] + cap[3]) / 2)) <= .51, 'no slope of the landfill is steeper than 1 in 3');
  assert.ok(lf.cells.length >= 2 && lf.ponds.length === 2 && lf.wells.length >= 4); assert.ok(P.fx.some((e) => e.kind === 'fire' && Math.hypot(e.x - lf.x, e.z - lf.z) < lf.w), 'the flare burns'); assert.ok(inside(lf, X.gulls[0], X.gulls[1]), 'the gulls are over the tipping face');
  const cn = of('canal'), cut = world(cn, -cn.w * .3, 0), bank = world(cn, -cn.w * .3, cn.d / 2 - 2); assert.ok(X.deck(cut[0], cut[1]) < cn.y - 1 && at(cut[0], cut[1]) < cn.y - 1.5, 'the canal is cut into the ground'); assert.ok(Math.abs(X.deck(bank[0], bank[1]) - cn.y) < 1e-6); assert.ok(at(cut[0], cut[1]) > 0, 'and not down to the sea');
  const gf = of('golf'); assert.ok(gf.holes.length >= 2); for (const h of gf.holes) { const e = world(gf, ...h.line[8]), t = world(gf, ...h.line[4]); assert.equal(X.cleared(e[0], e[1]), 2, 'a green with trees on it'); assert.equal(X.cleared(t[0], t[1]), 2); assert.equal(X.deck(t[0], t[1]), -Infinity, 'the course lies on the ground as it is'); assert.ok(inside(gf, e[0], e[1])); }
  assert.equal(X.deck(g.centres[0].x, g.centres[0].z), -Infinity); assert.equal(X.cleared(g.centres[0].x, g.centres[0].z), 0);
});
test('their doors open: each on its own pad, by a wall, with a room behind it', () => {
  assert.ok(X.doors.length >= 5); assert.equal(new Set(P.doors.map((d) => d.id)).size, P.doors.length); assert.equal(P.doors.length, A.doors + X.doors.length);
  for (const d of X.doors) { assert.ok(d.hero && d.name && Number.isFinite(d.h), d.id); assert.ok(X.deck(d.x, d.z) > -Infinity, d.id + ' is on no floor'); assert.ok(!P.blocks.some((b) => b.infra && Math.abs(b.x - d.x) < b.w / 2 - .4 && Math.abs(b.z - d.z) < b.depth / 2 - .4 && b.w < 3 && b.depth < 3), d.id + ' is in something');
    assert.ok(P.props.some((p) => p.kind === 'doorway' && Math.hypot(p.x - d.x, p.z - d.z) < 2), d.id + ' has no doorway'); const p = PL.inside(g, d); assert.ok(p && p.entry && p.within(p.entry.x, p.entry.z, p.entry.y), d.id + ': no room'); assert.ok(p.links.some((l) => l.to === 'out'), d.id + ': no way out'); }
});
test('a city that has no works has none of this; the game and its page know the module', () => {
  const v = I.generate({ seed: 4211, size: 1000, relief: 50, forest: 50, island: I.settings({ ...I.NEW, auto: true, city: { preset: 'village' } }) }), n = WK.plan(v).blocks.length, Y = IF.lay(v, {}); assert.ok(Y && Y.sites.length === 0 && Y.deck(0, 0) === -Infinity && Y.cleared(0, 0) === 0); assert.equal(WK.plan(v).blocks.length, n);
  const html = fs.readFileSync(path.join(R, 'games/pigeoncity/index.html'), 'utf8'), sw = fs.readFileSync(path.join(R, 'sw.js'), 'utf8'); assert.ok(html.indexOf('infra.js') > html.indexOf('cityworks.js') && html.indexOf('infra.js') < html.indexOf('games/pigeoncity/play.js') || /infra\.js/.test(html), 'the page loads it'); assert.ok(/infra\.js/.test(sw), 'and it is kept for offline');
  assert.equal(typeof Play.infra, 'function'); for (const f of ['islandtravel.js', 'islandflight.js']) assert.ok(/\.infra\b/.test(fs.readFileSync(path.join(R, f), 'utf8')), f + ' asks the infrastructure');
});
