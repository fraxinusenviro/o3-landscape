'use strict';
// 1.98: worldwide LiDAR sources, Studio's simple start, and Terrain Lab landscapes handed to the Island and City Creators.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const L = require('../lidarsources.js'), G = require('../terraingen.js'), I = require('../island.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('sources: each place is read from its own country’s LiDAR first, the global tiles last, and only them elsewhere', () => {
  const at = (la, lo) => L.sourcesAt(la, lo).map((s) => s.id);
  for (const [la, lo, id] of [[44.65, -63.57, 'hrdem'], [49.28, -123.1, 'hrdem'], [40.0, -105.29, '3dep'], [61.2, -149.9, '3dep'], [19.6, -155.5, '3dep'], [45.92, 6.87, 'ign-fr'], [42.2, 9.1, 'ign-fr'],
    [52.09, 5.12, 'ahn'], [51.75, -1.25, 'ea'], [40.42, -3.7, 'ign-es'], [59.91, 10.75, 'kartverket'], [35.36, 138.73, 'gsi'], [43.06, 141.35, 'gsi']]) {
    const list = at(la, lo); assert.strictEqual(list[0], id, `${la}, ${lo}: ${list}`); assert.strictEqual(list.at(-1), 'terrarium');
  }
  for (const [la, lo] of [[-1.3, 36.8], [38.72, -9.14], [51.48, -3.18], [-33.9, 151.2], [55.75, 37.6]]) assert.deepStrictEqual(at(la, lo), ['terrarium'], `${la}, ${lo}`);
  assert.ok(!L.bestAt(-1.3, 36.8).lidar && L.bestAt(52.09, 5.12).lidar);
  for (const s of L.SOURCES) { assert.ok(s.name && s.country && s.res > 0 && s.about && s.credit && s.datum, s.id); assert.ok(L.AREAS[s.area], s.id); }
  const cov = L.coverage(); assert.strictEqual(cov.features.length, L.SOURCES.length - 1, 'the global tiles are not drawn');
  for (const f of cov.features) for (const [ring] of f.geometry.coordinates) { assert.ok(ring.length >= 5); assert.deepStrictEqual(ring[0], ring.at(-1), f.properties.id + ' ring closed'); }
});

test('requests: each kind of service is asked for the box on a lon/lat grid of the size wanted', () => {
  const bb = { west: 5.1, south: 52.08, east: 5.12, north: 52.09 };
  const ahn = L.requestUrl(L.byId('ahn'), bb, 64, 48);
  assert.match(ahn, /COVERAGEID=dtm_05m/); assert.match(ahn, /SUBSET=x\(5\.1,5\.12\)&SUBSET=y\(52\.08,52\.09\)/); assert.match(ahn, /SCALESIZE=x\(64\),y\(48\)/); assert.match(ahn, /OUTPUTCRS=/);
  assert.match(L.requestUrl(L.byId('ahn'), bb, 8, 8, 'dsm'), /COVERAGEID=dsm_05m/);
  assert.match(L.requestUrl(L.byId('3dep'), bb, 64, 48), /exportImage\?bbox=5\.1,52\.08,5\.12,52\.09&bboxSR=4326&imageSR=4326&size=64,48&format=tiff&pixelType=F32/);
  const fr = L.requestUrl(L.byId('ign-fr'), bb, 64, 48); assert.match(fr, /BBOX=52\.08,5\.1,52\.09,5\.12&WIDTH=64&HEIGHT=48/, 'WMS 1.3.0 in EPSG:4326 is latitude first'); assert.match(fr, /image%2Fx-bil%3Bbits%3D32/);
  const es = L.requestUrl(L.byId('ign-es'), bb, 64, 48); assert.match(es, /FORMAT=application\/asc&SUBSET=Lat\(52\.08,52\.09\)&SUBSET=Long\(5\.1,5\.12\)&SCALESIZE=Lat\(48\),Long\(64\)/);
  assert.match(L.requestUrl(L.byId('kartverket'), bb, 64, 48), /VERSION=1\.0\.0.*BBOX=5\.1,52\.08,5\.12,52\.09&WIDTH=64&HEIGHT=48&FORMAT=GeoTIFF/);
  assert.match(L.nativeUrl(L.byId('ea'), { x0: 451000.4, x1: 452000.6, y0: 206000.2, y1: 207000.9 }, 2), /SUBSET=E\(451000,452001\)&SUBSET=N\(206000,207001\)&SCALEFACTOR=0\.500000/);
  assert.strictEqual(L.requestUrl(L.byId('gsi'), bb, 8, 8), null, 'tiles are read tile by tile');
});

