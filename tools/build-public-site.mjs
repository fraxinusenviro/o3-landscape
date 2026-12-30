// The published site (GitHub Pages), built from the repository.
//
//   node tools/build-public-site.mjs <out>               the whole application, as it has always been published
//   node tools/build-public-site.mjs <out> --games-only  the games' site: the games and nothing that opens the application
//
// GAMES ONLY  The application (Home, Studio, the Wind Farm Simulator) is served from OZONE GIS, behind its sign-in; what
//             the public gets is the games. Every FILE the games may load is still published — a level game's page is the
//             application's own page built for one game, and the service worker caches one list for all of them — but the
//             pages that OPEN the application are replaced by a page that goes to the games, and the games' menu loses its
//             link to the editor. Nothing is deleted from the repository; this only decides what the public site holds.
// The Pages workflow passes --games-only when the repository variable PUBLIC_SITE is `games`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Top-level names the site never loads. */
const SKIP_TOP = new Set(['.git', '.github', 'tools', 'test', 'node_modules', '_site', 'docs', 'architecture.json', 'package.json', 'package-lock.json']);
/** The pages that open the application, replaced in a games-only site (path → where its replacement sends people). */
export const APPLICATION_PAGES = { 'index.html': 'games/', 'windsim/index.html': '../games/' };

export const keep = (rel) => { const parts = rel.split('/'); return !SKIP_TOP.has(parts[0]) && !/\.md$/i.test(rel) && !parts.some((p) => p === '.DS_Store'); };

/** The page put where an application page was: it goes to the games at once, and says so for anyone it does not move. */
export const redirectPage = (to) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>OZONE Games</title><meta http-equiv="refresh" content="0; url=${to}" /><link rel="canonical" href="${to}" /><meta name="robots" content="noindex" />
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1512;color:#e8efe9;font:16px system-ui,sans-serif}a{color:#b6f36a}</style></head>
<body><p>The games are at <a href="${to}">OZONE Games</a>.</p><script>location.replace(${JSON.stringify(to)});</script></body></html>
`;

/** The games' menu without its way into the editor. Throws if the link is not there to take out: the page changed, and this must be looked at. */
export function hubWithoutEditor(html) {
  const out = html.replace(/<a href="\.\.\/"[^>]*>[^<]*<\/a>/, '');
  if (out === html) throw new Error('games/index.html no longer has the link to the editor this build takes out: look at it again');
  return out;
}

function walk(root, dir = '', out = []) {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir ? dir + '/' + e.name : e.name; if (!keep(rel)) continue;
    if (e.isDirectory()) walk(root, rel, out); else if (e.isFile()) out.push(rel);
  }
  return out;
}

/** What the site holds: every file, and which of them are written rather than copied. */
export function plan(root, o = {}) {
  const files = walk(root).sort(), written = {};
  if (o.gamesOnly) {
    for (const [p, to] of Object.entries(APPLICATION_PAGES)) { if (!files.includes(p)) throw new Error(p + ' is not there to replace'); written[p] = redirectPage(to); }
    written['games/index.html'] = hubWithoutEditor(fs.readFileSync(path.join(root, 'games/index.html'), 'utf8'));
  }
  return { files, written };
}

export function build(root, out, o = {}) {
  const P = plan(root, o); let bytes = 0;
  for (const rel of P.files) {
    const to = path.join(out, rel); fs.mkdirSync(path.dirname(to), { recursive: true });
    if (rel in P.written) { fs.writeFileSync(to, P.written[rel]); bytes += Buffer.byteLength(P.written[rel]); } else { fs.copyFileSync(path.join(root, rel), to); bytes += fs.statSync(to).size; }
  }
  return { files: P.files.length, bytes, written: Object.keys(P.written) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), out = args.find((a) => !a.startsWith('--')), gamesOnly = args.includes('--games-only');
  if (!out) { console.error('usage: node tools/build-public-site.mjs <out> [--games-only]'); process.exit(2); }
  const r = build(path.join(HERE, '..'), path.resolve(out), { gamesOnly });
  console.log(`${gamesOnly ? 'The games\' site' : 'The whole application'}: ${r.files} files, ${(r.bytes / 1048576).toFixed(0)} MB` + (r.written.length ? ` · replaced: ${r.written.join(', ')}` : ''));
}
