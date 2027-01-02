'use strict';
/* node --test test/*.test.js
 * 4.8: the building generator (buildgen.js). Plan tools; a building's settings as a string and back; every building type
 * meshed by osm.js buildMesh; what a building may now ask of buildMesh (its own trim, parapet, form and seed); the city's
 * lots given more shape (city.js massing → articulate) with the lots themselves untouched, and a city saved before 4.8
 * exactly as it was; and the files that carry it. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const B = require('../buildgen.js'), O = require('../osm.js'), I = require('../island.js'), C = require('../city.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const inside = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
const sound = (m, what) => { assert.ok(m.indices.length > 0 && m.indices.length % 3 === 0, what + ': triangles'); for (const v of m.verts) if (!Number.isFinite(v)) assert.fail(what + ': a vertex is not a number'); const n = m.verts.length / m.stride; for (const i of m.indices) if (i >= n) assert.fail(what + ': an index past the vertices'); };
const cache = new Map(), city = (preset, massing) => { const k = preset + '/' + massing; if (!cache.has(k)) cache.set(k, I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: massing == null ? { preset } : { preset, massing } }) })); return cache.get(k); };

test('plan tools: corners cut and rounded, outlines moved in, a street face in steps', () => {
  const R = B.rect(20, 12), A = Math.abs(B.area(R)); assert.equal(A, 240); assert.deepEqual(B.convex(R), [0, 1, 2, 3]);
  const cut = B.chamfer(R, [0, 1], 2); assert.equal(cut.length, 6); assert.ok(Math.abs(Math.abs(B.area(cut)) - (A - 4)) < 1e-9, 'each cut takes a triangle of 2 m²');
  const rnd = B.round(R, [0, 1, 2, 3], 3, 6); assert.equal(rnd.length, 4 * 7); assert.ok(Math.abs(Math.abs(B.area(rnd)) - (A - (4 - Math.PI) * 9)) < .5, 'four quarter circles');
  for (const [s, t] of rnd) assert.ok(Math.abs(s) <= 10 + 1e-9 && Math.abs(t) <= 6 + 1e-9, 'rounding stays inside');
  assert.equal(B.round(R, [0], .1).length, 4, 'too small a radius leaves the corner');
  // Front, rear and spread corners; the same whichever way round the outline runs.
  assert.deepEqual(B.corners(R, 2, 'front').sort(), [0, 1]); assert.deepEqual(B.corners(R, 2, 'rear').sort(), [2, 3]); assert.equal(B.corners(R, 9, 'even').length, 4);
  const L = B.ell(12, 10, .4, .4, 1); assert.equal(L.length, 6); assert.equal(B.convex(L).length, 5); assert.ok(Math.abs(Math.abs(B.area(L)) - 120 * (1 - .16)) < 1e-9);
  for (const P of [L, L.slice().reverse()]) { const q = B.inset(P, 1); assert.equal(q.length, 6); assert.ok(Math.abs(B.area(q)) < Math.abs(B.area(P))); for (const [s, t] of q) assert.ok(inside(P, s, t)); }
  assert.equal(B.inset(R, 7), null, 'an outline cannot be moved in past its middle');
  const half = B.clip(R, 0, 1, 0); assert.ok(Math.abs(Math.abs(B.area(half)) - 120) < 1e-9);
  // Pavilions: the ends and the middle at the street face (t = -6), what is between them behind it; the middle is always at the face.
  for (const kind of ['both', 'ends', 'middle']) { const P = B.pavilions(30, 12, .8, kind); assert.ok(P && P.length >= 8, kind); assert.ok(inside(P, 0, -5.99), kind + ': the door stays at the face'); assert.ok(!inside(P, kind === 'middle' ? -12 : -7, -5.5), kind + ': a recess'); for (const [s, t] of P) assert.ok(Math.abs(s) <= 15 && t >= -6 - 1e-9 && t <= 6); }
  assert.equal(B.pavilions(8, 10, .8, 'both'), null);
  const bay = B.bays(20, 10, 2, .9); assert.ok(inside(bay, -5, -5.5) && !inside(bay, 0, -5.5), 'bays stand forward of the face');
  // The middle of an outline's bounds is not always inside it.
  const U = [[-10, -8], [10, -8], [10, 8], [6, 8], [6, -4], [-6, -4], [-6, 8], [-10, 8]], m = B.middle(U); assert.ok(!inside(U, 0, 0) && inside(U, m[0], m[1]));
});

test('settings: every type is complete, the same string makes the same building, and a variant keeps its type', () => {
  for (const [id, T] of Object.entries(B.TYPES)) {
    const p = B.normalize({ type: id, seed: 11 }); for (const f of B.FIELDS) assert.ok(p[f[0]] !== undefined, id + '.' + f[0]);
    for (const k of Object.keys(T)) if (k !== 'name') assert.equal(p[k], T[k], id + ' keeps its ' + k);
    const code = B.encode(p); assert.match(code, /^b1-[a-z0-9-]+$/); assert.deepEqual(B.decode(code), p, id + ' as a string and back');
    assert.deepEqual(B.generate(B.decode(code)), B.generate(p)); assert.deepEqual(B.shuffle(5, id), B.shuffle(5, id)); assert.notDeepEqual(B.shuffle(5, id), B.shuffle(6, id));
    const v = B.shuffle(123, id); assert.equal(v.type, id); assert.equal(v.family, p.family); assert.equal(v.footprint, p.footprint); assert.equal(v.roof, p.roof);
  }
  // Out of range, of the wrong kind, or nonsense: the nearest setting, never a throw.
  const odd = B.normalize({ width: 9999, depth: -3, floors: 'x', footprint: 'pagoda', roof: 3, family: 7 }); assert.equal(odd.width, 80); assert.equal(odd.depth, 6); assert.equal(odd.floors, 3); assert.equal(odd.footprint, 'rect'); assert.equal(odd.roof, B.ROOFS[3]); assert.equal(odd.family, 'industrial');
  assert.equal(B.decode('c2-pr1'), null); assert.equal(B.decode(''), null); assert.equal(B.decode('b1-wd200').width, 20);
  assert.match(B.hsl(0, 100, 50), /^#ff0000$/); assert.match(B.hsl(210, 0, 50), /^#808080$/);
});

test('every type and footprint is a building buildMesh makes: closed rings, tiers that rise, and the same mesh again', () => {
  const kinds = new Set();
  for (const id of Object.keys(B.TYPES)) for (const seed of [1, 2, 3, 77, 4801]) {
    const g = B.generate(B.shuffle(seed, id)), m = O.buildMesh(g.buildings, () => 0); sound(m, id + '/' + seed); assert.equal(m.count, g.buildings.length); assert.equal(g.stats.parts, g.buildings.length);
    assert.deepEqual(O.buildMesh(B.generate(B.shuffle(seed, id)).buildings, () => 0).verts, m.verts, id + ' is the same building again');
    const ids = new Set(g.buildings.map((b) => b.id)); assert.equal(ids.size, g.buildings.length);
    for (const b of g.buildings) { const R = b.rings[0]; assert.deepEqual(R[0], R.at(-1), 'a closed ring'); assert.ok(R.length >= 5); assert.ok(b.height > (b.minHeight || 0) + 2, id + ': ' + b.minHeight + '–' + b.height); if (b.like) assert.ok(ids.has(b.like), 'takes its seed from a building of its own'); kinds.add(b.build || 'auto'); }
    let top = 0; for (let i = 1; i < m.verts.length; i += m.stride) top = Math.max(top, m.verts[i]); assert.ok(top >= g.stats.height - .5 && top < g.stats.height + 30, id + ': as high as it says, ' + top + ' and ' + g.stats.height);
    assert.ok(g.stats.area > 20 && g.stats.floorArea >= g.stats.area);
  }
  for (const fp of B.FOOTPRINTS) for (const roof of ['auto', 'flat', 'hip', 'mansard']) for (const tiers of [0, 2]) { const p = { footprint: fp, roof, tiers, width: 30, depth: 22, floors: roof === 'hip' ? 2 : 6, rounded: fp === 'rect' ? 2 : 0, chamfers: 1, seed: 9 }, g = B.generate(p); sound(O.buildMesh(g.buildings, () => 0), fp + '/' + roof); if (tiers && roof !== 'hip' && fp !== 'row') assert.ok(g.buildings.some((b) => b.part), fp + ': stepped'); }
  // A tier stands on what is under it: inside its outline, and from just below its top.
  const deco = B.generate({ type: 'deco', seed: 7 }).buildings; assert.ok(deco.length >= 3);
  for (let i = 1; i < deco.length; i++) { const lo = deco[i - 1], t = deco[i]; assert.ok(t.part && t.minHeight < lo.height && t.minHeight > lo.height - 1.5 && t.height > lo.height); for (const [x, z] of t.rings[0]) assert.ok(inside(lo.rings[0], x * .999, z * .999), 'within the tier below'); }
  // A court is a U and the wing that closes it, a storey lower; a row is houses side by side, each with its colour.
  const court = B.generate({ type: 'tenement', seed: 3 }).buildings; assert.equal(court.length, 2); assert.ok(court[1].height < court[0].height && court[1].like === court[0].id);
  const row = B.generate({ type: 'townhouse', seed: 3 }).buildings; assert.equal(row.length, 4); assert.ok(new Set(row.map((b) => b.colour)).size > 1);
  // Placed: turned and moved, with a tag before every id.
  const at = B.place(court, 100, -50, Math.PI / 2, 'k1'); assert.equal(at[0].id, 'k1:' + court[0].id); assert.equal(at[1].like, 'k1:' + court[0].id);
  const [x0, z0] = court[0].rings[0][0], [x1, z1] = at[0].rings[0][0]; assert.ok(Math.abs(x1 - (100 - z0)) < .011 && Math.abs(z1 - (-50 + x0)) < .011);
});

test('buildMesh: a building may ask for its own trim, parapet, form and seed; one that asks for none is as it was', () => {
  const ring = [[0, 0], [20, 0], [20, 14], [0, 14], [0, 0]], b = { id: 'x', rings: [ring], height: 16, district: 'centre', source: 'City', colour: '#c8b89a', facade: 1, skin: 'masonry' };
  const tris = (o) => O.buildMesh([{ ...b, ...o }], () => 1).indices.length / 3, base = tris({});
  // Trim: a cornice in courses, string courses at each floor, none at all.
  assert.ok(tris({ trim: { cornice: [.4, .5, 3] } }) > base + 30, 'three courses of cornice'); assert.ok(tris({ trim: { string: .12 } }) > base + 30, 'string courses');
  assert.ok(tris({ trim: { cornice: [0, .3, 1], string: 0, plinth: 0, corner: 'none' } }) < base - 20, 'no trim');
  const far = (o) => { const m = O.buildMesh([{ ...b, ...o }], () => 1); let out = 0; for (let i = 0; i < m.verts.length; i += m.stride) if (m.verts[i + 9] === 6) out = Math.max(out, m.verts[i] - 20); return out; };
  assert.ok(Math.abs(far({ trim: { cornice: [.8, .4, 2], corner: 'none' } }) - .8) < .01, 'the cornice stands out as far as asked');
  // A plain building (no facade family) has no trim unless it asks.
  assert.ok(tris({ facade: 0, trim: { cornice: [.4, .4, 1] } }) > tris({ facade: 0 }));
  // Parapet: the wall's top.
  const topOf = (o) => { const m = O.buildMesh([{ ...b, facade: 0, ...o }], () => 1); let y = 0; for (let i = 0; i < m.verts.length; i += m.stride) if (m.verts[i + 9] === 0) y = Math.max(y, m.verts[i + 1]); return y; };
  assert.ok(Math.abs(topOf({ parapet: 1.5 }) - topOf({ parapet: 0 }) - 1.5) < 1e-4);
  // Form: a large building as a gable, a small one as a block.
  assert.deepEqual(Object.keys(O.buildMesh([{ ...b, height: 7, build: 'gable', roof: 'plain' }], () => 1).forms), ['gable']);
  assert.deepEqual(Object.keys(O.buildMesh([{ id: 's', rings: [[[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]]], height: 6, build: 'block' }], () => 1).forms), ['block']);
  assert.deepEqual(Object.keys(O.buildMesh([{ ...b, build: 'pagoda' }], () => 1).forms), ['block']);
  // Seed: `like` gives a part the seed (the shader's bays, the wall's material) of the building it belongs to.
  const seedOf = (o) => O.buildMesh([{ ...b, ...o }], () => 1).verts[11];
  assert.equal(seedOf({ id: 'x-1', like: 'x' }), seedOf({})); assert.notEqual(seedOf({ id: 'x-1' }), seedOf({}));
  // A rounded corner has no pier at every bend of it.
  const arc = B.round(B.rect(20, 14, 10, 7), [0, 1, 2, 3], 4, 6), round = { ...b, rings: [arc.concat([arc[0].slice()])] };
  const mr = (o) => O.buildMesh([{ ...round, facade: 3, ...o }], () => 1).indices.length; assert.equal(mr({}), mr({ trim: { corner: 'none' } }), 'no piers round the curve'); assert.ok(tris({ facade: 3 }) > tris({ facade: 3, trim: { corner: 'none' } }), 'and piers at a square corner');
  // Nothing asked: the mesh of 4.7.
  const osm = { id: 'o', rings: [[[0, 0], [30, 0], [30, 20], [0, 20], [0, 0]]], height: 8 };
  assert.deepEqual(O.buildMesh([osm], () => 1).verts, O.buildMesh([{ ...osm, like: undefined, build: undefined, trim: undefined, parapet: undefined }], () => 1).verts);
});

test('a city saved before 4.8 keeps its buildings: massing 0 is asked of an old id and an old description, 50 of a new city', () => {
  assert.ok(C.FIELDS.some((f) => f[0] === 'massing' && f[1] === 'mg'));
  const fresh = C.normalize2({ preset: 'harbour' }); assert.equal(fresh.massing, 50); assert.equal(C.preset('metro', {}).massing, 50);
  const id = C.encode2(fresh); assert.match(id, /-mg50(-|$)/); assert.equal(C.decode2(id).massing, 50);
  assert.equal(C.decode2(id.replace(/-mg50/, '')).massing, 0, 'an id written before 4.8');
  const { massing, ...old } = fresh; assert.equal(C.normalize2(old).massing, 0, 'a complete description kept before 4.8'); assert.equal(C.normalize2({ ...old, massing: 80 }).massing, 80);
  assert.equal(C.normalize2({ ...C.preset('harbour', {}), arch: 5 }).massing, 50, 'a starting city with a seed of one\'s own is a new city');
  // Pigeon City: the story's city keeps the buildings it had (its places, its freeway and its wind farm are laid among them); a city dreamt up for a random game is new.
  const W = require('../games/pigeoncity/world.js'); assert.equal(W.params(I, C).island.city.massing, 0);
  const dream = require('../games/pigeoncity/pigeon.js').dream; if (dream) { let s = 7; assert.equal(dream(I, C, () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)).island.city.massing, 50); }
  // Through the island's id, as a saved game or a project keeps it.
  const o = I.settings({ city: { preset: 'village' } }), s = I.encode ? I.encode(o) : null; if (s) { assert.equal(I.decode(s).city.massing, 50); assert.equal(I.decode(s.replace(/-mg50/, '')).city.massing, 0); }
});

test('the city: more shape on the same lots, from a stream of its own, inside each lot', () => {
  const plain = city('metro', 0), g = city('metro'), full = city('metro', 100), shapes = (G) => { const n = {}; for (const b of G.buildings) { if (b.shape) n[b.shape] = (n[b.shape] || 0) + 1; if (b.court) n.court = (n.court || 0) + 1; if (b.wing) n.wing = (n.wing || 0) + 1; } return n; };
  assert.deepEqual(shapes(plain), {}, 'nothing is asked at 0');
  const S = shapes(g), F = shapes(full); for (const k of ['round', 'cut', 'crown', 'terrace', 'pavilion', 'ell', 'court', 'wing']) { assert.ok(S[k] > 3, k + ': ' + JSON.stringify(S)); assert.ok(F[k] >= S[k], 'more at 100: ' + k); }
  assert.equal(S.court, S.wing);
  // The lots are the lots: every building of the plain city is there, where it was, with its colour and its family.
  const was = new Map(plain.buildings.map((b) => [b.id, b])), now = new Map(g.buildings.map((b) => [b.id, b]));
  for (const [k, b] of was) { const q = now.get(k); assert.ok(q, k + ' is still there'); assert.equal(q.x, b.x); assert.equal(q.z, b.z); assert.equal(q.colour, b.colour); assert.equal(q.facade, b.facade); assert.equal(q.parcel, b.parcel); assert.equal(q.w, b.w); assert.ok(q.height <= b.height + 1e-9, 'never taller'); }
  assert.ok(g.buildings.length > plain.buildings.length); assert.equal(new Set(g.buildings.map((b) => b.id)).size, g.buildings.length);
  // Inside the lot: every corner of a building and of what was added to its lot is within the rectangle the lot was given
  // (the plain city's footprint, for the rectangles; its bounds along its own axes for the rest).
  const lot = new Map(); for (const b of plain.buildings) if (!b.part) lot.set(b.parcel, b);
  for (const b of g.buildings) { if (b.farm) continue; const L = lot.get(b.parcel), c = Math.cos(L.angle), s = Math.sin(L.angle); for (const [x, z] of b.rings[0]) { const u = (x - L.x) * c + (z - L.z) * s, v = -(x - L.x) * s + (z - L.z) * c; assert.ok(Math.abs(u) <= L.w / 2 + .02 && Math.abs(v) <= L.depth / 2 + .02, b.id + ' (' + (b.shape || b.form) + ') leaves its lot: ' + u.toFixed(2) + ', ' + v.toFixed(2)); } }
  // A building's own place is inside it (Travel stands on that), whatever shape it was given.
  for (const b of g.buildings) assert.ok(inside(b.rings[0], b.x, b.z), b.id + ' (' + (b.shape || b.form) + '): its middle is inside it');
  // A wing is lower than the U it closes, and inside the U's notch; a crown is the highest part of its tower.
  const byLot = new Map(); for (const b of g.buildings) { if (!byLot.has(b.parcel)) byLot.set(b.parcel, []); byLot.get(b.parcel).push(b); }
  for (const b of g.buildings) { if (b.wing) { const u = byLot.get(b.parcel)[0]; assert.ok(u.court && u.form === 'U' && b.height < u.height && !b.part); assert.ok(!inside(u.rings[0], b.x, b.z), 'in the open notch'); }
    if (b.shape === 'crown') assert.equal(b.height, Math.max(...byLot.get(b.parcel).map((q) => q.height))); }
  // What weighs a lot by its size (the freeway) is told what the lot's building was: its whole height, and which records were added.
  for (const b of g.buildings) { if (b.shape === 'terrace' || b.shape === 'crown' || b.wing) assert.ok(b.more, b.id + ' is marked as added'); if (b.lotHeight) assert.ok(b.lotHeight > b.height); }
  assert.ok(g.buildings.some((b) => b.lotHeight && !b.part)); for (const b of plain.buildings) assert.ok(!b.more && !b.lotHeight);
  // It meshes, and nothing is left hanging: every part's seed is its building's.
  sound(O.buildMesh(full.buildings, () => 3), 'metro at 100'); for (const b of full.buildings) if (b.like) assert.ok(full.buildings.some((q) => q.id === b.like));
  // An architecture seed restyles the same plans.
  const a = I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset: 'village' } }) }), a2 = I.generate({ seed: 42, size: 1000, relief: 1, island: I.settings({ city: { preset: 'village', arch: 98 } }) });
  assert.deepEqual(a.buildings.map((b) => b.rings), a2.buildings.map((b) => b.rings));
});

test('carried: the page, the game pages, the island worker and the cache all have the generator before the city', () => {
  for (const page of ['index.html', 'games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/acornalley/index.html', 'games/botanyblast/index.html']) { const s = read(page), at = s.indexOf('src="buildgen.js"'); assert.ok(at > 0 && at < s.indexOf('src="city.js"'), page); }
  const s = read('index.html'); assert.ok(s.includes('src="buildlab.js"') && s.includes('href="buildlab.css"')); assert.ok(s.indexOf('src="buildlab.js"') > s.indexOf('src="shell.js"') && s.indexOf('src="buildlab.js"') > s.indexOf('src="layers.js"'));
  assert.match(read('islandworker.js'), /'buildgen\.js','ruralgen\.js','city\.js'/);
  const sw = read('sw.js'); for (const f of ['./buildgen.js', './buildlab.js', './buildlab.css']) assert.ok(sw.includes(`'${f}'`), f + ' is cached');
  assert.match(read('layers.js'), /OzoneBuildLab\.placed\(\)/); assert.match(read('buildlab.js'), /SH\.register\(\{ id: 'buildlab'/);
  assert.ok(read('islandview.js').includes("['massing',"));
});

/* 4.9: a pitched roof's anatomy, a house's walls laid out in bays, and faces wound the way they look. */
test('roof anatomy: nothing at 0, eaves and rakes with depth at 1, the rest at 2; a building\'s own measures', () => {
  const b = { id: 'h', rings: [[[0, 0], [12, 0], [12, 8], [0, 8], [0, 0]]], height: 7, roof: 'plain' }, tri = (o, opts) => O.buildMesh([{ ...b, ...o }], () => 0, opts);
  for (const build of ['gable', 'hip', 'gambrel', 'shed', 'complex']) { const ring = build === 'complex' ? [[[0, 0], [12, 0], [12, 4], [7, 4], [7, 8], [0, 8], [0, 0]]] : b.rings;
    const m0 = tri({ build, rings: ring }), m0b = tri({ build, rings: ring }, { roofDetail: 0 }), m1 = tri({ build, rings: ring }, { roofDetail: 1 }), m2 = tri({ build, rings: ring }, { roofDetail: 2 });
    assert.deepEqual(m0.verts, m0b.verts, build + ': no detail asked is none'); assert.equal(m0.roofDetail, 0); assert.equal(m2.roofDetail, 2);
    assert.ok(m1.indices.length > m0.indices.length, build + ': level 1 adds'); assert.ok(m2.indices.length >= m1.indices.length); assert.ok(m1.indices.length / 3 < 70, build + ': level 1 is lean, ' + m1.indices.length / 3); sound(m1, build); sound(m2, build); }
  // A fascia hangs from the eave by its depth; the eave stands out by its overhang.
  const own = tri({ build: 'gable', roofTrim: { eave: .6, rake: .3, fascia: .25, style: 'boxed', gutters: false } }, { roofDetail: 1 }); let out = 0, lowTrim = Infinity, lowRoof = Infinity;
  for (let i = 0; i < own.verts.length; i += own.stride) { const part = own.verts[i + 9]; if (part === 2 || part === 3) { out = Math.max(out, -own.verts[i + 2]); lowRoof = Math.min(lowRoof, own.verts[i + 1]); } if (part === 4 && own.verts[i + 1] > 3) lowTrim = Math.min(lowTrim, own.verts[i + 1]); }
  assert.ok(Math.abs(out - .6) < 1e-4, 'the eave overhang asked for: ' + out); assert.ok(lowTrim < lowRoof - .24 && lowTrim > lowRoof - .5, 'fascia and returns below the eave');
  // Open eaves show their rafters, and a gutter has its downspout to the ground.
  assert.ok(tri({ build: 'gable', roofTrim: { style: 'open', gutters: false } }, { roofDetail: 2 }).indices.length > tri({ build: 'gable', roofTrim: { style: 'boxed', gutters: false } }, { roofDetail: 2 }).indices.length + 100);
  const gut = tri({ build: 'gable', roofTrim: { style: 'boxed', gutters: true } }, { roofDetail: 2 }); let foot = Infinity; for (let i = 0; i < gut.verts.length; i += gut.stride) if (gut.verts[i + 9] === 3 && Math.abs(gut.verts[i + 6] - .2) < .01) foot = Math.min(foot, gut.verts[i + 1]); assert.ok(foot < .1, 'a downspout reaches the ground');
  // What a mesh can afford: all of it for a town, the eaves for a city, none for a metropolis.
  assert.deepEqual(O.detailFor(300), { roofDetail: 2, walls: true }); assert.deepEqual(O.detailFor(3000), { roofDetail: 1, walls: true }); assert.deepEqual(O.detailFor(13000), { roofDetail: 0, walls: false });
  // The lab's settings reach the building, and turn with it.
  const g = B.generate({ type: 'house', seed: 2 }).buildings[0]; assert.equal(g.roofTrim.style, 'open'); assert.equal(g.roofTrim.eave, .6); assert.deepEqual(g.front, [0, -1]);
  const t = B.place(B.generate({ type: 'townhouse', seed: 2 }).buildings, 0, 0, Math.PI / 2); assert.ok(Math.abs(t[0].front[0] - 1) < 1e-9 && Math.abs(t[0].front[1]) < 1e-9); assert.ok(Math.abs(t[1].party[0][1] + 1) < 1e-9);
});

