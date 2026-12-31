/* node --test test/clock.test.js — the clock of Pigeon City (games/pigeoncity/elements.js, 4.7.1): the day goes by, can be stopped, and is turned to night or day. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), E = require('../games/pigeoncity/elements.js'), rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('an hour goes by in a minute, round midnight too; stopped, it stays', () => {
  const c = { h: 12, run: true, to: null }; E.advance(c, 60); assert.ok(Math.abs(c.h - 13) < 1e-9); c.h = 23.5; E.advance(c, 60); assert.ok(Math.abs(c.h - .5) < 1e-9);
  let day = { h: 0, run: true, to: null }; for (let i = 0; i < 24 * 60; i++) E.advance(day, 1); assert.ok(Math.abs(day.h) < 1e-6 || Math.abs(day.h - 24) < 1e-6, 'a day and a night in twenty-four minutes');
  const still = { h: 9, run: false, to: null }; E.advance(still, 500); assert.equal(still.h, 9);
});
test('turned to night or to day, the hours run forward to it in a few seconds, stopped or not, and then go on as they were', () => {
  for (const run of [true, false]) { const c = { h: 14, run, to: 22 }; let n = 0, last = c.h; while (E.advance(c, .1)) { assert.ok(c.h > last); last = c.h; n++; } assert.equal(c.h, 22); assert.equal(c.to, null); assert.ok(n > 20 && n < 60, String(n)); }
  const c = { h: 22, run: true, to: 10 }; let s = 0; while (E.advance(c, .1)) s++; assert.equal(c.h, 10); assert.ok(s > 30 && s < 70, 'through midnight: ' + s);
});
test('the face: the hour as it is read, what part of the day it is, and how far through', () => {
  assert.equal(E.face(14 + 5 / 60).text, '14:05'); assert.equal(E.face(0).text, '00:00'); assert.equal(E.face(23.999).text, '23:59'); assert.equal(E.face(24.5).text, '00:30');
  assert.deepEqual([3, 5.5, 12, 19, 22].map((h) => E.face(h).k), ['night', 'dawn', 'day', 'dusk', 'night']);
  for (let h = 0; h < 24; h += .25) { const f = E.face(h); assert.ok(f.part >= 0 && f.part <= 1, h + ' ' + f.part); } assert.ok(E.face(7).part < E.face(15).part && E.face(21).part < E.face(4).part);
});
test('it is on the screen and in the menu, kept in a saved game, and the picture and the sound go by it', () => {
  const S = rd('games/pigeoncity/elements.js'); for (const w of ["'pc-wx pc-clock'", "e.code === 'KeyU'", 'hour: E.clock.h == null', "' · auto'", 'skyAsk != null ? skyAsk : E.clock.h']) assert.ok(S.includes(w), w);
  for (const l of S.split('\n')) { const i = l.indexOf('// the plain sky'); assert.equal(i, -1, 'no note in the middle of a line'); }
  const P = rd('games/pigeoncity/pigeon.js'); assert.ok(P.includes("'the game decides'") && P.includes("'stands still' : 'passes'")); assert.ok(rd('games/pigeoncity/pigeon.css').includes('.pc-clock[data-k=night]'));
  const F = rd('islandflight.js'); assert.ok(F.includes('s.hour=s.sky&&Number.isFinite(s.sky.hour)?s.sky.hour:') && F.includes('hour:Number.isFinite(s.hour)?s.hour:sky?.hour'));
});
