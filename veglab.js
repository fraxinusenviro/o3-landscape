/* OZONE LANDSCAPE — the Vegetation Lab's workbench, the parts that need no page (veglab.js).
 *
 * The Lab (vegapp.js, the window #vegStudio) is laid out as three panes: the species to choose from on the left, the plant
 * in the middle, and what it is made of on the right. This file is what that layout works out without a document, so it can
 * be tested (test/veglab.test.js):
 *   - the library pane's list: which species there are, what is known of each, and filtering, sorting and counting them;
 *   - the Inspector's "structure" rows: the one-line summary each group of the generator's schema shows when it is folded;
 *   - the render STYLES of the viewport (veg/preview.js setStyle): three-colour palettes and the arithmetic that maps a tone to them;
 *   - the icons, drawn here as inline SVG.
 * Nothing here knows the species or the schema by name: both are read from what the engine exports (VegTrees.allTrees,
 * speciesMeta, schemaFor), so a species pack or a new group of controls appears without a change in this file.
 *
 * The layout follows TreeGen Studio's "Mesh" workspace (github.com/SamG-Coder/ProcThreeTree, MIT): the arrangement and the way
 * the controls behave, written again here in OZONE's own code and visual language. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneVegLab = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const UPPER = new Set(['uk', 'usa', 'us']), SMALL = new Set(['and', 'of', 'the']);
  /** A tag word as a label: 'north-america' → 'North America', 'usa' → 'USA'. */
  const title = (w) => String(w || '').split(/[-_\s]+/).filter(Boolean).map((p, i) => (UPPER.has(p) ? p.toUpperCase() : i && SMALL.has(p) ? p : p[0].toUpperCase() + p.slice(1))).join(' ');
  const words = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);
  const KIND_NAMES = { garden: 'Garden', tree: 'Tree', shrub: 'Shrub', fern: 'Fern', palm: 'Palm' }, CAT_NAMES = { crop: 'Crop', ornamental: 'Ornamental', conifer: 'Conifer', broadleaf: 'Broadleaf', palm: 'Palm', fern: 'Fern' };
  const TYPE_FILTERS = [['', 'All assets'], ['tree', 'Trees'], ['shrub', 'Shrubs'], ['fern', 'Ferns'], ['palm', 'Palms'], ['garden', 'Garden plants'], ['definition', 'Your definitions']];
  const SORTS = [['library', 'Library order'], ['name', 'Name A–Z'], ['latin', 'Latin name'], ['tall', 'Tallest first'], ['short', 'Shortest first'], ['favs', 'Favourites first']];

  /* ----------------------------------------------------------------------------------------------- the library pane */
  /** The Asset Library's entries (assetlib.js catalogue) that the Lab can grow, each with what the pane filters by.
   *  `metaOf(speciesId)` → { type, regions, habitats, traits, palm, heightM } (VegTrees.speciesMeta and the preset), or null for a fern. */
  function labEntries(entries, metaOf) {
    const out = [];
    for (const e of entries || []) {
      if (!e || e.lab !== 'veglab' || typeof e.species !== 'string') continue;
      const m = (metaOf && metaOf(e.species)) || {}, fern = e.kind === 'fern', palm = !fern && (!!m.palm || (e.tags || []).includes('palm')), shrub = !fern && (!!m.shrub || e.category === 'shrubs');
      const garden = m.type === 'garden' || (e.tags || []).includes('garden');
      const kind = garden ? 'garden' : fern ? 'fern' : palm ? 'palm' : shrub ? 'shrub' : 'tree', cat = garden ? m.group || ((e.tags || []).includes('crop') ? 'crop' : 'ornamental') : fern ? 'fern' : palm ? 'palm' : m.type === 'conifer' ? 'conifer' : 'broadleaf';
      const h = e.height && e.height[1] ? e.height[1] : m.heightM || 0;
      out.push({ id: e.id, name: e.name, latin: e.latin || '', species: e.species, kind, cat, mine: e.type === 'definition', def: e.def || null, entry: e, order: out.length,
        regions: words(m.regions), habitats: words(m.habitats), traits: words(m.traits), heightM: h, source: e.source || '' });
    }
    return out;
  }
  const hay = (e) => e._hay || (e._hay = [e.name, e.latin, KIND_NAMES[e.kind], CAT_NAMES[e.cat], e.mine ? 'definition mine' : '', ...e.regions, ...e.habitats, ...e.traits].join(' ').toLowerCase().replace(/-/g, ' '));
  /** The entries that match F = { q, type ('' · tree · shrub · fern · palm · definition), cat, region, habitat, onlyFavourites, favourites (a Set of ids) }.
   *  Every word of `q` must be found in the name, the Latin name or a tag. "Trees" takes in the palms; "Palms" is the palms alone. */
  function filterEntries(list, F) {
    const f = F || {}, qs = String(f.q || '').toLowerCase().replace(/-/g, ' ').split(/\s+/).filter(Boolean), favs = f.favourites || new Set();
    return list.filter((e) => {
      if (f.type === 'definition' ? !e.mine : f.type === 'tree' ? !(e.kind === 'tree' || e.kind === 'palm') : f.type && e.kind !== f.type) return false;
      if (f.cat && e.cat !== f.cat) return false; if (f.region && !e.regions.includes(f.region)) return false; if (f.habitat && !e.habitats.includes(f.habitat)) return false;
      if (f.onlyFavourites && !favs.has(e.id)) return false;
      if (!qs.length) return true; const h = hay(e); return qs.every((w) => h.includes(w));
    });
  }
  /** A sorted copy: 'library' (the catalogue's own order), 'name', 'latin', 'tall', 'short', 'favs' (favourites first, then the catalogue's order). */
  function sortEntries(list, mode, favs) {
    const a = list.slice(), by = (f) => a.sort((x, y) => f(x, y) || x.order - y.order), F = favs || new Set();
    if (mode === 'name') return by((x, y) => x.name.localeCompare(y.name));
    if (mode === 'latin') return by((x, y) => (!x.latin) - (!y.latin) || x.latin.localeCompare(y.latin));
    if (mode === 'tall') return by((x, y) => y.heightM - x.heightM);
    if (mode === 'short') return by((x, y) => (!x.heightM) - (!y.heightM) || x.heightM - y.heightM);
    if (mode === 'favs') return by((x, y) => F.has(y.id) - F.has(x.id));
    return by(() => 0);
  }
  /** What there is to filter by, most common first: { kinds: { tree: n … }, cats: [[id, n]], regions: [[id, n]], habitats: [[id, n]], mine: n }. */
  function facets(list) {
    const kinds = {}, cats = new Map(), regions = new Map(), habitats = new Map(); let mine = 0;
    const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1), top = (m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    for (const e of list) { kinds[e.kind] = (kinds[e.kind] || 0) + 1; if (e.mine) mine++; inc(cats, e.cat); for (const r of e.regions) inc(regions, r); for (const h of e.habitats) inc(habitats, h); }
    return { kinds, cats: top(cats), regions: top(regions), habitats: top(habitats), mine };
  }
  /** The tag chips of an entry: its kind, its category, then where it grows and in what, the first of each first. → { shown: [label], more: n, all: [label] } */
  function chips(e, max) {
    const n = max == null ? 4 : max, rest = [...e.regions.slice(1), ...e.habitats.slice(1), ...e.traits].map(title), all = [];
    const add = (t) => { if (t && !all.includes(t)) all.push(t); };
    add(e.mine ? 'Your definition' : null); add(KIND_NAMES[e.kind]); add(CAT_NAMES[e.cat]); add(title(e.regions[0])); add(title(e.habitats[0])); rest.forEach(add);
    return { shown: all.slice(0, n), more: Math.max(0, all.length - n), all };
  }

  /* ------------------------------------------------------------------------------------------ the Inspector's rows */
  /** A value as its slider shows it: whole numbers for whole steps, more decimals for small ones, and the unit. */
  const fmtValue = (f, v) => (!(typeof v === 'number' && isFinite(v)) ? '—' : (f.step >= 1 ? Math.round(v) : Math.abs(v) < 0.1 ? v.toFixed(3) : v.toFixed(2)) + (f.unit ? ' ' + f.unit : ''));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? (+v.toFixed(d == null ? 2 : d)).toLocaleString('en') : null);
  /** The schema's fields by group, in the order the schema names them: [[group, [field …]] …]. */
  function groupFields(schema) { const g = new Map(); for (const f of schema || []) { if (!g.has(f.group)) g.set(f.group, []); g.get(f.group).push(f); } return [...g]; }
  /**
   * The one line a folded group shows: what a reader most wants to know of it, from the grown plant's own figures.
   * `get(key)` is the resolved parameter (VegTrees.getPath on the plant's params); `stats` the generator's stats. A group this
   * does not know is summed up by its first control, so a group added to the schema reads sensibly with no change here.
   */
  function groupSummary(group, fields, get, stats) {
    const st = stats || {}, g = String(group || '').toLowerCase(), F = fields || [], val = (re) => { const f = F.find((x) => re.test(x.key)); const v = f ? get(f.key) : undefined; return typeof v === 'number' && isFinite(v) ? v : null; };
    const join = (...p) => p.filter(Boolean).join(' · ');
    if (/trunk|stem/.test(g)) { const h = st.heightM != null ? st.heightM : val(/heightM$/); return join(h != null ? num(h, h < 3 ? 2 : 1) + ' m' : '', st.dbhM ? 'DBH ' + Math.round(st.dbhM * 100) + ' cm' : ''); }
    if (/root|buttress/.test(g)) { const n = val(/\.roots$/), b = val(/buttresses$/), fl = val(/flare$/); return join(n ? Math.round(n) + (Math.round(n) === 1 ? ' root' : ' roots') : '', b ? Math.round(b) + (Math.round(b) === 1 ? ' buttress' : ' buttresses') : '', fl != null ? 'Flare ' + num(fl) : '') || fallback(F, get); }
    if (/crown/.test(g)) { const n = val(/palm\.fronds$/); if (n != null) return join(Math.round(n) + ' fronds', val(/frondLen$/) != null ? num(val(/frondLen$/), 1) + ' m' : ''); return st.crownWidthM != null ? join(num(st.crownWidthM, 1) + ' m wide', st.crownBaseM != null ? 'from ' + num(st.crownBaseM, 1) + ' m' : '') : fallback(F, get); }
    if (/branch/.test(g)) { const fk = val(/forkHeight$/), wh = val(/internode$/); return join(st.branches != null ? st.branches.toLocaleString('en') : '', fk != null ? 'fork at ' + num(fk) : wh != null ? num(wh) + ' m whorls' : '') || fallback(F, get); }
    if (/foliage|leaf|leaves/.test(g)) { const d = val(/density$/i), n = val(/leaflets$/); return d != null ? join('Density ' + num(d), st.cards ? st.cards.toLocaleString('en') + ' sprays' : '') : n != null ? Math.round(n) + ' leaflet pairs' : fallback(F, get); }
    if (/frond/.test(g) && st.fronds != null) return join(st.fronds + ' fronds', st.pinnaPairs ? st.pinnaPairs + ' pinna pairs' : '');
    return fallback(F, get);
  }
  function fallback(F, get) { const f = F[0]; if (!f) return ''; const v = get(f.key); return typeof v === 'number' ? f.label.replace(/\s*\(.*\)$/, '') + ' ' + fmtValue(f, v) : ''; }
  /** How many of a group's controls have been moved from the species' own value (`overrides`: the lab's nested object of changed parameters). */
  function changedIn(fields, overrides) { let n = 0; for (const f of fields || []) { let o = overrides; for (const k of f.key.split('.')) o = o == null ? undefined : o[k]; if (o !== undefined) n++; } return n; }
  /** The level of detail the landscape would draw at this distance: `limits` = [near, mid, …] m (vegapp.js lodLimits). */
  const autoLod = (dist, limits) => (dist <= limits[0] ? 0 : dist <= limits[1] ? 1 : 2);
  /** The levels of detail a plant was grown at, however many: their names, and which of them the landscape changes between by distance.
   *  `n` levels; `names` the engine's own for them when it gives any (a plant's `lodNames`, or VegTrees.LOD_NAMES). With none given, three
   *  are Near, Mid, Far, and a fourth before them is a Hero level for close views. → { names: [n], auto: [near, mid, far] (indices) } */
  function lodLevels(n, names) {
    const N = Math.max(1, n | 0), given = Array.isArray(names) && names.length >= N ? names.slice(0, N).map((s) => String(s)) : null, base = ['Near', 'Mid', 'Far'];
    const out = given || Array.from({ length: N }, (_, i) => (N <= 3 ? base[i] : N === 4 ? ['Hero', ...base][i] : 'Level ' + i));
    const at = (w, d) => { const i = out.findIndex((s) => s.toLowerCase() === w); return i >= 0 ? i : Math.max(0, Math.min(N - 1, N - 3 + d)); };
    return { names: out.map((s) => s[0].toUpperCase() + s.slice(1)), auto: [at('near', 0), at('mid', 1), at('far', 2)] };
  }

  /* ---------------------------------------------------------------------------------------------------- the styles */
  /* A render style of the viewport: the plant's lit tone mapped to three colours (shadows, midtones, lights), one palette
   * for the foliage and one for the bark, on a backdrop of its own. `bands` > 1 cuts the tone into that many flat steps
   * (a cel look); `lit` is how much the tone follows the light alone rather than the painted leaf; `mix` how far the palette
   * replaces the plant's own colour. "Realism" is the plant as the engine draws it. */
  const STYLES = [
    { id: 'realism', name: 'Realism', about: 'The plant’s own colours, as the engine draws it.' },
    { id: 'anime', name: 'Anime', about: 'Three flat bands of light on the leaves and the bark.', bands: 3, lit: 1, mix: 1, mid: 0.5, leaf: ['#17375a', '#35a16c', '#e2f579'], bark: ['#3a2b52', '#a8657c', '#f6dc9c'], bg: ['#f4f8f1', '#cfdcd2'], floor: '#dfe8df', shadow: 0.2 },
    { id: 'blossom', name: 'Blossom', about: 'Spring pinks over dark wood.', bands: 0, lit: 0.55, mix: 0.92, mid: 0.48, leaf: ['#8a3f66', '#ee9dba', '#fff0f3'], bark: ['#2b2024', '#6e544b', '#cbb39d'], bg: ['#fbecee', '#e0c6cc'], floor: '#efd9dc', shadow: 0.2 },
    { id: 'woodcut', name: 'Woodcut', about: 'Two inks on paper.', bands: 2, lit: 0.8, mix: 1, mid: 0.5, leaf: ['#1c1a17', '#5f5a4e', '#e6dcc2'], bark: ['#1c1a17', '#4a443a', '#d9cfb6'], bg: ['#f1e7cd', '#d8caa8'], floor: '#e6dbbd', shadow: 0.3 },
    { id: 'aurora', name: 'Aurora', about: 'Teal light, violet shade.', bands: 0, lit: 0.5, mix: 0.94, mid: 0.5, leaf: ['#2a1f66', '#2aa6a4', '#c4f7e4'], bark: ['#1a1440', '#4b4191', '#aab8ea'], bg: ['#e3e9f5', '#b7c2dd'], floor: '#d3dbee', shadow: 0.22 },
    { id: 'ember', name: 'Ember', about: 'Late autumn, lit from within.', bands: 0, lit: 0.5, mix: 0.92, mid: 0.52, leaf: ['#5c1608', '#e2621b', '#ffd680'], bark: ['#23100a', '#5d3421', '#c7905c'], bg: ['#f7e6d0', '#dec19f'], floor: '#ecd6b8', shadow: 0.24 },
  ];
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  /** '#rrggbb' or '#rgb' → [r, g, b] in 0–1, or null when it is not a colour. */
  function hexToRgb(hex) { let h = String(hex == null ? '' : hex).trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, (c) => c + c); if (!/^[0-9a-f]{6}$/i.test(h)) return null; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
  const rgbToHex = (c) => '#' + c.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('');
  /** A tone cut into `n` flat steps that still reach both ends (n < 2: left as it is). The shader's own arithmetic (veg/preview.js). */
  const bandTone = (t, n) => (n >= 2 ? Math.min(Math.floor(clamp01(t) * n), n - 1) / (n - 1) : clamp01(t));
  /** The colour of a tone on a palette of three ([shadows, midtones, lights], each [r, g, b]); `mid` is where the middle colour sits. */
  function palette3(t, pal, mid) { const m = Math.max(0.02, Math.min(0.98, mid == null ? 0.5 : mid)), x = clamp01(t), a = x < m ? pal[0] : pal[1], b = x < m ? pal[1] : pal[2], k = x < m ? x / m : (x - m) / (1 - m); return a.map((v, i) => v + (b[i] - v) * k); }
  const styleOf = (id) => STYLES.find((s) => s.id === id) || STYLES[0];
  /** What the viewport is given for a style (veg/preview.js setStyle), with the user's own palette laid over the style's: null for Realism.
   *  `custom` = { leaf: [hex, hex, hex], bark: [hex, hex, hex] }, either missing or with entries that are not colours left to the style. */
  function styleUniforms(id, custom) {
    const s = styleOf(id); if (!s.leaf) return null; const c = custom || {}, pal = (k) => s[k].map((h, i) => hexToRgb(c[k] && c[k][i]) || hexToRgb(h));
    return { id: s.id, mix: s.mix, bands: s.bands || 0, lit: s.lit, mid: s.mid, leaf: pal('leaf'), bark: pal('bark'), bg: s.bg.map(hexToRgb), floor: hexToRgb(s.floor), shadow: s.shadow };
  }
  /** A style as a definition keeps it: { id, leaf?, bark? } with only palettes that differ from the style's own; null for Realism. And back, tolerant of anything. */
  function packStyle(id, custom) { const s = styleOf(id); if (!s.leaf) return null; const out = { id: s.id }, c = custom || {}; for (const k of ['leaf', 'bark']) { const p = s[k].map((h, i) => (hexToRgb(c[k] && c[k][i]) ? rgbToHex(hexToRgb(c[k][i])) : h)); if (p.some((h, i) => h !== s[k][i])) out[k] = p; } return out; }
  function readStyle(o) { if (!o || typeof o !== 'object' || !STYLES.some((s) => s.id === o.id && s.leaf)) return { id: 'realism', custom: {} }; const custom = {}; for (const k of ['leaf', 'bark']) if (Array.isArray(o[k]) && o[k].length === 3 && o[k].every((h) => hexToRgb(h))) custom[k] = o[k].map((h) => rgbToHex(hexToRgb(h))); return { id: o.id, custom }; }

  /* ----------------------------------------------------------------------------------------------------- the icons */
  const svg = (d, extra) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || '') + '>' + d + '</svg>';
  const ICONS = {
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    filter: svg('<path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/>'),
    star: svg('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z"/>'),
    starOn: svg('<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z" fill="currentColor"/>'),
    grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>'),
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
    details: svg('<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 10h16M4 14.5h16M10 10v9"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', ' stroke-width="2.4"'),
    chevron: svg('<path d="M9 5l7 7-7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    frame: svg('<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>'),
    floor: svg('<path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17"/><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/>'),
    figure: svg('<circle cx="12" cy="4.5" r="2"/><path d="M12 6.5v7.5M7 9.5l5-1.5 5 1.5M12 14l-3.5 6.5M12 14l3.5 6.5"/>'),
    sun: svg('<circle cx="12" cy="12" r="3.6"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>'),
    wind: svg('<path d="M3 9h10.5a2.5 2.5 0 1 0-2.4-3.2M3 13h15a2.5 2.5 0 1 1-2.4 3.2M3 17h7.5a2 2 0 1 1-1.9 2.6"/>'),
    rotate: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7"/><path d="M19.8 3.8v4h-4"/>'),
    pause: svg('<path d="M9 6v12M15 6v12"/>', ' stroke-width="2.2"'),
    home: svg('<path d="M4 11.5L12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/>'),
    cube: svg('<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5"/>'),
    layers: svg('<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16L12 20.5 20.5 16"/>'),
    hash: svg('<path d="M9.5 4l-2 16M16.5 4l-2 16M4.5 9h15.5M4 15h15.5"/>'),
    shuffle: svg('<path d="M3.5 7h3.2c2.4 0 3.6 1.2 5.3 5s2.9 5 5.3 5h3.2M3.5 17h3.2c1.3 0 2.3-.4 3.2-1.3M20.5 7h-3.2c-1.3 0-2.3.4-3.2 1.3"/><path d="M18 4.5L20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5"/>'),
    reset: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.6-5.7"/><path d="M4.2 3.8v4h4"/>'),
    trunk: svg('<path d="M9.5 21c.6-4 .6-9-.4-17M14.5 21c-.6-4-.6-9 .4-17"/><path d="M7 21h10M12 8v3M11 14.5v2"/>'),
    roots: svg('<path d="M12 3.5v7"/><path d="M12 10.5c-1 4-4 5-7.5 5.5M12 10.5c1 4 4 5 7.5 5.5M12 10.5v10M8 14.5c-.5 2.5-1.5 4-3 5.5M16 14.5c.5 2.5 1.5 4 3 5.5"/>'),
    branch: svg('<path d="M12 21v-9"/><path d="M12 12L6.5 6.5M12 12l5.5-5.5M12 15l-4-2.5M12 9V3.5M9 9V6.5M15 9V6.5"/>'),
    crown: svg('<path d="M12 21v-5"/><path d="M7 16a4.5 4.5 0 0 1-1.3-8.7A6.3 6.3 0 0 1 18 6.8 4.7 4.7 0 0 1 17 16z"/>'),
    leaf: svg('<path d="M5 19c-1-8 4-14 15-14 0 10-5 15.5-13 14.5"/><path d="M5 19c3-5 6.5-8 11-10"/>'),
    wood: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2"/>'),
    dice: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>', ' stroke-width="2.2"'),
    sliders: svg('<path d="M5 7h7M16 7h3M5 12h2M11 12h8M5 17h9M18 17h1"/><circle cx="14" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="17" r="2"/>'),
    panelLeft: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>'),
    panelRight: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>'),
    expand: svg('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'),
    download: svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>'),
    upload: svg('<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14"/>'),
    save: svg('<path d="M5 4.5h11l3.5 3.5v11.5h-14.5z"/><path d="M8 4.5v5h7v-5M8 19.5v-6h8v6"/>'),
    code: svg('<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    pin: svg('<path d="M12 21s6.5-5.8 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.2 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    triangle: svg('<path d="M12 4.5L20.5 19h-17z"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    clock: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'),
    palette: svg('<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 2-2s-.8-1.5-.8-2.5 1-1.5 2-1.5h1.8a3.5 3.5 0 0 0 3.5-3.5c0-4-3.8-7.5-8.5-7.5z"/><path d="M7.5 12h.01M9.5 8h.01M14 7.5h.01" stroke-width="2.4"/>'),
    cursor: svg('<path d="M5 4l5.5 15 2.3-6.2L19 10.5z"/>'),
    drawcall: svg('<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="16.5" r="3"/>'),
  };
  /** The icon a group of the schema is shown with: by what its name says, a set of sliders when it says nothing known. */
  function groupIcon(group) { const g = String(group || '').toLowerCase(); return /root|buttress/.test(g) ? 'roots' : /trunk|stem/.test(g) ? 'trunk' : /crown/.test(g) ? 'crown' : /branch/.test(g) ? 'branch' : /foliage|leaf|frond|pinna/.test(g) ? 'leaf' : /wood|bark/.test(g) ? 'wood' : /variation|random/.test(g) ? 'dice' : 'sliders'; }

  return { title, KIND_NAMES, CAT_NAMES, TYPE_FILTERS, SORTS, labEntries, filterEntries, sortEntries, facets, chips, fmtValue, groupFields, groupSummary, changedIn, autoLod, lodLevels,
    STYLES, styleOf, hexToRgb, rgbToHex, bandTone, palette3, styleUniforms, packStyle, readStyle, ICONS, groupIcon };
});
