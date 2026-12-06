/* Botany Blast's species list, from a built checkout of fraxinusenviro/NSFLORA (Fraxinus: NS Flora Explorer).
 *
 *   node tools/build-botany.mjs ../nsflora        (after `npm ci && npm run pipeline` there)
 *
 * Reads NSFLORA's published data (public/data) and writes games/botanyblast/species.json: one compact row for each species that has
 * a licensed photograph — names, family, functional group, habitat tags, wetland class, conservation rank, origin, how often
 * it is photographed in Nova Scotia, a short habitat line, and the photograph's address and credit. Nothing is invented
 * here: every field is NSFLORA's, whose own sources and licences are in its SOURCES_AND_LICENSING.md (summarised in
 * games/botanyblast/SOURCES.md). Photographs are not copied: the game shows them from iNaturalist's open-data store, with their credit. */
import fs from 'node:fs'; import path from 'node:path';
const root = process.argv[2]; if (!root) { console.error('usage: node tools/build-botany.mjs <path to nsflora>'); process.exit(1); }
const D = path.join(root, 'public/data'), read = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
const quiz = read('labs/quiz-species.json'), species = Array.isArray(quiz) ? quiz : quiz.species, summary = new Map(read('index/summary.json').map((r) => [r.slug, r])), manifest = read('manifest.json');
const GROUPS = ['tree', 'shrub', 'vine', 'fern-ally', 'graminoid', 'forest-herb', 'wetland-herb', 'aquatic-plant', 'other-herb', 'unclassified'];
const HABITATS = ['hardwood-forest', 'coniferous-forest', 'swamp', 'peatland', 'marsh', 'floodplain', 'shore', 'aquatic', 'salt-marsh', 'anthropogenic'];
const LICENCES = ['CC BY-NC 4.0', 'CC BY 4.0', 'CC0 1.0'], ORIGINS = ['native', 'introduced', 'uncertain'], PHOTO = 'https://inaturalist-open-data.s3.amazonaws.com/photos/';
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const cut = s.slice(0, n), dot = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; ')); return (dot > n * 0.5 ? cut.slice(0, dot + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…'); };
const rows = []; let skipped = 0;
for (const q of species) {
  const s = summary.get(q.slug), m = /photos\/(\d+)\/medium\.(\w+)$/.exec(q.image.url), lic = LICENCES.indexOf(q.image.credit.licenceName);
  if (!s || !m || lic < 0 || !/^S[1-5HXU]|^SNR|^SNA/.test(s.sRank || '')) { skipped++; continue; }
  let habitat = ''; try { const t = JSON.parse(fs.readFileSync(path.join(D, 'taxa', q.slug + '.json'), 'utf8')); habitat = clip(t.habitat && t.habitat.value, 150); } catch (e) { /* no page */ }
  const origin = ORIGINS.indexOf(s.origin === 'native' || s.origin === 'introduced' ? s.origin : 'uncertain');
  rows.push([q.slug, q.scientificName, q.commonName || '', q.family, GROUPS.indexOf(q.functionalGroup), q.habitats.map((h) => HABITATS.indexOf(h)).filter((i) => i >= 0), s.wetlandClass || '', s.sRank, origin, q.frequencyTier,
    habitat, m[1] + '.' + m[2], q.image.credit.observerName, q.image.credit.observationUrl.replace('https://www.inaturalist.org/observations/', ''), lic]);
}
rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
const out = { v: 1, from: 'fraxinusenviro/NSFLORA', built: manifest.builtAt.slice(0, 10), sources: manifest.sources.map((s) => ({ id: s.sourceId, name: s.name, version: s.version })),
  groups: GROUPS, habitats: HABITATS, licences: LICENCES, origins: ORIGINS, photo: PHOTO, observation: 'https://www.inaturalist.org/observations/', page: 'https://fraxinusenviro.github.io/NSFLORA/',
  fields: ['slug', 'scientific', 'common', 'family', 'group', 'habitats', 'wetland', 'srank', 'origin', 'tier', 'habitat', 'photo', 'by', 'observation', 'licence'], species: rows };
fs.writeFileSync('games/botanyblast/species.json', JSON.stringify(out));
console.log(rows.length + ' species written (' + skipped + ' skipped), ' + Math.round(fs.statSync('games/botanyblast/species.json').size / 1024) + ' kB');
