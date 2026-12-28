// Two quick taps are two taps and do not zoom the page (games/touch.js).
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), T = require('../games/touch.js'), read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('the second of two quick taps by the same place is known; a slow one, a far one, a drag or a long press is not', () => {
  const tap = (q, x, y, t, o = {}) => { q.down(o.id || 1, x, y, t); return q.up(o.id || 1, x + (o.dx || 0), y, t + (o.held || 60)); };
  let q = T.taps(); assert.equal(tap(q, 9, 9, 0).again, false); assert.equal(tap(q, 20, 9, 250).again, true); assert.equal(tap(q, 20, 9, 500).again, true, 'and the third'); assert.equal(tap(q, 20, 9, 2000).again, false);
  assert.equal(tap(q, 400, 9, 2200).again, false, 'elsewhere'); assert.deepEqual(tap(q, 400, 9, 2400, { dx: 60 }), { tap: false, again: false }); assert.equal(tap(q, 400, 9, 2500, { held: 900 }).tap, false);
  q = T.taps(); q.down(1, 50, 50, 0); assert.equal(tap(q, 300, 300, 100, { id: 2 }).again, false); assert.equal(tap(q, 300, 300, 300, { id: 2 }).again, true, 'with a thumb on the stick'); assert.equal(q.up(1, 50, 50, 900).tap, false);
});
test('the hand-written games and the list have it, and the worker', () => { for (const f of ['games/pigeoncity/index.html', 'games/deadfall/index.html', 'games/index.html']) assert.match(read(f), /src="(games\/)?touch\.js"/, f); assert.ok(read('sw.js').includes("'./games/touch.js'")); });
