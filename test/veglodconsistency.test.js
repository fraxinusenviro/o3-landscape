/* node --test test/  — one tree, one look at every distance: the near, middle and far levels and the hero model of a plant take
 * their foliage from the same pictures and the same season's colour; the level-of-detail tint ("Show level of detail", which
 * made a placed American elm read blue far off, yellow-green nearer and orange close to) is a diagnostic that is never brought
 * back from a saved setting and says so while it is on; a broadleaf's far level is sprays, not a smooth hull; and the Scene
 * Editor keeps its trees at their near level further out, with more hero trees on a desktop. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const T = require('../veg/trees.js'), A = require('../veg/atlas.js'), H = require('../herotrees.js');
require('../veg/species-world.js');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const CARD = 3, SOLID = 2;

test('every level and the hero model draw their foliage from the species\' own pictures only', () => {
  for (const sp of ['american_elm', 'smaple', 'ybirch', 'white_ash', 'rspruce', 'wpine', 'northern_white_cedar']) {
    const P = T.presetOf(sp), regs = A.regionsFor(P.render.atlas).concat(A.REG1[P.render.atlas] || []);
    const t = T.generateTree(sp, { seed: 7, stage: 'mature', detail: 'hero' });
    [...t.lods, t.hero].forEach((a, l) => {
      let n = 0;
      for (let o = 0; o < a.length; o += 10) {
        if (Math.floor(a[o + 8]) !== CARD) continue; n++;
        const u = a[o + 6], v = a[o + 7];
        assert.ok(regs.some((r) => u >= r.u0 - 1e-4 && u <= r.u1 + 1e-4 && v >= r.v0 - 1e-4 && v <= r.v1 + 1e-4), `${sp} level ${l}: a leaf card outside ${P.render.atlas}'s pictures (${u}, ${v})`);
      }
      assert.ok(n > 0, `${sp} level ${l} has foliage`);
    });
  }
});

test('the season is one material per species: the hero is drawn through the same uniforms as the three levels', () => {
  const a = src('app.js');
  // every level and the hero go through drawGroup, which sets the leaf colours and the season's recolour from the group's spec
  assert.match(a, /drawGroup\(g,m,m\.vis,3,st\);/, 'the hero through drawGroup');
  assert.match(a, /for\(let lod=0;lod<3;lod\+\+\)for\(const g of forestGroups\)\{[^\n]*drawGroup\(g,m,n,lod,st\);\}/, 'the levels through drawGroup');
  assert.match(a, /function drawGroup\(g,m,n,lod,st\)\{const sp=g\.sp,tt=g\.pv&&window\.VegApp\?VegApp\.tintFor\(g,lod\):null[^]*?uniform3\(treeProgram,'uLeafA',sp\.leaf\?sp\.leaf\[0\]:sp\.avg\);uniform3\(treeProgram,'uLeafB',sp\.leaf\?sp\.leaf\[1\]:sp\.avg\);gl\.uniform4fv\(U\('uRecolor'\),sp\.recolor\|\|\[0,0,0,0\]\);/);
  // the recolour is the season's, and differs by season (so a level that missed it would show)
  for (const sp of ['american_elm', 'smaple', 'rspruce']) {
    const s = T.treeMaterial(sp, 'summer'), f = T.treeMaterial(sp, 'autumn');
    assert.equal(s.recolor.length, 4); assert.ok(s.recolor[3] > 0);
    if (!T.isConifer(sp)) assert.notDeepEqual(s.recolor.slice(0, 3), f.recolor.slice(0, 3), sp + ': autumn is its own colour');
  }
});

test('the level-of-detail tint is a diagnostic: never restored from a saved setting, shown while on, the hero its own colour', () => {
  const v = src('vegapp.js');
  assert.match(v, /Object\.assign\(\{\}, DEFAULT_SETTINGS, o, \{ rev: 2, debugLod: false \}\)/, 'off at every load, whatever was saved');
  assert.match(v, /const saveSettings = \(\) => \{ const o = Object\.assign\(\{\}, V\.settings\); delete o\.debugLod;/, 'and not saved');
  assert.match(v, /const LOD_TINT = \[\[1\.5, 0\.5, 0\.45\], \[1\.4, 1\.25, 0\.35\], \[0\.45, 0\.7, 1\.5\], \[1\.45, 0\.55, 1\.5\]\]; \/\/ near, mid, far, hero/);
  assert.match(v, /tintFor\(g, lod\) \{ if \(!V\.settings\.debugLod\) return null;/);
  assert.match(v, /function lodBadge\(\)/); assert.match(v, /V\.settings\.debugLod = e\.target\.checked; lodBadge\(\);/);
});

test('a broadleaf\'s far level is sprays about a small core, crossed as near; every level within its ceiling and thinner than the last', () => {
  for (const sp of ['american_elm', 'american_basswood', 'white_ash', 'smaple', 'ybirch']) {
    const t = T.generateTree(sp, { seed: 7, stage: 'mature' }), far = t.lods[2];
    let n = 0, cards = 0, core = 0; const ext = { [SOLID]: [1e9, -1e9], [CARD]: [1e9, -1e9] };
    for (let o = 0; o < far.length; o += 10) {
      const p = Math.floor(far[o + 8]); n++;
      if (p === CARD) cards++; if (p === SOLID) core++;
      if (ext[p]) { ext[p][0] = Math.min(ext[p][0], far[o]); ext[p][1] = Math.max(ext[p][1], far[o]); }
    }
    assert.ok(cards / n > 0.8, `${sp}: ${Math.round(cards / n * 100)} % of the far level is sprays`);
    assert.ok(core / n < 0.08, `${sp}: the core is ${Math.round(core / n * 100)} %`);
    if (core) assert.ok(ext[SOLID][1] - ext[SOLID][0] < 0.65 * (ext[CARD][1] - ext[CARD][0]), `${sp}: the core is well inside the sprays`);
    assert.ok(t.triangles[0] <= 20000 && t.triangles[1] <= 9500 && t.triangles[2] <= 2600, `${sp}: ${t.triangles}`);
    assert.ok(t.triangles[0] >= t.triangles[1] && t.triangles[1] >= t.triangles[2], `${sp}: ${t.triangles}`);
  }
  assert.match(src('veg/trees.js'), /drawCard\(M, sk, sel\[i\], regions, grow, lod === 0 \|\| crossLeaf, 1, cross\)/);
});

test('Scene Editor: trees keep their near level to 90 m (60 on touch), more hero trees and further on a desktop, a safe cap on touch', () => {
  assert.deepEqual(H.sceneLod([45, 180, Infinity], { scene: true }), [90, 360, Infinity]);
  assert.deepEqual(H.sceneLod([27, 108, Infinity], { scene: true, lowPower: true }), [60, 240, Infinity]);
  assert.deepEqual(H.sceneLod([120, 600, Infinity], { scene: true }), [120, 600, Infinity], 'never nearer than asked');
  const lim = [45, 180, Infinity]; assert.equal(H.sceneLod(lim, { scene: false }), lim, 'outside the editor as it was');
  assert.deepEqual(H.budget({ preset: 'quality', scene: true }), { n: 12, range: 60, cap: 160 * 1048576 });
  assert.equal(H.budget({ preset: 'balanced', scene: true }).n, 8); assert.equal(H.budget({ preset: 'ultra', scene: true }).n, 16);
  assert.deepEqual(H.budget({ preset: 'ultra', scene: true, lowPower: true }), { n: 3, range: 40, cap: H.CAP_BYTES }, 'an iPad: three, within 40 m, under 60 MB');
  assert.equal(H.budget({ preset: 'battery', scene: true }).n, 0);
  assert.deepEqual(H.budget({ preset: 'quality' }), { n: 6, range: 30, cap: H.CAP_BYTES }, 'Studio as it was');
  const a = src('app.js');
  assert.match(a, /scene:document\.body\.dataset\.env==='scene'\}\);\}/, 'heroBudget knows the editor');
  assert.match(a, /if\(B\.cap\)HERO\.cap=B\.cap;/, 'and its cap');
  assert.match(a, /if\(SCN&&\(g\.pv\?g\.kind==='tree':g\.tree\)\)lim=OzoneHero\.sceneLod\(lim,SCN\);/, 'updateLOD pushes the trees\' levels out there');
});
