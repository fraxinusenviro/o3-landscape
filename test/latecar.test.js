'use strict';
// A car model read while another vertex array is bound must not leave its index buffer in that array (the buildings of a large
// city were not drawn when the cars arrived before the first frame).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
test('an index buffer made on arrival is bound to no other vertex array', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'islandflight.js'), 'utf8'), a = s.indexOf('const kept=gl.getParameter(gl.VERTEX_ARRAY_BINDING)'); assert.ok(a > 0);
  const body = s.slice(a, s.indexOf('gl.bindVertexArray(kept)', a)), clear = body.indexOf('gl.bindVertexArray(null)'), index = body.indexOf('gl.ELEMENT_ARRAY_BUFFER');
  assert.ok(clear > 0 && index > clear);
});
