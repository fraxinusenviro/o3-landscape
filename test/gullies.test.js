/* node --test test/  — the slope-aligned gullies (gullies.js): that they run down the slope, show on gentle ground, are the
 * same on the globe and in a landed square, have no seam at the cube's edges, and leave alone what they should. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const G = require('../gullies.js'), PL = require('../planet.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const plane = (gx, gz, o) => { const P = { lam: 100, octaves: 4, depth: 0.1, seed: 5, res: 1, ...o }, out = [0, 0]; return (x, z) => { G.filter(x, 0, z, 0, 1, 0, gx, 0, gz, P, out); return out.slice(); }; };
/** How much a field varies along a direction and across it: mean square steps of `s` metres, [along (ax, az), across]. */
const vary = (f, ax, az, s, q) => { let a = 0, c = 0; for (let i = 0; i < 3000; i++) { const x = (i * 37.7) % 2000, z = (i * 91.3) % 2000, v = f(x, z)[q]; a += (f(x + ax * s, z + az * s)[q] - v) ** 2; c += (f(x - az * s, z + ax * s)[q] - v) ** 2; } return [a / 3000, c / 3000]; };

test('gullies run down the slope, whichever way it faces: the ground changes far more across it than along it', () => {
  for (const [ax, az] of [[1, 0], [0, 1], [0.6, 0.8], [-0.8, 0.6]]) for (const q of [0, 1]) { const [along, across] = vary(plane(ax * 0.5, az * 0.5, { octaves: 2 }), ax, az, 20, q); assert.ok(across > (q ? 1.6 : 2) * along, `slope toward ${ax},${az}, ${q ? 'ridge map' : 'height'}: across ${across}, along ${along}`); }
});

test('gentle slopes have gullies that can be seen, steeper ones deeper; level ground has none', () => {
  const rms = (s) => { const f = plane(s, 0); let a = 0, m = 0; for (let i = 0; i < 4000; i++) { const h = f(i * 13.7, i * 5.3)[0]; a += h * h; m += h; } return Math.sqrt(a / 4000 - (m / 4000) ** 2); };
  const flat = rms(0), g6 = rms(Math.tan(6 / 57.3)), g11 = rms(Math.tan(11 / 57.3)), g30 = rms(Math.tan(30 / 57.3));
  assert.equal(flat, 0); assert.ok(g6 > 0.3 && g11 > g6 && g30 > g11, `6°: ${g6}, 11°: ${g11}, 30°: ${g30}`);
});

test('the same place always gives the same answer; an octave too fine for the detail asked for is left out; the numbers stay in bounds', () => {
  assert.deepEqual(plane(0.4, 0.2)(123.4, 56.7), plane(0.4, 0.2)(123.4, 56.7)); assert.deepEqual(plane(0.4, 0.2, { res: 40 })(123.4, 56.7), [0, 0]);
  for (let i = 0; i < 5000; i++) { const [h, m] = plane(0.5, 0.1)(i * 7.1, i * 3.3); assert.ok(Math.abs(h) < 20 && Math.abs(m) <= 1, `${h} ${m}`); }
  // The levels of detail run into one another: the height changes little as the detail asked for does.
  for (let r = 0.5; r < 30; r *= 1.05) assert.ok(Math.abs(plane(0.4, 0.2, { res: r })(321, 77)[0] - plane(0.4, 0.2, { res: r * 1.05 })(321, 77)[0]) < 1.5, 'at ' + r);
});

test('shade: a ridge map for ground whose heights are left alone, down its slopes, and none where it is gentle', () => {
  const n = 301, mk = (s) => { const v = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = i * s; return v; }, v = mk(0.6), was = v.slice(), F = G.shade(v, n, n, 1, 1, { seed: 3 });
  assert.deepEqual(v, was, 'the heights are not touched'); assert.ok(F.m.some((x) => x < -0.2) && F.m.some((x) => x > 0.2));
  let along = 0, across = 0; for (let k = 0; k < 2000; k++) { const x = ((k * 7.7) % 260) - 130, z = ((k * 3.1) % 260) - 130, c = F.at(x, z); along += (F.at(x + 6, z) - c) ** 2; across += (F.at(x, z + 6) - c) ** 2; }
  assert.ok(across > 2 * along, `${across} ${along}`); assert.ok(G.shade(mk(0.1), n, n, 1, 1, {}).m.every((x) => x === 0), 'under 6 degrees: none');
});

const base = { seed: 42, radius: 5000, erosion: 60 }, mk = (o) => { const w = PL.make({ ...base, ...o }), r = PL.prepareWater(w); w.setWater(r.D); return { w, r }; }, off = mk({}), on = mk({ gully: 60 });
const dirs = (n, fn) => { for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, s = Math.sqrt(1 - y * y), a = i * 2.399963; fn(s * Math.cos(a), y, s * Math.sin(a)); } };

test('a planet\'s gullies: a setting of its own, none on an older planet, written into the id only when there are any', () => {
  assert.equal(PL.normalize({}).gully, 0); assert.equal(PL.normalize({ gully: 63 }).gully, 65); assert.ok(PL.GULLY_DEFAULT > 0);
  assert.equal(PL.sourceId(base, 1, 2), 'planet:42:5000:0:1:0:e60:1.00000:2.00000');
  const p = PL.normalize({ ...base, gully: 45 }), id = PL.sourceId(p, 1, 2); assert.equal(id, 'planet:42:5000:0:1:0:e60:u45:1.00000:2.00000'); assert.deepEqual(PL.parseSource(id), { p, lat: 1, lon: 2 });
  assert.deepEqual(PL.parseSource(PL.sourceId({ seed: 1, gully: 30 }, 0, 0)).p, PL.normalize({ seed: 1, gully: 30 }), 'and without erosion'); assert.equal(PL.paramKey(p), PL.paramKey(base), 'the planet\'s edits are kept');
});

