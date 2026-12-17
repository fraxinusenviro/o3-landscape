#!/usr/bin/env node
/* tools/import-treegen.mjs — species recipes from TreeGen Studio into this engine's own schema.
 *
 *   node tools/import-treegen.mjs --src <checkout of threejs-tree-gen> [--out veg/species-world.js] [--list] [--only 'Name,Name']
 *
 * Reads the library's species tables AS TEXT (nothing of it is imported or executed, nothing is fetched): the hand-written
 * presets in src/rules.js, the `tree(…)` / `crown(…)` / `canopy(…)` / `palm(…)` tuples under src/plants/, the arboretum rows in
 * src/plants/tree-records.js with the habit archetypes of src/plants/arboretum.js, and the name rows
 * [name, botanical name, category, regions, habitats, traits]. Each recipe it can represent is TRANSLATED into a preset of
 * veg/trees.js's schema — one generator, our levels of detail, editable in the Vegetation Lab — and written to
 * veg/species-world.js with a sidecar report (veg/species-world.report.json: what was imported, what was skipped and why, and
 * how the species both libraries have compare).
 *
 * The translation starts from the hand-tuned species the recipe most resembles (its `lookalike`: a spruce from our spruces,
 * a five-needle pine from white pine, an opposite-leaved broadleaf from sugar maple …) and lays the recipe's own measurements
 * over it: height, girth, where the crown starts, how wide it is, its outline (their five radii become crown.shape 'table'),
 * how steeply the limbs rise, how many there are, how crooked and how drooping, the leaf (form → one of our painted sprays,
 * size, colour) and the bark (family → one of our bark layers, with the recipe's colour as its tint).
 *
 * Source: TreeGen Studio (threejs-tree-gen), MIT License, Copyright (c) 2026 SamG-Coder and contributors. The generated file
 * carries that notice. Region tags are the words in the library's own name rows (not its Kew-derived country ranges).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(HERE, '..');
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SRC = arg('--src', process.env.TREEGEN_SRC), OUT = path.resolve(REPO, arg('--out', 'veg/species-world.js')), LIST = args.includes('--list');
// --only 'Name,Name': translate just these (to try a change of the mapping on a few species; write them with --out elsewhere)
const ONLY = arg('--only', '') ? new Set(arg('--only', '').split(',').map((s) => s.trim())) : null;
if (!SRC || !fs.existsSync(path.join(SRC, 'src/rules.js'))) { console.error('usage: node tools/import-treegen.mjs --src <checkout of threejs-tree-gen>'); process.exit(2); }
const read = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
const pkg = JSON.parse(read('package.json')), VERSION = pkg.version;
const licence = read('LICENSE').split('\n').find((l) => /^Copyright/.test(l)).trim();

/* ------------------------------------------------------------------------------------------------ reading their tables */
// Never read: studies, the editor's prompt files and images (not needed, and not ours to take).
const skipDir = (p) => /(^|\/)(studies|editor)(\/|$)/.test(p);
function walk(dir, out = []) { for (const e of fs.readdirSync(path.join(SRC, dir), { withFileTypes: true })) { const rel = dir + '/' + e.name; if (skipDir(rel)) continue; if (e.isDirectory()) walk(rel, out); else if (/\.js$/.test(e.name)) out.push(rel); } return out; }
const plantFiles = walk('src/plants').sort();
const NUM = '-?(?:\\d+\\.?\\d*|\\.\\d+)', STR = `(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`, HEX = `['"](#[0-9a-fA-F]{6})['"]`;
const nums = (s) => s.split(',').map((x) => parseFloat(x));
const KEY = `(?:'((?:[^'\\\\]|\\\\.)+)'|"([^"]+)"|([A-Za-zÀ-ÿ][\\wÀ-ÿ]*))`;