test('tiles and grids: Terrarium and GSI pixels decode to metres; ASCII grids parse inside a multipart body; gaps fill smoothly', () => {
  assert.strictEqual(L.decodePixel('terrarium', 128, 0, 0), 0); assert.strictEqual(L.decodePixel('terrarium', 129, 44, 128), 300.5);
  assert.ok(Number.isNaN(L.decodePixel('terrarium', 127, 0, 0)), 'the sea floor is water, not ground');
  assert.strictEqual(+L.decodePixel('gsi', 0, 14, 106).toFixed(2), 36.9); assert.ok(Number.isNaN(L.decodePixel('gsi', 128, 0, 0))); assert.ok(L.decodePixel('gsi', 255, 255, 156) < 0);
  const [x, y] = L.tileXY(0, 0, 1); assert.deepStrictEqual([x, y], [1, 1]);
  const r = L.tileRange({ west: 139.75, south: 35.67, east: 139.77, north: 35.69 }, 15); assert.ok(r[1] >= r[0] && r[3] >= r[2] && r[1] - r[0] < 4);
  assert.strictEqual(L.zoomFor(L.byId('terrarium'), 45, 1), 13, 'no finer than the tiles hold'); assert.ok(L.zoomFor(L.byId('gsi'), 35, 40) < 15);
  const asc = L.parseAsc('--wcs\r\nContent-Type: application/asc\r\n\r\nncols 3\nnrows 2\nxllcorner -3.71\nyllcorner 40.4\ncellsize 0.001\nNODATA_value -9999\n 1.5 2 3\n 4 -9999 6\n--wcs--\n');
  assert.strictEqual(asc.width, 3); assert.strictEqual(asc.height, 2); assert.deepStrictEqual([...asc.values], [1.5, 2, 3, 4, -9999, 6]); assert.strictEqual(asc.nodata, -9999);
  const w = 12, h = 9, v = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = 10 + i + 2 * j;
  const holes = [40, 41, 42, 52, 53, 54, 64, 65, 66]; for (const k of holes) v[k] = NaN;
  assert.strictEqual(L.fillGaps(v, w, h, Number.isFinite), holes.length);
  for (const k of holes) { const want = 10 + (k % w) + 2 * Math.floor(k / w); assert.ok(Math.abs(v[k] - want) < 2.5, `${k}: ${v[k]} near ${want}`); }
  assert.strictEqual(L.fillGaps(new Float32Array(4).fill(1), 2, 2, Number.isFinite), 0);
});

test('wiring: loaded before the map loader and cached; the map is the world, with the coverage drawn; nothing is held to Atlantic Canada', () => {
  const html = read('index.html'), sw = read('sw.js'), ml = read('maploader.js');
  assert.ok(html.indexOf('src="lidarsources.js"') > 0 && html.indexOf('src="lidarsources.js"') < html.indexOf('src="maploader.js"'));
  assert.ok(sw.includes("'./lidarsources.js'"));
  assert.ok(!/maxBounds:ATLANTIC|inAtlantic/.test(ml), 'no Atlantic bounds'); assert.ok(ml.includes('Ld.coverage()') && ml.includes("'LiDAR coverage'") && ml.includes('fetchAny('));
  assert.ok(ml.includes("mp.classList.toggle('focus',!!opts.focus)"), 'Studio’s simple start opens the map on its own');
  assert.ok(ml.includes("if(opts.mapped!==false&&isH&&inNS(lat,lon))"), 'NS hydrography only in Nova Scotia');
  assert.ok(html.includes('<option value="global">Global terrain only'));
});