test('the slopes are cut, the sea bed and the rivers\' courses are as they were', () => {
  let cut = 0, land = 0; dirs(4000, (x, y, z) => { const a = off.w.elev(x, y, z, 1), b = on.w.elev(x, y, z, 1); if (a <= 0) assert.equal(a, b, 'the sea bed'); else { land++; if (Math.abs(a - b) > 1) cut++; assert.ok(b > 0, 'no land is cut under the sea: ' + a + ' to ' + b); } });
  assert.ok(cut > land * 0.1, `${cut} of ${land} places`); assert.deepEqual(on.r.D.PCA, off.r.D.PCA, 'the rivers run where they did'); assert.deepEqual(on.r.D.levels, off.r.D.levels, 'the lakes stand where they did');
});

test('no water is lost or made: what is river, lake or sea is so with the gullies too', () => {
  let n = 0; const a = [], b = []; dirs(20000, (x, y, z) => { const ka = off.w.water(x, y, z, 1, a), kb = on.w.water(x, y, z, 1, b); if (ka) n++; assert.equal(ka, kb, `at ${x} ${y} ${z}: ${ka} ${kb}, ${a} ${b}`); }); assert.ok(n > 1000);
});

test('no seam where the cube\'s faces meet, and none between tiles', () => {
  // Across the edge between two faces the ground steps no more than it does as far inside one.
  let worst = 0, inner = 0; const d = [0, 0, 0], h = (f, u, v) => { PL.faceDir(f, u, v, d); return on.w.elev(d[0], d[1], d[2], 1) - off.w.elev(d[0], d[1], d[2], 1); }, e = 1e-5;
  for (let i = 0; i < 1500; i++) { const v = -0.99 + 1.98 * i / 1500; for (let f = 0; f < 6; f++) { worst = Math.max(worst, Math.abs(h(f, 1 - e, v) - h(f, 1 + e, v))); inner = Math.max(inner, Math.abs(h(f, 0.5 - e, v) - h(f, 0.5 + e, v))); } }
  assert.ok(worst < 0.1, `at an edge ${worst} m, inside ${inner} m`);
  const n = 16, g = n + 3, S = PL.VERT_BYTES / 4, A = PL.buildTile(on.w, 0, 6, 20, 30, n), B = PL.buildTile(on.w, 0, 6, 21, 30, n), FA = new Float32Array(A.data), FB = new Float32Array(B.data);
  for (let j = 1; j <= n + 1; j++) for (let c = 0; c < 3; c++) assert.ok(Math.abs(FA[(j * g + n + 1) * S + c] + A.center[c] - FB[(j * g + 1) * S + c] - B.center[c]) < 1e-2, 'neighbouring tiles share their edge');
});

test('the globe and a landed square have the same gullies: in the ground and in the ridge map', () => {
  let spot = null, best = 0; dirs(3000, (x, y, z) => { const e = on.w.elev(x, y, z, 60); if (e < 40) return; const m = Math.abs(on.w.gully(x, y, z, 1)); if (m > best) { best = m; spot = PL.latLon([x, y, z]); } });
  const P = PL.patch(on.w, spot[0], spot[1], 1000); let some = 0;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const x = i * 110, z = j * 110, d = P.dirAt(x, z).slice(), m = P.gully(x, z); assert.ok(Math.abs(m - on.w.gully(d[0], d[1], d[2], 1.5)) < 1e-9); if (Math.abs(m) > 0.1) some++; }
  assert.ok(some > 5, 'gullies in the square: ' + some);
  const x = 620, d = P.dirAt(x, 0).slice(); assert.equal(P.height(x, 0), on.w.elev(d[0], d[1], d[2], 0.5), 'past its margin the square is the globe\'s own ground, gullies and all');
});

test('ground shaped by hand is left as it was shaped', () => {
  let at = null; dirs(3000, (x, y, z) => { if (!at && off.w.elev(x, y, z, 60) > 60 && Math.abs(on.w.gully(x, y, z, 1)) > 0.5) at = [x, y, z]; });
  const w = PL.make({ ...base, gully: 60 }, [{ t: 's', m: 'flat', d: at, r: 80, a: 100 }]); assert.ok(w.edits.length === 1); assert.ok(Math.abs(w.elev(at[0], at[1], at[2], 1) - 100) < 1e-6, 'a pad is level: ' + w.elev(at[0], at[1], at[2], 1));
});

test('the licence stays with its file, and the page, the worker and the service worker carry it', () => {
  const src = read('gullies.js'); assert.match(src.slice(0, 400), /Mozilla Public License, v\. 2\.0/); assert.ok(src.includes('Rune Skovbo Johansen') && src.includes('bevy_erosion_filter'));
  const html = read('index.html'), at = (s) => html.indexOf(`src="${s}"`); assert.ok(at('gullies.js') > 0 && at('gullies.js') < at('planet.js') && at('gullies.js') < at('app.js'));
  assert.match(read('planetworker.js'), /importScripts\('gullies\.js', 'bogs\.js', 'planet\.js'/); assert.ok(read('sw.js').includes("'./gullies.js'")); assert.ok(read('credits.js').includes('MPL-2.0'));
});