test('walls laid out: a house\'s walls say where they begin and end, a party wall is shut, the street wall has the door', () => {
  const b = { id: 'h', rings: [[[0, 0], [12, 0], [12, 8], [0, 8], [0, 0]]], height: 7, build: 'gable', roof: 'plain', front: [0, -1], party: [[1, 0]] };
  assert.equal(O.buildMesh([b], () => 0).walls, undefined, 'not unless asked');
  const m = O.buildMesh([b], () => 0, { walls: true }); assert.equal(m.walls.length / 3, m.verts.length / m.stride); assert.equal(m.stride, 13);
  const seen = new Map(); for (let i = 0; i < m.verts.length / 13; i++) { const part = m.verts[i * 13 + 9], w = [m.walls[i * 3], m.walls[i * 3 + 1], m.walls[i * 3 + 2]]; if (part !== 0) { assert.deepEqual(w, [0, 0, 0], 'only walls carry it'); continue; } seen.set(Math.round(m.verts[i * 13 + 3]) + ',' + Math.round(m.verts[i * 13 + 5]), w); }
  assert.equal(seen.size, 4); const f = seen.get('0,-1'), back = seen.get('0,1'), shut = seen.get('1,0'), end = seen.get('-1,0');
  assert.ok(Math.abs(f[0] - 6) < 1e-6 && Math.abs(f[1] + 6) < 1e-6, 'the street wall: its middle along it, and half its length'); assert.ok(f[2] % 1 >= .5 && back[2] % 1 < .5, 'the door is on the street wall');
  assert.ok(Math.floor(f[2]) / 50 > 2.5, 'its top above the floor'); assert.equal(Math.floor(shut[2]), 0, 'a party wall has no room for an opening');
  assert.ok(end[2] % 1 > .01 && end[2] % 1 < .45 && Math.abs(end[1] + 4) < 1e-6, 'a gable wall carries its rise');
  // The shader reads it, and every host hands it over.
  const BK = require('../buildings.js'); assert.match(BK.GLSL, /vec3 bkWall=vec3\(0\.\);/); assert.match(BK.GLSL, /bool own=house&&bkWall\.y<-\.1;/); assert.ok(!/`/.test(BK.GLSL));
  for (const [file, re] of [['layers.js', /bkWall=vWall;/], ['buildlab.js', /bkWall=vWall;/], ['islandflight.js', /bkWall=marks;/]]) assert.match(read(file), re, file);
  assert.match(read('islandflight.js'), /HRDEMOsm\.detailFor\(town\.length\)/); assert.match(read('layers.js'), /HRDEMOsm\.detailFor\(all\.length\)/);
});

test('every wall and roof face is wound the way its normal points', () => {
  // osm.js's own walls and faces (the curved and stepped surfaces of buildforms.js index themselves, and are not held to this yet).
  const plain = (build) => [{ id: 'p' + build, rings: [[[0, 0], [12, 0], [12, 8], [0, 8], [0, 0]]], height: 7, build, roof: 'plain' }];
  for (const [id, L] of [['townhouse', B.generate({ type: 'townhouse', seed: 5 }).buildings], ['house', B.generate({ type: 'house', seed: 5 }).buildings], ...['gable', 'hip', 'gambrel', 'shed'].map((f) => [f, plain(f)])]) { const m = O.buildMesh(L, () => 0, { roofDetail: 2 }), V = m.verts, S = m.stride; let n = 0, bad = 0;
    for (let i = 0; i < m.indices.length; i += 3) { const [a, b, c] = [m.indices[i] * S, m.indices[i + 1] * S, m.indices[i + 2] * S], part = V[a + 9]; if (part > 4) continue;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2], gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx, l = Math.hypot(gx, gy, gz); if (l < 1e-6) continue;
      n++; if ((gx * V[a + 3] + gy * V[a + 4] + gz * V[a + 5]) / l < .5) bad++; }
    assert.ok(n > 20, id); assert.equal(bad, 0, id + ': ' + bad + ' of ' + n + ' faces turned away from their normals'); }
});
