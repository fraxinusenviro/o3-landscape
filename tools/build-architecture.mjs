#!/usr/bin/env node
/* OZONE Landscape — docs/MODULES.md, written from architecture.json and from the scripts themselves.
 *
 *   node tools/build-architecture.mjs           writes docs/MODULES.md
 *   node tools/build-architecture.mjs --accept  first records in architecture.json what the scripts do today ("reaches",
 *                                               "games"), then writes docs/MODULES.md. Read the diff before committing it.
 *   node tools/build-architecture.mjs --check   exits 1 if either is not what the scripts say today
 *
 * architecture.json says which layer a script belongs to. Three things are read off the code, so they cannot drift from it:
 *   what a script IS      the first sentence of the comment it opens with ("notes" in architecture.json where that says nothing)
 *   what it REACHES UP TO every global of a higher layer that it names. A script publishes itself as a global (root.OzoneX = …),
 *                         and most of the application is classic scripts that use each other's globals without declaring it,
 *                         so require() alone shows almost nothing. Recorded as "reaches": the list may shrink, and a new entry
 *                         is a decision somebody made and can see in the diff.
 *   what each GAME USES   the globals a game's own folder names: the surface a game stands on. Recorded as "games".
 * test/architecture.test.js runs analyse() and render() and compares. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'MODULES.md');
const NAMES = /^(OZONE LANDSCAPE|OZONE Landscape|OZONE games|OZONE Games|OZONE|Procedural Vegetation Engine|PIGEON CITY|DEADFALL)\s+[—-]\s+/;
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');
const manifest = (root) => JSON.parse(read(root, 'architecture.json'));
const modulesOf = (L) => [...(L.modules || []), ...Object.values(L.groups || {}).flatMap((g) => g.modules)];
/** Code without its comments (roughly: enough to tell a use from a mention). */
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

/** The first sentence of a script's opening comment, as one line of plain text. */
export function about(src) {
  const m = /^\s*\/\*([\s\S]*?)\*\//.exec(src); if (!m) return '';
  let t = m[1].replace(/\n\s*\*/g, '\n').replace(/\s+/g, ' ').trim().replace(NAMES, '');
  const end = t.search(/[.:](\s|$)/); if (end > 20) t = t.slice(0, end); else if (t.length > 200) t = t.slice(0, 200);
  t = t.replace(/\s*\((classic script|UMD|dependency-free|pure)[^)]*\)/gi, '').replace(/\|/g, '/').trim();
  return t.length > 200 ? t.slice(0, 197).trimEnd() + '…' : t;
}

