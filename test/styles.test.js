// The games' stylesheets are loaded by the explorer page too: a bare rule for a class the explorer also uses restyles the
// explorer. The biome brush's containers (.bb-bar, display: contents in styles.css) were laid out as one squeezed row by Botany
// Blast's HUD bar rule until it was scoped to the HUD.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
test('the games\' stylesheets do not restyle the explorer\'s brush panel', () => {
  const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sheets = [...page.matchAll(/<link rel="stylesheet" href="(games\/[^"]+\.css)"/g)].map((m) => m[1]);
  assert.ok(sheets.length, 'the page loads game stylesheets');
  const brush = ['bb-bar', 'bb-f', 'bb-pick', 'bb-biome', 'bb-age', 'bb-checks', 'bb-acts', 'bb-stats', 'bb-shapes', 'bb-shape', 'brush-tools', 'bd-opts'];
  for (const s of sheets) {
    const css = fs.readFileSync(path.join(root, s), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of css.split('}')) {
      const sel = rule.split('{')[0];
      for (const one of sel.split(',')) for (const c of brush) assert.ok(!new RegExp('^\\s*\\.' + c + '(?![\\w-])').test(one), `${s}: "${one.trim()}" is not scoped to its game`);
    }
  }
});
