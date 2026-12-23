/* node --test test/*.test.js — the benchmark harness's statistics (bench.js), the shared quality governor (quality.js) and the
 * screen-space / predictive streaming helpers (stream.js): all pure. */
const test = require('node:test'), assert = require('node:assert');
const B = require('../bench.js'), Q = require('../quality.js'), S = require('../stream.js');

test('bench: percentiles, the summary of a run and its hitches', () => {
  const ms = new Float32Array(100); for (let i = 0; i < 100; i++) ms[i] = 100 - i; // 1..100, unsorted
  const s = B.summarize(ms);
  assert.equal(s.frames, 100); assert.equal(s.frameMs.min, 1); assert.equal(s.frameMs.max, 100); assert.equal(s.frameMs.median, 50); assert.equal(s.frameMs.p95, 95); assert.equal(s.frameMs.p99, 99);
  assert.equal(s.frameMs.avg, 50.5); assert.equal(s.fps.avg, 19.8); assert.equal(s.hitches.over50, 50); assert.equal(s.hitches.over100, 0); assert.equal(s.seconds, 5.05);
  assert.equal(ms[0], 100, 'the samples are not reordered');
  const part = B.summarize(Float32Array.of(16, 16, 16, 200, 999, 999), 4); assert.equal(part.frames, 4); assert.equal(part.frameMs.max, 200); assert.equal(part.hitches.over100, 1);
  const none = B.summarize(new Float32Array(8), 0); assert.equal(none.frames, 0); assert.equal(none.fps.avg, 0);
  assert.equal(B.percentile([1, 2, 3, 4], 4, 0.5), 2); assert.equal(B.percentile([7], 1, 0.99), 7); assert.equal(B.percentile([], 0, 0.5), 0);
});

test('bench: the recorder never grows, frames are recorded only during a run, and a report counts what was reported', async () => {
  const R = B.recorder(3); for (let i = 0; i < 5; i++) R.push(i); assert.equal(R.n, 3); assert.equal(R.dropped, 2); assert.equal(R.ms.length, 3); R.reset(); assert.equal(R.n, 0);
  const info = { tiles: 0, queued: 0, scale: 1.5, width: 800, height: 500 };
  B.frame('planet', 16, info); assert.equal(B.envs.planet.frames, 1); assert.equal(B.current, 'planet');
  const run = B.run({ seconds: 0.25, env: 'planet', warmup: 1, quiet: true });
  await assert.rejects(B.run({ seconds: 0.2, env: 'planet' }), /already/);
  B.frame('planet', 999, info); // warm-up: not counted
  for (let i = 0; i < 10; i++) { info.tiles = 40 + i; info.queued = i === 3 ? 7 : 0; B.frame('planet', i === 5 ? 60 : 20, info); }
  B.frame('studio', 500, null); B.frame('planet', 0, info); B.frame('planet', NaN, info); // another environment's frames, and intervals that are not, are left out
  const r = await run;
  assert.equal(r.env, 'planet'); assert.equal(r.frames, 10); assert.equal(r.frameMs.max, 60); assert.equal(r.hitches.over50, 1); assert.equal(r.frameMs.median, 20);
  assert.deepEqual(r.resolution, [800, 500]); assert.equal(r.scale, 1.5); assert.equal(r.counts.tiles.max, 49); assert.equal(r.counts.queued.max, 7); assert.ok(!('draws' in r.counts), 'nothing is invented for what was not reported');
  assert.equal(B.last, r); JSON.stringify(r);
  B.frame('planet', 20, info); assert.equal(B._rec.n, 10, 'after the run nothing more is recorded');
  const rows = B.table([r, { env: 'island', skipped: 'no island to resume' }]); assert.equal(rows[0].env, 'planet'); assert.equal(rows[0].resolution, '800×500'); assert.equal(rows[1].skipped, 'no island to resume');
  const text = B.tableText(rows); assert.match(text, /^env\s+fps/); assert.equal(text.split('\n').length, 3);
});

