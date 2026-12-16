/* OZONE — the plant library (classic script after app.js; shares the explorer's globals).
 *
 * Scanned plant models (library/, listed in library/index.json) drawn AS VEGETATION: instanced with the generated plants,
 * through the same shader — lit by the sun and the sky, shadowed, moved by the wind, thinned by distance — and placed by the
 * same rules. A library plant has a ROLE, the generated plant it stands in for; it takes a SHARE of that plant's places, so it
 * follows wetness, shade, the land model and painted biomes exactly as that plant does.
 *
 *   index.json   { models: [ { id, file, name, role, share, height: [min, max] (metres), variants, view, source, licence } ] }
 *     file       a single-file .glb in library/ (tools/pack-library-model.py makes one from a glTF and its textures):
 *                triangle meshes, one base-colour texture whose alpha is the cut-out, and optionally its normal map.
 *                Or, untextured, coloured per vertex (COLOR_0; tools/pack-vertex-colour-plant.py merges a many-material model into one).
 *                Meshopt compression is read.
 *     role       the generated plant it stands in for — fern, tallfern, grass, sedge, rush, cattail, forb — taking `share` of its
 *                places (shares of one role add up; 1 replaces it outright); also heath, the low heath shrubs. The bog plants —
 *                cottongrass, tussock, crowberry, sphagnum, cladonia — have no generated stand-in: they are drawn only where the library has them,
 *                on open peat and wet ground (crowberry and Cladonia lichen also on painted barrens). 'sapling' — the smallest trees (under 2.6 m) of the
 *                forest species listed in `species`. Any other role: listed in the Models tab only.
 *     far, near  optional: a coarser file with the same plants (root for root, same texture layout), drawn beyond `near` metres.
 *     variants   'roots': each root node of the file's scene is its own plant (a sheet of four ferns is four ferns);
 *                otherwise the whole file is one plant.
 *     view       how far it is drawn, metres (it shrinks away over the last quarter).
 *
 * Each plant is centred on its own base, scaled to unit height (an instance's scale is its height in metres) and darkened
 * toward its base and middle, where a real plant shades itself. If the library cannot be read the explorer carries on with
 * its generated plants. Library plants are not used by the streamed engine (Plant communities · streamed), whose plants are its own.
 *
 * STONES. A model whose role is 'rock' is a scanned stone or boulder, drawn wherever the explorer draws a rock: scattered stones,
 * a painted biome's stones, the channels' cobbles and boulders, and the Stones group of the model picker. Its extra fields:
 *     size       [min, max] the stone diameters (metres) it is drawn for; a stone takes a scan whose range holds it, chosen by
 *                `share` (the shares of all scans add up to the part of all stones drawn scanned; the rest stay generated).
 *     moss       0..1, how much of its top is greened, like the generated rocks (a scan already mossy wants little).
 *     sink       the part of its height set below the ground (0.2 by default), as a stone lies bedded in till.
 * A stone is opaque, scaled to unit diameter (an instance's scale is its diameter in metres), turned at random and shaded
 * darker toward the ground. It keeps its full scan out to `near` metres for a 1 m stone (farther for a boulder, nearer for a
 * cobble), its `far` level beyond, and is drawn out to `view` metres. Until the scans load, or if they cannot, rocks are generated. */
