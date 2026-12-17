#!/usr/bin/env node
/* tools/bake-treegen-textures.mjs — bark tiles and leaf sprites baked OFFLINE with TreeGen Studio's procedural painters.
 *
 *   node tools/bake-treegen-textures.mjs --src <checkout of threejs-tree-gen> --three <an installed three package>
 *        [--work <scratch dir>] [--out <repo root>] [--only bark|leaves] [--audit]
 *
 * WHAT IT IS FOR. The imported species of veg/species-world.js (tools/import-treegen.mjs) are grown by this engine, but its
 * seven bark layers and its drawn leaves are few. TreeGen Studio (MIT, Copyright (c) 2026 SamG-Coder and contributors) paints
 * its barks and leaves in plain JavaScript into typed arrays (src/maps.js `generateMaps`: src/bark.js, src/bark-patterns.js,
 * the leaf painter and src/leaf-design.js). This tool runs those painters once, in Node, and writes what they paint as image
 * files: textures/bark/<id>.webp (+ <id>_h.webp, the relief) and textures/leaves/<id>.png (a sprite sheet of four leaves),
 * with a record of the bake beside them (bake.json: which recipe each was painted from, the tiles' average colours).
 * The app ships the IMAGES and their provenance (textures/README.md, credits.js); none of the library's code, and no three.js,
 * is loaded by the app or by its tests. This tool is never run by either.
 *
 * SETUP (once, outside the repository; the library's own package scripts are NOT run and nothing is installed inside it):
 *   mkdir bake && cd bake && npm init -y && npm install --ignore-scripts three@0.187.0     # its pinned peer dependency
 *   node <repo>/tools/bake-treegen-textures.mjs --src <checkout> --three bake/node_modules/three --work bake/work
 * Encoding the images needs python3 with Pillow (the bark tiles are WebP; Node has no encoder for it).
 *
 * WHAT IS EXECUTED, AND THE CHECK BEFORE IT. Third-party code runs here, so before anything is imported the tool:
 *   1. reads src/maps.js and follows every static import AS TEXT (the closure: about 130 files, the species tables included,
 *      since src/rules.js reads them all);
 *   2. refuses to go on if any file of the closure imports anything but its own files and `three`, or mentions the file
 *      system, child processes, the process or its environment, the network (fetch, XMLHttpRequest, WebSocket, http, net),
 *      eval / Function / dynamic import / require, the DOM or workers (FORBIDDEN below; URLs inside string literals — the
 *      species tables cite their sources — are data and are skipped);
 *   3. copies the closure into the work directory and runs it THERE, with `three` linked beside it, so nothing is written
 *      into the checkout. `--audit` stops after step 2 and prints the closure.
 * The painters get recipes built here (a species name of theirs plus a few overrides: a neutral bark colour, one leaf green)
 * and return typed arrays; this tool does all reading and writing of files itself. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d; };
const SRC = arg('src'), THREE = arg('three'), ONLY = arg('only', ''), AUDIT_ONLY = !!arg('audit', false);
const ROOT = path.resolve(arg('out', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const WORK = path.resolve(arg('work', path.join(os.tmpdir(), 'ozone-treegen-bake')));
if (!SRC || SRC === true || (!AUDIT_ONLY && (!THREE || THREE === true))) { console.error('usage: node tools/bake-treegen-textures.mjs --src <checkout of threejs-tree-gen> --three <path to an installed three package> [--work dir] [--out repo] [--only bark|leaves] [--audit]'); process.exit(2); }

/* ------------------------------------------------------------------------------------------------------------ WHAT TO BAKE
 * BARK: one tile per family of theirs that this engine had no layer for. `species` is the recipe of theirs the family is
 * painted from (its grooves, plates, scars and weathering); the colour is overridden with a neutral grey so that the tile
 * takes each species' own colour from its `bark.tint` (as the photographs do), and lichen is kept low for the same reason.
 * The ids and their ORDER are the engine's (veg/atlas.js BARK_TILES: layers 7 onward); test/barktiles.test.js holds the two
 * lists together. */