test('bench: draw calls and triangles are counted by wrapping a context, and the wrap comes off', () => {
  let calls = 0; const proto = { drawArrays() { calls++; }, drawElements() { calls++; }, drawArraysInstanced() { calls++; }, drawElementsInstanced() { calls++; } }, gl = Object.create(proto);
  const c = B.instrument(gl); assert.equal(B.instrument(gl), c);
  gl.drawArrays(4, 0, 30); gl.drawElements(4, 60, 5123, 0); gl.drawArraysInstanced(4, 0, 72, 100); gl.drawElementsInstanced(5, 4, 5123, 0, 10); gl.drawArrays(1, 0, 8);
  assert.equal(calls, 5); assert.equal(c.draws, 5); assert.equal(c.tris, 10 + 20 + 2400 + 20);
  B.restore(gl); assert.ok(!Object.prototype.hasOwnProperty.call(gl, 'drawArrays')); gl.drawArrays(4, 0, 3); assert.equal(c.draws, 5);
});

test('quality: the governor lowers the scale when frames are late, in steps, with a hold, and never under its floor', () => {
  const g = Q.governor({ target: 60, min: 0.5 }); let now = 0; const run = (ms, secs) => { const t1 = now + secs * 1000; while (now < t1) { now += ms; g.sample(ms, now); } };
  run(16.6, 5); assert.equal(g.scale, 1, 'on time: nothing changes');
  run(21, 1.6); assert.equal(g.scale, 0.93, 'a little late (under 90 % of the target): one small step');
  const before = g.changes; run(40, 1.4); assert.ok(g.changes - before <= 1, 'no more than one change in a hold');
  run(40, 30); assert.equal(g.scale, 0.5, 'very late: down to the floor and no further'); assert.equal(g.tier, 0, 'no tiers unless asked for');
  const s = g.state(); assert.equal(s.scale, 0.5); assert.equal(s.min, 0.5); assert.equal(s.target, 60);
});

test('quality: it raises again when the rate holds, undoes a raise that failed and keeps under that ceiling for a while', () => {
  const g = Q.governor({ target: 60, min: 0.5 }); let now = 0; const run = (f, secs) => { const t1 = now + secs * 1000; while (now < t1) { const ms = f(g.scale); now += ms; g.sample(ms, now); } };
  run(() => 40, 20); assert.equal(g.scale, 0.5);
  run(() => 16.6, 60); assert.equal(g.scale, 1, 'back to full when the frames are on time');
  // a scene that is on time at 0.8 and under, and late above it
  const g2 = Q.governor({ target: 60, min: 0.5 }); now = 0; let top = 0, changes = 0, last = 1;
  const run2 = (secs) => { const t1 = now + secs * 1000; while (now < t1) { const ms = g2.scale > 0.8 ? 24 : 16.6; now += ms; g2.sample(ms, now); if (now > 30000) { top = Math.max(top, g2.scale); if (g2.scale !== last) changes++; } last = g2.scale; } };
  run2(60); assert.ok(g2.scale <= 0.86 && g2.scale >= 0.7, 'settles near where it is on time: ' + g2.scale); assert.ok(top <= 0.86, 'a failed raise is undone: ' + top); assert.ok(changes <= 8, 'it does not pump: ' + changes + ' changes in 30 s');
});

test('quality: one long frame is not a reason, tiers come only at the floor, and force / reset', () => {
  const g = Q.governor({ target: 60 }); let now = 0; for (let i = 0; i < 600; i++) { const ms = i % 100 === 50 ? 400 : 16.6; now += ms; g.sample(ms, now); } assert.equal(g.scale, 1, 'a hitch every hundred frames does not lower the resolution');
  assert.equal(g.sample(0, now), 1); assert.equal(g.sample(NaN, now), 1); assert.equal(g.sample(60000, now), 1, 'the page was away');
  const t = Q.governor({ target: 60, tiers: 2 }); now = 0; let at = -1; for (let i = 0; i < 3000 && t.tier < 2; i++) { now += 50; t.sample(50, now); if (t.tier === 1 && at < 0) at = t.scale; }
  assert.equal(at, 0.5, 'the first tier is taken only with the scale on its floor'); assert.equal(t.tier, 2);
  for (let i = 0; i < 20000 && (t.tier > 0 || t.scale < 1); i++) { now += 16.6; t.sample(16.6, now); } assert.equal(t.scale, 1); assert.equal(t.tier, 0, 'and given back once the scale is at the top again');
  t.force(0.2); assert.equal(t.scale, 0.5); t.force(0.75); assert.equal(t.scale, 0.75); t.reset(); assert.equal(t.scale, 1);
});

