'use strict';
// planetview.js runs only in a page, so nothing else in the suite executes it. A name it reads from planet.js or
// planetenv.js that those modules do not export throws while the view is being set up, and the start screen never
// finishes loading (1.65.0 shipped exactly that: PL.GEO_KEYS). This reads the source for every such name.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
test('every planet.js and planetenv.js name planetview.js uses is exported', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'planetview.js'), 'utf8');
  const PL = require('../planet.js'), EV = require('../planetenv.js');
  const names = (re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))];
  const pl = names(/\bPL\.([A-Za-z_$][\w$]*)/g), ev = names(/\b(?:PENV|EVX)\.([A-Za-z_$][\w$]*)/g);
  assert.ok(pl.length > 10 && ev.length > 3, 'the scan found the view\'s uses');
  assert.deepEqual(pl.filter((k) => !(k in PL)), [], 'planet.js exports every name the view reads');
  assert.deepEqual(ev.filter((k) => !(k in EV)), [], 'planetenv.js exports every name the view reads');
});
