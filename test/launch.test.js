const test = require('node:test'), assert = require('node:assert'), L = require('../launch.js');
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
test('a random point is inside one of the land outlines, every time', () => { const r = rng(7); for (let k = 0; k < 2000; k++) { const p = L.randomPoint(r), P = L.NS_LAND.find((q) => q.name === p.region); assert.ok(P && L.inside(P.ring, p.lon, p.lat), JSON.stringify(p)); assert.ok(p.lat > 43.4 && p.lat < 47.1 && p.lon > -66.4 && p.lon < -59.7); } });
test('every region is drawn, larger ones more often', () => { const r = rng(3), n = {}; for (let k = 0; k < 4000; k++) { const p = L.randomPoint(r); n[p.region] = (n[p.region] || 0) + 1; } for (const P of L.NS_LAND) assert.ok(n[P.name] > 20, P.name); assert.ok(n['South-west'] > n['Cape Breton Highlands']); });
test('a square is refused when it is mostly sea, off coverage or dead flat', () => { assert.ok(L.worth(0.97, 30)); assert.ok(!L.worth(0.5, 30)); assert.ok(!L.worth(1, 1)); });
test('each game names a square size', () => { for (const g of L.GAMES) assert.ok(g.id && g.name && g.size >= 500); });