const GREY = '#a0a0a0';
const BARK = [
  { id: 'furrowed', species: 'English Oak', set: { lichen: 0.1, scars: 0.2 } },          // deep interlacing furrows: oaks, elms, poplars, ash
  { id: 'plate', species: 'Scots Pine', set: { lichen: 0.06, scars: 0.15 } },            // broad flat plates between cracks: pines, larches, cherries
  { id: 'scaly', species: 'Norway Spruce', set: { lichen: 0.08, scars: 0.15 } },         // small round scales: spruces, true cedars
  { id: 'smoothbark', species: 'American Beech', set: { lichen: 0.05, scars: 0.3 } },    // a thin smooth skin with healed scars: beech, hornbeam, holly
  { id: 'lenticel', species: 'Southern Magnolia', set: { lichen: 0.03, scars: 0.2 } },   // a smooth skin crossed by horizontal lenticels: cherries, aspens, rowans, young maples, magnolias
  { id: 'shaggy', species: 'Shagbark Hickory', set: { lichen: 0.08, scars: 0.1 } },      // long plates curling free at their ends: hickories, silver maple, white oak
  { id: 'fibrous', species: 'Western Redcedar', set: { lichen: 0.04, scars: 0.1 } },     // soft stringy strips: redwoods, cypresses, junipers, arborvitae
  { id: 'ringed', species: 'Coconut Palm', set: { lichen: 0.03, scars: 0 } },            // leaf-scar rings: palms
  { id: 'mottled', species: 'American Sycamore', set: { lichen: 0.03, scars: 0.15 } },   // flaking patches of several ages: planes, sycamore, lacebark pine, strawberry tree
  { id: 'cork', species: 'Cork Oak', set: { lichen: 0.08, scars: 0.15 } },               // thick spongy ridges: cork oak, hackberry, bur oak
  { id: 'reticulate', species: 'White Ash', set: { lichen: 0.1, scars: 0.15 } },         // a net of ridges crossing in diamonds: ashes, walnuts, elms, red oaks, willows
  { id: 'block', species: 'Black Tupelo', set: { lichen: 0.08, scars: 0.1 } },           // square "alligator" blocks: tupelo, persimmon, dogwood, old pines
];
/* LEAVES: one sheet per leaf form, four leaves each (their leaf map holds four variants). `species` is the recipe whose leaf
 * is painted; the colours are overridden with one summer green (the renderer gives each species and season its own colour,
 * keeping the picture's light and dark). `kind` is the spray of veg/atlas.js that hangs them on its twigs. */
const GREEN = { leaf: '#4b7230', tips: '#8fb04a' };
const LEAVES = [
  { id: 'oak', species: 'English Oak' }, { id: 'redoak', species: 'Northern Red Oak' }, { id: 'ash', species: 'White Ash' },
  { id: 'willow', species: 'Black Willow' }, { id: 'round', species: 'Quaking Aspen' }, { id: 'palmate', species: 'Horse Chestnut' },
  { id: 'elm', species: 'American Elm' }, { id: 'magnolia', species: 'Southern Magnolia', cells: 2 /* its other two tiles are blossoms */ }, { id: 'tulip', species: 'American Tulip Tree' }, { id: 'ginkgo', species: 'Ginkgo' },
];
const TILE = 512, CELL_W = 128, CELL_H = 184; // a bark layer's size (app.js); a leaf cell's (textures/leaves_*.png, tools/build-leaf-sprites.py)