test('quality: the low-power profile (touch, iPad Safari posing as a Mac) and scaleFor following the Performance panel', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  assert.deepEqual(Q.profile({ userAgent: mac, maxTouchPoints: 0 }, false), { ios: false, coarse: false, lowPower: false, target: 50, min: 0.5 });
  const ipad = Q.profile({ userAgent: mac, maxTouchPoints: 5 }, false); assert.ok(ipad.ios && ipad.lowPower); assert.equal(ipad.target, 30); assert.equal(ipad.min, 0.55);
  assert.ok(Q.profile({ userAgent: 'Android' }, true).lowPower);
  let now = 0; for (let i = 0; i < 400; i++) { now += 60; Q.scaleFor('island', 60, now); } assert.ok(Q.state('island').scale < 1, 'late frames lower an environment made on first use');
  assert.equal(Q.state('planet'), null); assert.equal(Q.scaleFor('planet', 16, 0), 1); assert.equal(Q.state('planet').scale, 1);
  globalThis.PERF = { cfg: { adaptive: false, target: 60, cap: 0 } };
  try { const Q2 = require('../quality.js'); assert.equal(Q2.scaleFor('island', 60, now + 60), 1, 'Adaptive off in the panel: the environment\'s own resolution');
    PERF.cfg.adaptive = true; PERF.cfg.cap = 30; Q2.scaleFor('island', 33, now + 120); assert.equal(Q2.governors.island.target, 30, 'the panel\'s target, under its frame cap'); } finally { delete globalThis.PERF; }
});

test('stream: screen-space error in pixels and the distance that goes with a threshold', () => {
  const fov = Math.PI / 2, h = 1000; // 90 degrees: 500 pixels a radian at the middle
  assert.equal(Math.round(S.pixelsPerRadian(fov, h)), 500); assert.ok(Math.abs(S.screenError(1, 100, fov, h) - 5) < 1e-9); assert.ok(Math.abs(S.errorDistance(1, 5, fov, h) - 100) < 1e-9);
  assert.ok(S.screenError(1, 100, fov, 2000) > S.screenError(1, 100, fov, 1000), 'a taller view shows the same error larger'); assert.ok(S.screenError(1, 100, fov / 2, h) > S.screenError(1, 100, fov, h), 'so does a longer lens');
  assert.ok(Math.abs(S.scaleDistance(300, fov, 1000, fov, 1000) - 300) < 1e-9); assert.ok(Math.abs(S.scaleDistance(300, fov, 500, fov, 1000) - 150) < 1e-9);
  assert.ok(Number.isFinite(S.screenError(1, 0, fov, h)));
});

test('stream: the tracker follows velocity and heading, and forgets them on a teleport or a long gap', () => {
  const T = S.tracker(1); T.update(0, 0, 0, 0.016); assert.equal(T.speed, 0);
  T.update(1, 0, 0, 0.1); assert.ok(Math.abs(T.vx - 10) < 1e-9); assert.equal(T.speed, 10); assert.equal(T.hx, 1);
  T.update(5000, 0, 0, 0.1, 1000); assert.equal(T.speed, 0, 'a jump is not a speed'); T.update(5001, 0, 0, 0.1, 1000); assert.equal(T.speed, 10);
  T.update(5002, 0, 0, 2); assert.equal(T.speed, 0, 'nor is a frame after a pause'); T.update(5002, 0, 0, 0.1); T.update(5002, 0, 0, 0.1); assert.equal(T.hx, 0);
  const smooth = S.tracker(); smooth.update(0, 0, 0, 0.1); smooth.update(1, 0, 0, 0.1); assert.ok(smooth.vx > 0 && smooth.vx < 10, 'smoothed by default');
});