test('Studio’s simple start: area of interest, then real (the LiDAR map) or synthetic (the Terrain Lab, or random)', () => {
  const sh = read('shell.js');
  assert.ok(sh.includes("'studio:new': () => studioStart()") && sh.includes("'studio:all': () => picker("));
  assert.ok(sh.includes("const AOI_SIZES = [[250, '250 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km']]"));
  assert.ok(sh.includes("picker('studio', 'real', { size: size(), focus: true })") && sh.includes('TL.open({ side: size() })') && sh.includes('TL.randomStudio(size(), 0, shut)'));
  const tl = read('terrainlab.js'); assert.ok(tl.includes('randomStudio, toCreator') && tl.includes("$('tlIsland').onclick") && tl.includes("$('tlCity').onclick"));
  // random(): a valid landscape about three squares wide, the same for the same seed
  for (const side of [250, 500, 1000, 2000]) {
    const s = G.random(77, side); assert.deepStrictEqual(s, G.random(77, side)); assert.deepStrictEqual(G.decode(G.encode(s)), s);
    assert.ok(s.extent * 1000 >= side * 1.5 && s.extent * 1000 <= side * 4, `${side}: ${s.extent} km`); assert.ok(s.grid <= 1024);
    assert.ok(s.relief >= 50 && s.relief <= s.extent * 1000 * 0.2, `${side}: relief ${s.relief}`); if (s.shape === 'island') assert.ok(s.sea > 0);
  }
  assert.notDeepStrictEqual(G.random(1, 500), G.random(2, 500));
});

test('Terrain Lab ground: an island takes the whole landscape, with a coast all round; a city takes its relief; the id keeps it', () => {
  const code = G.encode(G.settings({ seed: 4242, grid: 256, extent: 2, relief: 300, shape: 'massif', sea: 0, steps: 6 }));
  const st = I.settings({ lab: code, erosion: 40 }); assert.strictEqual(st.lab, code); assert.strictEqual(st.erosion, 0, 'a lab landscape is worn already');
  const id = I.encode(st); assert.ok(id.endsWith(':tl' + code)); assert.deepStrictEqual(I.decode(id), st);
  assert.ok(/^proc:island:v1:(\d+):([\d.]+):([a-z]+):([a-z0-9:-]+)$/.test(`proc:island:v1:7:1:mixed:${id}`), 'the island source id still parses');
  assert.ok(!('lab' in I.settings({})), 'an island without one keeps the settings it had'); assert.ok(!('lab' in I.settings({ lab: 'nonsense' })));
  const g = I.generate({ seed: 7, relief: 1, island: st }), n = g.n;
  assert.ok(Math.abs(g.span - 2000) < 1, 'as wide as the landscape');
  let edge = 0, land = 0; for (let i = 0; i < n; i++) for (const k of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (!g.sea[k]) edge++;
  for (let k = 0; k < n * n; k++) if (!g.sea[k]) land++;
  assert.strictEqual(edge, 0, 'sea all round'); assert.ok(land > n * n * 0.1, 'and land in the middle'); assert.ok(g.top > 50);
  const c = I.settings({ lab: code, city: { preset: 'harbour' } }); assert.strictEqual(c.lab, code); assert.ok(I.encode(c).endsWith(':tl' + code));
  const cg = I.generate({ seed: 7, relief: 1, island: c }), plain = I.generate({ seed: 7, relief: 1, island: I.settings({ city: { preset: 'harbour' } }) });
  assert.ok(cg.buildings.length > 100 && cg.roads.length > 10, 'a city still grows on it');
  let diff = 0; for (let k = 0; k < cg.H.length; k += 97) diff += Math.abs(cg.H[k] - plain.H[k]); assert.ok(diff > 0, 'on the lab’s hills, not its own');
  assert.ok(read('islandworker.js').includes("'terraingen.js','island.js'"), 'the worker can make the landscape');
  assert.ok(read('islandview.js').includes('const worker=()=>pool||'), 'one worker kept, so the landscape is made once');
});

test('City Creator: its own Home tile; the preview stays in view; closing a trip begun from Home goes Home', () => {
  const SH = require('../shell.js'), city = SH.HOME_TOOLS.find((t) => t.id === 'city');
  assert.ok(city && city.act === 'island:city' && city.pic === 'brand/home/city.webp');
  assert.ok(!SH.ENVIRONMENTS.find((e) => e.id === 'island').more, 'no longer a link under Island');
  assert.ok(/\.pw-view\{[^}]*position:sticky;top:0/.test(read('styles.css')));
  assert.ok(read('islandflight.js').includes("$('.close').onclick=()=>{d.close();if(!start&&root.OzoneShell?.home)root.OzoneShell.home();};"));
});