/* ------------------------------------------------------------------------------------------------- THE CLOSURE AND ITS AUDIT */
const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const FORBIDDEN = [/\bnode:/, /\bfs\b/, /child_process/, /\bprocess\s*[.[]/, /\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /\beval\s*\(/, /\bFunction\s*\(/, /\bimport\s*\(/, /\brequire\s*\(/, /import\.meta/,
  /globalThis/, /\bdocument\b/, /\bnavigator\b/, /localStorage|sessionStorage|indexedDB/, /\bWorker\b/, /\bwindow\b/, /\bself\b/, /\bDeno\b|\bBun\b/, /WebAssembly/, /setTimeout|setInterval/, /postMessage/, /createElement|OffscreenCanvas/, /\bReflect\b|\bProxy\b/];
function closureOf(src, entry) {
  const seen = new Map(), bare = [];
  const walk = (f) => { if (seen.has(f)) return; if (!f.startsWith(src + path.sep)) throw new Error('an import leaves the checkout: ' + f); const text = fs.readFileSync(f, 'utf8'); seen.set(f, text);
    for (const m of text.matchAll(IMPORT)) { const s = m[1] || m[2] || m[3]; if (s.startsWith('.')) walk(path.resolve(path.dirname(f), s)); else bare.push([s, path.relative(src, f)]); } };
  walk(path.resolve(src, entry));
  return { files: seen, bare };
}
function audit(src, C) {
  const hits = [];
  for (const [s, f] of C.bare) if (s !== 'three' && !/^three\/addons\/[\w/.-]+\.js$/.test(s)) hits.push(f + ': imports ' + s);
  for (const [f, text] of C.files) {
    const rel = path.relative(src, f); if (rel.endsWith('.json')) { JSON.parse(text); continue; }
    text.split('\n').forEach((line, i) => {
      if (line.length > 4000) hits.push(rel + ':' + (i + 1) + ': a line of ' + line.length + ' characters (not readable source)');
      const code = line.replace(/(['"`])(?:(?!\1)[^\\]|\\.)*?https?:\/\/(?:(?!\1)[^\\]|\\.)*?\1/g, '""').replace(/\/\/.*$/, ''); // URLs in string literals and line comments are data
      for (const re of FORBIDDEN) if (re.test(code)) hits.push(rel + ':' + (i + 1) + ': ' + re.source + '   ' + line.trim().slice(0, 120));
    });
  }
  return hits;
}
const src = path.resolve(SRC), C = closureOf(src, 'src/maps.js');
const version = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version, licence = fs.readFileSync(path.join(src, 'LICENSE'), 'utf8');
if (!/MIT License/.test(licence)) throw new Error('the checkout’s LICENSE is not the MIT licence this tool was written against');
const hits = audit(src, C);
console.log(`threejs-tree-gen ${version}: ${C.files.size} files in the painters' static import closure (${[...C.files.values()].reduce((a, t) => a + t.length, 0)} bytes); bare imports: ${[...new Set(C.bare.map((b) => b[0]))].join(', ')}`);
if (hits.length) { console.error('AUDIT FAILED — nothing was executed. The closure mentions things a texture painter has no need of:\n  ' + hits.join('\n  ')); process.exit(3); }
console.log('audit passed: no file system, process, network, dynamic code, DOM or worker use in the closure');
if (AUDIT_ONLY) { console.log([...C.files.keys()].map((f) => path.relative(src, f)).sort().join('\n')); process.exit(0); }

/* ------------------------------------------------------------------------------------------------------ RUN IT IN A COPY */
const EXT = path.join(WORK, 'ext'); fs.rmSync(EXT, { recursive: true, force: true });
for (const [f, text] of C.files) { const to = path.join(EXT, path.relative(src, f)); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
fs.writeFileSync(path.join(EXT, 'package.json'), '{ "private": true, "type": "module" }\n'); fs.writeFileSync(path.join(EXT, 'LICENSE'), licence);
{ const three = path.resolve(THREE), pj = JSON.parse(fs.readFileSync(path.join(three, 'package.json'), 'utf8')); if (pj.name !== 'three') throw new Error('--three is not the three package: ' + three);
  fs.mkdirSync(path.join(EXT, 'node_modules'), { recursive: true }); fs.symlinkSync(three, path.join(EXT, 'node_modules', 'three'), 'dir'); console.log('three ' + pj.version + ' linked from ' + three); }
const { generateMaps } = await import(pathToFileURL(path.join(EXT, 'src', 'maps.js')).href);
const { rules } = await import(pathToFileURL(path.join(EXT, 'src', 'rules.js')).href);
const { foliageProfile } = await import(pathToFileURL(path.join(EXT, 'src', 'foliage.js')).href);
const recipe = (species, set) => { const p = rules({ species }); if (p.species !== species) throw new Error('no recipe named ' + species + ' in this version of the library'); return { species, ...set }; };

/* ------------------------------------------------------------------------------------------------------------- PNG OUT */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (buf) => { let c = ~0; for (const b of buf) c = t[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; }; })();
function png(w, h, data, channels) { // channels: 1 grey, 3 rgb, 4 rgba
  const chunk = (type, body) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const td = Buffer.concat([Buffer.from(type), body]), crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td)); return Buffer.concat([len, td, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = { 1: 0, 3: 2, 4: 6 }[channels];
  const raw = Buffer.alloc((w * channels + 1) * h); for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * channels, w * channels).copy(raw, y * (w * channels + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const RAW = path.join(WORK, 'raw'); fs.rmSync(RAW, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true });
const manifest = { generated: 'tools/bake-treegen-textures.mjs', source: 'threejs-tree-gen ' + version, licence: 'MIT, ' + (licence.match(/Copyright[^\n]*/) || [''])[0], bark: [], leaves: [] };

/* -------------------------------------------------------------------------------------------------------------- BARK
 * Their bark map: albedo (sRGB) and a packed map whose first byte is occlusion (cavities, baked by them from the height) and
 * whose fourth is the height. The tile here is colour × part of that occlusion — the engine has no occlusion map, and its
 * photographs carry their furrows' shade in the picture — with the height written beside it as a grey image. */
if (ONLY !== 'leaves') for (const b of BARK) {
  const t0 = Date.now(), m = generateMaps(recipe(b.species, { bark: GREY, barkResolution: TILE, ...b.set }), 'bark'), n = m.albedo.image.width;
  if (n !== TILE) throw new Error(b.id + ': the painter returned ' + n + ' px, not ' + TILE);
  const a = m.albedo.image.data, o = m.orm.image.data, rgb = new Uint8Array(n * n * 3), hgt = new Uint8Array(n * n); let lo = 255, hi = 0; const sum = [0, 0, 0];
  for (let i = 0; i < n * n; i++) { if (o[i * 4 + 3] < lo) lo = o[i * 4 + 3]; if (o[i * 4 + 3] > hi) hi = o[i * 4 + 3]; }
  for (let i = 0; i < n * n; i++) { const ao = 0.45 + 0.55 * o[i * 4] / 255; for (let c = 0; c < 3; c++) { const v = Math.min(255, a[i * 4 + c] * ao); rgb[i * 3 + c] = v; sum[c] += v; } hgt[i] = Math.round((o[i * 4 + 3] - lo) / Math.max(1, hi - lo) * 255); }
  // does it tile? the painters' noise is periodic; measure the seam against the picture's own neighbouring rows and columns
  let seam = 0, inner = 0; for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) { seam += Math.abs(rgb[k * 3 + c] - rgb[((n - 1) * n + k) * 3 + c]) + Math.abs(rgb[k * n * 3 + c] - rgb[(k * n + n - 1) * 3 + c]); inner += Math.abs(rgb[(n * 200 + k) * 3 + c] - rgb[(n * 201 + k) * 3 + c]) + Math.abs(rgb[(k * n + 200) * 3 + c] - rgb[(k * n + 201) * 3 + c]); }
  fs.writeFileSync(path.join(RAW, 'bark_' + b.id + '.png'), png(n, n, rgb, 3)); fs.writeFileSync(path.join(RAW, 'bark_' + b.id + '_h.png'), png(n, n, hgt, 1));
  const p = rules({ species: b.species });
  manifest.bark.push({ id: b.id, from: b.species, family: p.barkType, avg: sum.map((v) => +(v / (n * n) / 255).toFixed(3)), seam: +(seam / Math.max(1, inner)).toFixed(2) });
  console.log(`bark ${b.id.padEnd(11)} ← ${b.species} (${p.barkType})  avg ${manifest.bark.at(-1).avg.join(' ')}  seam/inner ${manifest.bark.at(-1).seam}  ${Date.now() - t0} ms`);
}

/* ------------------------------------------------------------------------------------------------------------ LEAVES
 * Their leaf map is four leaves in a 2 × 2 grid, each running from its stalk (v = 0, the top row here) to its tip. Each is
 * cut out, turned stalk-end down, cropped to its outline and stood at the bottom centre of a cell — the layout of the scanned
 * leaf sheets (textures/leaves_*.png), so the atlas hangs them on its twigs by the same code (veg/atlas.js prepareScans). */
if (ONLY !== 'bark') for (const L of LEAVES) {
  const N = 512, R = recipe(L.species, { ...GREEN, resolution: N, ...(L.set || {}) }), m = generateMaps(R, 'leaf'), a = m.albedo.image.data, n = m.albedo.image.width, q = n / 2;
  // Their map stretches every leaf across its quadrant; the blade's real proportions are in the profile: half its width over its length.
  const p = rules(R), prof = foliageProfile(p), aspect = 2 * (prof.width || 0.3), stalk = prof.petiole ?? 0.069;
  const NC = L.cells || 4, SW = CELL_W * NC, sheet = new Uint8Array(SW * CELL_H * 4); let fill = 0; const boxes = [];
  for (let v = 0; v < NC; v++) {
    const ox = (v % 2) * q, oy = (v >> 1) * q; let x0 = q, x1 = -1, y0 = q, y1 = -1;
    for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) if (a[((oy + y) * n + ox + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error(L.id + ': leaf ' + v + ' is empty');
    // keep the stalk on the cell's centre line: crop symmetrically about the quadrant's middle (where their midrib starts)
    const half = Math.max(q / 2 - x0, x1 + 1 - q / 2); x0 = Math.max(0, Math.round(q / 2 - half)); x1 = Math.min(q - 1, Math.round(q / 2 + half) - 1);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, sy = Math.min((CELL_H - 2) / h, (CELL_W - 4) / (w * aspect)), sx = sy * aspect, dw = Math.max(1, Math.round(w * sx)), dh = Math.max(1, Math.round(h * sy)), dx0 = Math.round((CELL_W - dw) / 2), dy0 = CELL_H - dh;
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) { // a box filter on premultiplied colour; the cell's top row is the TIP (their last row)
      const fx0 = x0 + x / sx, fx1 = x0 + (x + 1) / sx, fy1 = y1 + 1 - y / sy, fy0 = y1 + 1 - (y + 1) / sy; let r = 0, g = 0, bl = 0, al = 0, wt = 0;
      for (let yy = Math.floor(fy0); yy < Math.ceil(fy1); yy++) for (let xx = Math.floor(fx0); xx < Math.ceil(fx1); xx++) {
        const k = (Math.min(yy + 1, fy1) - Math.max(yy, fy0)) * (Math.min(xx + 1, fx1) - Math.max(xx, fx0)); if (k <= 0) continue; wt += k; if (yy < y0 || yy > y1 || xx < x0 || xx > x1) continue;
        const i = ((oy + yy) * n + ox + xx) * 4, A = a[i + 3] / 255 * k; r += a[i] * A; g += a[i + 1] * A; bl += a[i + 2] * A; al += A; }
      const d = ((dy0 + y) * SW + v * CELL_W + dx0 + x) * 4; if (al > 0) { sheet[d] = r / al; sheet[d + 1] = g / al; sheet[d + 2] = bl / al; } sheet[d + 3] = Math.round(al / Math.max(1e-6, wt) * 255);
    }
    fill += dh / CELL_H / NC; boxes.push([dw, dh]);
  }
  fs.writeFileSync(path.join(RAW, 'leaf_' + L.id + '.png'), png(SW, CELL_H, sheet, 4));
  // `blade`: the share of the cell's height that is blade, not stalk (prepareScans sizes a leaf by its blade)
  manifest.leaves.push({ id: L.id, from: L.species, shape: p.shape, form: prof.form || '', cells: NC, blade: +(fill * (1 - stalk)).toFixed(2), aspect: +aspect.toFixed(2), boxes });
  console.log(`leaf ${L.id.padEnd(9)} ← ${L.species} (${p.shape}${prof.form ? ', ' + prof.form : ''})  width/length ${aspect.toFixed(2)}  blade ${manifest.leaves.at(-1).blade}  in cell ${boxes.map((b) => b.join('×')).join(' ')}`);
}
fs.writeFileSync(path.join(RAW, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

/* ------------------------------------------------------------------------------------------- ENCODE INTO THE REPOSITORY
 * Bark: WebP (lossy colour, quality 82; the relief quality 80, grey). Leaves: PNG, as written above (alpha kept exactly). */
if (!arg('no-write', false)) {
  const outB = path.join(ROOT, 'textures', 'bark'), outL = path.join(ROOT, 'textures', 'leaves'); fs.mkdirSync(outB, { recursive: true }); fs.mkdirSync(outL, { recursive: true });
  const py = 'import sys\nfrom PIL import Image\nfor i in range(1, len(sys.argv), 3):\n    im = Image.open(sys.argv[i]); im.load(); im.save(sys.argv[i + 1], "WEBP", quality=int(sys.argv[i + 2]), method=6)\n';
  const jobs = []; for (const b of manifest.bark) jobs.push(path.join(RAW, 'bark_' + b.id + '.png'), path.join(outB, b.id + '.webp'), '82', path.join(RAW, 'bark_' + b.id + '_h.png'), path.join(outB, b.id + '_h.webp'), '80');
  if (jobs.length) execFileSync('python3', ['-I', '-c', py, ...jobs], { stdio: 'inherit' });
  for (const l of manifest.leaves) fs.copyFileSync(path.join(RAW, 'leaf_' + l.id + '.png'), path.join(outL, l.id + '.png'));
  // The bake's own record, kept beside the images (provenance; veg/atlas.js BARK_TILES and LEAF_ART are held to it by test/barktiles.test.js).
  const head = { generated: manifest.generated, source: manifest.source, licence: manifest.licence, painters: 'src/maps.js generateMaps (src/bark.js, src/bark-patterns.js, the leaf painter, src/leaf-design.js)' };
  if (manifest.bark.length) fs.writeFileSync(path.join(outB, 'bake.json'), JSON.stringify({ ...head, size: TILE, tint: GREY, tiles: manifest.bark }, null, 1) + '\n');
  if (manifest.leaves.length) fs.writeFileSync(path.join(outL, 'bake.json'), JSON.stringify({ ...head, cell: [CELL_W, CELL_H], colours: GREEN, sheets: manifest.leaves.map(({ boxes, ...l }) => l) }, null, 1) + '\n');
  let total = 0; for (const d of [outB, outL]) for (const f of fs.readdirSync(d)) total += fs.statSync(path.join(d, f)).size;
  console.log(`wrote ${manifest.bark.length * 2} bark files to ${path.relative(ROOT, outB)}/ and ${manifest.leaves.length} leaf sheets to ${path.relative(ROOT, outL)}/ (${(total / 1024).toFixed(0)} KB in the two folders)`);
}