const LIBPLANTS = [], LIBROCKS = [];
// The library, listed in the Models tab: what each model is, where it came from and under what licence, how many of it stand
// in the scene now, and — for a plant that takes a share of a generated one — a slider for that share.
function renderLibraryPanel(models) {
  const box = document.getElementById('libraryList'); if (!box) return; box.textContent = '';
  if (!models.length) { const s = document.createElement('small'); s.textContent = 'The plant library is empty or could not be read.'; box.append(s); return; }
  for (const M of models) {
    const key = 'lib_' + M.id, P = LIBPLANTS.find((q) => q.key === key), loaded = !!SPECIES[key], row = document.createElement('div'); row.className = 'library-row';
    const b = document.createElement('b'); b.textContent = M.name; const st = document.createElement('small'); st.className = 'library-count'; st.dataset.key = key;
    const src = document.createElement('small'); if (M.url) { const a = document.createElement('a'); a.href = M.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = M.source || M.url; src.append(a); } else src.textContent = M.source || M.file; src.append(' · ' + (M.licence || 'licence not stated'));
    row.append(b, st, src);
    if (!loaded) { const e = document.createElement('small'); e.textContent = 'Not loaded (see the console).'; row.append(e); }
    else if (P && P.role === 'fern') {
      const lab = document.createElement('label'); lab.className = 'library-share'; const t = document.createElement('span'); t.textContent = 'Share of ground ferns'; const o = document.createElement('output'); o.textContent = Math.round(P.share * 100) + '%';
      const r = document.createElement('input'); r.type = 'range'; r.className = 'range'; r.min = '0'; r.max = '80'; r.step = '5'; r.value = String(Math.round(P.share * 100)); setRangeBackground(r); let deb;
      r.addEventListener('input', () => { P.share = +r.value / 100; o.textContent = r.value + '%'; setRangeBackground(r); clearTimeout(deb); deb = setTimeout(() => { buildForest(); SHADOW.dirty = true; }, 200); });
      lab.append(t, o); row.append(lab, r);
    }
    box.append(row);
  }
  const count = () => { for (const el of box.querySelectorAll('.library-count')) { let n = 0; for (const g of forestGroups) if (g.name === el.dataset.key) n += g.n; el.textContent = n ? n.toLocaleString() + ' in the scene' : 'none in the scene (not used by Plant communities)'; } };
  count(); clearInterval(renderLibraryPanel.timer); renderLibraryPanel.timer = setInterval(count, 1500);
}
(async function loadPlantLibrary() {
  let index; try { index = await (await fetch('library/index.json')).json(); } catch (e) { console.warn('[library] no plant library read', e.message); renderLibraryPanel([]); return; }
  const added = [], stones = [], FILES = {};
  for (const M of index.models || []) {
    try {
      const buf = await (FILES[M.file] = FILES[M.file] || fetch('library/' + M.file).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }));
      let { parts } = await parseGLB(buf.slice(0), M.name, { split: true });
      // One texture per plant: the one most of its triangles use (a simplified sapling's stem is a few stray triangles).
      { const by = new Map(); for (const p of parts) by.set(p.tex, (by.get(p.tex) || 0) + p.idx.length); const main = [...by].sort((a, b) => b[1] - a[1])[0][0]; parts = parts.filter((p) => p.tex === main); }
      const groups = new Map(); for (const p of parts) { const k = M.variants === 'roots' ? p.root : 0; (groups.get(k) || groups.set(k, []).get(k)).push(p); }
      const key = 'lib_' + M.id, tex = parts.find((p) => p.tex)?.tex || null, ntex = parts.find((p) => p.ntex)?.ntex || null, view = M.view || 40, rock = M.role === 'rock'; let tris = 0;
      // A far level ('far': a second file with the same plants, root for root, on the same texture) is drawn beyond 'near' metres.
      let far = null;
      if (M.far) { try { const fb = await (FILES[M.far] = FILES[M.far] || fetch('library/' + M.far).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }));
        const fp = (await parseGLB(fb.slice(0), M.name + ' (far)', { split: true })).parts; far = new Map(); for (const p of fp) { const k = M.variants === 'roots' ? p.root : 0; (far.get(k) || far.set(k, []).get(k)).push(p); }
        } catch (e) { console.warn('[library] ' + M.id + ' far level not loaded: ' + e.message); far = null; } }
      if (rock) SPECIES[key] = { ...SPECIES.rock, name: M.name, lod: [view], fade: view, moss: M.moss ?? 0.3, own: tex, ownN: ntex, stone: true, sized: 1, library: M };
      else SPECIES[key] = { name: M.name, lod: [view], fade: view, tint: [[.80, .90, .78], [1.06, 1.05, .92]], bark: [[.3, .3, .2], [.4, .4, .3]], barkStyle: 1, wind: [.035, .03, 3.2], trans: .5,
        proj: regVec(REG.fern[0]), projScale: 1, avg: [.26, .38, .15], own: tex, ownN: ntex, library: M };
      const herb = ['fern','tallfern','forb','sedge','grass','rush','tussock','cattail','cottongrass'].includes(M.role);
      if (herb) SPECIES[key].trans = .58;
      if (M.role === 'sapling') Object.assign(SPECIES[key], { wind: [.012, .02, 3.6], tint: [[.82, .9, .82], [1.04, 1.04, .96]] });
      if (M.tint) SPECIES[key].tint = M.tint;
      if (['grass', 'sedge', 'rush', 'cattail', 'cottongrass', 'tussock'].includes(M.role)) SPECIES[key].wind = [M.role === 'cattail' ? 0.05 : M.role === 'tussock' ? 0.07 : 0.11, 0.02, 3.4]; // grasses sway from the base
      if (M.role === 'moss' || M.role === 'sphagnum' || M.role === 'cladonia') SPECIES[key].wind = [0, 0.004, 2]; // a carpet barely stirs
      if (M.role === 'crowberry' || M.role === 'heath') SPECIES[key].wind = [M.role === 'heath' ? 0.02 : 0.004, 0.012, 3]; // low woody shrubs
      XRAY_KIND[key] = rock ? 'rock' : M.role === 'fern' || M.role === 'tallfern' ? 'fern' : M.role === 'sapling' || M.role === 'heath' ? 'shrub' : 'ground';
      const mesh = (ps, box) => {
        // This plant's own box: centred on its base, unit height. A stone: unit diameter, its base sunk `sink` of its height, part 7
        // (opaque); its far level keeps the near level's box, so the two match.
        let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; if (box) [lo, hi] = box; else for (const p of ps) for (let k = 0; k < p.v.length; k += 8) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p.v[k + c]); hi[c] = Math.max(hi[c], p.v[k + c]); }
        const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, H = Math.max(1e-3, hi[1] - lo[1]), D = Math.max(1e-3, hi[0] - lo[0], hi[2] - lo[2]), unit = rock ? D : H, base = lo[1] + (rock ? (M.sink ?? 0.2) * H : 0),
          R = D / 2 / H, n = ps.reduce((t, p) => t + p.idx.length, 0), out = new Float32Array(n * 10); let o = 0;
        for (const p of ps) for (const i of p.idx) { const k = i * 8, x = (p.v[k] - cx) / unit, y = (p.v[k + 1] - base) / unit, z = (p.v[k + 2] - cz) / unit, nl = Math.hypot(p.v[k + 3], p.v[k + 4], p.v[k + 5]) || 1;
          out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = p.v[k + 3] / nl; out[o + 4] = p.v[k + 4] / nl; out[o + 5] = p.v[k + 5] / nl; out[o + 6] = p.v[k + 6]; out[o + 7] = p.v[k + 7]; out[o + 8] = rock ? 7 : 6;
          // Soften flat card lighting towards the outside of the clump. Keep
          // the photographed normal map in charge where the scan has one.
          if (herb && !ntex) {
            const bend = .19 * Math.min(1, Math.max(0, y)) / Math.max(.1, R);
            const nx = out[o+3] + bend*x, ny = out[o+4] + .12, nz = out[o+5] + bend*z;
            const scale = 1 / (Math.hypot(nx, ny, nz) || 1);
            out[o+3] = nx*scale; out[o+4] = ny*scale; out[o+5] = nz*scale;
          }
          // A vertex-coloured plant (COLOR_0, linear) carries its colour, sRGB like a photograph's, as red and green in uv and
          // blue in the fraction of part 8 (the shader's vertex-colour branch), kept off the whole number: a part of exactly 8 can be
          // interpolated to 7.9999…, which would read back as full blue.
          if (p.col && !rock) { const q = i * p.colN, e = (c) => Math.pow(clamp(c, 0, 1), 1 / 2.2); out[o + 6] = e(p.col[q]); out[o + 7] = e(p.col[q + 1]); out[o + 8] = 8.05 + .9 * e(p.col[q + 2]); }
          out[o + 9] = rock ? clamp(.55 + .45 * ((p.v[k + 1] - base) / Math.max(1e-3, hi[1] - base) + .3), 0, 1) : clamp(.35 + .45 * y + .4 * Math.hypot(x, z) / Math.max(R, .1), 0, 1); o += 10; }
        return [out, n / 3, [lo, hi]]; };
      if (far) SPECIES[key].lod = [M.near || view * 0.4, view];
      for (const [k, ps] of groups) {
        const [out, t, box] = mesh(ps), lods = [createModelVAO(out)]; tris += t;
        if (far && far.get(k)) lods.push(createModelVAO(mesh(far.get(k), rock ? box : null)[0]));
        forestGroups.push({ name: key, sp: SPECIES[key], lods, data: new Float32Array(0), n: 0, buckets: [] });
      }
      if (rock) { LIBROCKS.push({ key, share: M.share ?? 1, size: M.size || [0.2, 2] }); stones.push([M.name, key, M.place || ((M.size || [0.2, 2])[0] + (M.size || [0.2, 2])[1]) / 2]); }
      else if (M.share > 0 || M.role === 'sapling') LIBPLANTS.push({ key, role: M.role, share: M.share || 0, species: M.species || [], height: M.height || [.4, .6] });
      if (!rock) added.push([M.name, key, ((M.height || [.4, .6])[0] + (M.height || [.4, .6])[1]) / 2]);
      console.log(`[library] ${M.name}: ${groups.size} ${rock ? 'stone' : 'plant'}${groups.size > 1 ? 's' : ''}, ${tris} triangles (${M.source || M.file}, ${M.licence || 'licence not stated'})`);
    } catch (e) { console.warn('[library] ' + M.id + ' not loaded: ' + e.message); }
  }
  renderLibraryPanel(index.models || []);
  if (!added.length && !stones.length) return;
  // Scanned stones join the picker's Stones group (after the generated ones, so earlier choices keep their places in the list).
  if (stones.length) LIBRARY.find(([g]) => g === 'Stones')?.[1].push(...stones);
  if (added.length) LIBRARY.push(['Plant library (scanned)', added]);
  fillModelList();
  buildForest(); SHADOW.dirty = true;
})();
