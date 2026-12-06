/* node --test test/  — the atmosphere model: the sun's arc, the moon's phase, each sky's light, and the cross-fade. */
const test = require('node:test'), assert = require('node:assert');
const A = require('../atmosphere.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);

test('the sun keeps app.js’s day arc and continues below the horizon at night', () => {
  // by day the direction is app.js getSunDir() normalised: 06:00 and 20:00 on the horizon, highest at 13:00
  near(A.elevation(A.sunDir(6)), 0, 1e-6, '06:00'); near(A.elevation(A.sunDir(20)), 0, 1e-6, '20:00');
  const a = (13 - 6) / 14 * Math.PI, v = [Math.cos(a) * 0.6, Math.sin(a), 0.47], n = Math.hypot(...v), d = A.sunDir(13);
  for (let i = 0; i < 3; i++) near(d[i], v[i] / n, 1e-9, 'noon component ' + i);
  // twilight lasts: 20:30 a few degrees down, then steadily deeper toward midnight, and the morning mirrors the evening
  const e = (h) => A.elevation(A.sunDir(h));
  assert.ok(e(20.5) < -2 && e(20.5) > -6, '20:30 ' + e(20.5)); assert.ok(e(21) < e(20.5) && e(22) < e(21) && e(1) < e(22));
  near(e(5.5), e(20.5), 1e-9, 'dawn mirrors dusk'); near(e(4), e(22), 1e-9);
  // continuous through the night and across midnight
  for (let h = 19.9; h < 30.2; h += 0.05) near(A.elevation(A.sunDir(h + 0.05)), A.elevation(A.sunDir(h)), 1.6, 'jump at ' + h.toFixed(2));
});

test('moon phase: known new and full moons, illumination, and its place opposite the sun when full', () => {
  near(A.moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14))), 0, 1e-9, 'reference new moon');
  const p1 = A.moonPhase(new Date(Date.UTC(2024, 3, 8, 18, 21))); assert.ok(p1 < 0.02 || p1 > 0.98, 'the 8 April 2024 eclipse was a new moon: ' + p1);
  near(A.moonPhase(new Date(Date.UTC(2024, 8, 18, 2, 34))), 0.5, 0.02, 'full moon 18 Sep 2024');
  near(A.moonIllumination(0), 0, 1e-12); near(A.moonIllumination(0.5), 1, 1e-12); near(A.moonIllumination(0.25), 0.5, 1e-12);
  // a full moon at midnight stands where the sun stands at noon; a new moon goes with the sun
  const m = A.moonDir(0, 0.5), s = A.sunDir(12); for (let i = 0; i < 3; i++) near(m[i], s[i], 1e-9);
  const m0 = A.moonDir(15, 0), s0 = A.sunDir(15); for (let i = 0; i < 3; i++) near(m0[i], s0[i], 1e-9);
  assert.match(A.phaseName(0.5), /^full/); assert.match(A.phaseName(0.25), /^first quarter/);
});

test('every studio sky computes a whole, finite atmosphere at every hour', () => {
  const studio = A.SKIES.filter((s) => !s.engine);
  assert.ok(studio.length >= 12, 'at least twelve studio skies');
  for (const s of studio) for (let h = 0; h < 24; h += 1.5) {
    const o = A.compute(s.id, {}, h);
    for (const k of ['keyDir', 'sunTint', 'amb', 'fog', 'fogSun', 'zen', 'hor', 'glow', 'cloudLit', 'cloudShade']) for (const v of o[k]) assert.ok(Number.isFinite(v), `${s.id} ${h} ${k}`);
    for (const k of ['power', 'fogScale', 'exposure', 'stars', 'cover']) assert.ok(Number.isFinite(o[k]) && o[k] >= 0, `${s.id} ${h} ${k}=${o[k]}`);
    assert.ok(o.keyDir[1] >= 0.05, 'the key light is never below the ground (shadows)');
    for (const v of o.fog) assert.ok(v >= 0 && v <= 1, `${s.id} fog in range`);
  }
  assert.equal(A.byId('classic'), undefined); assert.equal(A.byId('simulated'), undefined);
  assert.equal(A.SKIES.filter((s) => s.engine).length, 0, 'only studio skies'); assert.ok(A.byId('cumulus'), 'the default sky');
});

