// The published game levels, held to what a public file may carry (games/levelkit.js, WHAT IS PUBLIC).
//
//   node tools/check-levels.mjs            exits 1 and names every problem
//
// A level in games/<game>/levels/ is on the games' public site. This checks, for every game:
//   - every level file in the folder is named by a line of an index.json (its own game's, or another game's sharing it):
//     a file nobody lists would be published without anybody having said so;
//   - every line names a file that is there and reads as a level;
//   - no level carries the job's details, its named area, an OZONE GIS link, a credential or a layer note;
//   - a level carrying the author's own data layers has `"ownData": true` on EVERY line that names it.
// Run by test/levelpublish.test.js and by the Pages workflow before the site is built.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));

export function readLevel(file) {
  const b = fs.readFileSync(file);
  return JSON.parse(b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b).toString('utf8') : b.toString('utf8'));
}

/** Every problem with the published levels under `root`, as sentences. An empty list is a pass. */
export function checkLevels(root) {
  const LV = require(path.join(root, 'games', 'levelkit.js')), problems = [], listed = new Map();
  const gamesDir = path.join(root, 'games');
  const games = fs.readdirSync(gamesDir).filter((g) => fs.existsSync(path.join(gamesDir, g, 'levels', 'index.json')));
  for (const g of games) {
    const dir = path.join(gamesDir, g, 'levels');
    let index; try { index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); } catch (e) { problems.push(`games/${g}/levels/index.json is not JSON`); continue; }
    for (const e of Array.isArray(index.levels) ? index.levels : []) {
      const file = path.resolve(dir, String(e.file || '')), rel = path.relative(root, file);
      if (rel.startsWith('..') || !/^games[\\/][^\\/]+[\\/]levels[\\/]/.test(rel)) { problems.push(`games/${g}: "${e.id}" names a file outside a game's levels folder (${e.file})`); continue; }
      if (!fs.existsSync(file)) { problems.push(`games/${g}: "${e.id}" names ${e.file}, which is not there`); continue; }
      if (!listed.has(file)) listed.set(file, []); listed.get(file).push({ game: g, entry: e });
    }
  }
  for (const g of games) for (const f of fs.readdirSync(path.join(gamesDir, g, 'levels'))) {
    const file = path.join(gamesDir, g, 'levels', f);
    if (f !== 'index.json' && fs.statSync(file).isFile() && !listed.has(file)) problems.push(`games/${g}/levels/${f} is in the folder but no index.json lists it: list it, or take it out`);
  }
  for (const [file, uses] of listed) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    let L; try { L = LV.validate(readLevel(file)); } catch (e) { problems.push(`${rel} does not read as a level (${e.message})`); continue; }
    const found = LV.privateFindings(L);
    for (const what of found.never) problems.push(`${rel} carries ${what}: export it again (the export leaves this out)`);
    if (found.own.length) for (const u of uses) if (u.entry.ownData !== true) problems.push(`${rel} carries the author's own data (${found.own.join(', ')}) and games/${u.game}/levels/index.json does not say "ownData": true for "${u.entry.id}"`);
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkLevels(path.join(HERE, '..'));
  if (problems.length) { console.error('Published levels:\n' + problems.map((p) => '  - ' + p).join('\n')); process.exit(1); }
  console.log('Published levels: nothing private, nothing unlisted.');
}
