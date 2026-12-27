/* What driving and the roads come to, in numbers, the same on every run: how a car stops and turns at 15 to 120 frames a second,
 * the ways the maps lead one along, and what each world's streets, street furniture and decks are (as hashes).
 *   node tools/measure-roads.js                 the driving table and the small routes
 *   node tools/measure-roads.js --worlds        the story's city and one random city too (about half a minute)
 *   node tools/measure-roads.js --json FILE     write it all to a file (test/fixtures/roads-baseline.json is that of 2.20.0)
 * To measure another version: git worktree add ../old <sha>, copy this file and test/fixtures/drive.js there, and run it there. */
'use strict';
const path = require('path'), fs = require('fs'), crypto = require('crypto'), root = path.join(__dirname, '..');
const F = require('../test/fixtures/drive.js'), I = require('../island.js'), C = require('../city.js'), WK = global.OzoneCityWorks = require('../cityworks.js'), T = require('../islandtravel.js');
const G = '../games/pigeoncity/', W = require(G + 'world.js'), Play = require(G + 'play.js'), City = require(G + 'pigeon.js');
const opt = process.argv.slice(2), out = { version: /OZONE_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(root, 'version.js'), 'utf8'))[1] };
const hash = (v) => crypto.createHash('sha1').update(typeof v === 'string' ? v : JSON.stringify(v, (k, x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x))).digest('hex').slice(0, 16);
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100), seeded = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const ms = (f) => { const t = process.hrtime.bigint(), v = f(); return [v, Number(process.hrtime.bigint() - t) / 1e6]; };

out.driving = {}; for (const [k, q] of Object.entries(F.table())) { out.driving[k] = { at: {}, spread: {} }; for (const hz of F.RATES) { const a = q.at[hz]; out.driving[k].at[hz] = { x: r2(a.x), z: r2(a.z), way: r2(a.way), stop: r2(a.stopped), speed: r2(a.speed), yaw: r2(a.yaw * 180 / Math.PI), events: a.events.length }; } for (const s in q.spread) out.driving[k].spread[s] = r2(q.spread[s]); }
const U = W.ways(F.U).from(0, 0, 40, 0), S = T.roadRoute([{ city: true, line: [[0, 0], [100, 0]] }], 20, 0, { x: 99.99, z: 0 });
out.routes = { U: r2(U && F.length([[0, 0], ...U])), straight: S && r2(S.length) };

/** A world as a game lays it out, its hashes, and what making it and asking the way in it takes. */
function world(kind, seed) {
  const story = kind === 'story', p = story ? W.params(I, C) : City.dream(I, C, seeded(seed)), [g, make] = ms(() => I.generate(p)), native = hash(g.roads.map((r) => [r.name, r.half, r.line])), [place, lay] = ms(() => Play.ready({ g, mode: story ? 'story' : 'random', seed: story ? 1 : p.seed, I })), [surface] = ms(() => T.surface(g, p, { boulders: 0 }));
  const decks = g.roads.filter((r) => r.bridge).map((r) => { const n = 8; return Array.from({ length: n + 1 }, (_, i) => { const [a, b] = [r.line[0], r.line[r.line.length - 1]]; return surface.sample(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n).y; }); });
  const ways = W.ways(g), L = place.L.sites, trips = []; for (let i = 0; i < 24; i++) { const a = L[i * 7 % L.length], b = L[(i * 13 + 5) % L.length]; if (a === b) continue; const [w, t] = ms(() => ways.from(a.x, a.z, b.x, b.z)); trips.push({ m: w && r2(F.length([[a.x, a.z], ...w])), ms: t }); }
  const V = place.V; for (let i = 0; i < 40; i++) { const q = V.pieces[i * 17 % V.pieces.length], m = q.pts[q.pts.length >> 1], n = q.pts[(q.pts.length >> 1) - 1] || m; V.visit((m[0] + n[0]) / 2, (m[1] + n[1]) / 2); }
  const works = g.city.works, times = trips.map((t) => t.ms).sort((a, b) => a - b);
  return { seed: p.seed, params: hash(p), roads: g.roads.length, metres: Math.round(g.roads.reduce((a, r) => a + F.length(r.line), 0)), buildings: g.buildings.length, props: works && works.props ? works.props.length : null, pieces: V.pieces.length, visited: r2(V.share() * 100), save: { seen: V.pack(), at: { x: r2(L[3].x), z: r2(L[3].z), yaw: 1, mode: 'drive' }, ride: 'raptor', quest: { active: { [place.missions[0].id]: { i: 0 } }, track: place.missions[0].id }, race: { found: 1, laps: [1], beat: 1 } },
    hash: { topology: native, roads: hash(g.roads.map((r) => [r.name, r.half, r.paved, !!r.bridge, !!r.track, r.line])), props: hash(works && works.props || []), decks: hash(decks), pieces: hash(V.pieces.map((q) => [q.name, q.len, q.pts])), trips: hash(trips.map((t) => t.m)) },
    cpu: { generate: Math.round(make), ready: Math.round(lay), route: { median: r2(times[times.length >> 1]), worst: r2(times[times.length - 1]) }, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) } };
}
if (opt.includes('--worlds')) { const only = opt[opt.indexOf('--worlds') + 1]; out.worlds = {}; if (only !== 'random') out.worlds.story = world('story'); if (only !== 'story') out.worlds.random = world('random', 6); }
const f = opt.indexOf('--json'); if (f >= 0) fs.writeFileSync(opt[f + 1], JSON.stringify(out, null, 1) + '\n');
else {
  console.log('OZONE ' + out.version + ', two seconds on flat pavement\n' + 'what'.padEnd(18) + F.RATES.map((h) => (h + ' Hz').padStart(24)).join('') + '   spread: stop m / end m / heading deg');
  for (const [k, q] of Object.entries(out.driving)) console.log(k.padEnd(18) + F.RATES.map((h) => { const a = q.at[h]; return ((a.stop == null ? a.way + ' m, ' + a.speed + ' m/s, ' + a.yaw + '°' : 'stops in ' + a.stop + ' m')).padStart(24); }).join('') + '   ' + q.spread.stop + ' / ' + q.spread.end + ' / ' + q.spread.yaw);
  console.log('\nway round the U (240 m of street): ' + out.routes.U + ' m\nfrom 20 m to 99.99 m along a street: ' + (out.routes.straight ?? 'none')); if (out.worlds) console.log(JSON.stringify(out.worlds, null, 1));
}
