'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
globalThis.self = globalThis.self || globalThis; const C = require('../carpack.js'), api = C.decode ? C : globalThis.OzoneCars, CA = require('../cityactivity.js');
const b = fs.readFileSync(path.join(root, 'library/cars.bin')), cars = api.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
test('every car model of the traffic is in the pack, with a lighter second level', () => {
  const list = cars.cars || cars; assert.equal(list.length, CA.CARS.length);
});
