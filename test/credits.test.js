'use strict';
// The model credits (credits.js, shown under About): every Creative Commons Attribution model the app ships is credited with
// its author and licence — the one condition of the licence — and every file a credit names is shipped.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), win = {}; vm.runInContext(fs.readFileSync(path.join(root, 'credits.js'), 'utf8'), vm.createContext({ window: win }));
const C = win.OZONE_CREDITS, glbJson = (f) => { const b = fs.readFileSync(path.join(root, f)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

test('every credit says what, by whom, under which licence, and names files that exist', () => {
  assert.ok(Array.isArray(C) && C.length >= 4);
  for (const c of C) { for (const k of ['what', 'title', 'author', 'licence']) assert.ok(c[k], c.what + ': ' + k);
    for (const u of [c.authorUrl, c.licenceUrl, c.source].filter(Boolean)) assert.match(u, /^https:\/\//);
    for (const f of c.files || []) assert.ok(fs.existsSync(path.join(root, f)), f); }
});
test('every CC BY model file in figures/, vehicles/ and structures/ is credited, author and licence matching its file', () => {
  const cc = [];
  for (const dir of ['figures', 'vehicles', 'structures']) for (const f of fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith('.glb'))) {
    const ex = (glbJson(dir + '/' + f).asset || {}).extras || {}; if (/CC-BY/i.test(ex.license || '')) cc.push([dir + '/' + f, ex]); }
  assert.ok(cc.length >= 4, 'the CC BY files: ' + cc.map((x) => x[0]));
  for (const [f, ex] of cc) { const c = C.find((k) => (k.files || []).includes(f)); assert.ok(c, f + ' is credited');
    assert.ok(String(ex.author).includes(c.author), f + ': author ' + ex.author + ' vs ' + c.author); assert.match(c.licence, /^CC BY/); }
});
test('About shows the credits and is reached from the help window and the Studio menu', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), about = fs.readFileSync(path.join(root, 'about.js'), 'utf8'), studio = fs.readFileSync(path.join(root, 'studio.js'), 'utf8');
  assert.ok(html.indexOf('credits.js') > 0 && html.indexOf('credits.js') < html.indexOf('about.js') && html.indexOf('about.js') < html.indexOf('studio.js'));
  assert.ok(about.includes('OZONE_CREDITS') && about.includes('startExploring') && studio.includes('OzoneAbout.open()'));
  assert.ok(!/innerHTML/.test(about), 'credits are written as text, never as markup');
});