// [name, latin, category, regions, habitats, traits]
const names = new Map();
function readNameRows(text) {
  const re = new RegExp(`\\[\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,?\\s*\\]`, 'g'); let m;
  while ((m = re.exec(text))) { const f = []; for (let i = 1; i < 13; i += 2) f.push((m[i] ?? m[i + 1] ?? '').replace(/\\'/g, "'")); if (!/^[A-Z]/.test(f[2]) || / /.test(f[2])) continue; if (!names.has(f[0])) names.set(f[0], { name: f[0], latin: f[1], category: f[2], regions: f[3], habitats: f[4], traits: f[5] }); }
}
// tree(seed, [10 numbers], [shape, leafSize, density, leaf, tips], [barkType, bark, ridges, barkScale, lichen])
const TRIPLE = new RegExp(`\\[\\s*(${NUM}(?:\\s*,\\s*${NUM}){9})\\s*,?\\s*\\]\\s*,\\s*\\[\\s*['"](\\w+)['"]\\s*,\\s*(${NUM})\\s*,\\s*(${NUM})\\s*,\\s*${HEX}\\s*,\\s*${HEX}\\s*,?\\s*\\]\\s*,\\s*\\[\\s*['"](\\w+)['"]\\s*,\\s*${HEX}\\s*,\\s*(${NUM})\\s*,\\s*(${NUM})\\s*,\\s*(${NUM})\\s*,?\\s*\\]`, 'g');
const CROWN = `crown\\(\\s*(${NUM})\\s*,\\s*\\[\\s*(${NUM}(?:\\s*,\\s*${NUM}){4})\\s*\\]\\s*,\\s*(${NUM})\\s*,\\s*(${NUM})\\s*(?:,\\s*(true|false)\\s*)?(?:,\\s*(${NUM})\\s*)?\\)`;
const crownOf = (m, o = 0) => ({ stem: +m[o + 1], widths: nums(m[o + 2]), arch: +m[o + 3], forkLift: +m[o + 4], spire: m[o + 5] === 'true', tiers: m[o + 6] ? +m[o + 6] : 0 });
const recipeOf = (m) => { const a = nums(m[1]); return { height: a[0], radius: a[1], start: a[2], spread: a[3], lift: a[4], branches: a[5], forks: a[6], bend: a[7], twist: a[8], droop: a[9], shape: m[2], leafSize: +m[3], density: +m[4], leaf: m[5], tips: m[6], barkType: m[7], bark: m[8], ridges: +m[9], barkScale: +m[10], lichen: +m[11] }; };
// The leaf profile that follows a recipe: simple(w, 'form', …), pinnate(…), spray(…), or an object with fingers / lobes.
function leafFormIn(text) {
  let m = /simple\(\s*[\d.]+\s*,\s*['"](\w+)['"]/.exec(text); if (m) return m[1];
  if (/pinnate\(/.test(text)) return /twice|divided/.test(text) ? 'twice' : 'compound';
  if (/fingers\s*:/.test(text)) return 'palmate';
  if (/lobes\s*:/.test(text)) return /pointed\s*:\s*true/.test(text) ? 'pointedOak' : 'lobed';
  if (/spray\(/.test(text)) return 'spray';
  return '';
}
const records = new Map(), crowns = new Map(), leafForms = new Map();
const put = (name, rec) => { if (!records.has(name)) records.set(name, rec); };
function readTuples(file, text) {
  // name: crown(…) and name: simple(…) tables
  let m; const cre = new RegExp(`${KEY}\\s*:\\s*${CROWN}`, 'g');
  while ((m = cre.exec(text))) { const n = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"); if (!crowns.has(n)) crowns.set(n, crownOf(m, 3)); }
  const lre = new RegExp(`${KEY}\\s*:\\s*(\\{?[^\\n]*?(?:simple|pinnate|spray)\\([^\\n]*)`, 'g');
  while ((m = lre.exec(text))) { const n = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"), f = leafFormIn(m[4]); if (f && !leafForms.has(n)) leafForms.set(n, f); }
  TRIPLE.lastIndex = 0;
  while ((m = TRIPLE.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 900), m.index), after = text.slice(m.index + m[0].length, m.index + m[0].length + 700), rec = { recipe: recipeOf(m), file };
    let name = null, k;
    if ((k = new RegExp(`${KEY}\\s*:\\s*tree\\(\\s*\\d+\\s*,\\s*$`).exec(before))) name = (k[1] ?? k[2] ?? k[3]).replace(/\\'/g, "'");
    else if (/(canopy\(\s*['"]\w+['"]\s*,|palm\()\s*$/.test(before)) {
      const all = [...before.matchAll(new RegExp(`plant\\(\\s*(\\d+)\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}\\s*,\\s*${STR}`, 'g'))], p = all[all.length - 1];
      if (p) { const f = []; for (let i = 2; i < 12; i += 2) f.push((p[i] ?? p[i + 1]).replace(/\\'/g, "'")); name = f[0]; const palm = /palm\(\s*$/.test(before);
        if (!names.has(name)) names.set(name, { name, latin: f[1], category: palm ? 'Palm' : /canopy\(\s*['"](\w+)['"]/.exec(before.slice(-40))?.[1] || 'Broadleaf', regions: '', habitats: f[3], traits: f[4], place: f[2] });
        if (palm) { rec.palm = true; const pa = new RegExp(`^\\s*,\\s*(?:(${NUM})|['"](\\w+)['"]|[^,\\[]*?)\\s*,\\s*\\[\\s*(${NUM}(?:\\s*,\\s*${NUM})*)\\s*\\]`).exec(after); if (pa) { const a = nums(pa[3]); rec.frond = { feather: true, low: a[0], high: a[1], arch: a[2], start: a[3], pitch: a[4], scatter: a[5], stalk: a[6], canes: a[7] || 0 }; } else rec.frond = { feather: false }; }
      }
    } else if (/tree\(\s*\d+\s*,\s*$/.test(before)) { // specimens: [[name row], tree(…), crown(…), profile, {…}]
      const all = [...before.matchAll(new RegExp(`\\[\\s*\\[\\s*${STR}`, 'g'))], p = all[all.length - 1]; if (p) name = (p[1] ?? p[2]).replace(/\\'/g, "'");
    }
    if (!name) continue;
    const c = new RegExp(`^\\s*\\)?\\s*,\\s*${CROWN}`).exec(after); if (c) rec.crown = crownOf(c);
    const lf = leafFormIn(after.split(/\n\s*(?:plant\(|\[\[)/)[0].slice(0, 400)); if (lf) rec.leafForm = lf;
    put(name, rec);
  }
}
// The hand-written presets of rules.js: `  Name: {` … `  },` blocks of scalar properties, over `base`.
function readRules(text) {
  const scal = (body) => { const o = {}; for (const m of body.matchAll(/^\s{4}(\w+):\s*(?:(-?[\d.]+)|'([^']*)'|(true|false)),?\s*$/gm)) o[m[1]] = m[2] != null ? +m[2] : m[3] != null ? m[3] : m[4] === 'true'; return o; };
  const b = /const base = \{([\s\S]*?)\n\}/.exec(text), base = {}; for (const m of b[1].matchAll(/^\s{2}(\w+):\s*(?:(-?[\d.]+)|'([^']*)'),?\s*$/gm)) base[m[1]] = m[2] != null ? +m[2] : m[3];
  const start = text.indexOf('export const presets = {'), body = text.slice(start), re = new RegExp(`^  ${KEY}: \\{\\n([\\s\\S]*?)\\n  \\},`, 'gm'); let m; const out = [];
  while ((m = re.exec(body))) { const n = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"), o = scal(m[4]); if (o.height == null && o.shape == null) continue; out.push([n, Object.assign({}, base, o), Object.keys(o)]); }
  return { base, out };
}
// The arboretum: 19-column rows and sixteen habit archetypes (the arithmetic is arboretum.js's, re-stated here).
function readArboretum() {
  const habits = {}; for (const m of read('src/plants/arboretum.js').matchAll(/^\s(\w+):\[([\d.]+),\[([^\]]+)\],([^\]]+)\],?$/gm)) { const r = nums(m[4]); habits[m[1]] = { stem: +m[2], widths: nums(m[3]), arch: r[0], forkLift: r[1], lift: r[2], bend: r[3], droop: r[4], density: r[5], forks: r[6], tiers: r[7] || 0 }; }
  const conifers = new Set(['needle', 'pine', 'scale', 'cedar']), smooth = new Set(['fine', 'smooth', 'satin', 'spotted', 'scribbly', 'lenticel', 'lace']), rows = [];
  let section = ''; const lines = read('src/plants/tree-records.js').split('\n');
  for (const line of lines) {
    const s = /^\s*\/\/\s*(.+)$/.exec(line); if (s) { section = s[1]; continue; }
    if (!/^\s*\["/.test(line)) continue;
    const row = JSON.parse(line.trim().replace(/,\s*$/, '')); if (row.length !== 19) continue;
    const [name, latin, region, habitat, habit, height, radius, start, spread, branches, bark, tint, form, width, n, m, size, leaf, features] = row, h = habits[habit]; if (!h) continue;
    const conifer = conifers.has(form), spire = ['cone', 'spire', 'plume'].includes(habit), flowering = features.split(' ').includes('flowering');
    const reach = h.widths.map((w, i) => w * (1 + (i - 2) * (0.003 * (start - 26) - 0.04 * (radius / height - 2))));
    const narrow = width < 170 && size <= 23 && !conifer, short = conifer && size <= 21, fill = short || narrow;
    const tips = features.includes('silver') ? '#c3d4ba' : features.includes('bronze') ? '#c98457' : conifer ? '#8bb46a' : features.includes('evergreen') ? '#9eb85e' : '#bfd765';
    const shape = ({ maple: 'maple', star: 'star', rounded: 'oak', pointedOak: 'oak', pine: 'pine', needle: 'needle', cedar: 'needle', scale: 'scale', compound: 'compound', even: 'compound', twice: 'compound', palmate: 'palmate', gum: 'lance', strap: 'lance', lance: 'lance', tulip: 'tulip', round: 'round' })[form] || 'oval';
    rows.push({ name, section, rec: { file: 'src/plants/tree-records.js', arboretum: true, leafForm: form, lobes: n, needles: m,
      recipe: { height, radius: radius / 100, start: start / 100, spread: spread / 100, lift: h.lift, branches, forks: fill ? Math.min(10, h.forks + 1) : h.forks, bend: h.bend, twist: 0.27 + h.bend * 0.67, droop: h.droop, shape, leafSize: (size + (short ? 4 : narrow ? 5 : 0)) / 100, density: fill ? Math.min(1.73, h.density * 1.23) : h.density, leaf, tips, barkType: bark, bark: tint, ridges: smooth.has(bark) ? 0.61 : 1.31, barkScale: Math.min(1.55, 0.54 + radius / 84), lichen: 0.26 },
      crown: { stem: h.stem, widths: reach, arch: h.arch, forkLift: h.forkLift, spire, tiers: h.tiers } },
    meta: { name, latin, category: conifer ? 'Conifer' : flowering ? 'Flowering' : 'Broadleaf', regions: region, habitats: habitat, traits: features + ' ' + habit } });
  }
  return rows;
}

// Presets written out as objects: plants/canopy.js (`Name: { height: …, shape: … }`) and plants/woodlands.js
// (`Name: { tags: [latin, category, regions, habitats, traits], crown: { stem, widths, arch, forkLift }, recipe: { … } }`).
function readObjects(file, text, base) {
  const scal = (body) => { const o = {}; for (const m of body.matchAll(/^\s+(\w+):\s*(?:(-?[\d.]+)|'([^']*)'|(true|false)),?\s*$/gm)) o[m[1]] = m[2] != null ? +m[2] : m[3] != null ? m[3] : m[4] === 'true'; return o; };
  const re = new RegExp(`^  ${KEY}: \\{\\n([\\s\\S]*?)\\n  \\},`, 'gm'); let m;
  while ((m = re.exec(text))) {
    const n = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"), body = m[4], rc = /recipe:\s*\{([\s\S]*?)\n\s{4}\}/.exec(body), o = scal(rc ? rc[1] : body);
    if (o.height == null || o.radius == null) continue;
    const rec = { file, recipe: Object.assign({}, base, o), hand: true, own: Object.keys(o) };
    const c = /crown:\s*\{\s*stem:\s*([\d.]+)\s*,\s*widths:\s*\[([^\]]+)\]\s*,\s*arch:\s*(-?[\d.]+)\s*,\s*forkLift:\s*([\d.]+)/.exec(body); if (c) rec.crown = { stem: +c[1], widths: nums(c[2]), arch: +c[3], forkLift: +c[4], spire: /spire:\s*true/.test(body), tiers: 0 };
    const tg = /tags:\s*\[([\s\S]*?)\]/.exec(body); if (tg) { const f = [...tg[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((q) => q[1]); if (f.length >= 5 && !names.has(n)) names.set(n, { name: n, latin: f[0], category: f[1], regions: f[2], habitats: f[3], traits: f[4] }); }
    const lf = leafFormIn(body); if (lf) rec.leafForm = lf;
    put(n, rec);
  }
}
readNameRows(read('src/catalog.js')); for (const f of plantFiles) readNameRows(read(f));
for (const f of plantFiles) if (f !== 'src/plants/tree-records.js') readTuples(f, read(f));
const rules = readRules(read('src/rules.js'));
for (const f of ['src/plants/woodlands.js', 'src/plants/canopy.js']) readObjects(f, read(f), rules.base);
// The hand-written presets win over a tuple of the same name only where there is no tuple (the tuples carry crowns).
for (const [n, o, own] of rules.out) if (!records.has(n)) records.set(n, { file: 'src/rules.js', recipe: o, hand: true, own });
const arb = readArboretum(); for (const r of arb) { if (!records.has(r.name)) records.set(r.name, r.rec); if (!names.has(r.name)) names.set(r.name, r.meta); }
for (const [n, r] of records) { if (!r.crown && crowns.has(n)) r.crown = crowns.get(n); if (!r.leafForm && leafForms.has(n)) r.leafForm = leafForms.get(n); r.section = (arb.find((a) => a.name === n) || {}).section || ''; }



/* ------------------------------------------------------------------------------------------------ translating a recipe */
const T = require(path.join(REPO, 'veg/trees.js')), HAND = T.TREE_PRESETS, VA = require(path.join(REPO, 'veg/atlas.js'));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const copy = (o) => JSON.parse(JSON.stringify(o));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), mul = (a, k) => a.map((v) => v * k), col = (a) => a.map((v) => r2(clamp(v, 0, 1)));
const hue = (c) => { const mx = Math.max(...c), mn = Math.min(...c), d = mx - mn; if (d < 1e-4) return -1; const h = mx === c[0] ? ((c[1] - c[2]) / d) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4; return (h * 60 + 360) % 360; };
const slug = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 't$1');

// The species both libraries have, by botanical name: these are not imported (ours are hand-tuned); they CALIBRATE the mapping.
const CALIBRATION = { 'Picea rubens': 'rspruce', 'Picea glauca': 'wspruce', 'Picea mariana': 'bspruce', 'Abies balsamea': 'bfir', 'Pinus strobus': 'wpine', 'Pinus resinosa': 'rpine', 'Pinus banksiana': 'jpine',
  'Tsuga canadensis': 'hemlock', 'Larix laricina': 'tamarack', 'Acer saccharum': 'smaple', 'Acer rubrum': 'rmaple', 'Betula alleghaniensis': 'ybirch', 'Betula papyrifera': 'wbirch' };
// In both libraries but not comparable: theirs is grown by code of its own (prop roots; a ribbed column), not from the table.
const SHARED_BESPOKE = { 'Rhizophora mangle': 'mangrove', 'Carnegiea gigantea': 'saguaro' };
/* What the mapping's constants are fitted to (see fit(), below): our hand preset against their recipe, for the shared species.
 *   dbh         = K.dbh × radius                    (their `radius` is the stem's radius at its foot; fitted to ours grown in the open)
 *   crown.width = K.width[type] × 2 × spread        (their spread is the crown's radius over the height, open-grown)
 *   crown.base  = start + K.base[type]              (ours are stand-grown: the live crown starts higher) */
const K = { dbh: 1, width: { conifer: 0.75, broadleaf: 0.65 }, base: { conifer: 0.1, broadleaf: 0.12 } };

// Their leaf form → one of our painted sprays (veg/atlas.js) and the size a leaf of theirs is in ours: [atlas, our leaf, their leafSize].
const LEAF = {
  maple: ['maple', 0.11, 0.215], maple3: ['redmaple', 0.09, 0.2], star: ['maple', 0.1, 0.2], tulip: ['maple', 0.11, 0.22],
  oak: ['oak', 0.11, 0.2], pointedOak: ['redoak', 0.115, 0.2], compound: ['ash', 0.1, 0.33], lance: ['willow', 0.085, 0.22],
  round: ['round', 0.075, 0.18], palmate: ['palmate', 0.11, 0.3], oval: ['birch', 0.08, 0.17],
  // the atlas's fourth row (baked leaves, textures/leaves/): the elm's toothed oval, an entire ellipse, the tulip tree's leaf, the ginkgo's fan
  elm: ['elm', 0.11, 0.2], entire: ['magnolia', 0.13, 0.225], tulip: ['tulip', 0.12, 0.2], ginkgo: ['ginkgo', 0.1, 0.18],
};
const FORM = { maple: 'maple', star: 'star', tulip: 'tulip', fan: 'ginkgo', rounded: 'oak', lobed: 'oak', oak: 'oak', pointedOak: 'pointedOak', compound: 'compound', even: 'compound', twice: 'compound', palmate: 'palmate',
  lance: 'lance', strap: 'lance', gum: 'lance', round: 'round', cordate: 'round', triangle: 'round', diamond: 'round', redbud: 'round', seagrape: 'round',
  oval: 'oval', ovate: 'oval', obovate: 'oval', oblong: 'entire', ellipse: 'entire', pointed: 'oval', elm: 'elm', hackberry: 'elm', chestnut: 'elm', spoon: 'oval', mixed: 'oval', fiddle: 'oval', bilobed: 'round', magnolia: 'entire', apple: 'oval', citrus: 'entire', bloom: 'oval' };
const UNSUPPORTED_SHAPE = { brush: 'bottlebrush flower spikes', raceme: 'hanging flower racemes', wattle: 'wattle phyllodes and blossom', flame: 'flame-tree blossom crown', floss: 'floss-silk blossom', sword: 'sword-leaved rosettes',
  silk: 'silk-tree blossom', succulent: 'succulent rosettes', fern: 'tree-fern fronds', firebush: 'firebush blossom', rhododendron: 'rhododendron trusses', paddle: 'paddle leaves (traveller’s tree)', spray: 'no leaf form given' };
const BESPOKE = [[/baobab|bottle tree|pachypodium|silk floss|kapok|ceiba|tualang/i, 'a swollen or buttressed stem grown by code of its own'], [/banyan|\bfig\b|strangler/i, 'aerial roots and a spreading fig habit grown by code of its own'],
  [/mangrove/i, 'prop roots grown by code of its own'], [/tree fern|joshua|quiver|dragon|cabbage tree|traveller|yucca|pandan|bamboo|cactus|saguaro|aloe|protea/i, 'a rosette or monocot habit grown by code of its own'],
  [/monkey puzzle|norfolk island pine|paran. pine|bunya|wollemi|kauri|araucaria|podocarp|yellowwood/i, 'an araucarian or podocarp foliage we have no picture for']];
const GENUS_OPPOSITE = /^(Acer|Fraxinus|Cornus|Aesculus|Catalpa|Paulownia|Syringa|Viburnum|Olea|Ligustrum|Phellodendron|Tabebuia|Handroanthus|Jacaranda)$/;
/* Needle length (mm) by species, from TreeGen Studio's pine shoots (src/pine.js `reach`; MIT, © 2026 SamG-Coder and contributors):
 * the brush a pine is drawn with (veg/atlas.js NEEDLE_BRUSHES) and how big — a long-needled pine (≥ 80 mm: red, ponderosa,
 * loblolly, pitch, Austrian) takes the long brush, a short-needled one (jack, lodgepole, Scots) the short, a five-needle pine the
 * soft plume — and `foliage.needle`, which sizes the brush. */
const NEEDLE_MM = { 'Scots Pine': 52, 'Italian Stone Pine': 125, 'Eastern White Pine': 90, 'Japanese Black Pine': 103, 'Jack Pine': 34, 'Great Basin Bristlecone Pine': 24,
  'Swiss Stone Pine': 72, 'Mexican Blue Pine': 83, 'Mexican Weeping Pine': 190, 'Maritime Pine': 165, 'Aleppo Pine': 87, 'Gray Pine': 240, 'Longleaf Pine': 310, 'Ponderosa Pine': 180,
  'Himalayan Blue Pine': 140, 'Lacebark Pine': 76, 'Radiata Pine': 121, 'Lodgepole Pine': 53, 'Sugar Pine': 82, 'Jeffrey Pine': 178, 'Coulter Pine': 210, 'Torrey Pine': 242,
  'Knobcone Pine': 116, 'Bishop Pine': 110, 'Western White Pine': 82, 'Whitebark Pine': 58, 'Limber Pine': 57, 'Rocky Mountain Bristlecone Pine': 28, 'Two-needle Pinyon': 39,
  'Loblolly Pine': 174, 'Slash Pine': 228, 'Shortleaf Pine': 94, 'Pitch Pine': 98, 'Red Pine': 135, 'Virginia Pine': 53, 'Austrian Pine': 130, 'Mountain Pine': 54,
  'Canary Island Pine': 253, 'Turkish Pine': 125, 'Japanese Red Pine': 93, 'Japanese White Pine': 48, 'Chinese Pine': 126, 'Korean Pine': 94, 'Chir Pine': 255, 'Dwarf Stone Pine': 55 };
const ROUND_HEAD = /^Pinus sylvestris\b/;
const FIVE_NEEDLE = /^Pinus (strobus|monticola|lambertiana|flexilis|albicaulis|cembra|koraiensis|parviflora|wallichiana|aristata|longaeva|peuce|armandii|ayacahuite|pumila|sibirica)\b/;
const NS_CODE = { 'Fagus grandifolia': 'BE', 'Quercus rubra': 'RO', 'Populus tremuloides': 'TA', 'Populus grandidentata': 'LA', 'Fraxinus americana': 'WA', 'Fraxinus nigra': 'BA', 'Thuja occidentalis': 'EC', 'Acer pensylvanicum': 'MM',
  'Sorbus americana': 'AS', 'Betula populifolia': 'GB', 'Populus balsamifera': 'BP', 'Ostrya virginiana': 'IW' }; // Nova Scotia forest-inventory codes (gis.js NS_SPECIES)
// The Acadian / north-eastern additions asked for first, by botanical name.
const ACADIAN = new Set(['Fagus grandifolia', 'Quercus rubra', 'Populus tremuloides', 'Populus grandidentata', 'Fraxinus americana', 'Fraxinus nigra', 'Thuja occidentalis', 'Acer pensylvanicum', 'Sorbus americana', 'Betula populifolia',
  'Populus balsamifera', 'Ulmus americana', 'Prunus serotina', 'Ostrya virginiana', 'Acer spicatum', 'Betula cordifolia', 'Betula lenta', 'Juglans cinerea', 'Tilia americana', 'Quercus alba', 'Quercus macrocarpa', 'Carya ovata', 'Fraxinus pennsylvanica', 'Nyssa sylvatica', 'Pinus rigida', 'Carpinus caroliniana', 'Amelanchier', 'Sassafras albidum']);
const AUTUMN = [[/^Acer/, [[0.80, 0.30, 0.06], [0.95, 0.60, 0.12]]], [/^Quercus/, [[0.52, 0.22, 0.08], [0.74, 0.42, 0.14]]], [/^(Fagus|Carpinus|Ostrya|Castanea|Nothofagus|Zelkova)/, [[0.62, 0.40, 0.10], [0.84, 0.62, 0.22]]],
  [/^(Prunus|Sorbus|Cornus|Nyssa|Liquidambar|Rhus|Oxydendrum|Amelanchier|Malus|Pyrus|Sassafras|Parrotia)/, [[0.60, 0.12, 0.06], [0.86, 0.34, 0.10]]],
  [/^(Betula|Populus|Fraxinus|Ulmus|Tilia|Carya|Juglans|Ginkgo|Liriodendron|Larix|Salix|Gleditsia|Robinia|Celtis|Alnus|Metasequoia|Taxodium|Pseudolarix)/, [[0.74, 0.58, 0.10], [0.93, 0.80, 0.26]]]];
const AUTUMN_DEFAULT = [[0.62, 0.48, 0.12], [0.84, 0.70, 0.26]], GREEN = [0.27, 0.42, 0.18], GREEN_TIPS = [0.62, 0.74, 0.34];
/* Their bark family → our bark layer, and the tint that gives the recipe's colour on it (tint = colour ÷ the layer's average).
 * The explorer has seven layers of its own (app.js: 0 spruce, 1 maple, 2 dead, 3 birch, 4 smooth, 5 rock, 6 yellow birch); the
 * rest are tiles baked from their own bark painter, one per family (veg/atlas.js BARK_TILES, tools/bake-treegen-textures.mjs).
 * A recipe's family is its tuple's `barkType`, or the finish family their src/plants/finishes.js files the species under
 * (read as text: `family: 'Name|Name|…'`), which is what their generator paints it with. */
const BARK_AVG = { 0: [0.36, 0.3, 0.27], 1: [0.48, 0.46, 0.42], 3: [0.86, 0.86, 0.84], 4: [0.55, 0.54, 0.52], 6: [0.72, 0.59, 0.34] };
for (const t of VA.BARK_TILES) BARK_AVG[t.layer] = t.avg;
const BARK_FAMILY = { furrowed: 'furrowed', plate: 'plate', scaly: 'scaly', smooth: 'smoothbark', fine: 'smoothbark', lenticel: 'lenticel', satin: 'lenticel', spotted: 'lenticel', shaggy: 'shaggy', fibrous: 'fibrous', stringybark: 'fibrous',
  ringed: 'ringed', mottled: 'mottled', lace: 'mottled', rainbow: 'mottled', scribbly: 'mottled', cork: 'cork', box: 'cork', ironbark: 'cork', reticulate: 'reticulate', diamond: 'reticulate', block: 'block', scroll: 'ybirch', ribbon: 'ybirch' };
const FINISH = new Map();
{ const text = read('src/plants/finishes.js'), a = text.indexOf('const families = {'), body = a < 0 ? '' : text.slice(a, text.indexOf('\n}', a)), re = new RegExp(`(\\w+):\\s*${STR}`, 'g'); let m;
  while ((m = re.exec(body))) for (const n of (m[2] ?? m[3] ?? '').replace(/\\'/g, "'").split('|')) if (n) FINISH.set(n, m[1]); }
const STRINGY = /^(Thuja|Chamaecyparis|Cupressus|Juniperus|Calocedrus|Cryptomeria|Sequoia|Sequoiadendron|Metasequoia|Taxodium|Platycladus|Hesperocyparis|Xanthocyparis|Cupressocyparis|Thujopsis|Cunninghamia)$/;
function barkOf(R, conifer, name, genus) {
  const c = hex(R.bark), light = (c[0] + c[1] + c[2]) / 3; let t = FINISH.get(name) || R.barkType;
  if (t === 'furrowed' && STRINGY.test(genus || '')) t = 'fibrous'; // the cypress family's bark is furrowed in soft, stringy strips
  // paper: a white or a bronze birch (painted layers); a fir's smooth skin keeps the fir photograph; an unknown family the spruce or maple photograph
  const id = t === 'paper' ? (light > 0.62 ? 'birch' : 'ybirch') : conifer && (t === 'smooth' || t === 'fine') ? 'smooth' : BARK_FAMILY[t] || (conifer ? 'spruce' : 'maple');
  const layer = VA.barkLayerOf(id), avg = BARK_AVG[layer];
  return { layer, tint: c.map((v, i) => r2(clamp(v / avg[i], 0.35, 1.5))), color: col(c) };
}
function colorsOf(R, meta, conifer, deciduous) {
  let leaf = hex(R.leaf), tips = hex(R.tips), note = null; const h = hue(leaf), ht = hue(tips);
  // A recipe drawn in blossom or in autumn colour: its leaf is not a summer green. Summer is then a plain green, and the colour it was drawn in is its autumn's.
  const off = h < 50 || h > 175; let autumn = null;
  if (off) { note = 'drawn ' + (/flower|bloom/i.test(meta.traits + meta.category) ? 'in blossom' : 'in autumn colour') + ' in the source: summer is a plain green here'; if (deciduous && !/flower/i.test(meta.traits)) autumn = [mul(leaf, 0.85), mix(leaf, [1, 0.9, 0.4], 0.25)]; leaf = GREEN; tips = GREEN_TIPS; }
  else if (ht >= 0 && (ht < 45 || ht > 185)) tips = mix(leaf, [0.75, 0.85, 0.45], 0.5); // tips in flower colour
  // A glaucous conifer (blue spruce, blue Atlas cedar, the silver firs) is pale all through: its waxy bloom lights even the shaded inner
  // needles, so the shade end of its ramp is lifted and the light end leans to the silvery tips (the dark ramp made a blue spruce black).
  const glaucous = conifer && / (silver|blue|glaucous) /.test(' ' + (meta.traits || '') + ' ');
  const summer = glaucous ? [mul(leaf, 0.82), mix(leaf, tips, 0.42)] : [mul(leaf, 0.62), mul(mix(leaf, tips, 0.2), 1.0)], spring = [mul(mix(leaf, tips, 0.3), 0.8), mix(leaf, tips, 0.65)];
  if (!autumn) autumn = deciduous ? (AUTUMN.find((a) => a[0].test(meta.latin)) || [0, AUTUMN_DEFAULT])[1] : [mul(summer[0], 0.98), mul(summer[1], 0.96)];
  return { colors: { summer: summer.map(col), autumn: autumn.map(col), spring: spring.map(col) }, note };
}
const stagesOf = (h) => ({ sapling: [r2(Math.min(1.2, h * 0.08)), r2(clamp(h * 0.16, 1.5, 3.5))], juvenile: [r2(h * 0.27), r2(h * 0.56)], mature: [r2(h * 0.85), r2(h * 1.15)], senescent: [r2(h * 0.95), r2(h * 1.25)] });
// crown.shape 'table': their five radii (first branch tier to the tip), scaled so the widest is 1.
const tableOf = (cr) => { const mx = Math.max(...cr.widths); return cr.widths.map((w) => r2(clamp(w / mx, 0.02, 1))); };

/* Buttress ridges and surface roots (trunk.buttresses / buttress / buttressHeight / roots / rootLength in veg/trees.js, which
 * grows them in with the tree's age). From the recipe's own hints where it has them — `surfaceRoots`, a strong `flare` written
 * for the species — and otherwise by what the tree is: the large broadleaves that stand on root swellings when old (beech, oaks,
 * elms, planes, limes, chestnuts, sugar, silver and sycamore maple …), and the swamp and giant conifers with fluted, buttressed
 * boles (bald cypress, dawn redwood, redwoods, western red cedar). Small and slender trees get none. The look-alike's own are
 * dropped first: a preset copied from sugar maple must not inherit its roots. */
const ROOTED = /^(Fagus|Quercus|Ulmus|Platanus|Tilia|Castanea|Aesculus|Zelkova|Liriodendron|Juglans|Carya|Celtis|Nothofagus|Liquidambar|Acer (saccharum|saccharinum|pseudoplatanus|macrophyllum|platanoides))\b/;
const FLUTED = /^(Taxodium|Metasequoia|Glyptostrobus|Sequoia|Sequoiadendron|Thuja plicata|Nyssa aquatica)\b/;
function rootsOf(P, rec, latin, h, notes) {
  const R = rec.recipe, t = P.trunk, own = rec.own || []; for (const k of ['buttresses', 'buttress', 'buttressHeight', 'roots', 'rootLength']) delete t[k];
  if (h < 10 || t.dbh < 0.32) return;
  const sr = +R.surfaceRoots || 0, flare = own.includes('flare') ? +R.flare : 0, big = clamp((t.dbh - 0.3) / 0.6, 0, 1);
  if (FLUTED.test(latin)) {
    // a fluted bole: many ridges running a few metres up a strongly flared base
    Object.assign(t, { flare: r2(Math.max(t.flare || 0, 0.42)), buttresses: 8, buttress: r2(0.32 + 0.2 * big), buttressHeight: r2(clamp(t.dbh * 3.2, 1, 3.2)) });
    if (!/^(Taxodium|Nyssa)/.test(latin)) t.buttresses = 6; // (the swamp trees' bases are many-ridged cones; the redwoods' fewer, broader)
    notes.push('fluted, buttressed bole');
  } else if (ROOTED.test(latin) || sr > 0.2 || flare >= 0.75) {
    const k = clamp(0.5 * big + 0.5 * sr + (flare >= 0.75 ? 0.25 : 0), 0.15, 1);
    Object.assign(t, { buttresses: big > 0.5 ? 5 : 4, buttress: r2(0.18 + 0.22 * k), roots: 3 + Math.round(2 * Math.max(big, sr)), rootLength: r2(clamp(t.dbh * (1.4 + 1.2 * k), 0.6, 2.6)) });
    notes.push('buttress roots when old');
  }
}
/** One recipe into a preset of our schema. Returns { preset, meta, notes } or { skip: reason }. */
function translate(name, rec, meta) {
  const R = rec.recipe, latin = meta.latin || '', genus = latin.split(' ')[0], traits = ' ' + (meta.traits || '') + ' ', notes = [];
  for (const [re, why] of BESPOKE) if (re.test(name) || re.test(latin)) return { skip: why };
  if (rec.palm || meta.category === 'Palm' || ['frond', 'fan', 'pleated'].includes(R.shape) && latin !== 'Ginkgo biloba') return translatePalm(name, rec, meta); // a ginkgo's leaf is a fan, but it is no palm
  if (UNSUPPORTED_SHAPE[R.shape]) return { skip: 'leaf form not represented: ' + UNSUPPORTED_SHAPE[R.shape] };
  const conifer = meta.category === 'Conifer' || ['needle', 'pine', 'scale'].includes(R.shape), h = clamp(R.height, 2.5, 34);
  if (meta.category === 'Fern' || meta.category === 'Shrub') return { skip: 'not a tree' };
  if (R.height < 2.5) return { skip: 'under 2.5 m: a shrub in our terms' };
  const deciduous = / deciduous /.test(traits) || (!/ evergreen /.test(traits) && !conifer && !/tropical|rainforest/.test(meta.habitats || ''));
  let P, lookalike, cr = rec.crown;
  /* Their tree is OPEN-GROWN, as a specimen stands in a garden or a scene: the crown begins where their `start` puts the first
   * limb and is as wide as their limbs reach (spread × the widest of the habit's five reaches, to either side). The first
   * translation fitted both to our forest-grown hand species (base + 0.12, 0.65 of the width) and every import came out a
   * pole with a small ball on it. K.dbh is still fitted (a stem's girth does not depend on its neighbours). */
  const reachMax = cr && cr.widths ? Math.max(...cr.widths) : 1;
  const dims = (type) => ({ dbh: r3(clamp(K.dbh * R.radius, 0.05, 1.45)), base: r2(clamp(R.start + (type === 'broadleaf' ? -0.03 : 0.03), 0.04, 0.8)), /* (a broadleaf's lowest limbs hang their foliage below where they leave the stem) */ width: r2(clamp((type === 'broadleaf' ? 0.8 : 0.86) * 2 * R.spread * reachMax, 0.1, type === 'pine' ? 0.62 : 1.2)) }); // (a pine's long bare limbs sag under their tufts when set wider)
  if (conifer) {
    const scale = R.shape === 'scale' || /^(Thuja|Chamaecyparis|Cupressus|Juniperus|Calocedrus|Cryptomeria|Sequoiadendron|Platycladus|Callitris|Hesperocyparis|Xanthocyparis|Cupressocyparis|Austrocedrus|Fitzroya|Libocedrus|Tetraclinis|Widdringtonia)/.test(genus);
    if (scale) lookalike = 'bfir';
    else if (/^Picea/.test(genus)) lookalike = R.spread < 0.15 ? 'bspruce' : / silver | blue /.test(traits) || hex(R.leaf)[2] > hex(R.leaf)[0] * 1.2 ? 'wspruce' : 'rspruce';
    else if (/^(Abies|Pseudotsuga|Keteleeria)/.test(genus)) lookalike = 'bfir';
    else if (/^(Tsuga|Taxus|Sequoia|Torreya|Cephalotaxus)$/.test(genus)) lookalike = 'hemlock';
    else if (/^(Larix|Pseudolarix|Metasequoia|Taxodium|Cedrus|Glyptostrobus)/.test(genus)) lookalike = 'tamarack';
    // (1.85: a short-needled pine with a full, rounded head — the Scots pine — is grown as the red pine is, under its own short brushes)
    else if (/^Pinus/.test(genus)) lookalike = (rec.needles === 5 || FIVE_NEEDLE.test(latin)) ? 'wpine' : ROUND_HEAD.test(latin) ? 'rpine' : NEEDLE_MM[name] ? (NEEDLE_MM[name] >= 80 ? 'rpine' : 'jpine') : R.leafSize >= 0.24 ? 'rpine' : 'jpine';
    else return { skip: 'a conifer we have no foliage picture for (' + genus + ')' };
    P = copy(HAND[lookalike]); const t = HAND[lookalike], d = dims(/pine$/.test(lookalike) ? 'pine' : 'conifer'), B = P.branching;
    Object.assign(P.trunk, { dbh: d.dbh, curvature: r2(clamp(0.5 * R.bend, 0.04, 0.6)), irregularity: r2(clamp(0.6 * R.bend, 0.05, 0.6)), lean: r2(clamp(0.6 + 5 * R.bend, 0.5, 6)) });
    // Level limbs (a low `lift`) reach farther out than their `spread` says for a cone: theirs are held out flat, ours sag (a blue
    // spruce came out at 0.43 of its height wide where theirs is near 0.6).
    P.crown.base = d.base; P.crown.width = /pine$/.test(lookalike) ? d.width : r2(Math.min(1.2, d.width * (1 + 2 * Math.max(0, 0.3 - R.lift)))); P.crown.asymmetry = r2(clamp(0.06 + 0.45 * R.bend, 0.05, 0.45));
    if (cr) { P.crown.shape = 'table'; P.crown.table = tableOf(cr); delete B.skirt; delete B.club; } else if (P.crown.shape === 'spire') P.crown.shape = 'conical';
    B.inclTop = Math.round(clamp(82 - 70 * R.lift, 38, 76)); B.inclBase = Math.round(clamp(B.inclTop + 34 + 30 * R.droop, 70, 124));
    B.droop = r2(clamp(1.4 * R.droop, 0, 0.7)); B.gnarl = r2(clamp(0.03 + 0.3 * R.bend, 0.03, 0.34)); B.lenVar = r2(clamp(0.12 + 0.5 * R.bend, 0.12, 0.5));
    // Their `branches` counts main limbs; ours come from the spacing of the whorls: scaled from the look-alike's by the ratio of the counts.
    const refN = REF[lookalike]; if (refN) B.internode = r2(clamp(t.branching.internode * clamp(refN.branches / R.branches * (h / refN.height), 0.7, 1.6), 0.2, 1.1));
    P.foliage.density = r2(clamp(t.foliage.density * clamp(R.density / (refN ? refN.density : 1.2), 0.8, 1.25), 0.5, 1.5));
    if (scale) { P.foliage = { kind: 'flat', needle: 0.004, spray: 0.09, density: r2(clamp(1.3 * R.density / 1.4, 0.9, 1.5)), start: 0.1, spacing: 0.09, cardScale: 0.8 }; P.render.atlas = 'cedar'; P.branching.upturn = 0.3; P.wood = { stiffness: 1.4 }; notes.push('scale-leaved: the cedar spray');
      // an arborvitae, false cypress or juniper holds its sprays close: a dense, dark column or narrow cone, not a broad one
      if (/^(Thuja|Chamaecyparis|Juniperus|Platycladus)$/.test(genus)) { P.crown.width = r2(P.crown.width * 0.72); P.foliage.spray = 0.07; P.foliage.density = r2(Math.min(1.6, P.foliage.density * 1.15)); } }
    // A pine whose mature crown is a head on a clear stem, not a cone of whorls: set out on scaffold limbs (veg/trees.js grows a pine
    // with `branching.scaffold` like a broadleaf, its limbs carrying the pine's own shoots and tufts) — the stone pine's umbrella,
    // the rounded or flat-topped heads of the Scots, Aleppo, Turkish, maritime and Japanese pines.
    const head = PINE_HEAD[latin.split(' ').slice(0, 2).join(' ')];
    if (head && /pine$/.test(lookalike)) {
      B.scaffold = { limbs: head.limbs, lift: head.lift, arch: head.arch, drop: head.drop || 0, tiers: 0 }; B.forkHeight = head.fork; B.stems = head.stems; B.stemAngle = head.stemAngle; B.levels = 4;
      B.childDensity = [0, 1.6, 2.2, 2.4]; B.childAngle = [0, 46, 44, 42]; B.lengthRatio = [0, 0.4, 0.42, 0.4]; B.apical = 0.3;
      P.crown.shape = 'table'; P.crown.table = head.table; P.crown.base = r2(clamp(head.base, 0.15, 0.7)); P.crown.width = r2(clamp(2 * R.spread * reachMax * 0.85, 0.5, head.width || 1));
      P.foliage.flat = head.flat || 0; P.foliage.life = 2.4; P.foliage.lateral = 3.2; P.foliage.density = r2(Math.max(P.foliage.density, 1)); // (1.85: from 1.7 and 2.4, the limbs were seen bare through the head)
      notes.push(head.note); // (a head's foliage is the whole of its outer limbs, not their tips: a dense canopy)
    }
    if (/pine$/.test(lookalike) && NEEDLE_MM[name]) { P.foliage.needle = r3(clamp(NEEDLE_MM[name] / 1000, 0.025, 0.26)); notes.push('needles ' + NEEDLE_MM[name] + ' mm'); }
    // 1.86: a five-needle pine with short, stiff needles (bristlecones, whitebark, limber) holds them in dense bottlebrushes, not soft plumes
    if (lookalike === 'wpine' && NEEDLE_MM[name] && NEEDLE_MM[name] < 62) P.render.atlas = 'pineshort';
    if (lookalike === 'wpine' && P.crown.shape === 'table') { B.apical = 0.6; B.mortality = 0.3; } // (a broad-headed five-needle pine — whitebark, limber, Japanese white — has no strong leader: not the white pine's cone)
    // and a silver pine (gray, western white) is lighter than its brushes paint it
    if (/pine$/.test(lookalike) && / (silver|blue|glaucous) /.test(traits)) P.render.tone = 1.25;
    if (lookalike !== 'wpine' && /pine$/.test(lookalike) && NEEDLE_MM[name]) P.render.atlas = NEEDLE_MM[name] >= 80 ? 'pinelong' : 'pineshort'; // (the brush by the needle's length, whichever pine it grows as)
    // A glaucous spruce (blue, Engelmann): the white spruce's shoots under the waxy bloom's silver-blue (veg/atlas.js gspruce).
    if (/spruce$/.test(lookalike) && / (silver|blue|glaucous) /.test(traits)) { P.render.atlas = 'gspruce'; notes.push('glaucous: the silver-blue shoots'); }
    // 1.85: and a glaucous fir (white, noble, subalpine) the balsam fir's under the same bloom (gfir).
    if (P.render.atlas === 'bfir' && / (silver|blue|glaucous) /.test(traits)) { P.render.atlas = 'gfir'; notes.push('glaucous: the silver-blue shoots'); }
    if (lookalike === 'tamarack' && !deciduous) { delete P.deciduous; notes.push('evergreen, drawn with the larch’s spur-shoot pictures'); } else if (lookalike === 'tamarack') P.deciduous = true;
    if (lookalike === 'hemlock' && genus !== 'Tsuga') { B.pendulous = 0.25; delete P.trunk.nod; notes.push('flat-needled: drawn with the hemlock’s sprays'); }
  } else {
    const form0 = rec.leafForm && FORM[rec.leafForm] ? rec.leafForm : R.shape, kind0 = FORM[form0] || FORM[R.shape];
    if (!kind0) return { skip: 'leaf form not represented: ' + (rec.leafForm || R.shape) };
    let kind = kind0; if (kind === 'maple' && rec.lobes === 3) kind = 'maple3';
    // an oval leaf that the genus says more about: the elms' lopsided, doubly toothed leaf; a magnolia's large entire one
    if (kind === 'oval' && /^(Ulmus|Zelkova|Celtis|Planera|Hemiptelea)$/.test(genus)) kind = 'elm'; else if (kind === 'oval' && /^(Magnolia|Persea|Laurus|Umbellularia)$/.test(genus)) kind = 'entire';
    if (kind === 'oak' && /^Quercus (rubra|palustris|coccinea|velutina|shumardii|falcata|kelloggii|ellipsoidalis|texana|nigra|phellos|laurifolia|imbricaria)/.test(latin)) kind = 'pointedOak';
    if (R.shape === 'bloom' || rec.leafForm === 'bloom') notes.push('a flowering tree: drawn in leaf, without its blossom');
    if (form0 === 'twice') notes.push('twice-pinnate leaves drawn with the once-pinnate spray');
    if (['star', 'bilobed', 'fiddle', 'mixed'].includes(form0)) notes.push('leaf outline approximated (' + form0 + ')');
    const [atlas, ourLeaf, theirLeaf] = LEAF[kind], opposite = / opposite /.test(traits) || GENUS_OPPOSITE.test(genus), white = R.barkType === 'paper' && hex(R.bark).reduce((a, b) => a + b) / 3 > 0.62;
    lookalike = atlas === 'maple' ? 'smaple' : atlas === 'redmaple' ? 'rmaple' : opposite ? 'smaple' : white ? 'wbirch' : 'ybirch';
    const t = HAND[opposite ? 'smaple' : 'ybirch']; P = copy(t); const d = dims('broadleaf'), B = P.branching, stem = cr ? cr.stem : 0.8, weeping = R.droop > 0.5;
    Object.assign(P.trunk, { dbh: d.dbh, taper: 0.74, flare: r2(clamp(0.2 + 0.2 * (R.flare ?? 0.65), 0.15, 0.5)), curvature: r2(clamp(0.45 * R.bend, 0.05, 0.6)), irregularity: r2(clamp(0.55 * R.bend, 0.08, 0.6)), lean: r2(clamp(1 + 5 * R.bend, 1, 6)) });
    P.crown = { shape: cr ? 'table' : d.width > 0.62 ? 'round' : d.width < 0.4 ? 'narrowoval' : 'oval', base: d.base, width: d.width, asymmetry: r2(clamp(0.1 + 0.4 * R.bend, 0.1, 0.4)) };
    if (cr) P.crown.table = tableOf(cr);
    // Where the stem divides: their `stem` is how far up the leader persists. A leader that runs to the top (aspen, poplar, beech)
    // is a single stem carrying its crown on laterals; a short one divides low into a vase or a dome.
    B.arrangement = opposite ? 'opposite' : 'alternate';
    // The stem runs as far as theirs does, carrying its main limbs in turn (veg/trees.js SCAFFOLD LIMBS): how many, how steeply
    // they rise (`lift`: a dome, a vase, a column), how they bow (`arch`), whether the lowest descend, whether they stand in storeys.
    B.forkHeight = r2(clamp(stem * 0.97, d.base + 0.12, 0.9)); B.stems = stem >= 0.9 ? [1, 1] : stem >= 0.78 ? [2, 3] : [2, 4]; delete B.laterals;
    B.scaffold = { limbs: Math.round(clamp(R.branches * 0.7, 5, 16)), lift: r2(clamp(R.lift, 0.1, 1)), arch: r2(clamp(cr ? cr.arch : 0.1, -0.1, 0.3)), drop: r2(clamp((R.droop - 0.2) * 0.6, 0, 0.35)), tiers: (cr && cr.tiers) || 0 };
    B.stemAngle = Math.round(clamp(46 - 34 * R.lift, 14, 40));
    const ca = clamp(70 - 40 * R.lift, 30, 62) - t.branching.childAngle[1]; B.childAngle = t.branching.childAngle.map((a, i) => (i ? Math.round(clamp(a + ca * (i === 1 ? 1 : 0.5), 28, 66)) : 0));
    B.childDensity = t.branching.childDensity.map((v, i) => r2(v * (i === 1 ? 0.56 * clamp((R.forks || 8) / 8, 0.75, 1.3) : i === 2 ? 0.72 : 0.68))); // their `forks`: how often a limb divides (fewer to the metre than a forest tree's: an open-grown limb is three times as long)
    B.gnarl = r2(clamp(0.05 + 0.3 * R.bend, 0.08, 0.36)); B.lenVar = r2(clamp(0.18 + 0.3 * R.bend, 0.18, 0.4)); B.phototropism = r2(clamp(0.2 + 0.3 * R.lift, 0.2, 0.5));
    if (weeping) { B.pendulous = r2(clamp((R.droop - 0.3) * 1.5, 0.3, 0.9)); notes.push('weeping'); } else if (R.droop > 0.3) B.pendulous = r2((R.droop - 0.3) * 0.8); else delete B.pendulous;
    P.foliage = { kind: 'leaf', leaf: r3(clamp(ourLeaf * R.leafSize / theirLeaf, ourLeaf * 0.6, ourLeaf * 1.6)), density: r2(clamp(R.density / 1.15, 0.75, 1.4)), start: 0.35, spacing: 0.1, cardScale: 0.78 }; // more sprays and smaller: a crown of many small masses with sky between them, not a few big cards
    P.render = { wind: atlas === 'round' ? [0.009, 0.1, 6.2] : weeping ? [0.012, 0.1, 4.2] : t.render.wind, trans: 0.62, atlas };
    P.wood = { stiffness: weeping ? (B.pendulous >= 0.85 ? 0.5 : 2) : white || /^(Betula|Salix|Populus)/.test(genus) ? 2 : 4.5 }; // an open-grown limb is thick for its length; only a true weeper's limbs are soft (an elm's drooping shoots on soft limbs sagged its vase into a dome) (it is drawn thinner): stiff enough to hold the rise its `lift` gives it
  }
  P.name = name; P.latin = latin; P.height = stagesOf(h); P.openGrown = true; delete P.open; delete P.openConifer; // (set out as it grows in the open: the 'open' form leaves it as it is) if (R.height > 34) notes.push('height limited to 34 m');
  const c = colorsOf(R, meta, conifer, deciduous || !!P.deciduous); P.colors = c.colors; if (c.note) notes.push(c.note);
  // a glaucous scale-leaved tree (Rocky Mountain juniper, the blue cedars) its spray under the bloom (gcedar), not darkened
  if (P.render.atlas === 'cedar' && conifer && / (silver|blue|glaucous) /.test(' ' + (meta.traits || '') + ' ')) { P.render.atlas = 'gcedar'; notes.push('glaucous: the silver-blue spray'); }
  // 1.86: and their foliage darker than any recolouring makes it (veg/trees.js render.tone): the near-black of a redcedar or an arborvitae
  if (P.render.atlas === 'cedar' && /^(Thuja|Juniperus)$/.test(genus)) P.render.tone = 0.66; else if (P.render.atlas === 'cedar' && /^(Chamaecyparis|Platycladus)$/.test(genus)) P.render.tone = 0.82;
  if (ROUND_HEAD.test(latin)) { P.foliage.core = 0.5; P.render.tone = 1.15; P.foliage.lateral = 3; P.foliage.life = 2.6; P.crown.width = r2(Math.min(P.crown.width, 0.5)); P.crown.base = r2(Math.max(P.crown.base, 0.5)); P.crown.asymmetry = 0.32; P.branching.lenVar = 0.4; } // (a full, light head: filled, and lighter than the brushes paint it)
  if (P.render.atlas === 'cedar' && /^(Thuja|Chamaecyparis|Juniperus|Platycladus)$/.test(genus)) for (const k of ['summer', 'autumn']) P.colors[k] = P.colors[k].map((q) => col(mul(q, 0.82))); // (deep in a dense column)
  rootsOf(P, rec, latin, h, notes);
  P.bark = barkOf(R, conifer, name, genus);
  return { preset: P, lookalike, notes };
}
function translatePalm(name, rec, meta) {
  const R = rec.recipe, latin = meta.latin || '', genus = latin.split(' ')[0], fanned = ['fan', 'pleated'].includes(R.shape) || / fan-shaped | fan /.test(' ' + meta.traits + ' ');
  if (!PALMS.has(latin)) return { skip: 'a palm outside the first five (the palm grower takes any feather or fan palm: add its botanical name to PALMS)' };
  if (rec.frond && rec.frond.canes) return { skip: 'a clumping palm (several canes)' };
  const h = clamp(R.height, 3, 30), L = r2(clamp(0.85 * R.spread * h, 1, 6.5)), c = colorsOf(R, meta, false, false), g = c.colors.summer;
  const palm = fanned ? { kind: 'fan', fronds: Math.round(clamp(R.branches, 14, 50)), frondLen: L, high: 80, low: Math.round(-58 + 30 * R.lift), arch: r2(clamp(0.3 + 0.8 * R.droop, 0.25, 1)), leaflets: 26, leafletLen: r2(L * 0.55), vee: 0, hang: r2(clamp(0.9 * R.droop, 0.15, 0.6)), stalk: 0.42, skirt: genus === 'Washingtonia' ? 0.85 : genus === 'Trachycarpus' ? 0.35 : 0 }
    : { kind: 'feather', fronds: Math.round(clamp(R.branches, 12, 56)), frondLen: L, high: 80, low: Math.round(-50 + 35 * R.lift), arch: r2(clamp(0.45 + 1.1 * R.droop, 0.4, 1.4)), leaflets: Math.round(clamp(30 + 14 * (R.density || 1), 30, 52)), leafletLen: r2(L * clamp(0.1 + 0.13 * R.droop, 0.1, 0.19)), vee: Math.round(32 - 70 * R.droop), hang: r2(clamp(0.9 * R.droop, 0.08, 0.6)), stalk: 0.13, skirt: 0 };
  const P = T.palmPreset(name, latin, [r2(h * 0.85), r2(h * 1.15)], r3(clamp(K.dbh * R.radius, 0.1, 1.1)), palm, { summer: g, autumn: g, spring: g }, barkOf(R, false, name), { trunk: { curvature: r2(clamp(0.8 * R.bend, 0.03, 0.7)), lean: r2(clamp(8 * R.bend, 1, 9)), flare: r2(clamp(0.5 * (R.flare ?? 0.65), 0.1, 0.5)), taper: fanned ? 0.08 : 0.14 } });
  return { preset: copy(P), lookalike: 'mangrove', notes: c.note ? [c.note] : [], palm: true };
}
// Pines with a head of scaffold limbs (see translate): limbs, lift, arch, where the crown starts and the stem divides, the outline.
const PINE_HEAD = {
  'Pinus pinea': { limbs: 10, lift: 1.05, arch: -0.05, base: 0.42, fork: 0.48, stems: [3, 4], stemAngle: 34, table: [1, 0.97, 0.86, 0.66, 0.4], width: 1.25, flat: 0.75, note: 'an umbrella of scaffold limbs' },
  'Pinus halepensis': { limbs: 11, lift: 0.7, arch: 0.02, base: 0.36, fork: 0.7, stems: [2, 3], stemAngle: 26, table: [0.7, 0.95, 1, 0.8, 0.4], width: 0.9, flat: 0.3, note: 'an open, irregular head' },
  'Pinus brutia': { limbs: 11, lift: 0.72, arch: 0.02, base: 0.36, fork: 0.72, stems: [2, 3], stemAngle: 24, table: [0.72, 0.95, 1, 0.8, 0.4], width: 0.9, flat: 0.3, note: 'an open, irregular head' },
  'Pinus pinaster': { limbs: 11, lift: 0.75, arch: 0.02, base: 0.5, fork: 0.8, stems: [2, 3], stemAngle: 20, table: [0.75, 0.95, 1, 0.8, 0.4], width: 0.75, flat: 0.25, note: 'a high, open head' },
  'Pinus densiflora': { limbs: 11, lift: 0.6, arch: 0.06, drop: 0.08, base: 0.34, fork: 0.66, stems: [2, 3], stemAngle: 30, table: [0.85, 1, 0.95, 0.75, 0.38], width: 0.95, flat: 0.55, note: 'a spreading, layered head' },
  'Pinus thunbergii': { limbs: 11, lift: 0.5, arch: 0.08, drop: 0.12, base: 0.3, fork: 0.6, stems: [2, 3], stemAngle: 32, table: [0.9, 1, 0.92, 0.72, 0.36], width: 1, flat: 0.6, note: 'a spreading, layered head' },
};
// The first palms: the iconic feather and fan palms, by botanical name.
const PALMS = new Set(['Cocos nucifera', 'Phoenix dactylifera', 'Phoenix canariensis', 'Washingtonia filifera', 'Roystonea regia']);

/* ------------------------------------------------------------------------------------------------ calibration */
const shared = []; for (const [n, r] of records) { const m = names.get(n); if (m && CALIBRATION[m.latin]) shared.push({ name: n, id: CALIBRATION[m.latin], rec: r, meta: m }); }
// What a look-alike's own recipe says of the things ours measures differently (limb count, density): the reference for scaling.
const REF = {}; for (const s of shared) REF[s.id] = { branches: s.rec.recipe.branches, density: s.rec.recipe.density, height: s.rec.recipe.height };
/* Girth: their tree is open-grown, and a tree grown in the open is far stouter for its height than one grown in a stand (theirs
 * are drawn with about twice the diameter of our forest trees). So `dbh` is fitted to our hand species as they grow in the OPEN
 * (form 'open': veg/trees.js OPEN_DBH), at the recipe's height. */
const openDbh = (id, h) => T.resolveTreeParams(id, { seed: 1, form: 'open', heightM: h, params: { variation: 0 } }).trunk.dbh;
/* 1.85: the constants are FROZEN at the fit of 1.84 (K, above), so that tuning a hand species' look no longer moves every
 * imported tree (widening the red spruce widened all 260). fit() still runs, against the hand species as they are now, and
 * the report carries what it found (`refit`) beside the constants used, to show when the two have drifted apart. */
const KFIX = { dbh: 1.53, width: { conifer: 0.76, broadleaf: 0.65 }, base: { conifer: 0.1, broadleaf: 0.14 } };
function fit() {
  const nomH = (p) => (p.height.mature[0] + p.height.mature[1]) / 2, med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  const rows = shared.map((s) => { const p = HAND[s.id], R = s.rec.recipe; return { type: p.type, dbh: openDbh(s.id, R.height) / R.radius, width: p.crown.width / (2 * R.spread), base: p.crown.base - R.start }; });
  K.dbh = r2(med(rows.map((r) => r.dbh)));
  for (const t of ['conifer', 'broadleaf']) { const q = rows.filter((r) => r.type === t); K.width[t] = r2(med(q.map((r) => r.width))); K.base[t] = r2(med(q.map((r) => r.base))); }
}
fit();
const REFIT = JSON.parse(JSON.stringify(K)); Object.assign(K, JSON.parse(JSON.stringify(KFIX)));
const calibration = shared.map((s) => { const p = HAND[s.id], t = translate(s.name, s.rec, s.meta), q = t.preset, nomH = (x) => (x.height.mature[0] + x.height.mature[1]) / 2, hT = nomH(q), hO = nomH(p), dO = openDbh(s.id, hT);
  return { name: s.name, id: s.id, source: s.rec.file, height: [r2(hT), r2(hO)], dbh: [q.trunk.dbh, r3(dO)], base: [q.crown.base, p.crown.base], width: [q.crown.width, p.crown.width], lookalike: t.lookalike }; });

/* ------------------------------------------------------------------------------------------------ choosing and writing */
const TEMPERATE = (m) => !/tropical|rainforest|savanna|mangrove|cerrado|caatinga|monsoon|cloud forest|páramo|paramo/.test(m.habitats || '') && !/\b(india|indonesia|malaysia|thailand|vietnam|philippines|sri-lanka|borneo|sumatra|new-guinea|arabia|middle-east)\b/.test(m.regions || '');
// Temperate trees the region words would turn away (a Himalayan valley tree filed under india, a Californian one under mexico too).
const TEMPERATE_ANYWAY = { 'Aesculus indica': 4, 'Aesculus californica': 2 };
function trancheOf(m, rec) {
  const reg = ' ' + (m.regions || '') + ' ';
  if (ACADIAN.has(m.latin) || [...ACADIAN].some((a) => !a.includes(' ') && m.latin.startsWith(a + ' ') && / canada /.test(reg))) return 1;
  if (TEMPERATE_ANYWAY[m.latin]) return TEMPERATE_ANYWAY[m.latin];
  if (!TEMPERATE(m)) return 0;
  if (/ north-america | usa | canada /.test(reg) && !/ mexico | central-america | caribbean /.test(reg) || (m.place && /Boreal|Prairies|forest/.test(m.place) && rec.file.includes('canada'))) return 2;
  // the conifers of the United States' own file carry a region of the country ('Northeast', 'Southeast' …), not region words:
  // eastern redcedar, Atlantic white cedar
  if (m.category === 'Conifer' && !(m.regions || '').trim() && /countries\/usa\.js$/.test(rec.file) && TEMPERATE(m)) return 2;
  if (/ europe /.test(reg)) return 3;
  if (/ asia /.test(reg)) return 4;
  return 0;
}
const BUDGET = [17500, 8000, 2050];
const WOOD_SHARE = [0.45, 0.5], CEIL = [19600, 9300, 2550]; // (1.86) a whorled conifer's wood: at most this share of the near and middle levels' ceilings
const woodOf = (a) => { let n = 0; for (let i = 0; i < a.length; i += 30) if (a[i + 8] < 2) n++; return n; };
const woodOver = (g) => Math.max(woodOf(g.lods[0]) / (WOOD_SHARE[0] * CEIL[0]), woodOf(g.lods[1]) / (WOOD_SHARE[1] * CEIL[1]), g.triangles[0] / CEIL[0], g.triangles[1] / CEIL[1], g.triangles[2] / CEIL[2]);   // triangles: near, mid, far
const species = [], skipped = [], ids = new Set(Object.keys(HAND).concat(Object.keys(T.SHRUB_PRESETS)));
const order = [...records.keys()];
for (const name of order) {
  if (ONLY && !ONLY.has(name)) continue;
  const rec = records.get(name), meta = names.get(name);
  if (!meta) { skipped.push({ name, why: 'no name row (botanical name, regions) in the source' }); continue; }
  if (!['Conifer', 'Broadleaf', 'Flowering', 'Palm'].includes(meta.category)) { skipped.push({ name, latin: meta.latin, why: 'not a tree (' + meta.category + ')' }); continue; }
  if (CALIBRATION[meta.latin]) { skipped.push({ name, latin: meta.latin, why: 'already hand-tuned here as ' + CALIBRATION[meta.latin] + ' (used to calibrate the mapping)' }); continue; }
  if (SHARED_BESPOKE[meta.latin]) { skipped.push({ name, latin: meta.latin, why: 'already here as ' + SHARED_BESPOKE[meta.latin] + '; theirs is grown by code of its own' }); continue; }
  const t = translate(name, rec, meta);
  if (t.skip) { skipped.push({ name, latin: meta.latin, why: t.skip }); continue; }
  const tranche = t.palm ? 5 : trancheOf(meta, rec);
  if (!tranche) { skipped.push({ name, latin: meta.latin, why: 'translatable, but outside the first tranche (temperate North America, Europe and Asia): tropical or southern-hemisphere' }); continue; }
  let id = slug(name); if (ids.has(id)) id = id + '_2'; if (ids.has(id) || !/^[a-z][a-z0-9_]*$/.test(id)) { skipped.push({ name, latin: meta.latin, why: 'no usable id' }); continue; } ids.add(id);
  if (species.some((s) => s.preset.latin === meta.latin)) { skipped.push({ name, latin: meta.latin, why: 'a second recipe for a species already imported' }); ids.delete(id); continue; }
  const nom = (t.preset.height.mature[0] + t.preset.height.mature[1]) / 2;
  const regions = ((meta.regions || (rec.file.includes('canada') ? 'north-america canada' : ['', 'north-america', 'north-america usa', 'europe', 'asia', ''][tranche])) + (tranche === 1 ? ' acadian' : '')).trim();
  const m = { regions, habitats: meta.habitats || '', traits: meta.traits || '', lookalike: t.lookalike, fallbackH: r2(nom), tranche };
  if (NS_CODE[meta.latin]) m.code = NS_CODE[meta.latin];
  if (t.notes.length) m.notes = t.notes.join('; ');
  // Keep the model inside the generator's level-of-detail budgets (the hand species' own ceiling): a tall recipe is thinned, never the budget raised.
  if (!t.palm) {
    const dens0 = t.preset.foliage.density; // (kept for the hero level, which has a budget of its own: foliage.heroDensity)
    // 1.86: a conifer of whorls (not on scaffold limbs) is measured by its WOOD: the generator keeps its shoots and sprays under the
    // level's ceiling itself (veg/trees.js LOD_CEIL), dropping the least needed, so only wood that would crowd them out calls for
    // fewer whorls. (Measured on the whole, big firs and spruces came out with whorls 1.8 m apart: a few rings of limbs, sky between.)
    const coneOnly = t.preset.type === 'conifer' && !t.preset.branching.scaffold;
    for (let pass = 0; pass < 12; pass++) {
      // Under its own id and two seeds (the id seeds the tree: an open crown on scaffold limbs varies by a quarter from seed to seed).
      const had = T.WORLD_PRESETS[id]; T.WORLD_PRESETS[id] = t.preset; let over = 1;
      for (const stage of ['mature', 'senescent']) for (const seed of [7, 11]) { const g = T.generateTree(id, { seed, stage }); over = Math.max(over, coneOnly ? woodOver(g) : Math.max(g.triangles[0] / BUDGET[0], g.triangles[1] / BUDGET[1], g.triangles[2] / BUDGET[2])); }
      if (had) T.WORLD_PRESETS[id] = had; else delete T.WORLD_PRESETS[id];
      if (over <= 1) break;
      const k = Math.min(1.3, Math.max(1.06, over));
      if (t.preset.type === 'conifer' && !t.preset.branching.scaffold) t.preset.branching.internode = r2(t.preset.branching.internode * k); else if (t.preset.foliage.density / k >= 0.45) { t.preset.foliage.density = r2(t.preset.foliage.density / k); if (pass > 1) t.preset.branching.childDensity = t.preset.branching.childDensity.map((v) => r2(v / Math.sqrt(k))); }
      else t.preset.branching.childDensity = t.preset.branching.childDensity.map((v, i) => r2(i >= 2 ? v / k : v)); // where the wood is what is over (a big open crown on a stout stem), fewer branches, not a bare crown
      if (pass === 0) m.notes = (m.notes ? m.notes + '; ' : '') + 'thinned to the triangle budget';
    }
    if (t.preset.foliage.density < dens0) t.preset.foliage.heroDensity = dens0;
    // Ridges and roots are near-level geometry: on a tree of few triangles they are cut back, then dropped, to stay within 7% of it.
    const tr = t.preset.trunk, cost = () => { const had = T.WORLD_PRESETS[id]; T.WORLD_PRESETS[id] = t.preset; let k = 0; for (const stage of ['mature', 'senescent']) for (const seed of [7, 11]) { const a = T.generateTree(id, { seed, stage }).triangles[0], b = T.generateTree(id, { seed, stage, params: { trunk: { buttresses: 0, buttress: 0, roots: 0 } } }).triangles[0]; k = Math.max(k, a / b - 1); } if (had) T.WORLD_PRESETS[id] = had; else delete T.WORLD_PRESETS[id]; return k; }; // (under its own id: the id seeds the tree)
    if (tr.buttresses && cost() > 0.07) { tr.buttresses = Math.min(tr.buttresses, 4); if (tr.roots) tr.roots = 3; if (cost() > 0.07) { for (const k of ['buttresses', 'buttress', 'buttressHeight', 'roots', 'rootLength']) delete tr[k]; if (m.notes) m.notes = m.notes.split('; ').filter((x) => !/buttress/.test(x)).join('; '); if (!m.notes) delete m.notes; } }
  }
  species.push({ id, preset: t.preset, meta: m, file: rec.file });
}
species.sort((a, b) => a.meta.tranche - b.meta.tranche || 0);

if (LIST) { for (const s of species) console.log(String(s.meta.tranche), s.id.padEnd(30), s.preset.latin.padEnd(28), s.preset.type.padEnd(9), s.preset.render.atlas.padEnd(9), s.meta.lookalike.padEnd(8), s.meta.notes || ''); }
const TR = ['', 'Acadian and north-eastern North America', 'North America', 'Europe', 'Asia (temperate)', 'Palms'];
const byTranche = TR.map((_, i) => species.filter((s) => s.meta.tranche === i).length), reasons = {};
for (const s of skipped) { const k = s.why.replace(/ as \w+ /, ' as … ').replace(/\(.*?\)/g, '(…)').replace(/: .*/, ''); reasons[k] = (reasons[k] || 0) + 1; }
const head = `/* veg/species-world.js — GENERATED by tools/import-treegen.mjs: do not edit; change the tool and run it again.
 *
 * ${species.length} tree species for the Procedural Vegetation Engine, each a preset in veg/trees.js's own schema, TRANSLATED from the
 * species recipes of TreeGen Studio (threejs-tree-gen ${VERSION}, ${pkg.homepage || 'https://github.com/SamG-Coder/ProcThreeTree'}).
 * Recipes only: no code and no image of that library is in this file or in this application. The trees are grown by
 * our generator, so they are approximations of the source's species in our generator's terms, not copies of its trees.
 *
 * The recipes are used under the MIT License:
 *
 *   ${licence}
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 *   rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 *   persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
 *   this permission notice shall be included in all copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 *   COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Imported: ${TR.map((t, i) => (i && byTranche[i] ? t + ' ' + byTranche[i] : '')).filter(Boolean).join(' · ')}.
 * Read ${records.size} recipes; skipped ${skipped.length} (each with its reason in veg/species-world.report.json):
${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, n]) => ' *   ' + String(n).padStart(3) + '  ' + k).join('\n')}
 *
 * Each row: { id, preset, meta: { regions, habitats, traits (the source's own tag words), lookalike (the hand-tuned species
 * it was translated from and is drawn as where only those are known), fallbackH (m), tranche, code (NS inventory), notes } }.
 * The mapping's constants, fitted to the ${shared.length} species both libraries have: dbh = ${K.dbh} × radius; crown width = ${K.width.conifer} (conifers) /
 * ${K.width.broadleaf} (broadleaves) × 2 × spread; crown base = start + ${K.base.conifer} / ${K.base.broadleaf}. \`calibration\` holds, for each shared species,
 * [the recipe translated, our hand preset] for height (m), dbh (m, at the same height), crown base and crown width (× height).
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else { root.VegSpeciesWorld = m; if (root.VegTrees && root.VegTrees.registerPack) root.VegTrees.registerPack(m); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    source: 'TreeGen Studio (threejs-tree-gen)', version: '${VERSION}', licence: 'MIT', copyright: '${licence}', url: '${pkg.homepage || 'https://github.com/SamG-Coder/ProcThreeTree'}',
    fit: ${JSON.stringify(K)},
    calibration: [
${calibration.map((c) => '      ' + JSON.stringify(c)).join(',\n')},
    ],
    species: [
${species.map((s) => '      ' + JSON.stringify({ id: s.id, preset: s.preset, meta: s.meta })).join(',\n')},
    ],
  };
});
`;
fs.writeFileSync(OUT, head);
fs.writeFileSync(OUT.replace(/\.js$/, '.report.json'), JSON.stringify({ generated: 'tools/import-treegen.mjs', source: 'threejs-tree-gen ' + VERSION, licence, read: records.size, imported: species.length, byTranche: Object.fromEntries(TR.map((t, i) => [t || 'none', byTranche[i]]).slice(1)), fit: K, refit: REFIT, calibration,
  imported_species: species.map((s) => ({ id: s.id, name: s.preset.name, latin: s.preset.latin, from: s.file, lookalike: s.meta.lookalike, atlas: s.preset.render.atlas, notes: s.meta.notes || '' })), skipped_summary: reasons, skipped }, null, 1) + '\n');
console.log(`read ${records.size} recipes → imported ${species.length} (${TR.map((t, i) => (i ? t + ' ' + byTranche[i] : '')).filter(Boolean).join(', ')}); skipped ${skipped.length}`);
console.log('fit', JSON.stringify(K), 'refit', JSON.stringify(REFIT)); console.table(calibration.map((c) => ({ species: c.name, height: c.height.join(' / '), dbh: c.dbh.join(' / '), base: c.base.join(' / '), width: c.width.join(' / ') })));
for (const [k, n] of Object.entries(reasons).sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), k);
