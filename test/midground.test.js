/* node --test test/  — the mid-ground's ground cover (midground.js): one mosaic, the same for the planet and the studio. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const M = require('../midground.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const rnd = (() => { let h = 12345; return () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; }; })();
const mean = (fp, sh, g, n = 20000) => { const a = [0, 0, 0]; for (let i = 0; i < n; i++) { const c = M.cover([0.3, 0.4, 0.2], [rnd() * 3000, rnd() * 3000, rnd() * 3000], fp, sh, g, 0); for (let k = 0; k < 3; k++) a[k] += c[k] / n; } return a; };

test('going away simplifies the ground and does not change its colour: the mosaic\'s mean near is its flat colour far', () => {
  for (const sh of [[1, 0, 0, 0], [0.2, 0.6, 0.2, 0], [0, 0, 0, 0.6], [0.5, 0.2, 0.1, 0.2]]) for (const g of [1, 2.2]) {
    const near = mean(0.05, sh, g), far = M.cover([0.3, 0.4, 0.2], [5, 6, 7], 80, sh, g, 0);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(near[k] - far[k]) / far[k] < 0.04, `shares ${sh} gamma ${g} channel ${k}: near ${near[k]} far ${far[k]}`);
    assert.deepStrictEqual(far, M.cover([0.3, 0.4, 0.2], [900, -40, 12], 80, sh, g, 0), 'far off, every place is the same colour');
  }
});

test('near, it is a mosaic: the colour varies from place to place, and less so as a pixel covers more ground', () => {
  const spread = (fp) => { let lo = 9, hi = 0; for (let i = 0; i < 4000; i++) { const c = M.cover([0.3, 0.4, 0.2], [rnd() * 900, rnd() * 900, rnd() * 900], fp, [0.6, 0.3, 0.1, 0], 1, 0)[1]; lo = Math.min(lo, c); hi = Math.max(hi, c); } return hi - lo; };
  const s = [0.05, 0.6, 2, 40].map(spread); assert.ok(s[0] > 0.15, 'tufts, clumps and drifts at close range: ' + s[0]);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] < s[i - 1], 'less variation further off: ' + s);
  assert.ok(s[3] < 1e-9, 'none once every patch is under a pixel and a half');
});

test('only what grows takes it: rock, sand, snow and water (no shares) are left as they are; it is the same every time', () => {
  assert.deepStrictEqual(M.cover([0.5, 0.5, 0.5], [3, 4, 5], 0.05, [0, 0, 0, 0], 1, 0), [0.5, 0.5, 0.5]);
  assert.deepStrictEqual(M.cover([0.3, 0.4, 0.2], [3.3, 4.4, 5.5], 0.1, [1, 0, 0, 0], 1, 0), M.cover([0.3, 0.4, 0.2], [3.3, 4.4, 5.5], 0.1, [1, 0, 0, 0], 1, 0));
  const heath = mean(0.05, [0, 1, 0, 0], 1, 6000), grass = mean(0.05, [1, 0, 0, 0], 1, 6000);
  assert.ok(heath[1] / heath[0] < grass[1] / grass[0], 'heath is redder than grassland');
});

test('the masks\' means are the ones the shader is given, and they are areas', () => {
  const m = { drift: 0, shrub: 0, rim: 0, russet: 0, pale: 0 }, N = 30000; for (let i = 0; i < N; i++) { const q = M.masks([rnd() * 5000, rnd() * 5000, rnd() * 5000]); for (const k in m) { assert.ok(q[k] >= -1e-9 && q[k] <= 1 + 1e-9); m[k] += q[k] / N; } }
  for (const k in m) { assert.ok(Math.abs(m[k] - M.MEANS[k]) < 0.02, `${k}: ${m[k]} against ${M.MEANS[k]}`); assert.ok(M.GLSL.includes(`${k}=${M.MEANS[k]}`), k + ' is in the shader'); }
});

test('the planet and the studio draw it from the same chunk, and the page and the service worker carry the file', () => {
  const pv = read('planetview.js'), app = read('app.js'), html = read('index.html'), sw = read('sw.js');
  assert.ok(pv.includes('${MG.GLSL}') && pv.includes('MG = window.OzoneMidground') && /mgCover\(col,wp,fp,/.test(pv), 'the planet\'s ground');
  assert.ok(app.includes('${OzoneMidground.GLSL}') && /mgCover\(c,vec3\(p\.x,0\.,p\.y\),/.test(app), 'the studio\'s ground');
  assert.ok(!/float mgN\(/.test(pv) && !/float mgN\(/.test(app), 'neither keeps a copy of its own');
  const at = (s) => html.indexOf(`src="${s}"`); assert.ok(at('midground.js') > 0 && at('midground.js') < at('app.js') && at('midground.js') < at('planetview.js'), 'loaded before both');
  assert.ok(sw.includes("'./midground.js'"), 'cached for offline use');
});

test('gullies, reflections and far shadows: one piece of GLSL for the planet and the studio', () => {
  const planet = read('planetview.js'), app = read('app.js'), water = read('water.js'), post = read('post.js');
  assert.ok(M.GLSL.includes('float mgGully('), 'the gullies are in the shared chunk');
  for (const [name, src, map] of [['planetview.js', planet, 'vGul.x'], ['app.js', app, 'vGully.x'], ['islandflight.js', read('islandflight.js'), 'marks.x']]) assert.ok(src.includes('mgGully(' + map + ','), name + ' shades gullies with the shared function, from the ridge map its ground carries');
  assert.ok(M.MIRROR.includes('float mgMirror('), 'the reflected ray is in midground.js');
  assert.ok(planet.includes('${MG.MIRROR}') && /mgMirror\(/.test(planet), 'the planet\'s water follows the shared ray');
  assert.ok(water.includes('${OzoneMidground.MIRROR}') && /mgMirror\(/.test(water), 'the studio\'s water follows the shared ray');
  assert.ok(/P\.mirror\s*=/.test(post) && /POST\.mirror\(\)/.test(water), 'the studio copies its picture for the water to reflect');
  assert.ok(/TREESH_FS/.test(planet) && /gl_FragDepth/.test(planet), 'the far trees\' shadows darken a pixel once');
});
