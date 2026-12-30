'use strict';
// The published site (tools/build-public-site.mjs): the whole application, or the games alone.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const load = () => import('../tools/build-public-site.mjs');

test('the site holds what it loads and nothing of the workshop', async () => {
  const { plan } = await load(), P = plan(ROOT);
  assert.deepEqual(P.written, {});
  for (const f of ['index.html', 'sw.js', 'version.js', 'games/index.html', 'games/botanyblast/index.html', 'games/botanyblast/levels/level-1.o3level', 'windsim/index.html']) assert.ok(P.files.includes(f), f);
  assert.ok(!P.files.some((f) => /^(tools|test|docs|\.github|node_modules)\//.test(f) || /\.md$/i.test(f) || f === 'architecture.json'));
});

test('everything the service worker caches is published, in either site', async () => {
  const { plan } = await load(), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const assets = [...sw.slice(sw.indexOf('ASSETS=['), sw.indexOf('];', sw.indexOf('ASSETS=['))).matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
  assert.ok(assets.length > 100);
  for (const gamesOnly of [false, true]) {
    const have = new Set(plan(ROOT, { gamesOnly }).files);
    const missing = assets.filter((a) => a && !have.has(a.endsWith('/') ? a + 'index.html' : a));
    assert.deepEqual(missing, [], 'a missing file fails the whole cache and the games stop working offline');
  }
});

test('the games\' site: every game is there, and no page opens the application', async () => {
  const { plan, APPLICATION_PAGES, hubWithoutEditor } = await load(), P = plan(ROOT, { gamesOnly: true });
  assert.deepEqual(Object.keys(P.written).sort(), ['games/index.html', 'index.html', 'windsim/index.html']);
  for (const [p, to] of Object.entries(APPLICATION_PAGES)) {
    const html = P.written[p]; assert.ok(html.length < 1200 && !/<script src/.test(html), p + ' loads nothing');
    assert.ok(html.includes(`url=${to}`) && html.includes(`location.replace("${to}")`));
    assert.ok(fs.existsSync(path.join(ROOT, path.dirname(p), to, 'index.html')), p + ' goes to a page that is there');
  }
  const hub = P.written['games/index.html'];
  assert.ok(!/href="\.\.\/"/.test(hub), 'the menu has no way into the editor'); assert.match(hub, /oz-update/);
  const games = JSON.parse(fs.readFileSync(path.join(ROOT, 'games/index.json'), 'utf8')).games;
  assert.ok(games.length >= 4);
  for (const g of games) { const page = 'games/' + g.id + '/index.html'; assert.ok(P.files.includes(page) && !(page in P.written), page + ' is published as it is'); }
  assert.throws(() => hubWithoutEditor('<nav></nav>'), /look at it again/);
});

test('the workflow builds the site with the tool, checks the levels first, and trims only when asked', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  assert.ok(y.indexOf('tools/check-levels.mjs') > 0 && y.indexOf('tools/check-levels.mjs') < y.indexOf('tools/build-public-site.mjs'));
  assert.match(y, /vars\.PUBLIC_SITE == 'games'/);
});
