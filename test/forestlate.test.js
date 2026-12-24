'use strict';
// A terrain can be opened before the plant library's files have arrived: planting a kind that has no model yet must be skipped,
// not throw half-way through the new terrain (which left the last terrain's trees standing in the sky).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function putter() {
  const a = app.indexOf('const put=('), b = app.indexOf('lists[gs[gi>=0?gi:Math.floor(rand()*gs.length)]].push', a), e = app.indexOf('\n', b); assert.ok(a > 0 && b > a);
  return new Function('G', 'lists', 'SPECIES', 'LIBFOR', 'VEG_FOREST', 'rand', 'rockKey', 'hash', 'lerp', 'TAU', 'const inPeatPool = () => false;' + app.slice(a, e) + '\nreturn put;');
}
test('a plant whose model has not arrived is left out', () => {
  const lists = [[]], put = putter()({ spruce: [0], late: [] }, lists, { spruce: {} }, {}, {}, () => 0.5, () => 'rock', () => 0.5, (p, q, t) => p + (q - p) * t, Math.PI * 2);
  assert.doesNotThrow(() => { put('sedge', 1, 2, 3, 0.5); put('late', 1, 2, 3, 0.5); });
  assert.equal(lists[0].length, 0);
  put('spruce', 1, 2, 3, 10); assert.deepEqual(lists[0].slice(0, 4), [1, 2, 3, 10]); assert.equal(lists[0].length, 8);
});
