/* node --test test/*.test.js — the farmland and desert biomes, and the biome mix of islands and planets (1.88). */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const PW = require('../procworld.js'); global.OzoneIsland = require('../island.js'); const I = global.OzoneIsland;
const PL = require('../planet.js');
const NEW = ['hayfield', 'rowcrop', 'corn', 'grain', 'plowed', 'fallow', 'orchard', 'vineyard', 'erg', 'reg', 'desertscrub'];
const pct = (o) => { const t = Object.values(o).reduce((a, v) => a + v, 0); return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / t])); };

test('the farmland and desert biomes are paint.js\'s, in their own groups, and known to the island and the planet', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'paint.js'), 'utf8');
  for (const id of NEW) {
    const m = new RegExp(`^\\s{4}${id}: \\{ group: '([^']+)'`, 'm').exec(src); assert.ok(m, id + ' is a biome of paint.js');
    assert.ok(['Agriculture', 'Desert'].includes(m[1]), id + ' is in ' + m[1]);
    assert.ok(PW.BIOMES[id] && PW.LABELS[id], id + ' in procworld.js'); assert.ok(PL.BIOMES[id] && PL.LANDED[id], id + ' on the planet');
    assert.equal(PL.LANDED[id][0], id, id + ' lands as itself');
  }
  assert.ok(/orchard: \{[^\n]*rows: 6/.test(src), 'an orchard is set out on a grid');
  // The new biomes come after the old ones everywhere, so stored codes and indices keep their meaning.
  const pw = Object.keys(PW.BIOMES), pl = PL.BIOME_IDS; assert.deepEqual(pw.slice(-NEW.length), NEW); assert.deepEqual(pl.slice(-NEW.length - 1), [...NEW, 'peatland']); // 2.15: open peatland after them, on the planet alone (it lands as a bog)
});

test('an island\'s mix is kept in its settings and its source id; an island without one keeps the id it always had', () => {
  assert.equal(I.encode(I.settings({})), '12000:maritime:65:75:2:42:0:0:1');
  const s = I.settings({ mix: [['sprucefir', 40], ['rowcrop', 12.5], ['nosuch', 10], ['corn', 0], ['rowcrop', 5]] });
  assert.deepEqual(s.mix, [['sprucefir', 40], ['rowcrop', 12.5]], 'unknown, empty and repeated biomes are dropped');
  assert.deepEqual(I.decode(I.encode(s)).mix, s.mix);
  const p = PW.normalize({ seed: 77, size: 1000, island: s }), id = PW.sourceId(p); assert.ok(/msprucefir400-rowcrop125$/.test(id), id);
  assert.deepEqual(PW.parseSource(id, 1000).island.mix, s.mix);
  assert.equal(I.settings({ mix: [] }).mix, null);
});

test('an island made with a mix has the biomes of the mix in its shares, and a mix as generated changes almost nothing', () => {
  const base = { seed: 4211, relief: 1, forest: 'mixed' }, g0 = I.generate({ ...base, island: I.settings({ diameter: 5000 }) });
  const mix = [['sprucefir', 30], ['mixedwood', 20], ['rowcrop', 10], ['corn', 8], ['hayfield', 12], ['orchard', 5], ['erg', 5], ['bog', 5], ['sandbeach', 5]];
  const g1 = I.generate({ ...base, island: I.settings({ diameter: 5000, mix }) }), sh = pct(g1.share);
  assert.deepEqual(Object.keys(sh).sort(), mix.map((e) => e[0]).sort(), 'only the mix\'s biomes');
  for (const [b, v] of mix) assert.ok(Math.abs(sh[b] - v / 100) < 0.015, `${b}: ${(sh[b] * 100).toFixed(1)}% for ${v}%`);
  assert.deepEqual(pct(g1.natural), pct(g0.share), 'the shares as generated are kept beside them');
  // Farmland comes in fields: most of a farm biome's cells have the same biome beside them.
  const n = g1.n, c = I.names.indexOf('rowcrop'); let a = 0, same = 0; for (let k = n; k < g1.biome.length - n; k++) if (g1.biome[k] === c) { a++; if (g1.biome[k + 1] === c && g1.biome[k + n] === c) same++; }
  assert.ok(same / a > 0.35, `fields, not speckle (scattered cells would give about 0.01): ${(same / a).toFixed(2)}`);
  const nat = Object.entries(pct(g0.share)).map(([b, v]) => [b, v * 100]), g2 = I.generate({ ...base, island: I.settings({ diameter: 5000, mix: nat }) });
  let L = 0, kept = 0; for (let k = 0; k < g0.biome.length; k++) if (g0.biome[k]) { L++; if (g0.biome[k] === g2.biome[k]) kept++; }
  assert.ok(kept / L > 0.95, `as generated: ${(kept / L * 100).toFixed(1)}% of the land unchanged`);
});

