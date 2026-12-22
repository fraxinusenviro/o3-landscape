'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), P = require('../citypeople.js'), City = require('../city.js');
const place = { town: 'Port Test', street: 'Water Street', hour: 15, heading: 0, sights: [{ name: 'power plant', dx: 300, dz: 0 }, { name: 'Market Square', dx: 0, dz: 80 }], tags: ['plant', 'maritime'], colour: 'red' };
test('the tones are the city setting’s, named in the creator', () => { assert.deepEqual(P.MANNERS, City.MANNERS); for (const m of P.MANNERS) assert.ok(City.MANNER_LABEL[m]); assert.equal(City.normalize2({ preset: 'village' }).manner, 'unhinged', 'a new city is a little unhinged (2.5)'); });
test('most people have the tone chosen, and every city has all of them', () => {
  for (const manner of P.TONES) { const n = {}; for (let i = 0; i < 3000; i++) { const t = P.meet({ settings: { arch: 5, pop: 900, manner } }, i / 3000).tone; n[t] = (n[t] || 0) + 1; }
    assert.ok(n[manner] > 1500 && n[manner] < 1860, manner + ' ' + n[manner]); for (const t of P.TONES) assert.ok(n[t] > 90, t + ' among ' + manner); }
});
test('left to chance, a city keeps one majority of its own, and cities differ', () => {
  const of = (arch) => P.majority({ settings: { arch, pop: 5000, manner: 'random' } }); assert.equal(of(7), of(7)); const seen = new Set(); for (let a = 1; a < 80; a++) seen.add(of(a)); assert.deepEqual([...seen].sort(), [...P.TONES].sort());
});
test('a person met again is the same person', () => { const c = { settings: { arch: 9 } }; assert.deepEqual(P.meet(c, .42), P.meet(c, .42)); assert.notEqual(P.meet(c, .42).seed, P.meet(c, .43).seed); });
test('every line of every tone can be reached, with nothing left to fill in, and every talk can be ended', () => {
  for (const tone of P.TONES) for (let k = 0; k < 30; k++) {
    const who = P.meet({ settings: { arch: 3, manner: tone } }, k / 30); who.tone = tone; const T = P.talk(who, place); let n = 0;
    while (!T.over && n++ < 60) { assert.ok(T.line && !/[{}]|undefined|NaN/.test(T.line), T.line); assert.ok(T.choices.length); for (const c of T.choices) assert.ok(c.label); T.choose((n * 7 + k) % T.choices.length); }
    if (!T.over) { while (!T.choices.some((c) => c.id === 'bye')) T.choose(T.choices.length - 1); T.choose(T.choices.findIndex((c) => c.id === 'bye')); } assert.ok(T.over && T.line);
  }
});
test('patience runs out, sooner for some, and kindness mends it', () => {
  const rude = (tone, kind) => { const who = P.meet({ settings: {} }, .3); who.tone = tone; who.patience = { polite: 4, chatty: 5, gruff: 2, eccentric: 4, unhinged: 3 }[tone]; const T = P.talk(who, place), say = (id) => T.choose(T.choices.findIndex((c) => c.id === id)); let n = 0; while (!T.over && n < 20) { say('rude'); n++; if (kind && !T.over) say('kind'); } return n; };
  assert.equal(rude('gruff'), 2); assert.equal(rude('polite'), 4); assert.equal(rude('polite', true), 20);
});
test('directions are told from where the visitor looks', () => {
  assert.match(P.route({ name: 'power plant', dx: 300, dz: 0 }, 0), /300 metres, off to your right, to the east/); assert.match(P.route({ name: 'x', dx: 300, dz: 0 }, Math.PI / 2), /straight ahead/);
  assert.match(P.route({ name: 'x', dx: 0, dz: 1500 }, 0), /1\.5 kilometres.*back behind you, to the south/);
});
