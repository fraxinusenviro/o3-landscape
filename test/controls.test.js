const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), C = require('../controls.js');
test('1 Walk · 2 Fly · 3 Orbit · 4 Drive, by key or by code, and only where the environment has that way of travelling', () => {
  assert.deepStrictEqual(['1', '2', '3', '4'].map((k) => C.modeForKey(k)), ['walk', 'fly', 'orbit', 'drive']); assert.equal(C.modeForKey('Digit2'), 'fly'); assert.equal(C.modeForKey('Numpad4'), 'drive');
  assert.equal(C.modeForKey('Digit3', ['walk', 'fly', 'drive']), null); assert.equal(C.modeForKey('5'), null); assert.equal(C.modeForKey('w'), null); assert.equal(C.keyOfMode('orbit'), '3');
});
test('one walker: the same eye, pace and run in every environment', () => { assert.equal(C.EYE, 1.7); assert.equal(C.WALK, 4); assert.equal(C.RUN, 10); assert.ok(C.SWIM < C.WALK); assert.deepStrictEqual(C.FLIGHT_SPEEDS, [12, 62, 130]); assert.equal(C.FLIGHT_BOOST, 260); });
test('the key tips of each environment name its own modes with their keys', () => {
  assert.deepStrictEqual(C.modesOf('studio'), ['walk', 'fly', 'orbit', 'drive']); assert.deepStrictEqual(C.modesOf('island'), ['walk', 'fly', 'drive']); assert.deepStrictEqual(C.modesOf('planet'), ['walk', 'fly', 'orbit', 'drive']);
  assert.match(C.tips('island', 'walk'), /Shift run.*1 Walk · 2 Fly · 4 Drive$/); assert.doesNotMatch(C.tips('island', 'fly'), /Orbit/); assert.match(C.tips('planet', 'orbit'), /1 Walk · 2 Fly · 3 Orbit · 4 Drive$/); assert.equal(C.tips('island', 'orbit'), '');
  for (const env of ['studio', 'island', 'planet']) { assert.match(C.tips(env, 'fly'), /E\/Q climb\/descend/); assert.match(C.tips(env, 'walk'), /WASD move · Shift run/); assert.match(C.tips(env, 'drive'), /B or Space brake · V camera · N vehicle/); }
});
test('the three renderers read the shared controls and keep no copy of their own', () => {
  const app = fs.readFileSync('app.js', 'utf8'), pv = fs.readFileSync('planetview.js', 'utf8'), fl = fs.readFileSync('islandflight.js', 'utf8'), tr = fs.readFileSync('islandtravel.js', 'utf8');
  assert.ok(app.includes("OzoneControls.tips('studio',S.mode)")); assert.ok(pv.includes("NAV.tips('planet',cam.mode)") && pv.includes('NAV.modeForKey(k)') && pv.includes('EYE = NAV.EYE')); assert.ok(fl.includes("NAV.tips('island',s.mode)") && fl.includes('NAV.modeForKey(e.code,play?.modes||ISLAND_MODES)'));
  assert.ok(!/setMode\('orbit'\); else if \(k === '2'\)/.test(pv), 'the planet no longer has number keys of its own'); assert.ok(!pv.includes('0.0042') && !/\[12,\s*62,\s*130\]/.test(pv) && !/\[12,\s*62,\s*130\]/.test(tr), 'no second copy of the look or flight speeds');
  assert.ok(!fl.includes("s.mode==='drive'&&fast"), 'Shift does not brake a vehicle on an island');
});
test('an island walker has the shared eye height, pace and run', () => {
  const I = require('../island.js'), T = require('../islandtravel.js'); assert.deepStrictEqual([...T.FLIGHT_SPEEDS], C.FLIGHT_SPEEDS);
  const tr = fs.readFileSync('islandtravel.js', 'utf8'); assert.ok(tr.includes('input.fast?NAV.RUN:NAV.WALK') && !tr.includes('1.74')); assert.ok(I);
});

test('gait preserves its lead foot through speed changes, stops and frame gaps', () => {
  function simulate(hz) {
    const g = {}, model = { spec: { pace: 1.46 } };
    for (const speed of [1.4, C.WALK, C.RUN, 0]) {
      for (let i = 0; i < hz; i++) {
        const old = g.phase || 0;
        const advance = C.advanceGait(g, speed / hz, 1 / hz, model);
        assert.ok(advance <= 2.11 / hz && advance >= 0);
        assert.ok(Math.abs(g.phase - (old + advance) % 1) < 1e-9);
      }
      if (speed === C.RUN) assert.ok(g.run > .99 && g.amp > .99);
    }
    assert.ok(g.amp < .001 && g.run < .001);
    const old = g.phase;
    C.advanceGait(g, 100, .016, model);
    C.advanceGait(g, 3, 2, model);
    assert.equal(g.phase, old);
    return g.phase;
  }
  assert.ok(Math.abs(simulate(30) - simulate(120)) < 1e-8);
  const g = {};
  C.advanceGait(g, .1, .1, { spec: { pace: 2 } });
  assert.equal(g.phase, .05);
});
