// The grass brush's options reach the user in Studio and in the Scene Editor (source wiring).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Studio knows the grass brush as a tool, so its options open in the Tool pane', () => {
  const s = read('studio.js');
  assert.match(s, /grass: \['Grass brush'/);
  assert.match(s, /PAINT\.tool === 'grass'\) return 'grass'/);
  assert.match(s, /t === 'grass'/);
  assert.match(s, /bd\('bdGrass', 'Grass'/);
});

test('The Scene Editor has a Grass tool that lends the brush controls to its popover', () => {
  const s = read('sceneeditor.js');
  assert.match(s, /tb\('grass', 'grass', 'Grass'/);
  assert.match(s, /case 'grass': case 'sculpt'/);
  assert.match(s, /function lendBrush\(on\)/);
  assert.match(s, /SE\.tool === 'grass' && SE\.on && brushBox\(\)/);
  assert.match(s, /GrassPaint\.undo\(\)/);
  assert.ok(/grass:/.test(s.slice(s.indexOf('TOOL_HINT'), s.indexOf('TOOL_HINT') + 2000)));
});
