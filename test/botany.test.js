/* node test/botany.test.js — Botany Blast's rules: what kind of place a spot is, which plants suit it, placement, points, the heat map. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const B = require('../games/botanyblast/botany.js');
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '../games/botanyblast/species.json'), 'utf8')), SP = B.decode(DATA), by = (slug) => SP.find((s) => s.slug === slug);
const site = (o) => Object.assign({ depth: -1, shore: null, chan: null, wet: 0, forest: 0, conifer: 0.5, road: 0 }, o);

test('the species list decodes whole: names, a photograph and its credit for every plant', () => {
  assert.ok(SP.length > 1200); const slugs = new Set(SP.map((s) => s.slug)); assert.equal(slugs.size, SP.length);
  for (const s of SP) { assert.ok(s.scientific && s.family && s.by, s.slug); assert.match(s.photo, /^https:\/\/inaturalist-open-data\.s3\.amazonaws\.com\/photos\/\d+\/small\.\w+$/); assert.match(s.observation, /observations\/\d+$/);
    assert.ok(DATA.licences.includes(s.licence), s.slug); assert.ok(s.tier >= 1 && s.tier <= 5); assert.ok(B.GROUP_LABEL[s.group], s.group); for (const h of s.habitats) assert.ok(B.HABITATS.includes(h), h); }
  assert.equal(by('acer-saccharum').common, 'Sugar Maple');
});
test('a rank is read by its rarer end, and only native plants are of concern', () => {
  assert.equal(B.rankNum('S1'), 1); assert.equal(B.rankNum('S2S3'), 2); assert.equal(B.rankNum('S4?'), 4); assert.equal(B.rankNum('SNA'), null); assert.equal(B.rankNum('SU'), null);
  assert.equal(B.concern({ srank: 'S1S2', origin: 'native' }), 1); assert.equal(B.concern({ srank: 'S4', origin: 'native' }), 0); assert.equal(B.concern({ srank: 'S2', origin: 'introduced' }), 0);
});
test('a place is the kinds of ground it is', () => {
  const bog = B.siteHabitats(site({ wet: 1, biome: 'bog', cls: 'bog' })), hw = B.siteHabitats(site({ forest: 1, conifer: 0.1 })), sw = B.siteHabitats(site({ forest: 0.9, conifer: 0.9 })), pond = B.siteHabitats(site({ depth: 0.4 })), road = B.siteHabitats(site({ road: 1 })), swamp = B.siteHabitats(site({ wet: 0.9, forest: 0.9 }));
  assert.equal(B.leadHabitat(bog), 'peatland'); assert.equal(B.leadHabitat(hw), 'hardwood-forest'); assert.equal(B.leadHabitat(sw), 'coniferous-forest'); assert.equal(B.leadHabitat(road), 'anthropogenic'); assert.equal(B.leadHabitat(swamp), 'swamp');
  assert.ok(pond.aquatic > 0.5 && pond['hardwood-forest'] === 0 && pond.anthropogenic === 0); assert.equal(B.siteHabitats(site({})) ['salt-marsh'], 0);
  assert.ok(B.siteHabitats(site({ shore: 2 })).shore > 0.7 && B.siteHabitats(site({ shore: 30 })).shore === 0);
  assert.equal(B.leadHabitat(B.siteHabitats(site({}))), 'open');
  for (const h of [bog, hw, sw, pond, road, swamp]) for (const k in h) assert.ok(h[k] >= 0 && h[k] <= 1, k);
});
test('plants suit the ground the flora gives them: no upland tree in a pond, no water-lily in the woods', () => {
  const wet = site({ wet: 1, biome: 'bog', cls: 'bog' }), woods = site({ forest: 1, conifer: 0.1 }), pond = site({ depth: 0.5 }), S = (sp, s) => B.suitability(sp, B.siteHabitats(s), s.wet);
  const maple = by('acer-saccharum'); assert.ok(S(maple, woods) > 0.5); assert.equal(S(maple, pond), 0); assert.ok(S(maple, wet) < 0.1);
  const lily = SP.find((s) => s.group === 'aquatic-plant' && s.habitats.includes('aquatic')); assert.ok(S(lily, pond) > 0.5); assert.equal(S(lily, woods), 0);
  const bogPlant = SP.find((s) => s.habitats.length === 1 && s.habitats[0] === 'peatland' && s.wetland === 'obl'); assert.ok(S(bogPlant, wet) > 0.8); assert.ok(S(bogPlant, woods) === 0);
});
const mixed = (x, z) => (x < -150 ? site({ depth: 0.5 }) : x < -100 ? site({ wet: 0.9, shore: Math.max(0, x + 150) / 4 }) : x < 0 ? site({ wet: 1, biome: 'bog', cls: 'bog' }) : x < 120 ? site({ forest: 1, conifer: z > 0 ? 0.9 : 0.1 }) : x < 150 ? site({ road: 1 }) : site({}));
test('placement is repeatable, keeps its spacing, stays in the square and puts plants on ground that suits them', () => {
  const o = { species: SP, width: 400, depth: 400, count: 150, seed: 7, siteAt: mixed }, a = B.place(o), b = B.place(o), c = B.place(Object.assign({}, o, { seed: 8 }));
  assert.equal(a.length, 150); assert.deepEqual(a.map((q) => [q.sp, q.x, q.z]), b.map((q) => [q.sp, q.x, q.z])); assert.notDeepEqual(a.map((q) => q.sp), c.map((q) => q.sp));
  for (let i = 0; i < a.length; i++) { assert.ok(Math.abs(a[i].x) <= 192 && Math.abs(a[i].z) <= 192); for (let j = 0; j < i; j++) assert.ok(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z) >= 7 - 1e-9); }
  for (const q of a) { const s = mixed(q.x, q.z), sp = SP[q.sp]; assert.ok(B.suitability(sp, B.siteHabitats(s), s.wet) > 0.12, sp.slug + ' at ' + q.habitat); if (q.x < -150) assert.ok(sp.wetland !== 'upl' && sp.wetland !== 'facu', sp.slug + ' in the pond'); }
  assert.ok(new Set(a.map((q) => q.sp)).size > 60, 'a varied list'); assert.ok(new Set(a.map((q) => q.habitat)).size >= 5);
  assert.ok(a.filter((q) => q.concern).length < a.length * 0.25, 'plants of concern are the exception');
  assert.equal(B.place(Object.assign({}, o, { siteAt: () => null })).length, 0);
  assert.equal(B.countFor(100, 100), 60); assert.equal(B.countFor(2000, 2000), 260); assert.equal(B.countFor(1000, 1000), 125);
});
test('points: rarer and of-concern plants are worth more, introduced half, repeats 5, firsts and streaks add', () => {
  const g = B.newGame('blitz'), common = SP.find((s) => s.tier === 5 && s.origin === 'native' && !B.concern(s)), rare = SP.find((s) => B.concern(s) === 1 && s.family !== common.family), intro = SP.find((s) => s.origin === 'introduced' && s.tier === 5 && s.family !== common.family && s.family !== rare.family);
  const a = B.collect(g, common, 'open', 0); assert.equal(a.points, 10 + 20 + 30); assert.equal(a.repeat, false);
  const r = B.collect(g, common, 'open', 100); assert.equal(r.points, 5); assert.equal(r.repeat, true);
  const b = B.collect(g, rare, 'open', 300); assert.equal(b.points, B.TIER_POINTS[rare.tier] + 200 + 20); assert.equal(b.multiplier, 1);
  const c = B.collect(g, intro, 'anthropogenic', 310); assert.equal(c.multiplier, 1.1); assert.equal(c.points, Math.round((5 + 20 + 30) * 1.1));
  assert.equal(g.score, a.points + r.points + b.points + c.points); assert.equal(g.species.size, 3); assert.equal(g.finds.length, 4); assert.equal(g.species.get(common.i).n, 2);
  let m = 1; for (let k = 0; k < 9; k++) m = B.collect(g, common, 'open', 320 + k).multiplier; assert.equal(m, 1.5);
});
test('the end card: what was found, of what was there, and a title by the share of the points on offer', () => {
  const obs = B.place({ species: SP, width: 400, depth: 400, count: 80, seed: 3, siteAt: mixed }), g = B.newGame('survey'); let t = 0; for (const o of obs) B.collect(g, SP[o.sp], o.habitat, (t += 1000));
  const s = B.summary(g, SP, obs); assert.equal(s.species, s.of); assert.equal(s.records, 80); assert.ok(Math.abs(s.share - 1) < 1e-9); assert.equal(s.title, 'Provincial botanist'); assert.equal(s.native + s.introduced <= s.species, true);
  assert.equal(B.summary(B.newGame('blitz'), SP, obs).title, 'Out for a walk');
});
test('the heat map counts different plants within reach, and cools as they are collected', () => {
  const obs = [{ id: 0, sp: 1, x: 0, z: 0 }, { id: 1, sp: 2, x: 5, z: 0 }, { id: 2, sp: 1, x: -5, z: 0 }, { id: 3, sp: 9, x: 150, z: 150 }], H = B.heat(obs, 400, 400, 40, 30);
  assert.equal(H.max, 2); assert.equal(H.values[20 * 40 + 20], 2); assert.equal(H.values[0], 0); assert.equal(H.values[35 * 40 + 35], 1);
  assert.equal(B.heat(obs, 400, 400, 40, 30, new Set([1])).max, 1); assert.equal(B.heat(obs, 400, 400, 40, 30, null, new Set([1, 2])).values[20 * 40 + 20], 0);
  assert.equal(B.reachFor('walk'), 4); assert.ok(B.reachFor('drive') > B.reachFor('walk'));
});