/** What the scripts do today: { layerOf, owner (global → script), requiresUp, reaches, games }. */
export function analyse(root = ROOT) {
  const A = manifest(root), layerOf = new Map();
  for (const [id, L] of Object.entries(A.layers)) for (const m of modulesOf(L)) layerOf.set(m, id);
  const rank = (m) => A.layers[layerOf.get(m)].rank, raw = new Map([...layerOf.keys()].map((m) => [m, read(root, m + '.js')])), code = new Map([...raw].map(([m, s]) => [m, strip(s)]));
  // a script publishes itself by assigning a capitalised name on the global object; the first script to do so owns the name
  const owner = new Map();
  for (const [m, s] of code) for (const x of s.matchAll(/\b(?:root|window|self|globalThis|global)\.([A-Z][A-Za-z0-9_]{3,})\s*=(?!=)/g)) if (!/^[A-Z0-9_]+$/.test(x[1]) && !owner.has(x[1])) owner.set(x[1], m);
  const uses = (s) => [...owner].filter(([n]) => new RegExp('\\b' + n + '\\b').test(s));
  const requiresUp = [], reaches = [];
  for (const [m, s] of raw) { const dir = m.includes('/') ? m.slice(0, m.lastIndexOf('/') + 1) : '';
    for (const x of new Set([...s.matchAll(/require\('\.\/([^']+?)(?:\.js)?'\)/g)].map((q) => dir + q[1]))) if (layerOf.has(x) && rank(x) > rank(m)) requiresUp.push(m + ' -> ' + x); }
  for (const [m, s] of code) for (const [n, o] of uses(s)) if (o !== m && rank(o) > rank(m)) reaches.push(`${m} -> ${n} (${o})`);
  const games = {};
  for (const g of fs.readdirSync(path.join(root, 'games'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const all = fs.readdirSync(path.join(root, 'games', g)).filter((f) => f.endsWith('.js')).map((f) => strip(read(root, `games/${g}/${f}`))).join('\n');
    const u = uses(all).map(([n, o]) => `${n} (${o})`).sort(); if (u.length) games[g] = u;
  }
  return { A, layerOf, owner, requiresUp: requiresUp.sort(), reaches: reaches.sort(), games };
}

export function render(root = ROOT) {
  const { A } = analyse(root);
  const row = (m) => `| \`${m}.js\` | ${(A.notes && A.notes[m]) || about(read(root, m + '.js')) || '—'} |`;
  const table = (mods) => ['| Script | What it is |', '|---|---|', ...mods.map(row)].join('\n');
  const out = ['# OZONE Landscape: every script, by layer', '',
    'GENERATED by `tools/build-architecture.mjs` from `architecture.json` and the scripts themselves. Do not edit: change the layer',
    'in `architecture.json` or the comment in the script, and run the tool. [ARCHITECTURE.md](ARCHITECTURE.md) explains the layers.', ''];
  const layers = Object.entries(A.layers).sort((a, b) => a[1].rank - b[1].rank || a[0].localeCompare(b[0]));
  for (const [, L] of layers) {
    out.push(`## ${L.title}`, '', L.about, '');
    if (L.modules) out.push(table(L.modules), '');
    for (const G of Object.values(L.groups || {})) out.push(`### ${G.title}`, '', G.about, '', table(G.modules), '');
  }
  out.push('## Folders that belong to one layer whole', '', ...Object.entries(A.folders).map(([f, t]) => `- \`${f}\` — ${t}`), '');
  out.push('## Where a script requires a higher layer', '', 'Each with its reason:', '', ...Object.entries(A.exceptions).map(([k, v]) => `- \`${k}\` — ${v}`), '');
  const by = new Map(); for (const r of A.reaches || []) { const [m, rest] = r.split(' -> '); by.set(m, [...(by.get(m) || []), rest]); }
  out.push('## Where a script names a global of a higher layer', '',
    `${(A.reaches || []).length} today. Most are a renderer asking the application something (which environment is in front, the project, the`,
    'sky panel). The list may shrink; a new line is added only by `--accept`, on purpose.', '', '| Script | Reaches up to |', '|---|---|',
    ...[...by].map(([m, l]) => `| \`${m}.js\` | ${l.map((x) => '`' + x.replace(/ \((.*)\)$/, '` of `$1.js`')).join(', ')} |`), '');
  out.push('## What each game uses', '', 'The globals a game\'s own folder names: the surface it stands on. A game that is to live in a repository of its own needs',
    'exactly these scripts, and what they need in turn.', '');
  for (const [g, l] of Object.entries(A.games || {})) out.push(`- **${g}** — ${l.map((x) => '`' + x.replace(/ \((.*)\)$/, '` (`$1.js`)')).join(', ')}`);
  out.push('');
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (arg === '--accept') { const { A, reaches, games } = analyse(); A.reaches = reaches; A.games = games; fs.writeFileSync(path.join(ROOT, 'architecture.json'), JSON.stringify(A, null, 2) + '\n'); console.log(`recorded ${reaches.length} reaches and ${Object.keys(games).length} games`); }
  const text = render();
  if (arg === '--check') { const { A, reaches, games } = analyse(); const ok = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text && JSON.stringify(A.reaches) === JSON.stringify(reaches) && JSON.stringify(A.games) === JSON.stringify(games);
    if (!ok) { console.error('architecture.json or docs/MODULES.md is not what the scripts say: run node tools/build-architecture.mjs --accept and read the diff'); process.exit(1); } }
  else { fs.writeFileSync(OUT, text); console.log('wrote ' + OUT); }
}
