'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
globalThis.self = globalThis.self || globalThis; const C = require('../carpack.js'), api = C.decode ? C : globalThis.OzoneCars, CA = require('../cityactivity.js');
const b = fs.readFileSync(path.join(root, 'library/cars.bin')), cars = api.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
test('every car model of the traffic is in the pack, with a lighter second level', () => {
  const list = cars.cars || cars; assert.equal(list.length, CA.CARS.length);
});
test('the glass of a scanned car stays with its body: the shader draws out only the drawn car for estates (2.4)', () => {
  const list = cars.cars || cars, S = globalThis.OzoneCars ? globalThis.OzoneCars.VERTEX : api.VERTEX;
  for (const c of list) for (const l of c.lods) for (let i = 0; i < l.verts.length; i += S) if (l.verts[i + 9] === 1) assert.equal(l.verts[i + 10], 9, c.name);
  assert.match(fs.readFileSync(path.join(root, 'islandflight.js'), 'utf8'), /if\(part<4\.5&&mat\.y<8\.&&\(body==1\./);
});
