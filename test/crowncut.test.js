/* The crown mass is seen into (veg/core.js, CROWN_CUT): the coarser trees' solid core is cut out like foliage by every tree shader. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), C = require('../veg/core.js'), NK = require('../naturekit.js');

// The rule itself, run here: the same arithmetic as the shader's, read out of it so the two cannot part.
const m = C.CROWN_CUT.match(/far=smoothstep\(([\d.]+),([\d.]+),d\),face=smoothstep\(([\d.]+),([\d.]+),abs\(dot\(n,v\)\)\);\s*float s=mix\(a,([\d.]+),far\)\*([\d.]+)\+\(.*\)\*([\d.]+);return s<mix\(mix\(([\d.]+),([\d.]+),far\),mix\(([\d.]+),([\d.]+),far\),face\);/);
const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const kept = (a, face, d) => { const k = m.slice(1).map(Number), far = ss(k[0], k[1], d), f = ss(k[2], k[3], face); let n = 0;
  for (let i = 0; i < 400; i++) { const noise = 0.5 + 0.5 * Math.sin(i * 2.399) * Math.sqrt(i / 400) * 0.6; if (mix(a, k[4], far) * k[5] + noise * k[6] >= mix(mix(k[7], k[8], far), mix(k[9], k[10], far), f)) n++; } return n / 400; };

test('near, the core is mostly gaps, wholly open between the sprays; far, it is nearly whole with a ragged edge', () => {
  assert.ok(m, 'the rule reads as it is tested here');
  assert.equal(kept(0, 1, 6), 0, 'between the leaves of the picture it is open');
  const near = kept(1, 1, 6), far = kept(1, 1, 80);
  assert.ok(near > 0.05 && near < 0.6, `near, leaves here and there: ${near}`);
  assert.ok(far > 0.75, `far, the crown stays full: ${far}`);
  assert.ok(kept(1, 0, 6) < near && kept(1, 0, 80) < far - 0.3, 'more open where it turns away from the eye');
  assert.ok(kept(1, 1, 30) >= near && kept(1, 1, 30) <= far, 'it closes up by degrees');
});

test('every tree shader uses the one rule, after the page has loaded it', () => {
  assert.ok(NK.PLANT_FS.includes(C.CROWN_CUT), 'the island, the city and the planet');
  assert.match(NK.PLANT_FS, /if\(uBake<\.5&&crownGap\(vP,/, 'the far trees\' pictures keep the whole mass');
  assert.ok(!NK.SHP_FS.includes('crownGap'), 'its shadow is whole');
  for (const f of ['app.js', 'veg/preview.js']) { const s = src(f); assert.ok(s.includes('${VegCore.CROWN_CUT}') && /crownGap\(v(World|P),normalize\(cross\(dFdx/.test(s), f); }
  assert.match(src('app.js'), /'uCut',SHADOW\.pass\|\|g\.name==='rock'\|\|sp\.stone\?0:1/, 'a boulder is not a crown');
  const html = src('index.html'), at = (f) => html.indexOf(`src="${f}"`);
  for (const f of ['veg/preview.js', 'naturekit.js', 'app.js']) assert.ok(at('veg/core.js') > 0 && at('veg/core.js') < at(f), f);
});
