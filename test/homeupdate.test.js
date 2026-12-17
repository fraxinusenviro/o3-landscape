// The Home bar always has an Update button: it checks the server's version.js uncached before dropping the cache,
// so an offline device keeps a working copy, and it lights up when app.js has noticed a newer build.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'shell.js'), 'utf8');
test('Home bar carries the Update button', () => {
  assert.match(src, /updateButton\(\),\s*\n\s*el\('span', \{ class: 'oz-home-ver'/);
  assert.match(src, /function updateButton\(\)/);
});
test('Update checks the server before dropping cached files, and keeps them when offline', () => {
  const f = src.slice(src.indexOf('function updateButton()'));
  const fetchAt = f.indexOf("fetch('version.js', { cache: 'no-store' })"), dropAt = f.indexOf('caches.delete'), offline = f.indexOf("if (!txt)");
  assert.ok(fetchAt > 0 && offline > fetchAt && dropAt > offline, 'fetch, then bail out offline, then clear caches');
  assert.match(f, /k\.startsWith\('ozone-terrain-'\)/);
  assert.match(f, /location\.reload\(\)/);
});
test('Update lights up when a newer build is known', () => {
  assert.match(src, /dataset\.update === '1'/);
  assert.match(src, /attributeFilter: \['data-update'\]/);
});