test('a planet\'s mix: kept in its settings and source id (none where there is none), the sea left alone, shares as set', () => {
  assert.equal(PL.normalize({ seed: 5 }).mix, undefined, 'a planet without a mix is the object it always was');
  assert.equal(PL.sourceId({ seed: 123 }, 1, 2), 'planet:123:10000:0:1:0:1.00000:2.00000');
  assert.deepEqual(PL.normalize({ seed: 5, mix: [['ocean', 20], ['lake', 5], ['temperate', 30], ['corn', 10]] }).mix, [['temperate', 30], ['corn', 10]], 'the sea and fresh water are not the mix\'s');
  const mix = [['temperate', 25], ['grassland', 15], ['rowcrop', 10], ['corn', 10], ['vineyard', 5], ['erg', 10], ['taiga', 10], ['ice', 5], ['rock', 5], ['beach', 5]];
  const w = PL.make({ seed: 123, mix }), id = PL.sourceId(w.p, 10.5, -20.25), q = PL.parseSource(id);
  assert.deepEqual(q.p.mix, mix); assert.equal(q.lat, 10.5); assert.equal(q.lon, -20.25);
  const s0 = PL.parseSource(PL.sourceId({ seed: 9, open: 0.5, geo: 1 }, 3, 4)); assert.equal(s0.p.mix, undefined); assert.equal(s0.p.open, 0.5); assert.equal(s0.p.geo, 1);
  const sv = PL.survey(w, 6000), land = {}; for (const [b, v] of Object.entries(sv.share)) if (!PL.MIX_FIXED.has(b) && b !== 'mangrove') land[b] = v;
  const sh = pct(land); for (const [b, v] of mix) assert.ok(Math.abs((sh[b] || 0) - v / 100) < 0.035, `${b}: ${((sh[b] || 0) * 100).toFixed(1)}% for ${v}%`);
  for (const b of Object.keys(sh)) assert.ok(mix.some((e) => e[0] === b), b + ' is in the mix');
  assert.ok(sv.share.ocean > 0.2, 'the sea is still the sea');
});

test('on a planet with a mix, a painted biome still wins where it is painted, and a mix as generated changes little', () => {
  const p = { seed: 7 }, w0 = PL.make(p); let pt = null;
  for (let i = 0; i < 4000 && !pt; i++) { const y = 1 - 2 * (i + 0.5) / 4000, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)], e = w0.elev(d[0], d[1], d[2], 20); if (e > 20) pt = { d, e }; }
  const w = PL.make({ ...p, mix: [['corn', 60], ['erg', 40]] }, [{ t: 'paint', d: pt.d, r: 400, b: 'jungle' }]);
  assert.equal(w.biome(pt.d[0], pt.d[1], pt.d[2], pt.e, 2), 'jungle');
  const sv0 = PL.survey(w0, 3000), nat = Object.entries(sv0.share).filter(([b]) => !PL.MIX_FIXED.has(b) && b !== 'mangrove').map(([b, v]) => [b, v * 100]), w2 = PL.make({ ...p, mix: nat });
  let L = 0, kept = 0; for (let i = 0; i < 3000; i++) { const y = 1 - 2 * (i + 0.5) / 3000, r = Math.sqrt(1 - y * y), a = i * 2.399963, x = r * Math.cos(a), z = r * Math.sin(a), e = w0.elev(x, y, z, 30); if (e <= 0) continue; L++; if (w0.biome(x, y, z, e, 5) === w2.biome(x, y, z, e, 5)) kept++; }
  assert.ok(kept / L > 0.85, `as generated: ${(kept / L * 100).toFixed(1)}% unchanged`);
});