test('the skies light the ground as they look', () => {
  const at = (id, p) => A.compute(id, p || {}, A.byId(id).hour);
  const clear = at('clear'), overcast = at('overcast'), fog = at('fog'), night = at('night'), golden = at('golden'), smoke = at('smoke'), aurora = at('aurora'), storm = at('storm');
  // clear noon is the classic daylight: full sun, white-ish sky light, the classic view distance or more
  near(clear.power, 1, 0.06); for (const v of clear.amb) near(v, 1, 0.06); assert.ok(clear.fogScale >= 1);
  // a fog bank closes the view far more than a clear day, and overcast hides the sun behind a full deck
  assert.ok(fog.fogScale < clear.fogScale * 0.25); assert.ok(overcast.cover > 0.97 && overcast.cloudOpacity > 0.8);
  // night: the moon is the key light, much weaker than the sun and blue; the sky light is dark and blue
  assert.ok(night.power < 0.5 && night.power > 0.05, 'moonlight ' + night.power); assert.ok(night.sunTint[2] > night.sunTint[0]); assert.ok(night.amb[2] > night.amb[0] && A.lum(night.amb) < 0.3);
  // a new moon gives (almost) no key light at all
  assert.ok(A.compute('night', { moon: 0 }, 23).power < 0.02);
  // golden hour: the sun is warm (red over blue) and the shade is cooler than the light
  assert.ok(golden.sunTint[0] > golden.sunTint[2] * 1.3); assert.ok(golden.amb[2] / golden.amb[0] > golden.sunTint[2] / golden.sunTint[0]);
  // smoke: a red sun and an orange haze
  assert.ok(smoke.sunTint[0] > smoke.sunTint[2] * 1.6 && smoke.fog[0] > smoke.fog[2] * 1.5);
  // aurora tints the ground's sky light toward its own colour
  const noAur = A.compute('aurora', { aurora: 0 }, 23.5); assert.ok(aurora.amb[1] > noAur.amb[1]);
  // a storm is darker in the shade than a fair day
  assert.ok(A.lum(storm.amb) < A.lum(clear.amb));
  // exposure scales the light and the haze together
  const bright = at('clear', { exposure: 2 }); near(bright.power, clear.power * 2, 1e-9); near(bright.amb[1], clear.amb[1] * 2, 1e-9);
});

test('the shader offsets reproduce the light compute() asks for', () => {
  const o = A.compute('golden', {}, 19.5), sl = A.shaderLight(o), kAmb = 0.3 + 0.7 * o.power, w = [1.06, 1, 1 - Math.min(1, Math.max(0, (19.5 - 6) / 6)) * 0.3];
  for (let i = 0; i < 3; i++) { near((1 + sl.ambTint[i]) * kAmb, o.amb[i], 1e-9, 'ambient ' + i); near((1 + sl.sunTint[i]) * w[i], o.sunTint[i], 1e-9, 'sun ' + i); }
});

test('parameters: overrides are kept within range, colours checked, unknown skies empty', () => {
  const p = A.paramsFor('storm', { cover: 3, haze: -1, lightning: 0.5, auroraA: 'green', hazeTint: '#ff8800', exposure: 'x' });
  assert.equal(p.cover, 1); assert.equal(p.haze, 0); assert.equal(p.lightning, 0.5); assert.equal(p.auroraA, A.BASE_PARAMS.auroraA); assert.equal(p.hazeTint, '#ff8800'); assert.equal(p.exposure, 1);
  assert.equal(A.paramsFor('storm').cover, A.byId('storm').params.cover);
  assert.ok(A.controlsOf('aurora').includes('aurora') && A.controlsOf('aurora').includes('cover'));
  near(A.fogScale(0.3), 1, 1e-12, 'haze 0.3 is the classic view distance'); assert.ok(A.fogScale(1) < 0.15 && A.fogScale(0) > 2);
});

test('blend: a cross-fade mixes numbers and colours, switches what cannot be mixed half way, renormalises directions', () => {
  const a = A.compute('clear', {}, 13), b = A.compute('night', {}, 23);
  assert.strictEqual(A.blend(a, b, 0), a); assert.strictEqual(A.blend(a, b, 1), b);
  const m = A.blend(a, b, 0.25);
  near(m.power, a.power * 0.75 + b.power * 0.25, 1e-12); for (let i = 0; i < 3; i++) near(m.fog[i], a.fog[i] * 0.75 + b.fog[i] * 0.25, 1e-12);
  assert.equal(m.id, 'clear'); assert.equal(A.blend(a, b, 0.75).id, 'night');
  near(Math.hypot(...m.keyDir), 1, 1e-9, 'key direction stays a unit vector');
  const e = A.compute('eclipse', {}, 13); assert.equal(A.blend(a, e, 0.4).mode, 0); assert.equal(A.blend(a, e, 0.6).mode, 1);
  assert.strictEqual(A.blend(null, b, 0.3), b); assert.strictEqual(A.blend(a, null, 0.3), a);
  // the hour moves the short way round the clock
  near(A.hourToward(23, 1, 0.5), 0, 1e-9); near(A.hourToward(1, 23, 0.5), 0, 1e-9); near(A.hourToward(10, 14, 0.25), 11, 1e-9);
});
