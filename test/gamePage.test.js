/* node --test test/*.test.js — a game's own page is the explorer's index.html, made by tools/build-game-page.mjs.
 * Fails when it is out of step: run `node tools/build-game-page.mjs` again. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
test('every game page is built from the current index.html, plays that game alone, and has its own manifest', async () => {
  const { GAMES, buildGamePage } = await import('../tools/build-game-page.mjs'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const g of GAMES) {
    const page = fs.readFileSync(path.join(root, 'games', g.id, 'index.html'), 'utf8');
    assert.equal(page, buildGamePage(html, g), `games/${g.id}/index.html is out of step with index.html: run node tools/build-game-page.mjs`);
    assert.match(page, /<base href="\.\.\/\.\.\/" \/>/); assert.ok(page.includes(`window.OZONE_GAME = '${g.id}'`));
    const m = JSON.parse(fs.readFileSync(path.join(root, 'games', g.id, 'manifest.webmanifest'), 'utf8')); assert.equal(m.start_url, './'); assert.equal(m.scope, './');
    for (const ic of m.icons) assert.ok(fs.existsSync(path.join(root, 'games', g.id, ic.src)), ic.src);
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); assert.ok(sw.includes(`./games/${g.id}/index.html`), 'precached');
    if (g.logo !== false) { assert.ok(fs.existsSync(path.join(root, 'games', g.id, 'logo.webp')), g.id + ' logo'); assert.ok(sw.includes(`./games/${g.id}/logo.webp`), g.id + ' logo precached'); }
    assert.ok(page.includes(g.logo === false ? `<div class="oz-game-title">${g.title}</div>` : `src="games/${g.id}/logo.webp"`) && page.includes('Powered by OZONE Terrain &amp; Vegetation Engine'), g.id + ' splash');
    const splash = page.slice(page.indexOf('id="loading"'), page.indexOf('<div id="app">')); assert.ok(!/HRDEM|Fraxinus/i.test(splash), g.id + ': no data-source or company tags on the splash');
  }
});
test('the game browser lists every game, and every listed game has its page, folder and levels', () => {
  const list = JSON.parse(fs.readFileSync(path.join(root, 'games', 'index.json'), 'utf8')).games;
  assert.ok(list.length >= 1); assert.ok(fs.existsSync(path.join(root, 'games', 'index.html')));
  for (const g of list) {
    assert.ok(fs.existsSync(path.join(root, 'games', g.page || g.id + '/', 'index.html')), g.id + ' page');
    assert.ok(fs.existsSync(path.join(root, g.levels)), g.id + ' levels list'); assert.ok(g.name && g.blurb, g.id + ' name and blurb');
  }
});
test('every published level file is there (read from the game\'s levels/ folder), and the launcher knows every game', () => {
  const list = JSON.parse(fs.readFileSync(path.join(root, 'games', 'index.json'), 'utf8')).games, launch = fs.readFileSync(path.join(root, 'launch.js'), 'utf8');
  for (const g of list) {
    assert.ok(launch.includes(`id: '${g.id}', dir: '${g.dir}'`), g.id + ' in launch.js GAMES');
    for (const lv of JSON.parse(fs.readFileSync(path.join(root, g.levels), 'utf8')).levels) assert.ok(fs.existsSync(path.join(root, g.dir, 'levels', lv.file)), g.id + ': ' + lv.file);
  }
});