test('stream: a queue is ordered by distance at rest, and toward where the camera is going when it moves', () => {
  const rest = { vx: 0, vy: 0, vz: 0, speed: 0, hx: 0, hy: 0, hz: 0 }, east = { vx: 20, vy: 0, vz: 0, speed: 20, hx: 1, hy: 0, hz: 0 };
  assert.equal(S.score(3, 0, 4, rest), 5); assert.equal(S.score(3, 0, 4, null), 5); assert.equal(S.score(3, 0, 4, { ...east, vx: 0.2, speed: 0.2 }), 5, 'under the least speed: as at rest');
  const items = [[-60, 0, 0], [80, 0, 0], [0, 0, 70], [0, 0, -50]], order = (T) => items.map((p, i) => [S.score(p[0], p[1], p[2], T), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  assert.deepEqual(order(rest), [3, 0, 2, 1], 'nearest first'); assert.equal(order(east)[0], 1, 'what lies ahead comes first, though it is furthest'); assert.equal(order(east)[3], 0, 'what lies behind comes last, though it is nearer');
  assert.ok(S.score(100, 0, 0, east, { maxAhead: 10 }) > S.score(100, 0, 0, east), 'the look-ahead can be capped');
  assert.equal(S.radius(100, 0), 100); assert.equal(S.radius(100, 20, 2), 140); assert.equal(S.radius(100, 500, 2), 200); assert.equal(S.radius(100, 500, 2, 30), 130);
  assert.deepEqual(S.ahead([0, 0, 0], 1, 2, 3, east, 2), [41, 2, 3]); assert.deepEqual(S.ahead([0, 0, 0], 1, 2, 3, rest, 2), [1, 2, 3]); assert.deepEqual(S.ahead([0, 0, 0], 0, 0, 0, east, 2, 10), [10, 0, 0]);
});

test('stream: the work a frame may do shrinks as frames run late, and never to nothing', () => {
  assert.equal(S.budget(16.7), 7); assert.equal(S.budget(NaN), 7); assert.equal(S.budget(0), 7); assert.equal(S.budget(18), 7);
  const mid = S.budget(26), late = S.budget(40), very = S.budget(400); assert.ok(mid < 7 && mid > late); assert.equal(late, 2.5); assert.equal(very, 2.5);
  assert.equal(S.budget(33.3, { target: 33.3, base: 10 }), 10, 'against the target the device is held to'); assert.equal(S.budget(100, { base: 2, min: 5 }), 2, 'the minimum is never above the base');
});

test('wiring: the three renderers report to the benchmark, share the governor and the streaming helpers, and the post kit is a factory', () => {
  const fs = require('node:fs'), path = require('node:path'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const perf = read('perf.js'), fl = read('islandflight.js'), tr = read('islandtravel.js'), pv = read('planetview.js'), post = read('post.js'), sur = read('surround.js');
  for (const [name, src, env] of [['perf.js', perf, 'studio'], ['islandflight.js', fl, 'island'], ['planetview.js', pv, 'planet']]) assert.ok(src.includes(`OzoneBench.frame('${env}'`), name + ' reports its frames');
  assert.ok(/OzoneQuality\.governor\(/.test(perf) && /window\.OzoneQuality \?/.test(perf), 'Studio: perf.js runs the shared governor, and its own without it');
  assert.ok(fl.includes("OzoneQuality.scaleFor('island'") && pv.includes("OzoneQuality.scaleFor('planet'"), 'Island Travel and Planet scale their resolution by it');
  assert.ok(/Math\.min\(devicePixelRatio\|\|1,PQ\?\.width\?2:full\?1\.4:1,[^;]*\)\*governed/.test(fl), 'under Travel\'s own ceiling'); assert.ok(/Math\.min\(window\.devicePixelRatio \|\| 1, 1\.75\) \* STRM\.scale/.test(pv), 'and the planet\'s');
  assert.ok(/OzoneStream\.score\(rel\[0\]/.test(pv) && /if \(STRM\.on\) w\[4\] =/.test(pv), 'the planet\'s tile queue looks ahead only while the camera moves'); assert.ok(/OzoneStream\.budget\(STRM\.ms/.test(pv), 'and builds within a budget');
  assert.ok(/function prefetch\(/.test(fl) && /track\.speed<2/.test(fl) && /ST\.budget\(/.test(fl), 'Island Travel makes tiles ahead while moving'); assert.ok(tr.includes('*(s.lod||1)'), 'and splits tiles by size in pixels');
  assert.ok(/window\.OzoneStream/.test(sur) && /AHEAD\.want/.test(sur), 'Studio\'s surround asks ahead in flight');
  assert.ok(/function ozonePostKit\(gl, canvas, O\)/.test(post) && /window\.OzonePost = \{ create: ozonePostKit \}/.test(post) && /const POST = ozonePostKit\(gl, canvas,/.test(post), 'post.js is a factory; the Studio\'s POST is one instance');
  assert.ok(/root\.OzonePost\.create\(gl,gl\.canvas/.test(fl) && /post\.end\(PROJ\)/.test(fl), 'Island Travel is another');
});
