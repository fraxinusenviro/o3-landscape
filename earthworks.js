/* OZONE — earthworks: sculpting the terrain in the 3D view and on the plan view, and the drainage that follows from it
 * (classic script after planview.js; shares the explorer's globals). The arithmetic is sculpt.js (HRDEMSculpt); this file is
 * the tool: what is in hand, the panel, the two views, the design surface, the drainage comparison and the exports.
 *
 * THREE SURFACES, KEPT APART
 *   SOURCE        the terrain as delivered (S.surf — the LiDAR grid, smoothed as the Terrain tab says). Never written.
 *   DESIGN        the source plus the committed operations, in order (EARTH.design). `S.design` hands it to the explorer:
 *                 the mesh, walking, the watercourse channels, the water and the hydrology all read it.
 *   CONDITIONED   what the flow routing runs on: the design with depressions filled, or breached then filled — or left as
 *                 they are. A derived analytical surface, made per run, never shown as the terrain, its method recorded.
 *
 * HOW AN EDIT GOES. A tool is taken up; its geometry is drawn in either view (click corners in 3D or on the plan, or drag
 * a freehand outline on the plan; the brush is dragged). The operation is then PREVIEWED: evaluated against the design and
 * shown in both views with its area, depths and volumes and whatever it could not do as asked. Apply commits it; Cancel
 * drops it. Every commit is one step of Undo. The list of operations IS the design: it is kept per terrain in this browser,
 * exported as a log, and replays to the same surface.
 *
 * DRAINAGE. After each commit the square's flow routing is run again on the design (the full square and its analysis halo,
 * on the explorer's ~2 m analysis grid) and compared with the source. Before a commit, a LOCAL PREVIEW can route the edit's
 * own window at the surface's resolution: it shows where water goes inside the window, and cannot know what arrives from
 * outside it. Flow routing says where water WOULD run over a surface. It is not a rainfall–runoff or flood model: no
 * rainfall, infiltration, discharge, water level or flood depth is computed here, and none is shown.
 */
const EARTH = { open: false, tool: null, ops: [], undo: [], redo: [], rev: 0, G: null, source: null, design: null, display: null, protect: null, results: [],
  draft: { pts: [], line: [], spill: null }, stage: 'draw', pv: null, editing: -1, selected: -1, stroke: null, cursor: null, hover: null, tab: 'tool', busy: '', collapsed: false,
  show: { overlay: true, alpha: 0.7, lift: 0.5, lines: true }, lift: 0.5, layers: [{ name: 'Topsoil', thickness: 0.15, color: '#5b4025' }, { name: 'Subsoil', thickness: 0.35, color: '#9a6b3c' }],
  hy: { mode: 'breach', breachLen: 30, breachDepth: 5, minDepth: 0.1, src: null, des: null, stale: true, local: null, localOn: true, pour: null, show: { paths: true, srcPaths: true, divides: false, depr: true, diff: false } },
  section: { pts: null, station: 0.5, half: 12 }, regrow: true, P: {} };
(function () {
  const SC = window.HRDEMSculpt, E = EARTH; if (!SC) { console.warn('[earthworks] sculpt.js did not load'); return; }
  const $e = (id) => document.getElementById(id), make = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d = 1) => Number.isFinite(v) ? v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const vol = (v) => Number.isFinite(v) ? (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : fmt(v, 1)) + ' m³' : '—';
  const KIND = SC.KIND, isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const TOOLS = [['select', 'Select', 'Select a committed feature (click it in either view) to edit or delete it'], ['brush', 'Brush', 'Raise, lower, smooth or flatten with a brush — drag on the terrain or the plan'],
    ['grade', 'Grade', 'Grade an area to an elevation, or by an offset'], ['slope', 'Slope', 'Grade an area to a slope along a grade line'], ['platform', 'Platform', 'A level or cross-falling pad with cut and fill tie-in slopes'],
    ['channel', 'Channel', 'A channel or trench along a centreline'], ['watercourse', 'Stream', 'A designed watercourse: a channel with its cross-sections, profile, morphology, substrate and indicative hydraulics (Watercourse Studio)'], ['road', 'Road', 'A road along a centreline: travelled way, shoulders, ditches in cut, fill slopes, stationing and a vertical profile (Road Studio)'], ['waterbody', 'Water', 'A waterbody held at a level the terrain can hold: natural hollow or excavated basin (Waterbody Studio)'], ['berm', 'Berm', 'A berm or ridge along a centreline'], ['pond', 'Pond', 'A basin with a floor, inside slopes, a rim and an overflow'],
    ['breakline', 'Breakline', 'A line the surface is held to: a divide, a crest, a drain, an edge'], ['smooth', 'Smooth', 'Smooth an area, blend it from its edges, or restore the source'],
    ['section', 'Section', 'Draw a line to see a section of the source and the design'], ['pour', 'Catchment', 'Click a point to compare what drains to it on the source and on the design']];
  const ICON = { select: '<path d="M5 3l14 8-6 2-2 6z"/>', brush: '<path d="M4 17c3-1 4-5 8-5s5 4 8 3"/><path d="M12 4v5M9.5 6.5L12 4l2.5 2.5"/>', grade: '<path d="M3 17h5l2-6h4l2 6h5"/><path d="M10 11h4"/>', slope: '<path d="M3 18L21 8"/><path d="M3 18h18"/><path d="M17 6l4 2-2 4"/>',
    platform: '<path d="M3 18l4-8h10l4 8"/><path d="M7 10h10"/>', channel: '<path d="M3 7h5l3 9h2l3-9h5"/>', watercourse: '<path d="M4 4c4 3-2 7 2 10s6 1 8 6"/><path d="M10 4c3 3-1 6 2 9s6 2 7 7"/>', road: '<path d="M8 3L5 21M16 3l3 18"/><path d="M12 4v3M12 10v4M12 17v3"/>', waterbody: '<path d="M4 12c2-5 14-6 16 0s-14 6-16 0z"/><path d="M8 12h8" stroke-dasharray="2 2"/>', berm: '<path d="M3 17h4l3-8h4l3 8h4"/>', pond: '<path d="M3 8c3 0 3 8 9 8s6-8 9-8"/><path d="M7 11h10" stroke-dasharray="2 2"/>',
    breakline: '<path d="M3 18l5-9 5 5 8-9"/><circle cx="8" cy="9" r="1.4"/><circle cx="13" cy="14" r="1.4"/>', smooth: '<path d="M3 15c3-6 5 4 9-2s6 3 9-3"/>', section: '<path d="M3 20V8M3 20h18"/><path d="M3 14c4-6 7 3 10-1s5-3 8-5"/>', pour: '<path d="M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z"/>',
    undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 010 12"/>', redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 000 12"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', fold: '<path d="M6 9l6 6 6-6"/>', plan: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>' };
  const svg = (k, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

  /* ================================================================ tool settings (what the forms show) */
  const HV = { min: 0.1, max: 20, step: 0.25, unit: ': 1', blank: 'vertical' }, M = (min, max, step) => ({ min, max, step, unit: 'm' }), EL = { step: 0.05, unit: 'm' }, PCT = (min, max, step = 0.1) => ({ min, max, step, unit: '%' });
  const WCX = window.HRDEMWatercourse, RDX = window.HRDEMRoad, WBX = window.HRDEMWaterbody, wcClone = (o) => JSON.parse(JSON.stringify(o));
  // Operations whose whole design is their form (kept once, in params) and that a studio edits: watercourse, road, waterbody.
  const STUDIO = { watercourse: WCX, road: RDX, waterbody: WBX }, isStudio = (t) => !!STUDIO[t];
  const FIELDS = {
    brush: [['mode', 'Action', 'sel', [['raise', 'Raise (add material)'], ['lower', 'Lower (remove material)'], ['smooth', 'Smooth'], ['flatten', 'Flatten to an elevation']]], ['diameter', 'Brush diameter', 'num', M(0.5, 160, 0.5)],
      ['depth', 'Depth per pass', 'num', M(0.02, 5, 0.02), (p) => p.mode === 'raise' || p.mode === 'lower'], ['strength', 'Strength', 'num', PCT(1, 100, 1), (p) => p.mode === 'smooth' || p.mode === 'flatten'],
      ['falloff', 'Edge falloff', 'num', PCT(0, 100, 5)], ['smoothing', 'Smoothing', 'num', PCT(0, 100, 5), (p) => p.mode === 'raise' || p.mode === 'lower'], ['target', 'Target elevation', 'num', { ...EL, blank: 'where the stroke starts' }, (p) => p.mode === 'flatten']],
    grade: [['mode', 'Grade to', 'sel', [['elevation', 'An elevation'], ['offset', 'An offset from the terrain']]], ['value', (p) => p.mode === 'offset' ? 'Offset (+ up, − down)' : 'Target elevation', 'num', EL], ['only', 'Change', 'sel', [['both', 'Cut and fill'], ['cut', 'Cut only'], ['fill', 'Fill only']]],
      ['tieHV', 'Tie-in slope (H : V)', 'num', HV], ['tieLimit', 'Tie-in limit', 'num', M(1, 300, 1)]],
    slope: [['mode', 'Define by', 'sel', [['slope', 'A slope and direction'], ['between', 'Start and end elevations']]], ['slopePct', 'Slope (falls start → end)', 'num', PCT(-100, 100), (p) => p.mode !== 'between'],
      ['zStart', 'Start elevation', 'num', { ...EL, blank: 'terrain at the start' }], ['zEnd', 'End elevation', 'num', EL, (p) => p.mode === 'between'], ['tieHV', 'Tie-in slope (H : V)', 'num', HV], ['tieLimit', 'Tie-in limit', 'num', M(1, 300, 1)]],
    platform: [['elevation', 'Pad elevation', 'num', EL], ['crossfallPct', 'Crossfall', 'num', PCT(0, 25)], ['bearing', 'Falls toward (° from north)', 'num', { min: 0, max: 360, step: 5, unit: '°' }, (p) => p.crossfallPct > 0],
      ['cutHV', 'Cut slope (H : V)', 'num', HV], ['fillHV', 'Fill slope (H : V)', 'num', HV], ['tieLimit', 'Tie-in limit', 'num', M(1, 300, 1)]],
    channel: [['shape', 'Cross-section', 'sel', [['trapezoid', 'Trapezoid'], ['v', 'V'], ['parabolic', 'Parabolic'], ['rect', 'Rectangular trench']]], ['width', 'Bed width at start', 'num', M(0, 60, 0.1), (p) => p.shape !== 'v'], ['widthEnd', 'Bed width at end', 'num', { ...M(0, 60, 0.1), blank: 'same' }, (p) => p.shape !== 'v'],
      ['profile', 'Bed profile', 'sel', [['depth', 'A depth below the terrain'], ['grade', 'A constant grade'], ['ends', 'Between two elevations']]], ['depth', (p) => p.profile === 'grade' ? 'Depth at the start' : 'Depth', 'num', M(0.05, 20, 0.05), (p) => p.profile !== 'ends'],
      ['gradePct', 'Grade (falls start → end)', 'num', PCT(-20, 20, 0.05), (p) => p.profile === 'grade'], ['zStart', 'Bed elevation at start', 'num', { ...EL, blank: 'from the depth' }, (p) => p.profile !== 'depth'], ['zEnd', 'Bed elevation at end', 'num', EL, (p) => p.profile === 'ends'],
      ['fall', 'Hold a continuous fall', 'chk', null, (p) => p.profile === 'depth'], ['leftHV', 'Left bank (H : V)', 'num', { ...HV, blank: null }, (p) => p.shape !== 'rect'], ['rightHV', 'Right bank (H : V)', 'num', { ...HV, blank: null }, (p) => p.shape !== 'rect'], ['tieLimit', 'Bank limit', 'num', M(1, 300, 1)]],
    berm: [['mode', 'Crest by', 'sel', [['height', 'A height above the terrain'], ['elevation', 'An elevation']]], ['height', 'Crest height', 'num', M(0.05, 20, 0.05), (p) => p.mode !== 'elevation'], ['crestElev', 'Crest elevation', 'num', EL, (p) => p.mode === 'elevation'],
      ['crestWidth', 'Crest width', 'num', M(0, 40, 0.1)], ['leftHV', 'Left slope (H : V)', 'num', { ...HV, blank: null }], ['rightHV', 'Right slope (H : V)', 'num', { ...HV, blank: null }], ['ends', 'Ends', 'sel', [['taper', 'Tapered to the terrain'], ['round', 'Rounded'], ['blunt', 'Blunt (square)']]],
      ['taper', 'Taper length', 'num', { ...M(0.5, 100, 0.5), blank: '3 × height' }, (p) => p.ends === 'taper']],
    pond: [['bottomElev', 'Floor elevation', 'num', EL], ['overflowElev', 'Overflow (spill) elevation', 'num', EL], ['sideHV', 'Inside slopes (H : V)', 'num', { ...HV, blank: null }], ['embank', 'Build a rim embankment with a spillway', 'chk'],
      ['freeboard', 'Rim above the overflow', 'num', M(0, 3, 0.05), (p) => p.embank], ['outerHV', 'Outer slope (H : V)', 'num', { ...HV, blank: null }, (p) => p.embank], ['spillWidth', 'Spillway width', 'num', M(0.5, 30, 0.5), (p) => p.embank]],
    breakline: [['kind', 'Kind', 'sel', Object.entries(SC.BREAK_KINDS).map(([k, v]) => [k, v[0] + (v[1] === 'raise' ? ' (only raises)' : v[1] === 'lower' ? ' (only lowers)' : '')])], ['elev', 'Elevation', 'sel', [['drape', 'Follow the terrain'], ['ends', 'Straight between two elevations']]],
      ['zStart', 'Elevation at start', 'num', EL, (p) => p.elev === 'ends'], ['zEnd', 'Elevation at end', 'num', EL, (p) => p.elev === 'ends'], ['offset', 'Offset', 'num', M(-10, 10, 0.05)], ['blend', 'Blend width each side', 'num', M(0, 50, 0.5)],
      ['smoothLen', 'Smooth the line over', 'num', M(0, 50, 1), (p) => p.elev !== 'ends'], ['fall', 'Hold a continuous fall', 'chk', null, (p) => p.kind === 'drain' && p.elev !== 'ends'], ['protect', 'Protect from smoothing', 'chk']],
    watercourse: [['template', 'Cross-section', 'sel', WCX ? Object.entries(WCX.TEMPLATES) : [['trapezoid', 'Trapezoidal']]], ['bankfullWidth', 'Bankfull width', 'num', M(0.3, 80, 0.1)], ['bankfullDepth', 'Bankfull depth (thalweg)', 'num', M(0.05, 8, 0.05)],
      ['leftHV', 'Left bank (H : V)', 'num', { ...HV, blank: null }, (p) => !['v', 'u', 'custom'].includes(p.template)], ['rightHV', 'Right bank (H : V)', 'num', { ...HV, blank: null }, (p) => !['v', 'u', 'custom'].includes(p.template)],
      ['profile', 'Bed profile', 'sel', [['depth', 'Bankfull depth below the lower bank'], ['grade', 'A constant grade'], ['controls', 'Control points (profile editor)'], ['existing', 'Keep the existing bed']]], ['gradePct', 'Grade (falls downstream)', 'num', PCT(-20, 30, 0.05), (p) => p.profile === 'grade'],
      ['zStart', 'Bed at the upstream end', 'num', { ...EL, blank: 'from the depth' }, (p) => p.profile === 'grade'], ['fall', 'Hold a continuous fall', 'chk', null, (p) => p.profile === 'depth' || p.profile === 'existing'], ['tieLimit', 'Bank tie-in limit', 'num', M(1, 300, 1)]],
    road: [['surface', 'Surface', 'sel', RDX ? Object.entries(RDX.SURFACES) : [['gravel', 'Gravel']]], ['surfaceWidth', 'Surface width', 'num', M(1, 30, 0.1)], ['shoulderWidth', 'Shoulder width (each side)', 'num', M(0, 5, 0.1)],
      ['crossfallPct', 'Crossfall', 'num', PCT(0, 12, 0.5)], ['cutHV', 'Cut slope (H : V)', 'num', { ...HV, blank: null }], ['fillHV', 'Fill slope (H : V)', 'num', { ...HV, blank: null }], ['ditch', 'Ditches in cut', 'chk'],
      ['ditchDepth', 'Ditch depth below shoulder', 'num', M(0.1, 3, 0.05), (p) => p.ditch], ['profile', 'Vertical alignment', 'sel', [['ground', 'Follow the terrain (within the maximum grade)'], ['grade', 'A constant grade'], ['controls', 'PVIs with vertical curves']]],
      ['maxGradePct', 'Maximum grade', 'num', PCT(0.5, 25, 0.5)], ['gradePct', 'Grade (+ rises from the start)', 'num', PCT(-25, 25, 0.1), (p) => p.profile === 'grade'], ['zStart', 'Elevation at the start', 'num', { ...EL, blank: 'the terrain' }, (p) => p.profile === 'grade']],
    waterbody: [['mode', 'Basin', 'sel', [['excavate', 'Excavate a basin'], ['natural', 'Fill the hollow as it is']]], ['level', 'Water level', 'sel', [['auto', 'Automatic (rim less freeboard, or the spill)'], ['elevation', 'An elevation (never above the spill)']]],
      ['levelElev', 'Water level', 'num', EL, (p) => p.level === 'elevation'], ['freeboard', 'Freeboard below the rim', 'num', M(0, 3, 0.05), (p) => p.mode === 'excavate'], ['maxDepth', 'Deepest depth', 'num', M(0.2, 15, 0.1), (p) => p.mode === 'excavate'],
      ['shelfWidth', 'Shelf width', 'num', M(0, 30, 0.5), (p) => p.mode === 'excavate'], ['shelfDepth', 'Shelf depth', 'num', M(0, 2, 0.05), (p) => p.mode === 'excavate'], ['sideHV', 'Inside slope (H : V)', 'num', { ...HV, blank: null }, (p) => p.mode === 'excavate'], ['edgeHV', 'Bank slope (H : V)', 'num', { ...HV, blank: null }, (p) => p.mode === 'excavate']],
    smooth: [['mode', 'Action', 'sel', [['smooth', 'Smooth'], ['blend', 'Blend from the edges and breaklines'], ['restore', 'Restore the source surface']]], ['radius', 'Smoothing radius', 'num', M(0.5, 40, 0.5), (p) => p.mode === 'smooth'], ['strength', 'Strength', 'num', PCT(1, 100, 1)], ['feather', 'Feather at the edge', 'num', M(0, 30, 0.5), (p) => p.mode !== 'blend']],
  };
  const DEFAULTS = { brush: { mode: 'raise', diameter: 8, depth: 0.3, strength: 50, falloff: 70, smoothing: 0, target: null }, grade: { mode: 'elevation', value: null, only: 'both', tieHV: 3, tieLimit: 60 }, slope: { mode: 'slope', slopePct: 2, zStart: null, zEnd: null, tieHV: 3, tieLimit: 60 },
    platform: { elevation: null, crossfallPct: 0, bearing: 0, cutHV: 2, fillHV: 3, tieLimit: 60 }, channel: { shape: 'trapezoid', width: 1, widthEnd: null, profile: 'depth', depth: 0.6, gradePct: 1, zStart: null, zEnd: null, fall: true, leftHV: 2, rightHV: 2, tieLimit: 60 },
    berm: { mode: 'height', height: 1, crestElev: null, crestWidth: 1, leftHV: 2.5, rightHV: 2.5, ends: 'taper', taper: null }, pond: { bottomElev: null, overflowElev: null, sideHV: 3, embank: true, freeboard: 0.3, outerHV: 3, spillWidth: 2 },
    watercourse: WCX ? wcClone(WCX.DEFAULTS) : {}, road: RDX ? wcClone(RDX.DEFAULTS) : {}, waterbody: WBX ? wcClone(WBX.DEFAULTS) : {}, breakline: { kind: 'divide', elev: 'drape', zStart: null, zEnd: null, offset: 0, blend: 3, smoothLen: 4, fall: true, protect: true }, smooth: { mode: 'smooth', radius: 3, strength: 100, feather: 2 } };
  for (const k of Object.keys(DEFAULTS)) E.P[k] = isStudio(k) ? wcClone(DEFAULTS[k]) : { ...DEFAULTS[k] };
  /** The form's values → an operation. The form is kept on the operation (`ui`) so a feature reopens as it was set. */
  function buildOp(tool, P, d) {
    const u = { ...P }, o = { type: tool, pts: d.pts.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]), ui: u }; let p;
    if (tool === 'brush') p = { mode: u.mode, radius: u.diameter / 2, depth: u.depth, strength: u.strength / 100, hardness: 1 - u.falloff / 100, smooth: u.smoothing / 100, target: u.target };
    else if (tool === 'grade') p = { mode: u.mode, value: u.value, only: u.only, tieHV: u.tieHV, tieLimit: u.tieLimit };
    else if (tool === 'slope') { p = { mode: u.mode, slopePct: u.slopePct, zStart: u.zStart, zEnd: u.zEnd, tieHV: u.tieHV, tieLimit: u.tieLimit }; o.line = d.line.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]); }
    else if (tool === 'platform') p = { elevation: u.elevation, crossfallPct: u.crossfallPct || 0, bearing: u.bearing || 0, cutHV: u.cutHV, fillHV: u.fillHV, tieLimit: u.tieLimit };
    else if (tool === 'channel') p = { shape: u.shape, width: u.shape === 'v' ? 0 : u.width, widthEnd: u.shape === 'v' ? null : u.widthEnd, profile: u.profile, depth: u.depth, gradePct: u.gradePct, zStart: u.profile === 'depth' ? null : u.zStart, zEnd: u.zEnd, fall: u.fall, leftHV: u.leftHV, rightHV: u.rightHV, tieLimit: u.tieLimit };
    else if (tool === 'berm') p = { mode: u.mode, height: u.height, crestElev: u.crestElev, crestWidth: u.crestWidth, leftHV: u.leftHV, rightHV: u.rightHV, ends: u.ends, taper: u.taper };
    else if (tool === 'pond') { p = { bottomElev: u.bottomElev, overflowElev: u.overflowElev, sideHV: u.sideHV, embank: u.embank, freeboard: u.freeboard, outerHV: u.outerHV, spillWidth: u.spillWidth }; if (d.spill) o.spill = d.spill.slice(); }
    else if (isStudio(tool)) { p = wcClone(u); if (!p.id) p.id = tool.slice(0, 2) + '-' + Date.now().toString(36); delete o.ui; } // the design IS the form: kept once, in params
    else if (tool === 'breakline') p = { kind: u.kind, elev: u.elev, zStart: u.zStart, zEnd: u.zEnd, offset: u.offset || 0, blend: u.blend || 0, smoothLen: u.smoothLen, fall: u.fall, protect: u.protect };
    else p = { mode: u.mode, radius: u.radius, strength: u.strength / 100, feather: u.feather };
    o.params = p; return o;
  }

  /* ================================================================ the surfaces */
  const cell = () => Math.max(E.G.cx, E.G.cz);
  function nodataAt(x, z) { const g = S.hgrid; if (!g || !g.nodata) return false; const i = Math.round((x / S.width + 0.5) * (N - 1)) + g.hc, j = Math.round((z / S.depth + 0.5) * (N - 1)) + g.hc; return i >= 0 && j >= 0 && i < g.n && j < g.n && !!g.nodata[j * g.n + i]; }
  const ctx = () => ({ source: E.source, protect: E.protect, nodata: S.hgrid && S.hgrid.nodata ? nodataAt : null });
  /** Take the explorer's source surface as the base. True if it changed (a new terrain, or the smoothing was moved). */
  function bind() {
    const sg = sourceGrid(), same = E.G && E.source === sg.values && E.G.w === sg.w && E.G.width === S.width && E.G.depth === S.depth; if (same) return false;
    E.G = SC.makeGrid(null, sg.w, sg.h, S.width, S.depth); E.source = sg.values; E.design = Float32Array.from(sg.values); E.display = Float32Array.from(sg.values); E.protect = new Uint8Array(sg.values.length); E.results = []; tex.w = 0; return true;
  }
  const refDesign = () => { S.design = E.ops.length || E.pv || E.stroke ? { values: E.display, w: E.G.w, h: E.G.h } : null; };
  /** Show a window of the display surface: into whatever grid the mesh is drawn from, then the mesh and the overlay. */
  function paint(box) {
    if (!box) return; refDesign(); const sg = surfaceGrid(), G = E.G;
    if (sg.values !== E.display && sg.w === G.w && !S.viewSource) for (let j = box[1]; j <= box[3]; j++) sg.values.set(E.display.subarray(j * G.w + box[0], j * G.w + box[2] + 1), j * G.w + box[0]);
    if (!patchTerrainMesh(box[0], box[1], box[2], box[3])) createTerrainMesh(); texUpdate(box); E.linesDirty = true; planCut.dirty = true; planRedraw();
  }
  const paintAll = () => paint([0, 0, E.G.w - 1, E.G.h - 1]);
  const union = (a, b) => !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  /** Set the committed operations and replay them from the source. */
  function setOps(list, quiet) {
    bind(); E.ops = list; E.rev++; const r = SC.replay(E.G, E.source, list, ctx()); E.design = r.values; E.protect = r.protect; E.results = r.results; E.display.set(E.design); E.pv = null; E.totals = null;
    if (!quiet) { paintAll(); afterChange(); }
  }
  const pushUndo = () => { E.undo.push(E.ops); if (E.undo.length > 80) E.undo.shift(); E.redo.length = 0; };
  function totals() { if (!E.totals) E.totals = E.ops.length ? SC.stats(E.G, E.source, E.design) : { areaM2: 0, cutM3: 0, fillM3: 0, netM3: 0, maxCutM: 0, maxFillM: 0 }; return E.totals; }

  /* ---------------------------------------------------------------- kept per terrain, in this browser */
  const key = () => 'ozone.earth.' + `${S.source}|${S.origin.map((v) => (+v).toFixed(5)).join(',')}|${Math.round(S.width)}x${Math.round(S.depth)}`;
  function keep() { try { if (!E.ops.length) localStorage.removeItem(key()); else localStorage.setItem(key(), JSON.stringify({ v: 1, ops: E.ops, lift: E.lift, layers: E.layers })); E.keepFail = false; }
    catch (err) { if (!E.keepFail) showToast('The design is too large to keep in this browser — export the operation log to save it'); E.keepFail = true; } }
  function load() { try { const o = JSON.parse(localStorage.getItem(key()) || 'null'); if (o && Array.isArray(o.ops)) { if (o.lift > 0) E.lift = o.lift; if (Array.isArray(o.layers)) E.layers = o.layers; return o.ops; } } catch (err) { /* nothing kept */ } return []; }

  /* ---------------------------------------------------------------- after a change: the explorer follows */
  let reT = 0;
  function afterVisual() { E.totals = null; keep(); refDesign(); render(); clearTimeout(reT); reT = setTimeout(() => { try { createTerrainMesh(); if (E.regrow) buildForest(); buildMiniBackground(); } catch (err) { console.error('[earthworks] visual sculpt', err); } texUpdate(null); E.linesDirty = true; }, 900); }
  function afterChange() { E.totals = null; keep(); E.hy.stale = true; E.hy.local = null; refDesign(); render(); clearTimeout(reT); E.busy = 'Recalculating drainage…'; status(); reT = setTimeout(recompute, 450); }
  const tick = () => new Promise((r) => setTimeout(r, 16));
  async function recompute() {
    if (E.stroke) { reT = setTimeout(recompute, 300); return; } const t0 = performance.now(); E.busy = 'Recalculating the terrain and its drainage…'; status(); await tick();
    let lo = S.rawMin, hi = S.rawMax; if (E.ops.length) for (let k = 0; k < E.design.length; k += 3) { const v = E.design[k]; if (v < lo) lo = v; if (v > hi) hi = v; } S.min = lo; S.max = hi;
    try { computeHydro(); buildChannels(); createTerrainMesh(); buildRibbons(); if (E.regrow) buildForest(); buildMiniBackground(); if (!E.open || !E.tool) updateCameraToGround(); } catch (err) { console.error('[earthworks] rebuild', err); }
    texUpdate(null); E.linesDirty = true; await tick(); await drainage(); E.busy = ''; status(); render(); console.log(`[earthworks] ${E.ops.length} operation(s): terrain and drainage in ${Math.round(performance.now() - t0)} ms`);
  }
  // The analysis grid the hydrology runs on, with the design's change added (app.js computeHydro asks for it).
  let hgCache = { rev: -1, z0: null, out: null };
  window.earthHydroGrid = function (g0) {
    if (!E.ops.length || !E.G) return null; if (hgCache.rev === E.rev && hgCache.z0 === g0.z) return hgCache.out;
    const hard = E.ops.filter((o) => !o.visual), hv = hard.length === E.ops.length ? E.design : hard.length ? SC.replay(E.G, E.source, hard, ctx()).values : null; // visual-only sculpting never reaches the routing
    const d = hv ? SC.deltaToAnalysis(E.G, E.source, hv, N) : null; let out = null;
    if (d) { const z = Float32Array.from(g0.z), hc = g0.hc || 0, n = g0.n; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) z[(j + hc) * n + i + hc] += d[j * N + i]; out = { ...g0, z }; }
    hgCache = { rev: E.rev, z0: g0.z, out }; return out;
  };
  window.earthNewTerrain = function () { if (E.pv || E.stroke) { E.pv = null; E.stroke = null; } resetDraft(); E.G = null; E.undo.length = 0; E.redo.length = 0; E.editing = E.selected = -1; E.hy.src = E.hy.des = null; E.hy.pour = null; E.section.pts = null; S.viewSource = false;
    setOps(load(), true); refDesign(); E.hy.stale = true; if (E.ops.length) { E.linesDirty = true; setTimeout(() => { texUpdate(null); drainage().then(render); }, 600); } render(); };
  window.earthResurface = function () { if (!E.G) return; setOps(E.ops, true); refDesign(); E.hy.stale = true; setTimeout(() => { texUpdate(null); E.linesDirty = true; drainage().then(render); }, 300); };

  /* ================================================================ WebGL: the cut/fill overlay and the lines */
  const tex = { t: null, w: 0, h: 0, dummy: null };
  function texUpdate(box) {
    if (!E.G || !gl) return; const G = E.G, flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE16);
    if (!tex.t) tex.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex.t);
    const full = !box || tex.w !== G.w || tex.h !== G.h, b = full ? [0, 0, G.w - 1, G.h - 1] : box, bw = b[2] - b[0] + 1, bh = b[3] - b[1] + 1, d = new Float32Array(bw * bh);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { const k = (j + b[1]) * G.w + i + b[0]; d[j * bw + i] = E.display[k] - E.source[k]; }
    if (full) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, G.w, G.h, 0, gl.RED, gl.FLOAT, d); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); tex.w = G.w; tex.h = G.h; }
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, b[0], b[1], bw, bh, gl.RED, gl.FLOAT, d);
    gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al);
  }
  window.earthUniforms = function (program) {
    const on = E.open && !E.free && E.show.overlay && tex.w > 0 && (E.ops.length || E.pv || E.stroke) && !SHADOW.pass; gl.activeTexture(gl.TEXTURE16);
    if (!tex.dummy) { tex.dummy = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex.dummy); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
    gl.bindTexture(gl.TEXTURE_2D, on ? tex.t : tex.dummy); gl.uniform1i(gl.getUniformLocation(program, 'uEarth'), 16); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(gl.getUniformLocation(program, 'uEarthOn'), on ? 1 : 0, E.lift > 0 ? E.lift : 0, E.show.alpha, 4);
    if (E.open && E.tool === 'brush' && E.cursor) { const p = E.P.brush, col = p.mode === 'lower' ? [1, 0.5, 0.3] : p.mode === 'raise' ? [0.45, 0.8, 1] : [0.79, 0.93, 0.62];
      gl.uniform2f(gl.getUniformLocation(program, 'uBrushShape'), 0, 1 - p.falloff / 100); gl.uniform4f(gl.getUniformLocation(program, 'uBrush'), E.cursor[0], E.cursor[1], p.diameter / 2, 1); gl.uniform3f(gl.getUniformLocation(program, 'uBrushCol'), col[0], col[1], col[2]); }
  };
  // Lines draped on the terrain (GL_LINES through the terrain program): one mesh per colour, rebuilt when something moved.
  const LINES = { feat: [1, 0.9, 0.55], active: [0.79, 0.95, 0.5], flow: [0.3, 0.85, 1], flow0: [0.85, 0.85, 0.85], divide: [1, 0.62, 0.2], spill: [1, 0.35, 0.8], local: [0.6, 1, 0.85], wc: [0.55, 0.95, 1] }, lineMesh = {};
  function lineBuilder() { const v = [], ix = []; const seg = (a, b, lift = 0.35) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let q = 0; q < n; q++) { for (const t of [q / n, (q + 1) / n]) { const x = clamp(lerp(a[0], b[0], t), -S.width / 2, S.width / 2), z = clamp(lerp(a[1], b[1], t), -S.depth / 2, S.depth / 2); ix.push(v.length / 8); v.push(x, heightAt(x, z) + lift, z, 0, 1, 0, 0, 0); } } };
    return { seg, line: (pts, closed, lift) => { for (let q = 1; q < pts.length; q++) seg(pts[q - 1], pts[q], lift); if (closed && pts.length > 2) seg(pts[pts.length - 1], pts[0], lift); }, pin: (p, hgt = 2.5) => { const y = heightAt(p[0], p[1]); ix.push(v.length / 8, v.length / 8 + 1); v.push(p[0], y, p[1], 0, 1, 0, 0, 0, p[0], y + hgt, p[1], 0, 1, 0, 0, 0); }, done: () => v.length ? makeStaticMesh(v, ix) : null }; }
  function opOutline(B, op, lift) { if (KIND[op.type] === 'polygon') { B.line(op.pts, true, lift); if (op.line) { B.line(op.line, false, lift); B.pin(op.line[1], 1.5); } if (op.spill) B.pin(op.spill, 3); } else if (KIND[op.type] === 'line') B.line(op.pts, false, lift); else if (op.pts.length > 1) B.line(op.pts.filter((p, i) => i % 4 === 0 || i === op.pts.length - 1), false, lift); }
  function buildLines() {
    for (const k of Object.keys(lineMesh)) { destroyMesh(lineMesh[k]); lineMesh[k] = null; } E.linesDirty = false; if (!E.open || !E.show.lines) return;
    let B = lineBuilder(); E.ops.forEach((op, i) => { if (i !== E.selected && i !== E.editing) opOutline(B, op); }); lineMesh.feat = B.done();
    B = lineBuilder(); const d = E.draft; if (E.selected >= 0 && E.editing < 0 && E.ops[E.selected]) opOutline(B, E.ops[E.selected], 0.5);
    if (d.pts.length) { const closed = KIND[E.tool] === 'polygon' && E.stage !== 'draw', pts = E.stage === 'draw' && E.hover ? d.pts.concat([E.hover]) : d.pts; B.line(pts, closed, 0.5); for (const p of d.pts) B.pin(p); }
    if (d.line.length) { B.line(E.stage === 'line' && E.hover ? d.line.concat([E.hover]) : d.line, false, 0.6); for (const p of d.line) B.pin(p, 3.5); } if (d.spill) B.pin(d.spill, 4);
    if (E.section.pts) { B.line(E.tool === 'section' && E.stage === 'draw' && E.hover ? E.section.pts.concat([E.hover]) : E.section.pts, false, 0.6); for (const p of E.section.pts) B.pin(p, 3); } if (E.hy.pour) B.pin(E.hy.pour, 6);
    lineMesh.active = B.done();
    if (typeof window.wcLines === 'function') { const b = lineBuilder(); try { window.wcLines(b); } catch (err) { console.warn('[earthworks] watercourse lines', err); } lineMesh.wc = b.done(); }
    const H = E.hy, sh = H.show, an = (A, key, f) => { if (!A) return; const b = lineBuilder(); f(A, b); lineMesh[key] = b.done(); };
    if (sh.paths) an(H.des, 'flow', (A, b) => { for (let q = 0; q < A.segs.length; q += 4) b.seg([A.segs[q], A.segs[q + 1]], [A.segs[q + 2], A.segs[q + 3]], 0.3); });
    if (sh.srcPaths && E.ops.length) an(H.src, 'flow0', (A, b) => { for (let q = 0; q < A.segs.length; q += 4) b.seg([A.segs[q], A.segs[q + 1]], [A.segs[q + 2], A.segs[q + 3]], 0.2); });
    if (sh.divides) an(H.des, 'divide', (A, b) => { for (let q = 0; q < A.divs.length; q += 4) b.seg([A.divs[q], A.divs[q + 1]], [A.divs[q + 2], A.divs[q + 3]], 0.4); });
    if (sh.depr || H.pour) an(H.des, 'spill', (A, b) => { if (sh.depr) for (const D of A.deprs) { if (D.pathXZ.length > 1) b.line(D.pathXZ, false, 0.45); if (D.spillXZ) b.pin(D.spillXZ, 4); } if (A.catchLine) for (const l of A.catchLine) b.line(l, false, 0.5); });
    if (H.local && E.pv) { const b = lineBuilder(); for (let q = 0; q < H.local.segs.length; q += 4) b.seg([H.local.segs[q], H.local.segs[q + 1]], [H.local.segs[q + 2], H.local.segs[q + 3]], 0.3); for (const p of H.local.pits) b.pin(p, 2); lineMesh.local = b.done(); }
  }
  window.earthDraw = function () {
    if (!E.open) return; if (E.linesDirty) buildLines(); const loc = gl.getUniformLocation(terrainProgram, 'uLineCol'); gl.uniform1f(gl.getUniformLocation(terrainProgram, 'uAlpha'), 1);
    for (const k of Object.keys(LINES)) { const m = lineMesh[k]; if (!m) continue; const c = LINES[k]; gl.uniform4f(loc, c[0], c[1], c[2], 1); drawMesh(m, 3, gl.LINES); } gl.uniform4f(loc, 0, 0, 0, 0);
  };
  if (typeof createTerrainMesh === 'function') { const f = createTerrainMesh; createTerrainMesh = function () { const r = f.apply(this, arguments); E.linesDirty = true; return r; }; }

  /* ================================================================ drawing a feature, previewing it, committing it */
  function resetDraft() { E.draft = { pts: [], line: [], spill: null }; E.stage = 'draw'; E.hover = null; }
  function clearPreview() { const pv = E.pv; E.pv = null; E.hy.local = null; if (!pv || !E.G) return; if (pv.full) { E.display.set(E.design); paintAll(); } else if (pv.res && pv.res.box) { const b = pv.res.box; for (let j = b[1]; j <= b[3]; j++) E.display.set(E.design.subarray(j * E.G.w + b[0], j * E.G.w + b[2] + 1), j * E.G.w + b[0]); paint(b); } refDesign(); }
  function setTool(t) {
    if (E.free && t !== 'brush') { E.free = false; panel.classList.remove('ew-free'); if (!t) { show(false); return; } }
    if (E.stroke) strokeCancel(); if (t !== E.tool || E.editing >= 0) { clearPreview(); resetDraft(); if (E.editing >= 0) { E.editing = -1; } }
    E.tool = t; E.cursor = null; if (t && t !== 'select') E.selected = -1;
    if (t) { for (const k of ['identify', 'pin', 'place', 'paint', 'scatter']) { const b = document.querySelector('#toolBar [data-tool="' + k + '"]'); if (b && b.classList.contains('on') && window.TerrainExplorer && TerrainExplorer.setTool) TerrainExplorer.setTool(k); } if (typeof paintSetActive === 'function') paintSetActive(false); document.exitPointerLock?.(); if (S.viewSource) viewSource(false); }
    if (t === 'section') E.section.pts = null; E.tab = 'tool'; E.linesDirty = true; render(); planRedraw();
  }
  const groundMean = (pts) => { let s = 0, lo = Infinity; for (const p of pts) { const v = SC.sample(E.G, E.design, p[0], p[1]); s += v; if (v < lo) lo = v; } return { mean: s / pts.length, lo }; };
  function seedDefaults() { const P = E.P[E.tool], d = E.draft, r1 = (v) => Math.round(v * 10) / 10; if (!d.pts.length) return;
    const ring = KIND[E.tool] === 'polygon' ? SC.densify(d.pts.concat([d.pts[0]]), 2) : d.pts, g = groundMean(ring);
    if (E.tool === 'grade' && P.value == null) P.value = P.mode === 'offset' ? 0.5 : r1(g.mean); if (E.tool === 'platform' && P.elevation == null) P.elevation = r1(g.mean);
    if (E.tool === 'pond') { if (P.overflowElev == null) P.overflowElev = r1(g.lo); if (P.bottomElev == null) P.bottomElev = r1(P.overflowElev - 1.5); }
    if (E.tool === 'berm' && P.mode === 'elevation' && P.crestElev == null) P.crestElev = r1(g.mean + 1);
    if ((E.tool === 'channel' && P.profile === 'ends') || (E.tool === 'breakline' && P.elev === 'ends')) { const a = SC.sample(E.G, E.design, d.pts[0][0], d.pts[0][1]), b = SC.sample(E.G, E.design, d.pts[d.pts.length - 1][0], d.pts[d.pts.length - 1][1]), dz = E.tool === 'channel' ? -(P.depth || 0.5) : 0; if (P.zStart == null) P.zStart = r1(a + dz); if (P.zEnd == null) P.zEnd = r1(b + dz); }
    if (E.tool === 'slope' && P.mode === 'between' && d.line.length === 2) { if (P.zStart == null) P.zStart = r1(SC.sample(E.G, E.design, d.line[0][0], d.line[0][1])); if (P.zEnd == null) P.zEnd = r1(SC.sample(E.G, E.design, d.line[1][0], d.line[1][1])); } }
  const onTerrain = (p) => p && Math.abs(p[0]) <= S.width / 2 && Math.abs(p[1]) <= S.depth / 2;
  /** A click or tap on the ground, from either view. */
  function addPoint(p, tolM) {
    if (!E.tool) return; bind(); if (!onTerrain(p)) { showToast('That point is off the terrain'); return; } const d = E.draft, t = E.tool, tol = tolM || Math.max(1.5, cell() * 1.5);
    if (t === 'select') { pick(p, tol * 2); return; }
    if (t === 'pour') { E.hy.pour = p.slice(); E.tab = 'drain'; catchments(); E.linesDirty = true; render(); planRedraw(); return; }
    if (t === 'section') { if (!E.section.pts || E.stage !== 'draw') { E.section.pts = []; E.stage = 'draw'; } E.section.pts.push(p.slice()); E.linesDirty = true; render(); planRedraw(); return; }
    if (t === 'brush') return;
    if (E.stage === 'draw') { if (KIND[t] === 'polygon' && d.pts.length > 2 && Math.hypot(p[0] - d.pts[0][0], p[1] - d.pts[0][1]) < tol) { finishShape(); return; } d.pts.push(p.slice()); }
    else if (E.stage === 'line') { d.line.push(p.slice()); if (d.line.length >= 2) { d.line.length = 2; E.stage = 'ready'; seedDefaults(); preview(true); } }
    else if (E.stage === 'spill') { d.spill = p.slice(); E.stage = 'ready'; preview(true); }
    else return;
    E.linesDirty = true; render(); planRedraw();
  }
  function finishShape() {
    const t = E.tool, d = E.draft; if (t === 'section') { if (E.section.pts && E.section.pts.length > 1) { E.section.pts = dedupe(E.section.pts); E.stage = 'ready'; } E.linesDirty = true; render(); planRedraw(); return; }
    if (E.stage !== 'draw' || !KIND[t] || KIND[t] === 'path') return; d.pts = dedupe(d.pts); const need = KIND[t] === 'polygon' ? 3 : 2;
    if (d.pts.length < need) { showToast(need === 3 ? 'An area needs at least three corners' : 'A line needs at least two points'); return; }
    if (t === 'road' && RDX) { bind(); d.pts = RDX.prepareCentreline(E.G, d.pts, { smooth: !E.P.road.keepLine }); }
    if (t === 'watercourse' && WCX) { bind(); d.pts = WCX.prepareCentreline(E.G, E.design, d.pts, { smooth: !E.P.watercourse.keepLine, keepDirection: !!E.P.watercourse.keepDirection }); if (!E.P.watercourse.id) E.P.watercourse.id = 'wc-' + Date.now().toString(36); if (E.editing < 0) E.P.watercourse.L0 = null; } // a new line: its stations start here
    E.stage = t === 'slope' && d.line.length < 2 ? 'line' : 'ready'; seedDefaults(); E.linesDirty = true; if (E.stage === 'ready') preview(true); else { render(); planRedraw(); }
  }
  const dedupe = (pts) => pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > Math.min(0.5, cell() * 0.5));
  let pvT = 0;
  function preview(now) { clearTimeout(pvT); if (now) doPreview(); else pvT = setTimeout(doPreview, 140); }
  function doPreview() {
    if (!E.tool || !FIELDS[E.tool] || E.tool === 'brush' || E.stage !== 'ready') return; bind(); const op = buildOp(E.tool, E.P[E.tool], E.draft), prev = E.pv; let pv;
    if (E.editing >= 0) { const list = E.ops.slice(); list[E.editing] = op; const errs = SC.validate(E.G, op);
      if (errs.length) { pv = { op, res: { errors: errs, warnings: [], box: null, stats: null, meta: {} }, full: true, list: null }; E.display.set(E.design); }
      else { const r = SC.replay(E.G, E.source, list, ctx()); E.display.set(r.values); pv = { op, res: r.results[E.editing], full: true, list, replay: r }; } E.pv = pv; paintAll(); }
    else { const res = SC.evaluate(E.G, E.design, op, ctx()); let dirty = null;
      if (prev && prev.res.box) { const b = prev.res.box; for (let j = b[1]; j <= b[3]; j++) E.display.set(E.design.subarray(j * E.G.w + b[0], j * E.G.w + b[2] + 1), j * E.G.w + b[0]); dirty = b; }
      if (res.box) { SC.writeBox(E.G, E.display, res.box, res.out); dirty = union(dirty, res.box); } pv = { op, res }; E.pv = pv; if (dirty) paint(dirty); else refDesign(); }
    extraWarnings(pv); E.hy.local = null; if (E.hy.localOn && pv.res.box && !pv.full) localDrainage(pv.res.box); E.linesDirty = true; render(); planRedraw();
  }
  // What only the app can say: a berm across a drainage path, from the last full run on the design.
  function extraWarnings(pv) { const A = E.hy.des || E.hy.src, op = pv.op; if (!A || pv.res.errors.length || (op.type !== 'berm' && op.type !== 'grade' && op.type !== 'platform' && op.type !== 'road')) return; let mx = 0; const thr = S.hyd.channelHa * 1e4;
    const pts = SC.densify(KIND[op.type] === 'polygon' ? op.pts.concat([op.pts[0]]) : op.pts, A.cell); for (const p of pts) { const a = A.area[A.idx(p[0], p[1])]; if (a > mx) mx = a; }
    if (mx >= thr && (op.type === 'berm' || op.type === 'road' || pv.res.stats && pv.res.stats.fillM3 > pv.res.stats.cutM3)) pv.res.warnings.push({ code: 'blocks', text: `This crosses a drainage path carrying about ${fmt(mx / 1e4, 2)} ha of contributing area (last full run). Filling across it will hold that water back unless an opening, a culvert or a channel carries it through. Culverts are not modelled here.` }); }
  function apply() {
    const pv = E.pv; if (!pv || pv.res.errors.length) return; if (!pv.full && !pv.res.box) { showToast('Nothing would change'); return; }
    pushUndo();
    if (pv.full) { E.ops = pv.list; E.rev++; E.design = pv.replay.values; E.protect = pv.replay.protect; E.results = pv.replay.results; E.display.set(E.design); E.selected = E.editing; E.editing = -1; E.pv = null; E.tool = 'select'; resetDraft(); paintAll(); }
    else { const r = pv.res; SC.writeBox(E.G, E.design, r.box, r.out); if (r.protect) for (const k of r.protect) E.protect[k] = 1; if (r.ways) for (const k of r.ways) if (!E.protect[k]) E.protect[k] = 2; /* a road's carriageway: later roads keep their curbs, sidewalks and slopes off it */ E.ops = E.ops.concat([pv.op]); E.rev++; E.results.push({ box: r.box, warnings: r.warnings, errors: [], stats: r.stats, meta: r.meta }); E.pv = null; resetDraft();
      // keep the same tool in hand for the next one, with fresh elevations
      for (const k of ['value', 'elevation', 'bottomElev', 'overflowElev', 'zStart', 'zEnd', 'crestElev']) if (k in E.P[pv.op.type] && DEFAULTS[pv.op.type][k] == null) E.P[pv.op.type][k] = null;
      // the next watercourse keeps the section settings, not this one's identity, features or profile points
      if (isStudio(pv.op.type)) { E.selected = E.ops.length - 1; E.tool = 'select'; if (pv.op.type !== 'watercourse') Object.assign(E.P[pv.op.type], { id: null, name: pv.op.type === 'road' ? 'Road' : 'Pond', controls: [], accept: [] }); }
      if (pv.op.type === 'watercourse') Object.assign(E.P.watercourse, { id: null, name: 'Watercourse', units: [], sections: [], controls: [], substrate: [], accept: [], L0: null, profile: E.P.watercourse.profile === 'controls' ? 'depth' : E.P.watercourse.profile }); }
    showToast(`${SC.LABEL[pv.op.type]} applied · cut ${vol(pv.res.stats ? pv.res.stats.cutM3 : 0)} · fill ${vol(pv.res.stats ? pv.res.stats.fillM3 : 0)}`); afterChange(); planRedraw();
  }
  function cancel() { if (E.stroke) strokeCancel(); const was = E.editing; clearPreview(); resetDraft(); if (was >= 0) { E.editing = -1; E.tool = 'select'; E.selected = was; } if (E.tool === 'section') E.section.pts = null; E.linesDirty = true; render(); planRedraw(); }
  function undo() { if (E.stroke || !E.undo.length) return; cancel(); E.redo.push(E.ops); E.selected = -1; setOps(E.undo.pop()); showToast('Undone · ' + E.ops.length + ' operation' + (E.ops.length === 1 ? '' : 's')); }
  function redo() { if (E.stroke || !E.redo.length) return; cancel(); E.undo.push(E.ops); E.selected = -1; setOps(E.redo.pop()); showToast('Redone'); }
  function resetToSource() { if (!E.ops.length) return; cancel(); pushUndo(); E.selected = -1; setOps([]); showToast('Reset to the source surface · Undo brings the design back'); }
  function removeOp(i) { cancel(); pushUndo(); E.selected = -1; setOps(E.ops.filter((o, q) => q !== i)); showToast('Removed · later operations were replayed over the terrain without it'); }
  function editOp(i) { const op = E.ops[i]; if (!op || op.type === 'brush') return; cancel(); E.editing = i; E.selected = i; E.tool = op.type; E.P[op.type] = isStudio(op.type) ? { ...wcClone(DEFAULTS[op.type]), ...wcClone(op.params) } : { ...DEFAULTS[op.type], ...(op.ui || {}) }; E.draft = { pts: op.pts.map((p) => p.slice()), line: (op.line || []).map((p) => p.slice()), spill: op.spill ? op.spill.slice() : null }; E.stage = 'ready'; E.tab = 'tool'; preview(true); }
  /** A whole shape drawn on the plan (a rectangle, a circle, an arc…) for the tool in hand: its points, as if clicked, then finished. */
  function drawShape(pts) {
    const t = E.tool; if (!t || t === 'select' || t === 'brush' || t === 'pour' || !pts || pts.length < 2) return false; bind();
    if (!pts.every(onTerrain)) { showToast('Part of that shape is off the terrain'); return false; }
    if (t === 'section') { E.section.pts = pts.map((p) => p.slice()); E.stage = 'draw'; finishShape(); return true; }
    if (E.stage !== 'draw') return false; E.draft.pts = E.draft.pts.concat(pts.map((p) => p.slice())); finishShape(); return true;
  }
  /** Move, turn or copy a committed operation: f maps a list of points to its new places. One Undo step. */
  function transformOp(i, f, copy, what) {
    const op = E.ops[i]; if (!op || op.type === 'brush') return false; const n = { ...op, pts: f(op.pts) };
    if (op.line && op.line.length) n.line = f(op.line); if (op.spill) n.spill = f([op.spill])[0];
    if (!n.pts.every(onTerrain) || (n.line && !n.line.every(onTerrain)) || (n.spill && !onTerrain(n.spill))) { showToast('That would put part of it off the terrain'); return false; }
    if (copy) { n.params = JSON.parse(JSON.stringify(op.params || {})); if (op.ui) n.ui = JSON.parse(JSON.stringify(op.ui)); if (isStudio(op.type) && n.params.id) n.params.id = op.type.slice(0, 2) + '-' + Date.now().toString(36); if (n.params.name) n.params.name += ' (copy)'; }
    cancel(); pushUndo(); const list = copy ? E.ops.concat([n]) : E.ops.map((o, q) => (q === i ? n : o)); setOps(list); E.tool = 'select'; E.selected = copy ? list.length - 1 : i; E.linesDirty = true; render(); planRedraw();
    showToast(`${SC.LABEL[op.type] || op.type} ${copy ? 'copied' : what || 'moved'} · Undo puts it back`); return true;
  }
  function pick(p, tol) { let best = -1, bd = tol; const o = {};
    E.ops.forEach((op, i) => { let d; if (KIND[op.type] === 'polygon') { SC.nearRing(op.pts, p[0], p[1], o); d = o.inside ? 0 : o.d; } else if (op.pts.length > 1) d = SC.nearLine(SC.lineIndex(op.pts), p[0], p[1], o).d - (op.type === 'brush' ? op.params.radius : 0); else d = Math.hypot(p[0] - op.pts[0][0], p[1] - op.pts[0][1]) - op.params.radius; if (d <= bd) { bd = d; best = i; } });
    E.selected = best; E.linesDirty = true; if (best >= 0) E.tab = 'tool'; render(); planRedraw(); }

  /* ---------------------------------------------------------------- the brush: live dabs, then one recorded operation */
  let strokeRaf = 0;
  function strokeBegin() { bind(); const P = E.P.brush; E.stroke = { pts: [], last: null, box: null, dirty: null, target: P.target }; refDesign(); }
  function strokeTo(x, z) {
    const st = E.stroke; if (!st || !onTerrain([x, z])) { if (st) st.last = null; return; } const P = E.P.brush, r = P.diameter / 2, sp = SC.dabSpacing(E.G, r);
    if (P.mode === 'flatten' && st.target == null) st.target = +SC.sample(E.G, E.design, x, z).toFixed(2);
    const p = { mode: P.mode, radius: r, depth: P.depth, strength: P.strength / 100, hardness: 1 - P.falloff / 100, target: st.target }, dab = (a, b) => { if (st.pts.length >= 6000) return; st.pts.push([+a.toFixed(2), +b.toFixed(2)]); const bx = SC.applyDab(E.G, E.display, a, b, p, E.protect); st.box = union(st.box, bx); st.dirty = union(st.dirty, bx); };
    if (!st.last) { dab(x, z); st.last = [x, z]; } else { let d = Math.hypot(x - st.last[0], z - st.last[1]); while (d >= sp) { const t = sp / d; st.last = [lerp(st.last[0], x, t), lerp(st.last[1], z, t)]; dab(st.last[0], st.last[1]); d = Math.hypot(x - st.last[0], z - st.last[1]); } }
    if (!strokeRaf) strokeRaf = requestAnimationFrame(() => { strokeRaf = 0; if (E.stroke && E.stroke.dirty) { const b = E.stroke.dirty; E.stroke.dirty = null; paint(b); } });
  }
  function strokeRestore(st) { const b = st.box; if (b) for (let j = b[1]; j <= b[3]; j++) E.display.set(E.design.subarray(j * E.G.w + b[0], j * E.G.w + b[2] + 1), j * E.G.w + b[0]); }
  function strokeEnd() {
    const st = E.stroke; if (!st) return; E.stroke = null; if (!st.pts.length) { refDesign(); return; }
    // The live dabs were a preview. The stroke is committed as ONE operation, evaluated the way a replay will evaluate it.
    strokeRestore(st); const op = buildOp('brush', { ...E.P.brush, target: st.target }, { pts: st.pts }); if (E.free) op.visual = true; const res = SC.evaluate(E.G, E.design, op, ctx());
    if (res.errors.length || !res.box) { paint(st.box); if (res.errors.length) showToast(res.errors[0]); return; }
    pushUndo(); SC.writeBox(E.G, E.design, res.box, res.out); SC.writeBox(E.G, E.display, res.box, res.out); E.ops = E.ops.concat([op]); E.rev++; E.results.push({ box: res.box, warnings: res.warnings, errors: [], stats: res.stats, meta: res.meta }); E.lastStroke = res; paint(union(st.box, res.box)); if (op.visual) afterVisual(); else afterChange();
  }
  function strokeCancel() { const st = E.stroke; if (!st) return; E.stroke = null; strokeRestore(st); paint(st.box); }
  window.earthCancelStroke = strokeCancel; window.earthBrushing = () => E.open && E.tool === 'brush';

  /* ---------------------------------------------------------------- the 3D view */
  const pointGround = (e) => { const r = canvas.getBoundingClientRect(), locked = document.pointerLockElement === canvas; return groundAt(locked ? 0 : (e.clientX - r.left) / r.width * 2 - 1, locked ? 0 : 1 - (e.clientY - r.top) / r.height * 2); };
  window.earthPointerDown = function (e) {
    if (!E.open || E.tool !== 'brush') return false; S.clicked = true; $e('centerPrompt')?.classList.add('hidden');
    if (e.button === 2 || e.button === 1 || e.altKey) { S.dragging = true; return true; } if (e.button !== 0) return true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ } strokeBegin(); const g = pointGround(e); E.cursor = g; if (g) strokeTo(g[0], g[1]); e.preventDefault(); return true;
  };
  window.earthClick = function (e) { if (!E.open || !E.tool) return false; if (E.tool === 'brush') return true; const g = pointGround(e); if (!g) { showToast('That point is off the terrain'); return true; } addPoint([g[0], g[1]], Math.max(2, S.mode === 'orbit' ? S.orbit.dist * 0.02 : 2)); return true; };
  let hoverT = 0;
  canvas.addEventListener('pointermove', (e) => { if (!E.open || !E.tool || S.dragging || S.panning) return;
    if (E.tool === 'brush') { const g = pointGround(e); E.cursor = g; if (E.stroke) { if (g) strokeTo(g[0], g[1]); else E.stroke.last = null; } return; }
    const now = performance.now(); if (now - hoverT < 60 || (E.stage !== 'draw' && E.stage !== 'line')) return; hoverT = now; const g = pointGround(e); E.hover = g ? [g[0], g[1]] : null; if (E.draft.pts.length || E.draft.line.length || (E.tool === 'section' && E.section.pts)) E.linesDirty = true; });
  canvas.addEventListener('pointerleave', () => { if (!E.stroke) E.cursor = null; });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { if (E.stroke && !E.stroke.plan) strokeEnd(); });
  canvas.addEventListener('dblclick', (e) => { if (E.open && E.tool && E.tool !== 'brush' && E.stage === 'draw') { e.preventDefault(); finishShape(); } });
  canvas.addEventListener('contextmenu', (e) => { if (E.open && E.tool === 'brush') e.preventDefault(); });
  canvas.addEventListener('wheel', (e) => { if (E.open && E.tool === 'brush' && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); brushSize(Math.exp(-(e.deltaY || e.deltaX) * 0.0015)); } }, { passive: false, capture: true });
  function brushSize(f) { const P = E.P.brush; P.diameter = clamp(Math.round(P.diameter * f * 2) / 2 || 0.5, 0.5, 160); const i = $e('ewf-diameter'); if (i) i.value = P.diameter; planRedraw(); }
  function keys(e) {
    if (!E.open || !E.tool) return false; const ae = document.activeElement, tag = (ae?.tagName || '').toLowerCase(); if ((tag === 'input' && !['range', 'checkbox'].includes(ae.type)) || tag === 'textarea' || tag === 'select') return false;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (E.free && document.body.classList.contains('oz-scene') && ((mod && (k === 'z' || k === 'y')) || k === 'escape')) return false; // the Scene Editor's brush: its Undo and Esc are the editor's
    if (mod && k === 'z') { e.shiftKey ? redo() : undo(); return true; } if (mod && k === 'y') { redo(); return true; } if (mod || e.altKey) return false;
    if (k === 'enter') { if (E.stage === 'draw' && (E.draft.pts.length || (E.tool === 'section' && E.section.pts))) { finishShape(); return true; } if (E.pv) { apply(); return true; } return false; }
    if (k === 'escape') { if (E.pv || E.draft.pts.length || E.stroke || E.editing >= 0 || (E.tool === 'section' && E.section.pts)) { cancel(); return true; } setTool(null); return true; }
    if (k === 'backspace' && E.stage === 'draw' && E.draft.pts.length) { E.draft.pts.pop(); E.linesDirty = true; render(); planRedraw(); return true; }
    if (E.tool === 'brush' && (k === '[' || k === ']')) { brushSize(k === '[' ? 1 / 1.15 : 1.15); return true; }
    return false;
  }
  window.addEventListener('keydown', (e) => { if (e.ozoneForwarded || e.defaultPrevented) return; if (keys(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // Another click tool taken up (identify, pins, place, the biome brush) puts this one down.
  document.addEventListener('click', (e) => { if (E.tool && e.isTrusted !== undefined && e.target.closest && e.target.closest('#toolBar [data-tool="identify"],#toolBar [data-tool="pin"],#toolBar [data-tool="place"],#toolBar [data-tool="paint"]')) setTool(null); }, true);
  window.addEventListener('ozone-brush', () => { if (typeof PAINT !== 'undefined' && PAINT.active && E.tool) setTool(null); });

  /* ================================================================ the plan view */
  const planRedraw = () => { if (window.PlanView && PlanView.state.open) PlanView.draw(); };
  const planCut = { cv: null, dirty: true }, planHy = { cv: null, key: '' };
  function cutCanvas() {
    const G = E.G; if (!planCut.cv || planCut.cv.width !== G.w || planCut.cv.height !== G.h) { planCut.cv = document.createElement('canvas'); planCut.cv.width = G.w; planCut.cv.height = G.h; planCut.dirty = true; }
    if (!planCut.dirty) return planCut.cv; planCut.dirty = false; const g = planCut.cv.getContext('2d'), im = g.createImageData(G.w, G.h), d = im.data, lift = E.lift > 0 ? E.lift : 0;
    for (let k = 0; k < G.w * G.h; k++) { const dz = E.display[k] - E.source[k], a = Math.abs(dz); if (a < 0.02) continue; const t = clamp(a / 4, 0, 1), o = k * 4, band = lift ? 1 - 0.12 * (Math.floor(a / lift) % 2) : 1;
      if (dz < 0) { d[o] = lerp(250, 140, t) * band; d[o + 1] = lerp(158, 23, t) * band; d[o + 2] = lerp(92, 20, t) * band; } else { d[o] = lerp(128, 20, t) * band; d[o + 1] = lerp(204, 51, t) * band; d[o + 2] = lerp(245, 158, t) * band; } d[o + 3] = 235; }
    g.putImageData(im, 0, 0); return planCut.cv;
  }
  function hyCanvas() { // ponding on the design (blue), and optionally the change in contributing area
    const H = E.hy, A = H.des; if (!A) return null; const k0 = [A.stamp, H.show.depr, H.show.diff, H.src && H.src.stamp].join('|'); if (planHy.key === k0 && planHy.cv) return planHy.cv; planHy.key = k0;
    const c = planHy.cv || (planHy.cv = document.createElement('canvas')); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), d = im.data, hc = A.hc, n = A.n;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j + hc) * n + i + hc, o = (j * N + i) * 4;
      if (H.show.diff && H.src && H.src.n === n) { const r = Math.log10((A.area[k] + 1) / (H.src.area[k] + 1)); if (Math.abs(r) > 0.3) { const t = clamp(Math.abs(r) / 2, 0, 1); if (r > 0) { d[o] = 20; d[o + 1] = 90 + 100 * t; d[o + 2] = 255; } else { d[o] = 255; d[o + 1] = 150 - 60 * t; d[o + 2] = 40; } d[o + 3] = 90 + 150 * t; } }
      if (H.show.depr && A.deprLabel[k] >= 0) { d[o] = 40; d[o + 1] = 120; d[o + 2] = 235; d[o + 3] = 150; } }
    g.putImageData(im, 0, 0); return c;
  }
  const HANDLE = 11;
  const overlay = {
    active: () => E.open && !!E.tool, cancel: () => { if (E.stroke) strokeCancel(); overlay.pd = null; overlay.drag = null; },
    /** The middles of the draft's sides, where a point can be added (only once it is drawn: previewed or being edited). */
    mids() { const d = E.draft, out = []; if (E.stage !== 'ready' || !E.tool || E.tool === 'brush' || E.tool === 'section' || d.pts.length < 2) return out; const ring = KIND[E.tool] === 'polygon', n = d.pts.length;
      for (let i = 0; i < (ring ? n : n - 1); i++) { const a = d.pts[i], b = d.pts[(i + 1) % n]; out.push({ i, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }); } return out; },
    handles() { const h = [], d = E.draft; d.pts.forEach((p, i) => h.push([d.pts, i])); d.line.forEach((p, i) => h.push([d.line, i])); if (d.spill) h.push([d, 'spill']); if (E.section.pts) E.section.pts.forEach((p, i) => h.push([E.section.pts, i])); return h; },
    down(w, e, scale) { bind(); this.scale = scale;
      if (E.tool === 'brush') { strokeBegin(); E.stroke.plan = true; E.cursor = w; strokeTo(w[0], w[1]); return; }
      const d = E.draft, ring = KIND[E.tool] === 'polygon', least = ring ? 3 : 2;
      // Alt-click a point to take it away; click the + between two points to add one there (and drag it).
      if (e && e.altKey && E.stage === 'ready') { const i = d.pts.findIndex((p) => Math.hypot(p[0] - w[0], p[1] - w[1]) * scale < HANDLE); if (i >= 0) { if (d.pts.length > least) { d.pts.splice(i, 1); E.linesDirty = true; preview(true); } else showToast(ring ? 'An area keeps at least three corners' : 'A line keeps at least two points'); return; } }
      if (E.stage === 'ready' && E.tool !== 'section') { const m = this.mids().find((q) => Math.hypot(q.p[0] - w[0], q.p[1] - w[1]) * scale < HANDLE * 0.8); if (m) { d.pts.splice(m.i + 1, 0, m.p.slice()); this.drag = { arr: d.pts, i: m.i + 1, moved: true }; E.linesDirty = true; return; } }
      for (const [arr, i] of this.handles()) { const p = arr[i]; if (Math.hypot(p[0] - w[0], p[1] - w[1]) * scale < HANDLE && !(E.stage === 'draw' && arr === E.draft.pts && i === 0 && KIND[E.tool] === 'polygon' && arr.length > 2)) { this.drag = { arr, i, moved: false }; return; } }
      this.pd = { w, free: [w], moved: false }; },
    move(w, e, dragging, scale) { this.scale = scale; E.hover = w;
      if (E.tool === 'brush') { E.cursor = w; if (E.stroke && dragging) strokeTo(w[0], w[1]); return; }
      if (this.drag && dragging) { if (onTerrain(w)) { this.drag.arr[this.drag.i] = w.slice(); this.drag.moved = true; E.linesDirty = true; if (E.stage === 'ready' && E.tool !== 'section') preview(); else if (E.tool === 'section') drawSections(); } return; }
      const pd = this.pd; if (pd && dragging) { const l = pd.free[pd.free.length - 1]; if (Math.hypot(w[0] - pd.w[0], w[1] - pd.w[1]) * scale > 7) pd.moved = true; if (pd.moved && Math.hypot(w[0] - l[0], w[1] - l[1]) * scale > 3) pd.free.push(w); }
      if (E.draft.pts.length || E.draft.line.length) E.linesDirty = true; },
    up(w, e, scale) {
      if (E.tool === 'brush') { if (E.stroke) strokeEnd(); return; }
      if (this.drag) { const dr = this.drag; this.drag = null; if (!dr.moved) return; if (E.stage === 'ready' && E.tool !== 'section') preview(true); else { render(); } return; }
      const pd = this.pd; this.pd = null; if (!pd) return;
      // A drag draws a freehand outline or line in one go; a click places one corner.
      if (pd.moved && pd.free.length > 4 && E.stage === 'draw' && !E.draft.pts.length && (KIND[E.tool] === 'polygon' || KIND[E.tool] === 'line' || E.tool === 'section')) {
        const pts = SC.simplify(pd.free.filter(onTerrain), Math.max(0.4, 2.5 / scale)); if (E.tool === 'section') { E.section.pts = pts; E.stage = 'draw'; finishShape(); } else { E.draft.pts = pts; finishShape(); } return; }
      if (!pd.moved) addPoint(pd.w, HANDLE / scale); },
    dbl() { if (E.stage === 'draw') finishShape(); },
    key: (e) => keys(e),
    hint(w) { const at = E.G && w && onTerrain(w) ? ` · ${w[0].toFixed(0)}, ${(-w[1]).toFixed(0)} m · source ${SC.sample(E.G, E.source, w[0], w[1]).toFixed(2)} m · design ${SC.sample(E.G, E.display, w[0], w[1]).toFixed(2)} m` : ''; return 'EARTHWORKS · ' + hintText() + at; },
    draw(c, toScreen, scale, W, H) {
      if (!E.G) return; const [x0, z0] = toScreen(-S.width / 2, -S.depth / 2), sw = S.width * scale, sh = S.depth * scale, Hy = E.hy;
      const path = (pts, closed) => { c.beginPath(); pts.forEach((p, i) => { const [a, b] = toScreen(p[0], p[1]); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (closed) c.closePath(); };
      const stroke2 = (col, w = 1.8, dash) => { c.setLineDash([]); c.strokeStyle = '#0b1513'; c.lineWidth = w + 1.6; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
      const segs = (S4, col, w, dash) => { c.beginPath(); for (let q = 0; q < S4.length; q += 4) { const [a, b] = toScreen(S4[q], S4[q + 1]), [a2, b2] = toScreen(S4[q + 2], S4[q + 3]); c.moveTo(a, b); c.lineTo(a2, b2); } c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
      if (E.show.overlay && (E.ops.length || E.pv || E.stroke)) { c.imageSmoothingEnabled = scale * E.G.cx < 3; c.globalAlpha = E.show.alpha; c.drawImage(cutCanvas(), x0 - scale * E.G.cx / 2, z0 - scale * E.G.cz / 2, sw + scale * E.G.cx, sh + scale * E.G.cz); c.globalAlpha = 1; c.imageSmoothingEnabled = true; }
      if (E.show.lines) { const hc = hyCanvas(), cs = S.width / (N - 1) * scale; if (hc && (Hy.show.depr || Hy.show.diff)) { c.imageSmoothingEnabled = false; c.drawImage(hc, x0 - cs / 2, z0 - cs / 2, sw + cs, sh + cs); c.imageSmoothingEnabled = true; }
        if (Hy.show.srcPaths && Hy.src && E.ops.length) segs(Hy.src.segs, '#e8e8e8', 1.1, [4, 3]); if (Hy.show.paths && Hy.des) segs(Hy.des.segs, '#3fd6ff', 1.7); if (Hy.show.divides && Hy.des) segs(Hy.des.divs, '#ff9d2e', 1.5);
        if (Hy.show.depr && Hy.des) for (const D of Hy.des.deprs) { if (D.pathXZ.length > 1) { path(D.pathXZ); c.strokeStyle = '#ff5ad0'; c.lineWidth = 1.6; c.setLineDash([2, 3]); c.stroke(); c.setLineDash([]); } if (D.spillXZ) { const [a, b] = toScreen(D.spillXZ[0], D.spillXZ[1]); c.fillStyle = '#ff5ad0'; c.beginPath(); c.moveTo(a, b - 6); c.lineTo(a + 5, b + 4); c.lineTo(a - 5, b + 4); c.closePath(); c.fill(); } }
        if (Hy.pour) { for (const [A, col, dash] of [[Hy.src, '#f2f2f2', [5, 4]], [Hy.des, '#ff5ad0', null]]) if (A && A.catchLine) for (const l of A.catchLine) { path(l); stroke2(col, 1.6, dash); } const [a, b] = toScreen(Hy.pour[0], Hy.pour[1]); c.beginPath(); c.arc(a, b, 5, 0, TAU); c.fillStyle = '#ff5ad0'; c.fill(); c.strokeStyle = '#0b1513'; c.lineWidth = 1.5; c.stroke(); }
        if (Hy.local && E.pv) { segs(Hy.local.segs, '#9dffe0', 1.4, [1.5, 2.5]); const b = Hy.local.bounds, [a1, b1] = toScreen(b[0], b[1]), [a2, b2] = toScreen(b[2], b[3]); c.strokeStyle = '#9dffe0aa'; c.lineWidth = 1; c.setLineDash([6, 4]); c.strokeRect(a1, b1, a2 - a1, b2 - b1); c.setLineDash([]); c.font = '600 10px DM Sans, system-ui, sans-serif'; c.fillStyle = '#9dffe0'; c.textAlign = 'left'; c.fillText('LOCAL DRAINAGE PREVIEW · this window only', a1 + 4, b1 + 12);
          for (const p of Hy.local.pits) { const [a, b3] = toScreen(p[0], p[1]); c.beginPath(); c.arc(a, b3, 4, 0, TAU); c.strokeStyle = '#ff5ad0'; c.lineWidth = 2; c.stroke(); } } }
      c.font = '700 10px DM Sans, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const drawOp = (op, i, hot) => { const col = hot ? '#d8f58a' : '#ffe08a', w = hot ? 2.2 : 1.4; if (KIND[op.type] === 'polygon') { path(op.pts, true); stroke2(col, w, hot ? null : [5, 3]); } else if (KIND[op.type] === 'line') { path(op.pts); stroke2(col, w); } else { path(op.pts.filter((p, q) => q % 3 === 0 || q === op.pts.length - 1)); c.strokeStyle = col + '99'; c.lineWidth = Math.max(1.5, op.params.radius * 2 * scale * 0.15); c.stroke(); }
        const p = op.pts[0], [a, b] = toScreen(p[0], p[1]); c.fillStyle = '#0b1513d0'; c.beginPath(); c.arc(a, b, 8, 0, TAU); c.fill(); c.fillStyle = col; c.fillText(String(i + 1), a, b + 0.5); };
      if (E.show.lines) E.ops.forEach((op, i) => { if (i !== E.editing) drawOp(op, i, i === E.selected); });
      const d = E.draft, t = E.tool, hov = E.hover;
      if (d.pts.length && t !== 'brush') { const poly = KIND[t] === 'polygon', open = E.stage === 'draw'; path(open && hov ? d.pts.concat([hov]) : d.pts, poly && !open); if (poly) { c.fillStyle = '#d8f58a22'; c.fill(); } stroke2('#d8f58a', 2, open ? [6, 4] : null);
        if (KIND[t] === 'line' && d.pts.length > 1 && (t === 'channel' || t === 'berm')) { const L = SC.lineIndex(d.pts), m = SC.pointAt(L, L.L / 2), m2 = SC.pointAt(L, Math.min(L.L, L.L / 2 + 1)), tx = m2[0] - m[0], tz = m2[1] - m[1], l = Math.hypot(tx, tz) || 1, off = 14 / scale; for (const [s, ch] of [[1, 'L'], [-1, 'R']]) { const [a, b] = toScreen(m[0] + tz / l * off * s, m[1] - tx / l * off * s); c.fillStyle = '#0b1513d0'; c.fillRect(a - 7, b - 7, 14, 14); c.fillStyle = '#d8f58a'; c.fillText(ch, a, b + 0.5); } } }
      if (d.line.length) { const pts = E.stage === 'line' && hov ? d.line.concat([hov]) : d.line; path(pts); stroke2('#7fe0ff', 2.2); if (pts.length > 1) { const [a, b] = toScreen(pts[1][0], pts[1][1]), [a0, b0] = toScreen(pts[0][0], pts[0][1]), an = Math.atan2(b - b0, a - a0); c.beginPath(); c.moveTo(a, b); c.lineTo(a - 11 * Math.cos(an - 0.4), b - 11 * Math.sin(an - 0.4)); c.lineTo(a - 11 * Math.cos(an + 0.4), b - 11 * Math.sin(an + 0.4)); c.closePath(); c.fillStyle = '#7fe0ff'; c.fill(); } }
      if (E.section.pts && E.section.pts.length) { const pts = t === 'section' && E.stage === 'draw' && hov ? E.section.pts.concat([hov]) : E.section.pts; path(pts); stroke2('#ffffff', 1.6, [8, 3, 2, 3]); }
      if (t && t !== 'brush') for (const q of this.mids()) { const [a, b] = toScreen(q.p[0], q.p[1]); if ((W && (a < 0 || a > W)) || (H && (b < 0 || b > H))) continue; c.beginPath(); c.arc(a, b, 4, 0, TAU); c.fillStyle = '#0b1513b0'; c.fill(); c.strokeStyle = '#d8f58acc'; c.lineWidth = 1.2; c.stroke(); c.beginPath(); c.moveTo(a - 2.2, b); c.lineTo(a + 2.2, b); c.moveTo(a, b - 2.2); c.lineTo(a, b + 2.2); c.stroke(); }
      if (t && t !== 'brush') for (const [arr, i] of this.handles()) { const p = arr[i], [a, b] = toScreen(p[0], p[1]); c.beginPath(); c.arc(a, b, arr === d.pts && i === 0 ? 6 : 4.5, 0, TAU); c.fillStyle = arr === d.line ? '#7fe0ff' : i === 'spill' ? '#ff5ad0' : arr === E.section.pts ? '#fff' : '#d8f58a'; c.fill(); c.strokeStyle = '#0b1513'; c.lineWidth = 1.5; c.stroke(); }
      if (t === 'brush' && E.cursor) { const P = E.P.brush, [a, b] = toScreen(E.cursor[0], E.cursor[1]), R = P.diameter / 2 * scale, col = P.mode === 'lower' ? '#ff8a4c' : P.mode === 'raise' ? '#7fd0ff' : '#d8f58a'; c.beginPath(); c.arc(a, b, R, 0, TAU); stroke2(col, 1.6); if (P.falloff > 3) { c.beginPath(); c.arc(a, b, R * (1 - P.falloff / 100), 0, TAU); c.strokeStyle = col; c.lineWidth = 1; c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]); } }
      if (typeof window.wcPlanDraw === 'function') window.wcPlanDraw(c, toScreen, scale);
      // legend
      if (E.show.overlay && E.ops.length + (E.pv ? 1 : 0)) { const x = W - 206, y = H - 46; /* left of the plan view's zoom column */ c.fillStyle = '#0e1a19d8'; c.fillRect(x - 6, y - 14, 146, 40); const g1 = c.createLinearGradient(x, 0, x + 64, 0); g1.addColorStop(0, 'rgb(140,23,20)'); g1.addColorStop(1, 'rgb(250,158,92)'); c.fillStyle = g1; c.fillRect(x, y, 64, 8); const g2 = c.createLinearGradient(x + 68, 0, x + 132, 0); g2.addColorStop(0, 'rgb(128,204,245)'); g2.addColorStop(1, 'rgb(20,51,158)'); c.fillStyle = g2; c.fillRect(x + 68, y, 64, 8);
        c.fillStyle = '#e9f2ed'; c.font = '600 9.5px DM Sans, system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText('CUT  −4 m', x, y - 3); c.textAlign = 'right'; c.fillText('+4 m  FILL', x + 132, y - 3); c.textAlign = 'center'; c.fillText(E.lift > 0 ? `bands every ${E.lift} m` : 'design − source', x + 66, y + 20); }
    },
  };
  function hintText() { const t = E.tool, n = E.draft.pts.length;
    if (!t) return 'Choose a tool'; if (t === 'select') return 'Click a feature to select it'; if (t === 'pour') return 'Click the point whose catchment to compare';
    if (t === 'brush') return 'Drag on the terrain or the plan to sculpt · Shift + wheel or [ ] sizes the brush · right-drag looks around';
    if (t === 'section') return E.stage === 'ready' ? 'Drag the ends to move the section' : 'Click the ends of the section line (double-click or Enter to finish), or drag it on the plan';
    if (E.stage === 'line') return 'Now the grade line: click where the fall STARTS, then where it ENDS';
    if (E.stage === 'spill') return 'Click on the outline where the spillway goes';
    if (E.stage === 'ready') return 'Previewed. Adjust the settings or drag the points on the plan (+ adds one, Alt-click takes one away), then Apply';
    return KIND[t] === 'polygon' ? (n ? `${n} corner${n === 1 ? '' : 's'} · click the first corner, double-click or press Enter to close` : 'Click the corners of the area in either view, or drag a freehand outline on the plan') : (n ? `${n} point${n === 1 ? '' : 's'} · double-click or press Enter to finish` : 'Click along the centreline in either view (start → end), or drag it freehand on the plan');
  }

  /* ================================================================ drainage: the source and the design, compared */
  const hyGrid = () => S.hgrid || { z: S.heights, n: N, hc: 0 };
  function analyse(z, g, tag) {
    const H = E.hy, n = g.n, hc = g.hc || 0, cx = S.width / (N - 1), cz = S.depth / (N - 1), thr = S.hyd.channelHa * 1e4, A = { n, hc, cell: Math.max(cx, cz), tag, stamp: ++analyse.seq, mode: H.mode };
    A.idx = (x, zz) => clamp(Math.round((zz / S.depth + 0.5) * (N - 1)) + hc, 0, n - 1) * n + clamp(Math.round((x / S.width + 0.5) * (N - 1)) + hc, 0, n - 1);
    const xz = (k) => [((k % n) - hc) * cx - S.width / 2, (((k / n) | 0) - hc) * cz - S.depth / 2], inSq = (k) => { const i = (k % n) - hc, j = ((k / n) | 0) - hc; return i >= 0 && j >= 0 && i < N && j < N; };
    const F = HRDEMHydro.compute(z, n, cx, cz, { channelAreaM2: thr, waterMask: g.nodata, mappedLine: H.mode === 'preserve' ? null : g.mappedLine, mappedWater: g.mappedWater, breach: H.mode === 'breach', maxBreachLengthM: H.breachLen, maxBreachDepthM: H.breachDepth });
    let dir = F.dir, area = F.area; A.pits = 0; A.breaches = F.breaches.length;
    if (H.mode === 'preserve') { const R = SC.routeRaw(z, n, cx, cz); dir = R.dir; area = R.area; A.pits = R.pits; }
    A.dir = dir; A.area = area;
    // drainage paths, inside the square
    const fp = SC.flowPaths(dir, area, n, thr), segs = []; let len = 0; for (let q = 0; q < fp.length; q += 2) { if (!inSq(fp[q]) || !inSq(fp[q + 1])) continue; const a = xz(fp[q]), b = xz(fp[q + 1]); segs.push(a[0], a[1], b[0], b[1]); len += Math.hypot(b[0] - a[0], b[1] - a[1]); } A.segs = segs; A.channelM = len;
    // depressions of the surface itself (its own fill, before any burning or breaching), with spill and overflow path
    const pf = HRDEMHydro.priorityFlood(z, n), dF = SC.d8(pf.filled, n, cx, cz), D = SC.depressions(z, pf.filled, dF, n, cx, cz, { minDepth: H.minDepth, minAreaM2: 20 });
    A.deprLabel = D.label; A.deprs = D.list.filter((d) => inSq(d.pit)).map((d) => ({ ...d, pitXZ: xz(d.pit), spillXZ: d.spill >= 0 ? xz(d.spill) : null, pathXZ: d.path.filter(inSq).map(xz) })).sort((a, b) => b.storageM3 - a.storageM3);
    A.storageM3 = A.deprs.reduce((s, d) => s + d.storageM3, 0); A.pondM2 = A.deprs.reduce((s, d) => s + d.areaM2, 0);
    // divides between the larger basins; the wet index; the largest flow leaving the square
    const B = SC.basins(dir, n, cx * cz), dv = SC.divides(B, n, Math.max(2500, thr * 0.5)), divs = []; for (let q = 0; q < dv.length; q += 4) { const i0 = dv[q] - hc, j0 = dv[q + 1] - hc, i1 = dv[q + 2] - hc, j1 = dv[q + 3] - hc; if (Math.min(i0, i1) < 0 || Math.min(j0, j1) < 0 || Math.max(i0, i1) > N - 1 || Math.max(j0, j1) > N - 1) continue; divs.push(i0 * cx - S.width / 2, j0 * cz - S.depth / 2, i1 * cx - S.width / 2, j1 * cz - S.depth / 2); } A.divs = divs;
    let wet = 0, out = 0, slopeSum = 0; const P = F.profile, wthr = S.hyd.thr; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j + hc) * n + i + hc; if (F.wei[k] >= wthr && F.support[k] >= P.supportFloor) wet++; slopeSum += F.slope[k]; if ((i === 0 || j === 0 || i === N - 1 || j === N - 1) && area[k] > out) out = area[k]; }
    A.wetHa = wet * cx * cz / 1e4; A.outHa = out / 1e4; A.meanSlopePct = slopeSum / (N * N) * 100; A.xz = xz; return A;
  }
  analyse.seq = 0;
  let drainRun = 0;
  async function drainage() {
    if (!window.HRDEMHydro || !E.G) return; const run = ++drainRun, H = E.hy, g = hyGrid(), dg = window.earthHydroGrid(g); H.running = true; status('Routing flow on the source surface…');
    await tick(); if (run !== drainRun) return;
    try { if (!H.src || H.src.mode !== H.mode || H.src.z !== g.z || H.src.key !== hyKey()) { H.src = analyse(g.z, g, 'source'); H.src.z = g.z; H.src.key = hyKey(); }
      status('Routing flow on the design surface…'); await tick(); if (run !== drainRun) return;
      H.des = dg ? analyse(dg.z, g, 'design') : H.src; H.stale = false; H.when = new Date(); catchments(true);
    } catch (err) { console.error('[earthworks] drainage', err); H.error = String(err.message || err); }
    H.running = false; E.linesDirty = true; planHy.key = ''; planRedraw();
  }
  const hyKey = () => [E.hy.mode, E.hy.breachLen, E.hy.breachDepth, E.hy.minDepth, S.hyd.channelHa, S.hyd.thr].join('|');
  function catchments(quiet) { const H = E.hy; for (const A of [H.src, H.des]) { if (!A) continue; A.catchLine = null; A.catchHa = null; if (!H.pour) continue; const k = A.idx(H.pour[0], H.pour[1]), C = SC.catchment(A.dir, A.n, k, (S.width / (N - 1)) * (S.depth / (N - 1))); A.catchHa = C.areaM2 / 1e4;
      const f = new Float32Array(A.n * A.n); for (let q = 0; q < f.length; q++) f[q] = C.mask[q]; A.catchLine = HRDEMHydro.contourLines(f, A.n, 0.5).map((l) => l.map((p) => [(p[0] - A.hc) * S.width / (N - 1) - S.width / 2, (p[1] - A.hc) * S.depth / (N - 1) - S.depth / 2]).filter(onTerrain)).filter((l) => l.length > 1); }
    if (!quiet) { E.linesDirty = true; planRedraw(); } }
  /** Before a commit: route the previewed edit's own window, at the surface's resolution, as it is (nothing filled). */
  function localDrainage(box) {
    const G = E.G, pad = Math.round(40 / cell()), side = Math.min(Math.min(G.w, G.h), Math.max(box[2] - box[0], box[3] - box[1]) + 1 + 2 * pad); if (side > 420) { E.hy.local = { skipped: true, segs: [], pits: [], bounds: [0, 0, 0, 0] }; return; }
    const ci = (box[0] + box[2]) >> 1, cj = (box[1] + box[3]) >> 1, i0 = clamp(ci - (side >> 1), 0, G.w - side), j0 = clamp(cj - (side >> 1), 0, G.h - side), z = new Float32Array(side * side);
    for (let j = 0; j < side; j++) z.set(E.display.subarray((j + j0) * G.w + i0, (j + j0) * G.w + i0 + side), j * side);
    const R = SC.routeRaw(z, side, G.cx, G.cz), thr = Math.max(150, Math.min(2000, side * side * G.cx * G.cz * 0.01)), fp = SC.flowPaths(R.dir, R.area, side, thr), X = (k) => [SC.xOf(G, i0 + (k % side)), SC.zOf(G, j0 + ((k / side) | 0))], segs = [], pits = [];
    for (let q = 0; q < fp.length; q += 2) { const a = X(fp[q]), b = X(fp[q + 1]); segs.push(a[0], a[1], b[0], b[1]); }
    for (let k = 0; k < side * side; k++) if (R.dir[k] === -1 && R.area[k] >= thr) pits.push(X(k));
    E.hy.local = { segs, pits, thr, bounds: [SC.xOf(G, i0), SC.zOf(G, j0), SC.xOf(G, i0 + side - 1), SC.zOf(G, j0 + side - 1)], sideM: (side - 1) * G.cx };
  }

  /* ================================================================ sections and profiles */
  function sectionLine() { if (E.section.pts && E.section.pts.length > 1 && (E.tool === 'section' || !activeLineOp())) return { pts: E.section.pts, op: null, name: 'Section' }; const op = activeLineOp(); return op ? { pts: op.pts, op, name: SC.LABEL[op.type] } : null; }
  function activeLineOp() { if (E.pv && KIND[E.pv.op.type] === 'line') return E.pv.op; const o = E.ops[E.selected]; return o && KIND[o.type] === 'line' ? o : null; }
  function drawChart(cv, rows, opt) { // rows: [{ s, v: [source, design] }]
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 288, Hh = opt.h || 120; cv.width = W * dpr; cv.height = Hh * dpr; cv.style.height = Hh + 'px'; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#0b1513'; c.fillRect(0, 0, W, Hh);
    if (!rows || rows.length < 2) return; let lo = Infinity, hi = -Infinity; for (const r of rows) for (const v of r.v) { if (v < lo) lo = v; if (v > hi) hi = v; } if (opt.extra) for (const p of opt.extra) { if (p.z < lo) lo = p.z; if (p.z > hi) hi = p.z; }
    const s0 = rows[0].s, s1 = rows[rows.length - 1].s, padZ = Math.max(0.3, (hi - lo) * 0.12); lo -= padZ; hi += padZ; const L = 36, R = 6, T = 14, Bm = 16, X = (s) => L + (s - s0) / Math.max(1e-6, s1 - s0) * (W - L - R), Y = (z) => T + (hi - z) / (hi - lo) * (Hh - T - Bm);
    // bands: cut (warm) from the source down to the design; fill (cool) from the source up; layers counted down from the design
    for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1], xa = X(a.s), xb = X(b.s), src = (a.v[0] + b.v[0]) / 2, des = (a.v[1] + b.v[1]) / 2, d = des - src; if (Math.abs(d) < 0.01) continue;
      if (d < 0) { c.fillStyle = '#d9643c88'; c.fillRect(xa, Y(src), xb - xa + 0.6, Y(des) - Y(src)); }
      else { let top = des; const strip = (z1, z0, col) => { if (z0 >= z1) return; c.fillStyle = col; c.fillRect(xa, Y(z1), xb - xa + 0.6, Y(z0) - Y(z1)); }; for (const ly of E.layers) { const t = Math.max(0, +ly.thickness || 0), bot = Math.max(src, top - t); strip(top, bot, ly.color || '#888'); top = bot; } strip(top, src, '#3f7fc4aa'); } }
    if (E.lift > 0) { c.strokeStyle = '#0b1513aa'; c.lineWidth = 0.7; for (let q = 0; q < rows.length - 1; q++) { const a = rows[q], b = rows[q + 1], src = (a.v[0] + b.v[0]) / 2, des = (a.v[1] + b.v[1]) / 2, d = des - src, n = Math.floor(Math.abs(d) / E.lift); for (let m = 1; m <= n && m < 60; m++) { const z = src + Math.sign(d) * m * E.lift; c.beginPath(); c.moveTo(X(a.s), Y(z)); c.lineTo(X(b.s) + 0.6, Y(z)); c.stroke(); } } }
    const line = (i, col, w, dash) => { c.beginPath(); rows.forEach((r, q) => q ? c.lineTo(X(r.s), Y(r.v[i])) : c.moveTo(X(r.s), Y(r.v[i]))); c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
    line(0, '#b9c4bf', 1.2, [4, 3]); line(1, '#d8f58a', 1.8);
    if (opt.extra) { c.beginPath(); opt.extra.forEach((p, q) => q ? c.lineTo(X(p.s), Y(p.z)) : c.moveTo(X(p.s), Y(p.z))); c.strokeStyle = '#7fe0ff'; c.lineWidth = 1.2; c.setLineDash([2, 3]); c.stroke(); c.setLineDash([]); }
    if (opt.mark != null) { c.strokeStyle = '#ffffff88'; c.lineWidth = 1; c.beginPath(); c.moveTo(X(opt.mark), T); c.lineTo(X(opt.mark), Hh - Bm); c.stroke(); }
    c.fillStyle = '#93a8a0'; c.font = '10px DM Sans, system-ui, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle'; for (const z of [lo + padZ, (lo + hi) / 2, hi - padZ]) c.fillText(z.toFixed(1), L - 4, Y(z)); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; for (const s of [s0, (s0 + s1) / 2, s1]) c.fillText(s.toFixed(0) + ' m', clamp(X(s), L + 12, W - 16), Hh - 4);
    const ve = ((Hh - T - Bm) / (hi - lo)) / ((W - L - R) / Math.max(1e-6, s1 - s0)); c.textAlign = 'left'; c.fillStyle = '#e6efe9'; c.fillText(opt.title + ' · vertical ×' + (ve >= 10 ? ve.toFixed(0) : ve.toFixed(1)), L, 10);
  }
  function drawSections() {
    const box = sectionEl; if (!box) return; const sl = sectionLine(); box.hidden = !sl || !E.G || !box.isConnected; if (box.hidden) return; const surf = [E.source, E.display], L = SC.lineIndex(sl.pts).L, st = clamp(E.section.station, 0, 1) * L;
    const dp = sl.op ? SC.designProfile(E.G, E.design, sl.op) : null; drawChart(sectionEl.querySelector('#ewProfile'), SC.profile(E.G, surf, sl.pts, Math.max(E.G.cx, L / 300)), { title: (sl.op ? 'Profile along the ' + sl.name.toLowerCase() : 'Section') + ' (start → end)', extra: dp, mark: sl.op ? st : null, h: 124 });
    const xs = sectionEl.querySelector('#ewCrossWrap'); xs.hidden = !sl.op; if (sl.op) { const half = clamp(E.section.half, 3, 80); drawChart(sectionEl.querySelector('#ewCross'), SC.crossSection(E.G, surf, sl.pts, st, half, Math.max(0.25, E.G.cx / 2)), { title: `Cross-section at ${st.toFixed(0)} m (right ← → left)`, h: 124 }); sectionEl.querySelector('#ewStationLbl').textContent = st.toFixed(0) + ' m of ' + L.toFixed(0) + ' m'; }
  }

  /* ================================================================ the panel */
  const panel = make('div', 'ew-panel panel'); panel.id = 'earthPanel'; panel.hidden = true; panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Earthworks');
  panel.innerHTML = `<div class="ew-head"><b>${svg('platform', 16)} <span class="ew-t1">EARTHWORKS</span><span class="ew-t2">SCULPT · VISUAL ONLY</span></b>
      <button type="button" class="ew-ic" id="ewUndo" title="Undo (Ctrl+Z)" aria-label="Undo">${svg('undo', 16)}</button><button type="button" class="ew-ic" id="ewRedo" title="Redo (Ctrl+Y)" aria-label="Redo">${svg('redo', 16)}</button>
      <button type="button" class="ew-ic" id="ewPlan" title="Open or close the plan view (M)" aria-label="Plan view">${svg('plan', 16)}</button><button type="button" class="ew-ic" id="ewFold" title="Fold the panel to its tools" aria-label="Fold the panel">${svg('fold', 16)}</button><button type="button" class="ew-ic" id="ewClose" title="Close earthworks" aria-label="Close earthworks">${svg('close', 16)}</button></div>
    <div class="ew-tools" role="toolbar" aria-label="Earthworks tools">${TOOLS.map(([k, l, t]) => `<button type="button" class="ew-tool" data-tool="${k}" title="${esc(t)}" aria-pressed="false">${svg(k)}<span>${l}</span></button>`).join('')}</div>
    <div class="ew-bar"><div class="ew-totals" id="ewTotals"></div><span class="ew-seg" role="group" aria-label="Surface shown"><button type="button" id="ewViewDesign" title="Show the design surface: the source with your cuts and fills">Design</button><button type="button" id="ewViewSource" title="Show the source surface: the terrain as delivered, unmodified">Source</button></span></div><div class="ew-status" id="ewStatus" role="status" aria-live="polite"></div>
    <div class="ew-tabs" role="tablist">${[['tool', 'Tool'], ['history', 'History'], ['layers', 'Layers'], ['drain', 'Drainage'], ['export', 'Export']].map(([k, l]) => `<button type="button" role="tab" data-tab="${k}">${l}</button>`).join('')}</div>
    <div class="ew-body" id="ewBody"></div>
    <div class="ew-section" id="ewSection" hidden><canvas id="ewProfile"></canvas><div id="ewCrossWrap"><canvas id="ewCross"></canvas><label class="ew-station">Station <input type="range" id="ewStation" min="0" max="1000" step="1" /><output id="ewStationLbl"></output></label><label class="ew-station">Half-width <input type="range" id="ewHalf" min="3" max="80" step="1" /></label></div>
      <small class="ew-note">Grey dashes: source. Green: design. Blue dots: the profile asked for. Warm: cut. Blue: fill, with the conceptual layers counted down from the finished surface and a line every lift.</small></div>`;
  // In the Studio the panel is a pane of the editor on the right, as every design studio's is: nothing floats over the
  // viewport or the plan view. Without the Studio shell it floats over the viewport.
  const OS = window.OzoneStudio && window.OzoneStudio.addPane ? window.OzoneStudio : null, host = document.getElementById('stuView') || document.getElementById('app');
  if (OS) { panel.classList.remove('panel'); panel.classList.add('ew-docked'); OS.addPane('ew', 'Earthworks', panel, () => ({ title: 'Earthworks', sub: E.free ? 'Sculpt · visual only' : E.ops.length ? `${E.ops.length} operation${E.ops.length === 1 ? '' : 's'} on the design surface` : 'A design surface over the source', icon: 'terrain' })); }
  else host.append(panel);
  document.body.classList.toggle('ew-in-editor', !!OS);
  const sectionEl = panel.querySelector('#ewSection');
  // The panel follows the room the VIEWPORT has (the docks take theirs first): a sheet along the bottom when it is narrow or short.
  const fitHost = () => { const r = host.getBoundingClientRect(), sheet = !OS && (r.width < 720 || r.height < 480); panel.classList.toggle('ew-sheet', sheet); document.body.classList.toggle('ew-wide', !sheet && r.width >= 900); if (E.open) drawSections(); };
  new ResizeObserver(fitHost).observe(host);
  for (const ev of ['pointerdown', 'wheel', 'dblclick', 'click', 'touchstart']) panel.addEventListener(ev, (e) => e.stopPropagation(), ev === 'wheel' || ev === 'touchstart' ? { passive: true } : undefined);
  const status = (msg) => { const s = $e('ewStatus'); if (!s) return; const t = msg || E.busy; s.textContent = t || ''; s.hidden = !t; };
  const numIn = (id, v, o = {}) => `<span class="ew-num"><input type="number" id="${id}" inputmode="decimal" value="${v == null ? '' : v}" ${o.min != null ? `min="${o.min}"` : ''} ${o.max != null ? `max="${o.max}"` : ''} step="${o.step || 0.1}" placeholder="${o.blank ? esc(o.blank) : ''}" /><i>${o.unit || ''}</i></span>`;
  function formHtml(tool) { const P = E.P[tool]; return FIELDS[tool].map(([k, label, type, o, when]) => { if (when && !when(P)) return ''; const lb = typeof label === 'function' ? label(P) : label, id = 'ewf-' + k;
    if (type === 'sel') return `<label class="ew-row"><span>${lb}</span><select id="${id}" data-k="${k}">${o.map(([v, t]) => `<option value="${v}"${P[k] === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    if (type === 'chk') return `<label class="ew-row ew-chk"><input type="checkbox" id="${id}" data-k="${k}"${P[k] ? ' checked' : ''} /><span>${lb}</span></label>`;
    return `<label class="ew-row"><span>${lb}</span>${numIn(id, P[k], o).replace('<input', `<input data-k="${k}"`)}</label>`; }).join(''); }
  function statsHtml(s, meta, type) { if (!s) return ''; const rows = [['Affected area', Math.round(s.areaM2).toLocaleString() + ' m²'], ['Cut', vol(s.cutM3)], ['Fill', vol(s.fillM3)], ['Net', (s.netM3 > 0 ? '+' : '') + vol(s.netM3) + (Math.abs(s.netM3) < 0.5 ? '' : s.netM3 > 0 ? ' (import)' : ' (surplus)')], ['Deepest cut', fmt(s.maxCutM, 2) + ' m'], ['Deepest fill', fmt(s.maxFillM, 2) + ' m']];
    if (meta) { if (type === 'pond') rows.push(['Storage to the overflow', vol(meta.storageM3)], ['Water surface at overflow', Math.round(meta.surfaceM2).toLocaleString() + ' m²'], ['Depth at overflow', fmt(meta.maxDepthM, 2) + ' m'], ['Rim crest', fmt(meta.crestElev, 2) + ' m']);
      if (type === 'channel') rows.push(['Length', fmt(meta.lengthM, 0) + ' m'], ['Bed', `${fmt(meta.bedStart, 2)} → ${fmt(meta.bedEnd, 2)} m (${fmt(Math.abs(meta.gradePct), 2)} % toward the ${meta.fallsToward})`]);
      if (type === 'road') { rows.push(['Length', fmt(meta.lengthM, 0) + ' m'], ['Grade line', `${fmt(meta.startElev, 2)} → ${fmt(meta.endElev, 2)} m, steepest ${fmt(meta.maxGradePct, 1)} %`]); if (meta.byZone) rows.push(['Roadway', `−${vol(meta.byZone.roadway.cutM3)} · +${vol(meta.byZone.roadway.fillM3)}`], ['Cut slopes and ditches', `−${vol(meta.byZone.cut.cutM3)}`], ['Fill slopes', `+${vol(meta.byZone.fill.fillM3)}`], ['Surfacing · base (template)', `${vol(meta.surfacingM3)} · ${vol(meta.baseM3)}`]); }
      if (type === 'waterbody' && isNum(meta.level)) rows.push(['Water level', `${fmt(meta.level, 2)} m (spill ${fmt(meta.spill, 2)} m)`], ['Water area', Math.round(meta.areaM2).toLocaleString() + ' m²'], ['Storage to the level', vol(meta.storageM3)], ['Deepest · mean depth', `${fmt(meta.maxDepthM, 2)} · ${fmt(meta.meanDepthM, 2)} m`]);
      if (type === 'watercourse') { rows.push(['Length', fmt(meta.lengthM, 0) + ' m'], ['Thalweg', `${fmt(meta.bedStart, 2)} → ${fmt(meta.bedEnd, 2)} m (base grade ${fmt(meta.gradePct, 2)} %)`]); if (meta.byZone) rows.push(['In the bankfull channel', `−${vol(meta.byZone.channel.cutM3)} · +${vol(meta.byZone.channel.fillM3)}`], ['Benches', `−${vol(meta.byZone.bench.cutM3)}`], ['Banks above bankfull', `−${vol(meta.byZone.tie.cutM3)}`]); if (isNum(meta.bankfullQ)) rows.push(['Bankfull capacity (indicative)', fmt(meta.bankfullQ, 2) + ' m³/s']); }
      if (type === 'berm') rows.push(['Length', fmt(meta.lengthM, 0) + ' m'], ['Tallest', fmt(meta.maxHeightM, 2) + ' m'], ['Widest base', fmt(meta.baseWidthM, 1) + ' m']);
      if (isNum(meta.tieReachM) && meta.tieReachM > 0) rows.push(['Tie-in runs out to', fmt(meta.tieReachM, 1) + ' m']); }
    return `<table class="ew-stats">${rows.map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('')}</table>`; }
  const warnHtml = (r) => (r.errors || []).map((t) => `<p class="ew-err">${esc(t)}</p>`).join('') + (r.warnings || []).map((w) => `<p class="ew-warn" data-code="${w.code}">${esc(w.text)}</p>`).join('');
  function toolPane() {
    if (E.free) { const nv = E.ops.filter((o) => o.visual).length; return `<p class="ew-hint">Drag on the terrain to sculpt it. Shift + wheel or [ ] sizes the brush; right-drag looks around.</p><div class="ew-form" id="ewForm">${formHtml('brush')}</div>
      <div class="ew-actions"><button type="button" class="ew-btn" data-act="undo"${E.undo.length ? '' : ' disabled'}>Undo</button><button type="button" class="ew-btn" data-act="redo"${E.redo.length ? '' : ' disabled'}>Redo</button><button type="button" class="ew-btn danger" data-act="clearvisual"${nv ? '' : ' disabled'}>Clear sculpting</button></div>
      <p class="ew-note"><b>Visual only.</b> ${nv} stroke${nv === 1 ? '' : 's'} so far. Free sculpting changes the surface you see and walk on, but the hydrology (channels, wet areas, depth to water, the drainage comparison) keeps reading the terrain without it. For cuts and fills that drainage should follow, with volumes, use <button type="button" class="ew-link" data-act="toearth">Earthworks</button>.</p>`; }
    const t = E.tool; let h = `<p class="ew-hint">${esc(hintText())}</p>`;
    if (!t) return h + `<p class="ew-note">Earthworks edits a <b>design surface</b> laid over the source terrain; the source is never changed. Draw in the 3D view or open the plan view. Every operation is previewed with its volumes before you apply it, and the drainage is routed again on the result.</p>` + datumHtml();
    if (t === 'select') { const op = E.ops[E.selected], r = E.results[E.selected]; if (!op) return h + (E.ops.length ? '' : '<p class="ew-note">Nothing has been committed yet.</p>');
      return h + `<div class="ew-card"><b>#${E.selected + 1} · ${SC.LABEL[op.type]}</b>${statsHtml(r && r.stats, r && r.meta, op.type)}${r ? warnHtml(r) : ''}<div class="ew-actions">${op.type === 'brush' ? '' : '<button type="button" class="ew-btn pri" data-act="edit">Edit…</button>'}<button type="button" class="ew-btn" data-act="zoom">Go to</button><button type="button" class="ew-btn danger" data-act="del">Delete</button></div></div>`; }
    if (t === 'pour') return h + `<p class="ew-note">The catchment is everything that drains to the point, by the flow routing on each surface. Results are on the Drainage tab.</p>`;
    if (t === 'section') return h + `<p class="ew-note">The section shows the source and the design along the line, with cut, fill and the display layers.</p>` + (E.section.pts ? '<div class="ew-actions"><button type="button" class="ew-btn" data-act="cancel">Clear the section</button></div>' : '');
    h += `<div class="ew-form" id="ewForm">${formHtml(t)}</div>`;
    if (t === 'brush') { const r = E.lastStroke; return h + `<p class="ew-note">Left and right do not apply to a brush. A stroke is committed when you lift; Undo takes back one stroke.</p>` + (r && E.ops.length && E.ops[E.ops.length - 1].type === 'brush' ? `<div class="ew-card"><b>Last stroke</b>${statsHtml(r.stats)}${warnHtml(r)}</div>` : ''); }
    if (t === 'channel' || t === 'berm') h += `<p class="ew-note">Left and right are as you look from the START of the line to its END (marked L and R on the plan).</p>`;
    if (t === 'road') h += `<p class="ew-note">Draw the centreline from its START (stationing runs that way); left is left of the direction of stationing. The template, the profile, quantities and plan/profile are in the <button type="button" class="ew-link" data-act="rdstudio">Road Studio</button>.</p>`;
    if (t === 'waterbody') h += `<p class="ew-note">Draw the outline. The water stands at a level the terrain can hold — never above the spill — and its shore is that level's contour. Storage and the stage table are in the <button type="button" class="ew-link" data-act="wbstudio">Waterbody Studio</button>.</p>`;
    if (t === 'watercourse') h += `<p class="ew-note">Draw the centreline (it is turned to run downstream). Left and right banks are as you look DOWNSTREAM. Cross-sections, the profile, pools and riffles, substrate and flows are set in the <button type="button" class="ew-link" data-act="wcstudio">Watercourse Studio</button>.</p>`;
    if (t === 'platform' && E.stage === 'ready') h += `<div class="ew-actions"><button type="button" class="ew-btn" data-act="balance" title="Find the pad elevation at which cut equals fill, tie-in slopes included">Balance cut and fill</button></div>`;
    if (t === 'pond' && E.stage === 'ready' && E.P.pond.embank) h += `<div class="ew-actions"><button type="button" class="ew-btn" data-act="spill">${E.draft.spill ? 'Move the spill point' : 'Place the spill point'}</button><small class="ew-note">${E.draft.spill ? '' : 'Unplaced, the spillway goes at the lowest ground on the outline.'}</small></div>`;
    if (t === 'slope' && E.stage === 'ready') h += `<div class="ew-actions"><button type="button" class="ew-btn" data-act="reline">Redraw the grade line</button><button type="button" class="ew-btn" data-act="edgeline" title="Use the outline's first edge as the grade line (a reference edge)">Use the first edge</button></div>`;
    if (E.stage === 'draw' && E.draft.pts.length) h += `<div class="ew-actions"><button type="button" class="ew-btn pri" data-act="finish">${KIND[t] === 'polygon' ? 'Close the area' : 'Finish the line'}</button><button type="button" class="ew-btn" data-act="back">Take back a point</button><button type="button" class="ew-btn" data-act="cancel">Cancel</button></div>`;
    const pv = E.pv; if (pv) { const r = pv.res, ok = !r.errors.length && (pv.full || r.box);
      h += `<div class="ew-card ew-preview"><b>${E.editing >= 0 ? 'Editing #' + (E.editing + 1) : 'Preview'} · not applied</b>${statsHtml(r.stats, r.meta, pv.op.type)}${warnHtml(r)}${!r.errors.length && !r.box && !pv.full ? '<p class="ew-warn">Nothing would change with these settings.</p>' : ''}
        ${E.hy.local && !E.hy.local.skipped ? `<p class="ew-local"><b>Local drainage preview.</b> Flow is routed inside a ${fmt(E.hy.local.sideM, 0)} m window round this edit, on the previewed surface as it is (nothing filled). It cannot see water arriving from outside the window. ${E.hy.local.pits.length ? `<b>${E.hy.local.pits.length} point${E.hy.local.pits.length === 1 ? '' : 's'}</b> where a drainage path ends in a hollow (circled).` : 'No drainage path ends in a hollow inside the window.'} The full square is routed again when you apply.</p>` : ''}
        <div class="ew-actions"><button type="button" class="ew-btn pri" data-act="apply"${ok ? '' : ' disabled'}>Apply</button><button type="button" class="ew-btn" data-act="cancel">Cancel</button></div></div>`; }
    return h;
  }
  function historyPane() {
    const T = totals(); let h = `<div class="ew-actions"><button type="button" class="ew-btn" data-act="undo"${E.undo.length ? '' : ' disabled'}>Undo</button><button type="button" class="ew-btn" data-act="redo"${E.redo.length ? '' : ' disabled'}>Redo</button><button type="button" class="ew-btn danger" data-act="reset"${E.ops.length ? '' : ' disabled'} title="Remove every operation: the design becomes the source again. Undo brings it back.">Reset to source</button></div>`;
    if (!E.ops.length) return h + '<p class="ew-note">No operations yet. The design surface is the source surface.</p>';
    h += '<ol class="ew-hist">' + E.ops.map((op, i) => { const r = E.results[i] || {}, s = r.stats, w = (r.warnings || []).length; return `<li class="${i === E.selected ? 'on' : ''}" data-i="${i}"><button type="button" class="ew-hrow" data-act="sel" data-i="${i}"><b>${i + 1}</b><span>${SC.LABEL[op.type]}${op.type === 'brush' ? ' · ' + op.params.mode : ''}${op.visual ? ' · visual only' : ''}</span><small>${s ? `−${vol(s.cutM3)} · +${vol(s.fillM3)}` : 'no change'}${w ? ` · <i class="ew-w">${w} note${w === 1 ? '' : 's'}</i>` : ''}</small></button>${op.type === 'brush' ? '' : `<button type="button" class="ew-ic" data-act="edit" data-i="${i}" title="Edit this operation" aria-label="Edit operation ${i + 1}">✎</button>`}<button type="button" class="ew-ic" data-act="del" data-i="${i}" title="Delete this operation" aria-label="Delete operation ${i + 1}">✕</button></li>`; }).join('') + '</ol>';
    return h + `<p class="ew-note">Operations apply in this order, each to the terrain the ones before it left. Editing or deleting one replays those after it. Whole design: cut ${vol(T.cutM3)}, fill ${vol(T.fillM3)}, net ${(T.netM3 > 0 ? '+' : '') + vol(T.netM3)} over ${Math.round(T.areaM2).toLocaleString()} m².</p>`;
  }
  function layersPane() {
    const L = E.ops.length ? SC.layerVolumes(E.G, E.source, E.design, { lift: E.lift, layers: E.layers }) : null;
    let h = `<label class="ew-row ew-chk"><input type="checkbox" id="ewOverlay"${E.show.overlay ? ' checked' : ''} /><span>Colour cut and fill on the terrain and the plan</span></label>
      <label class="ew-row"><span>Overlay opacity</span><input type="range" id="ewAlpha" min="10" max="100" step="5" value="${Math.round(E.show.alpha * 100)}" /></label>
      <label class="ew-row ew-chk"><input type="checkbox" id="ewLines"${E.show.lines ? ' checked' : ''} /><span>Show features and drainage lines</span></label>
      <label class="ew-row"><span>Lift / display band thickness</span>${numIn('ewLift', E.lift, { min: 0, max: 5, step: 0.05, unit: 'm' })}</label>
      <h4>Conceptual material layers <small>counted down from the finished surface, in fill</small></h4><div class="ew-layers">${E.layers.map((l, i) => `<div class="ew-layer"><input type="color" data-ly="${i}" data-f="color" value="${esc(l.color || '#888888')}" aria-label="Layer colour" /><input type="text" data-ly="${i}" data-f="name" value="${esc(l.name)}" aria-label="Layer name" />${numIn('ewLy' + i, l.thickness, { min: 0, max: 10, step: 0.05, unit: 'm' }).replace('<input', `<input data-ly="${i}" data-f="thickness"`)}<button type="button" class="ew-ic" data-act="lydel" data-i="${i}" aria-label="Remove layer">✕</button></div>`).join('')}</div>
      <div class="ew-actions"><button type="button" class="ew-btn" data-act="lyadd">Add a layer</button></div>`;
    if (L) { const tr = (a, b, c2) => `<tr><th>${a}</th><td>${b}</td>${c2 != null ? `<td>${c2}</td>` : ''}</tr>`;
      h += `<h4>Fill by layer</h4><table class="ew-stats">${L.layers.map((l) => tr(`<i class="ew-sw" style="background:${esc(l.color || '#888')}"></i>${esc(l.name)} (${fmt(l.thickness, 2)} m)`, vol(l.volumeM3))).join('')}${tr('<i class="ew-sw" style="background:#3f7fc4"></i>Fill below the layers', vol(L.restM3))}${tr('<b>All fill</b>', '<b>' + vol(L.fillM3) + '</b>')}</table>`;
      if (L.lift > 0) { const n = Math.max(L.fillLifts.length, L.cutLifts.length), show = Math.min(n, 14); h += `<h4>By ${fmt(L.lift, 2)} m lift <small>from the existing terrain</small></h4><table class="ew-stats ew-lifts"><tr><th>Slice</th><td>Fill (up)</td><td>Cut (down)</td></tr>${Array.from({ length: show }, (x, q) => tr(`${fmt(q * L.lift, 2)}–${fmt((q + 1) * L.lift, 2)} m`, L.fillLifts[q] ? vol(L.fillLifts[q]) : '—', L.cutLifts[q] ? vol(L.cutLifts[q]) : '—')).join('')}${n > show ? tr(`beyond ${fmt(show * L.lift, 2)} m`, vol(L.fillLifts.slice(show).reduce((a, b) => a + (b || 0), 0)), vol(L.cutLifts.slice(show).reduce((a, b) => a + (b || 0), 0))) : ''}</table>`; } }
    return h + `<p class="ew-note">Layers and lifts are a way to <b>read</b> the earthwork in slices. They are not a geotechnical or construction specification: nothing here knows the soil, how it compacts, bulks or shrinks, or how the work would be built. Volumes are the prism method on the terrain grid (Σ depth × ${E.G ? fmt(E.G.cx * E.G.cz, 2) : '—'} m² per cell).</p>`;
  }
  const MODES = { breach: ['Breach, then fill', 'OZONE’s standard conditioning: barriers up to the length and depth below are cut through, mapped watercourses are burned in 2 m, and what is left is filled until it spills.'], fill: ['Fill', 'Every depression is filled to its spill elevation (Priority-Flood), so all water reaches the edge. Mapped watercourses are burned in 2 m. Nothing is breached.'], preserve: ['Preserve depressions', 'The surface is routed as it is. Water reaching a closed hollow, a pond or a basin stays there. Nothing is filled, breached or burned in.'] };
  function drainPane() {
    const H = E.hy, A = H.des, B = H.src, has = E.ops.length > 0; let h = `<p class="ew-scope ${H.stale || H.running ? 'stale' : ''}">${H.running ? 'Routing…' : !A ? 'Not yet run on this terrain.' : H.stale ? 'OUT OF DATE — the design changed since this run; it is being routed again.' : `<b>FULL SQUARE RUN</b> · the whole ${Math.round(S.width)} m square${A.hc ? ' and its ' + Math.round(A.hc * A.cell) + ' m analysis halo' : ''}, on the ${fmt(A.cell, 1)} m analysis grid · ${H.when ? H.when.toLocaleTimeString() : ''}`}</p>
      <label class="ew-row"><span>Depressions are</span><select id="ewMode">${Object.entries(MODES).map(([k, v]) => `<option value="${k}"${H.mode === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label><p class="ew-note">${MODES[H.mode][1]} This conditioned surface is used for routing only; it is never shown as the terrain.</p>
      ${H.mode === 'breach' ? `<label class="ew-row"><span>Breach barriers up to</span>${numIn('ewBL', H.breachLen, { min: 2, max: 200, step: 1, unit: 'm long' })}</label><label class="ew-row"><span>and up to</span>${numIn('ewBD', H.breachDepth, { min: 0.2, max: 20, step: 0.1, unit: 'm deep' })}</label>` : ''}
      <label class="ew-row"><span>Drainage path from</span>${numIn('ewCh', S.hyd.channelHa, { min: 0.05, max: 50, step: 0.05, unit: 'ha' })}</label><label class="ew-row"><span>Depression at least</span>${numIn('ewMD', H.minDepth, { min: 0.02, max: 2, step: 0.01, unit: 'm deep' })}</label>
      <div class="ew-toggles">${[['paths', 'Drainage paths (design)'], ['srcPaths', 'Drainage paths (source)'], ['divides', 'Drainage divides'], ['depr', 'Ponding, spill points, overflow paths'], ['diff', 'Change in contributing area']].map(([k, l]) => `<label class="ew-chk"><input type="checkbox" data-hy="${k}"${H.show[k] ? ' checked' : ''} /><span>${l}</span></label>`).join('')}<label class="ew-chk"><input type="checkbox" id="ewLocal"${H.localOn ? ' checked' : ''} /><span>Preview drainage locally before applying</span></label></div>`;
    if (A && B) { const row = (l, f, d = 1, unit = '') => { const a = f(B), b = f(A), dl = b - a; return `<tr><th>${l}</th><td>${fmt(a, d)}${unit}</td><td>${has ? fmt(b, d) + unit : '—'}</td><td class="${Math.abs(dl) > 1e-9 && has ? 'chg' : ''}">${has && Math.abs(dl) > 10 ** -d / 2 ? (dl > 0 ? '+' : '') + fmt(dl, d) : ''}</td></tr>`; };
      h += `<h4>Source and design compared</h4><table class="ew-stats ew-cmp"><tr><th></th><td>Source</td><td>Design</td><td>Change</td></tr>${row('Drainage paths, m', (x) => x.channelM, 0)}${row('Closed depressions', (x) => x.deprs.length, 0)}${row('Storage to spill, m³', (x) => x.storageM3, 0)}${row('Ponding area, m²', (x) => x.pondM2, 0)}${H.mode === 'preserve' ? row('Pits holding water', (x) => x.pits, 0) : ''}${H.mode === 'breach' ? row('Barriers breached', (x) => x.breaches, 0) : ''}${row('Largest flow leaving, ha', (x) => x.outHa, 2)}${row('Mean slope, %', (x) => x.meanSlopePct, 1)}${row('Wet-area index ≥ ' + S.hyd.thr.toFixed(2) + ', ha', (x) => x.wetHa, 2)}${H.pour ? row('Catchment of the point, ha', (x) => x.catchHa ?? NaN, 2) : ''}</table>`;
      if (A.deprs.length) h += `<h4>Depressions on the ${has ? 'design' : 'source'} <small>largest first</small></h4><table class="ew-stats ew-depr"><tr><th>Area</th><td>Deepest</td><td>Storage to spill</td><td>Spills at</td></tr>${A.deprs.slice(0, 8).map((d, i) => `<tr data-act="depr" data-i="${i}" tabindex="0"><th>${Math.round(d.areaM2).toLocaleString()} m²</th><td>${fmt(d.maxDepthM, 2)} m</td><td>${vol(d.storageM3)}</td><td>${fmt(d.spillElev, 2)} m</td></tr>`).join('')}</table>${A.deprs.length > 8 ? `<p class="ew-note">and ${A.deprs.length - 8} smaller.</p>` : ''}`; }
    if (S.source === 'demo') h += `<p class="ew-note">On the demonstration terrain the explorer's wet-area and channel layers are illustrative; this comparison is still routed on its elevations.</p>`;
    return h + `<div class="ew-actions"><button type="button" class="ew-btn" data-act="rerun">Run again</button><button type="button" class="ew-btn" data-act="pour">${H.pour ? 'Move the catchment point' : 'Compare a catchment…'}</button></div>
      <p class="ew-limit"><b>What this is, and is not.</b> This is terrain-based <b>flow routing</b>: where water would run, collect and spill over a surface, by its shape alone (D8 directions on the ${A ? fmt(A.cell, 1) : '~2'} m grid). “Storage to spill” is the geometric capacity of a hollow, not a predicted water level. <b>Not computed, and not shown:</b> rainfall, runoff volumes or peaks, infiltration, discharge, water levels, flood depths or extents, erosion, culverts and pipes. Those need a hydrologic or hydraulic model and inputs this app does not hold.
      Edits reach the routing grid by their largest change within each ${A ? fmt(A.cell, 1) : '~2'} m cell, so a ditch or berm narrower than a cell still acts as one. Effects downstream of the square are beyond this run: load a wider area to see them.</p>`;
  }
  const HRDEM = () => /^HRDEM/i.test(($e('dataBadge') || {}).textContent || '');
  const datum = () => S.source === 'demo' ? 'none — synthetic, illustrative elevations' : S.proc ? 'none — a generated world, not a real place' : HRDEM() ? 'CGVD2013 (NRCan HRDEM)' : 'as imported — not stated by the file';
  const datumHtml = () => `<p class="ew-note">Elevations: metres${S.source === 'demo' || S.proc || HRDEM() ? '' : ' (assumed: an imported file does not say)'}; vertical datum ${esc(datum())}. Surface grid ${E.G ? `${E.G.w} × ${E.G.h}, ${fmt(E.G.cx, 2)} m cells` : '—'}. Horizontal: metres on a local plane about the square’s centre${S.georef ? ` (${S.origin[0].toFixed(5)}°, ${S.origin[1].toFixed(5)}°)` : ''}.</p>`;
  function exportPane() { return `<div class="ew-actions col"><button type="button" class="ew-btn" data-act="x-design"${E.ops.length ? '' : ' disabled'}>Design surface (.asc)</button><button type="button" class="ew-btn" data-act="x-diff"${E.ops.length ? '' : ' disabled'}>Cut / fill depth: design − source (.asc)</button><button type="button" class="ew-btn" data-act="x-log"${E.ops.length ? '' : ' disabled'}>Operation log and report (.json)</button><button type="button" class="ew-btn" data-act="x-geo"${E.ops.length && S.georef ? '' : ' disabled'}>Features (.geojson, WGS 84)</button><button type="button" class="ew-btn" data-act="x-import">Open an operation log…</button><input type="file" id="ewImport" accept=".json,application/json" hidden /></div>
      <label class="ew-row ew-chk"><input type="checkbox" id="ewRegrow"${E.regrow ? ' checked' : ''} /><span>Regrow the vegetation after each edit</span></label>${datumHtml()}
      <p class="ew-note">The grids are ESRI ASCII rasters on the surface grid, in the same local metres as the terrain (x east, y north, origin at the square's centre); the log records the origin, the cell size, the vertical datum and every operation with its settings, so the design can be rebuilt from the source. Opening a log replays it on the terrain now loaded. The source DEM is not exported from here and is never changed.</p>`; }
  let notifyT = 0; const notify = () => { if (!notifyT) notifyT = requestAnimationFrame(() => { notifyT = 0; window.dispatchEvent(new CustomEvent('ozone-earth')); }); };
  function render() {
    notify(); if (!panel || panel.hidden) return; if (!E.G) bind();
    for (const b of panel.querySelectorAll('.ew-tool')) { const on = b.dataset.tool === E.tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    for (const b of panel.querySelectorAll('.ew-tabs button')) { const on = b.dataset.tab === E.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
    $e('ewViewDesign').classList.toggle('on', !S.viewSource); $e('ewViewSource').classList.toggle('on', !!S.viewSource); $e('ewUndo').disabled = !E.undo.length; $e('ewRedo').disabled = !E.redo.length; panel.classList.toggle('folded', E.collapsed && !OS);
    const T = totals(); $e('ewTotals').innerHTML = E.ops.length ? `<span><b>${E.ops.length}</b> op${E.ops.length === 1 ? '' : 's'}</span><span class="cut">cut ${vol(T.cutM3)}</span><span class="fill">fill ${vol(T.fillM3)}</span><span>net ${(T.netM3 > 0 ? '+' : '') + vol(T.netM3)}</span>` : '<span>Design = source · no operations</span>';
    const body = $e('ewBody'), keepScroll = body.dataset.tab === E.tab ? body.scrollTop : 0, ae = document.activeElement, focusId = ae && body.contains(ae) ? ae.id : null; body.dataset.tab = E.tab;
    sectionEl.remove(); body.innerHTML = E.tab === 'history' ? historyPane() : E.tab === 'layers' ? layersPane() : E.tab === 'drain' ? drainPane() : E.tab === 'export' ? exportPane() : toolPane(); if (E.tab === 'tool') body.append(sectionEl); body.scrollTop = keepScroll;
    if (focusId) { const el = $e(focusId); if (el) { el.focus({ preventScroll: true }); } }
    status(); drawSections(); if (window.TerrainStudioSync) TerrainStudioSync();
  }
  // forms: typing does not rebuild the form (the caret would be lost); a select or a tick does, because fields come and go
  panel.addEventListener('input', (e) => { const t = e.target, k = t.dataset.k;
    if (k && E.tool && E.P[E.tool]) { const P = E.P[E.tool]; if (t.type === 'checkbox') P[k] = t.checked; else if (t.tagName === 'SELECT') P[k] = t.value; else P[k] = t.value === '' || !Number.isFinite(+t.value) ? null : +t.value;
      if (t.tagName === 'SELECT' || t.type === 'checkbox') { if (E.stage === 'ready') seedDefaults(); render(); } if (E.tool !== 'brush') preview(); else planRedraw(); return; }
    if (t.dataset.ly) { const l = E.layers[+t.dataset.ly], f = t.dataset.f; l[f] = f === 'thickness' ? Math.max(0, +t.value || 0) : t.value; keep(); drawSections(); if (f !== 'name') clearTimeout(lyT), lyT = setTimeout(render, 700); return; }
    if (t.dataset.hy) { E.hy.show[t.dataset.hy] = t.checked; E.linesDirty = true; planHy.key = ''; planRedraw(); return; }
    const id = t.id, v = +t.value;
    if (id === 'ewOverlay') E.show.overlay = t.checked; else if (id === 'ewAlpha') E.show.alpha = v / 100; else if (id === 'ewLines') { E.show.lines = t.checked; E.linesDirty = true; } else if (id === 'ewLift') { E.lift = v >= 0 ? v : 0; planCut.dirty = true; keep(); drawSections(); clearTimeout(lyT); lyT = setTimeout(render, 700); }
    else if (id === 'ewStation') { E.section.station = v / 1000; drawSections(); } else if (id === 'ewHalf') { E.section.half = v; drawSections(); } else if (id === 'ewLocal') E.hy.localOn = t.checked; else if (id === 'ewRegrow') E.regrow = t.checked;
    else if (id === 'ewMode') { E.hy.mode = t.value; E.hy.src = null; render(); drainage().then(render); } else if (['ewBL', 'ewBD', 'ewCh', 'ewMD'].includes(id) && v > 0) { if (id === 'ewBL') E.hy.breachLen = v; if (id === 'ewBD') E.hy.breachDepth = v; if (id === 'ewMD') E.hy.minDepth = v; if (id === 'ewCh') S.hyd.channelHa = v; clearTimeout(hyT); hyT = setTimeout(() => { if (id === 'ewCh' && S.source !== 'demo' && typeof refreshHydro === 'function') refreshHydro(); drainage().then(render); }, 500); }
    planRedraw();
  });
  let lyT = 0, hyT = 0;
  panel.addEventListener('click', (e) => { const b = e.target.closest('[data-act],[data-tool],[data-tab],#ewUndo,#ewRedo,#ewClose,#ewFold,#ewPlan,#ewViewDesign,#ewViewSource'); if (!b) return; const i = b.dataset.i != null ? +b.dataset.i : E.selected;
    if (b.dataset.tool) { setTool(E.tool === b.dataset.tool ? null : b.dataset.tool); return; } if (b.dataset.tab) { E.tab = b.dataset.tab; if (E.collapsed) E.collapsed = false; render(); return; }
    if (b.id === 'ewUndo') return undo(); if (b.id === 'ewRedo') return redo(); if (b.id === 'ewClose') return show(false); if (b.id === 'ewFold') { E.collapsed = !E.collapsed; render(); return; } if (b.id === 'ewPlan') { if (typeof planShow === 'function') planShow(!(window.PlanView && PlanView.state.open)); return; }
    if (b.id === 'ewViewDesign' || b.id === 'ewViewSource') return viewSource(b.id === 'ewViewSource');
    switch (b.dataset.act) {
      case 'clearvisual': cancel(); pushUndo(); setOps(E.ops.filter((o) => !o.visual)); showToast('Free sculpting cleared · Undo brings it back'); break; case 'toearth': E.free = false; panel.classList.remove('ew-free'); E.tool = null; render(); break;
      case 'wcstudio': if (window.WatercourseStudio) WatercourseStudio.show(true); break; case 'rdstudio': if (window.RoadStudio) RoadStudio.show(true); break; case 'wbstudio': if (window.WaterbodyStudio) WaterbodyStudio.show(true); break; case 'apply': apply(); break; case 'cancel': cancel(); break; case 'finish': finishShape(); break; case 'back': E.draft.pts.pop(); E.linesDirty = true; render(); planRedraw(); break;
      case 'undo': undo(); break; case 'redo': redo(); break; case 'reset': resetToSource(); break; case 'sel': E.selected = i; E.tool = 'select'; E.tab = 'tool'; E.linesDirty = true; render(); planRedraw(); break; case 'edit': editOp(i); break; case 'del': removeOp(i); break;
      case 'zoom': goTo(E.ops[i]); break; case 'balance': { const el = SC.balancedElevation(E.G, E.design, buildOp('platform', E.P.platform, E.draft)); if (el != null) { E.P.platform.elevation = +el.toFixed(2); render(); preview(true); showToast('Balanced at ' + el.toFixed(2) + ' m'); } break; }
      case 'spill': E.stage = 'spill'; render(); planRedraw(); break; case 'reline': E.draft.line = []; E.stage = 'line'; clearPreview(); render(); planRedraw(); break; case 'edgeline': E.draft.line = [E.draft.pts[0].slice(), E.draft.pts[1].slice()]; preview(true); break;
      case 'lyadd': E.layers.push({ name: 'Layer ' + (E.layers.length + 1), thickness: 0.3, color: '#7d6b58' }); keep(); render(); break; case 'lydel': E.layers.splice(+b.dataset.i, 1); keep(); render(); break;
      case 'rerun': E.hy.src = null; drainage().then(render); render(); break; case 'pour': setTool('pour'); break; case 'depr': { const d = E.hy.des && E.hy.des.deprs[+b.dataset.i]; if (d) goXZ(d.pitXZ, Math.sqrt(d.areaM2) * 2 + 30); break; }
      case 'x-design': exportAsc('design'); break; case 'x-diff': exportAsc('diff'); break; case 'x-log': download(name('operations', 'json'), JSON.stringify(report(), null, 1), 'application/json'); break; case 'x-geo': download(name('features', 'geojson'), JSON.stringify(geojson()), 'application/geo+json'); break; case 'x-import': $e('ewImport').click(); break;
    } });
  panel.addEventListener('change', async (e) => { if (e.target.id !== 'ewImport') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const o = JSON.parse(await f.text()), ops = Array.isArray(o) ? o : o.operations || o.ops; if (!Array.isArray(ops)) throw new Error('no operations in that file');
      const clean = ops.map((x) => ({ type: x.type, pts: x.pts, params: x.params, ...(x.visual ? { visual: true } : {}), ...(x.line ? { line: x.line } : {}), ...(x.spill ? { spill: x.spill } : {}), ...(x.ui ? { ui: x.ui } : {}) })); bind(); const bad = clean.map((x) => SC.validate(E.G, x)).filter((v) => v.length); if (bad.length) throw new Error(bad.length + ' operation(s) do not fit this terrain: ' + bad[0][0]);
      cancel(); pushUndo(); setOps(clean); showToast(`Replayed ${clean.length} operation${clean.length === 1 ? '' : 's'} on this terrain`); } catch (err) { showToast('Could not open that log: ' + err.message); } });
  function viewSource(on) { on = !!on; if (!!S.viewSource === on) return; if (on) cancel(); S.viewSource = on; createTerrainMesh(); if (typeof buildMiniBackground === 'function') buildMiniBackground(); render(); showToast(on ? 'Showing the SOURCE surface (unmodified). Editing is on the design.' : 'Showing the DESIGN surface'); }
  function goXZ(p, dist) { if (typeof setMode === 'function' && S.mode !== 'orbit') setMode('orbit'); S.orbit.x = p[0]; S.orbit.z = p[1]; S.orbit.y = heightAt(p[0], p[1]); S.orbit.dist = clamp(dist, 25, Math.max(S.width, S.depth)); if (window.PlanView && PlanView.state.open) { PlanView.state.cx = p[0]; PlanView.state.cz = p[1]; PlanView.draw(); } }
  function goTo(op) { if (!op) return; const b = SC.bounds(op.pts); goXZ([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], Math.hypot(b[2] - b[0], b[3] - b[1]) * 1.4 + 30); }

  /* ================================================================ exports */
  const name = (what, ext) => `ozone-earthworks-${what}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  function download(fn, text, type) { const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = fn; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); showToast('Saved ' + fn); }
  function exportAsc(which) { const G = E.G, sq = Math.abs(G.cx - G.cz) < 1e-6, rows = [`ncols ${G.w}`, `nrows ${G.h}`, `xllcorner ${(-S.width / 2 - G.cx / 2).toFixed(4)}`, `yllcorner ${(-S.depth / 2 - G.cz / 2).toFixed(4)}`, ...(sq ? [`cellsize ${G.cx.toFixed(6)}`] : [`dx ${G.cx.toFixed(6)}`, `dy ${G.cz.toFixed(6)}`]), 'NODATA_value -9999'], d = which === 'diff' ? 3 : 3;
    for (let j = 0; j < G.h; j++) { const r = new Array(G.w); for (let i = 0; i < G.w; i++) { const k = j * G.w + i; r[i] = (which === 'diff' ? E.design[k] - E.source[k] : E.design[k]).toFixed(d); } rows.push(r.join(' ')); }
    download(name(which === 'diff' ? 'cutfill-depth' : 'design-surface', 'asc'), rows.join('\n') + '\n', 'text/plain'); }
  const mPerDeg = (lat) => { const p = lat * Math.PI / 180; return { lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p), lon: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) }; };
  const lonLat = (p) => { const m = mPerDeg(S.origin[0]); return [+(S.origin[1] + p[0] / m.lon).toFixed(7), +(S.origin[0] - p[1] / m.lat).toFixed(7)]; };
  function report() { const T = totals(), H = E.hy, G = E.G, cmp = (A) => A ? { drainagePathsM: Math.round(A.channelM), closedDepressions: A.deprs.length, storageToSpillM3: Math.round(A.storageM3), pondingAreaM2: Math.round(A.pondM2), largestFlowLeavingHa: +A.outHa.toFixed(3), wetIndexAreaHa: +A.wetHa.toFixed(3), meanSlopePct: +A.meanSlopePct.toFixed(2), catchmentOfPointHa: A.catchHa != null ? +A.catchHa.toFixed(3) : null } : null;
    return { format: 'ozone-earthworks/1', engine: 'HRDEMSculpt ' + SC.VERSION, written: new Date().toISOString(),
      terrain: { source: S.source, label: ($e('sourceName') || {}).textContent || '', originLatLon: S.georef ? S.origin : null, widthM: S.width, depthM: S.depth, surfaceGrid: [G.w, G.h], cellM: [+G.cx.toFixed(6), +G.cz.toFixed(6)], smoothingSigmaM: S.smoothM || 0, horizontal: 'metres on a local plane about the origin: x east, z SOUTH (pts are [x, z]); not a registered CRS', verticalUnit: 'metre', verticalDatum: datum() },
      assumptions: ['The source surface is never modified; the design is the source plus these operations, applied in order.', 'Volumes: prism method, sum of |design − source| × cell area on the surface grid. No bulking, shrinkage or compaction factor.', 'Side slopes are horizontal : vertical.', 'Layers and lifts are conceptual display slices, not a geotechnical or construction specification.'],
      totals: { operations: E.ops.length, cutM3: +T.cutM3.toFixed(2), fillM3: +T.fillM3.toFixed(2), netM3: +T.netM3.toFixed(2), changedAreaM2: Math.round(T.areaM2), deepestCutM: +T.maxCutM.toFixed(3), deepestFillM: +T.maxFillM.toFixed(3) },
      layers: E.ops.length ? SC.layerVolumes(G, E.source, E.design, { lift: E.lift, layers: E.layers }) : null,
      operations: E.ops.map((op, i) => { const r = E.results[i] || {}; return { n: i + 1, label: SC.LABEL[op.type], ...op, lonLat: S.georef ? op.pts.map(lonLat) : null, stats: r.stats ? Object.fromEntries(Object.entries(r.stats).map(([k, v]) => [k, +v.toFixed(3)])) : null, warnings: (r.warnings || []).map((w) => w.text), meta: r.meta ? { ...r.meta, sinks: undefined, spill: r.meta.spill || undefined } : null }; }),
      drainage: { kind: 'terrain-based flow routing (D8). NOT a rainfall-runoff, hydraulic or flood model: no rainfall, infiltration, discharge, water level or flood depth is computed.', scope: H.des ? `full square${H.des.hc ? ' plus ' + Math.round(H.des.hc * H.des.cell) + ' m halo' : ''} on the ${H.des.cell.toFixed(2)} m analysis grid` : 'not run', upToDate: !H.stale, conditioning: { depressions: H.mode, description: MODES[H.mode][1], maxBreachLengthM: H.mode === 'breach' ? H.breachLen : null, maxBreachDepthM: H.mode === 'breach' ? H.breachDepth : null, drainagePathFromHa: S.hyd.channelHa, depressionMinDepthM: H.minDepth, wetIndexThreshold: S.hyd.thr, editsReachTheAnalysisGridBy: 'largest change within 0.75 analysis cell of each node' },
        source: cmp(H.src), design: E.ops.length ? cmp(H.des) : null, depressionsOnDesign: H.des ? H.des.deprs.slice(0, 50).map((d) => ({ areaM2: Math.round(d.areaM2), deepestM: +d.maxDepthM.toFixed(2), storageToSpillM3: Math.round(d.storageM3), spillElevationM: +d.spillElev.toFixed(2), at: d.pitXZ.map((v) => +v.toFixed(1)) })) : null } }; }
  function geojson() { return { type: 'FeatureCollection', features: E.ops.map((op, i) => { const r = E.results[i] || {}, ll = op.pts.map(lonLat), poly = KIND[op.type] === 'polygon'; return { type: 'Feature', properties: { n: i + 1, operation: op.type, label: SC.LABEL[op.type], ...Object.fromEntries(Object.entries(op.params).filter(([, v]) => v != null && typeof v !== 'object')), cut_m3: r.stats ? +r.stats.cutM3.toFixed(1) : null, fill_m3: r.stats ? +r.stats.fillM3.toFixed(1) : null, vdatum: datum() },
      geometry: poly ? { type: 'Polygon', coordinates: [ll.concat([ll[0]])] } : ll.length > 1 ? { type: 'LineString', coordinates: ll } : { type: 'Point', coordinates: ll[0] } }; }) }; }

  /* ================================================================ open and close */
  /* HOSTED. A studio (Watercourse in Design, Road, Waterbody) opens Earthworks to do its grading (host(true)); opened that
   * way it closes again with the last such studio (host(false)), so closing the studio leaves the ordinary view. Opened by
   * hand (the ribbon, the Earthworks mode) it stays until it is closed by hand. */
  let byHost = false;
  const hosted = () => { const W = window.WatercourseStudio, R = window.RoadStudio, B = window.WaterbodyStudio; return !!((W && W.state.open && W.state.mode === 'design') || (R && R.state.open) || (B && B.state.open)); };
  function hostBy(on) { if (on) { if (!E.open) { show(true); byHost = true; } return; } setTimeout(() => { if (byHost && E.open && !hosted()) show(false); }, 0); }
  /* CLEAN VIEW. The cut-and-fill colours and the design and drainage lines off together (and back as they were), so the
   * applied design and its water are seen as they are, with the panels still open. */
  const isClean = () => !E.show.overlay && !E.show.lines;
  function clean(on) {
    on = on == null ? !isClean() : !!on; if (on === isClean()) return;
    if (on) { E.show.was = { overlay: E.show.overlay, lines: E.show.lines }; E.show.overlay = false; E.show.lines = false; }
    else { const w = E.show.was || {}; E.show.overlay = w.overlay !== false; E.show.lines = w.lines !== false; delete E.show.was; }
    E.linesDirty = true; render(); planRedraw(); window.dispatchEvent(new Event('ozone-earthclean'));
  }
  function show(on) {
    on = !!on; if (on === E.open) return; E.open = on; document.body.classList.toggle('earthworking', on);
    // Docked: shown in the editor, unless another studio's pane is showing there (a road, a watercourse: they open this too).
    if (OS) { const p = OS.pane(); OS.showPane('ew', on, { quiet: on && !['props', 'tool', 'ew'].includes(p) }); } else panel.hidden = !on;
    if (on) { bind(); if (!E.results.length && E.ops.length) setOps(E.ops, true); refDesign(); texUpdate(null); E.linesDirty = true; render(); if (!E.hy.des && !E.hy.running) drainage().then(render); }
    else { byHost = false; if (E.show.was) clean(false); E.free = false; panel.classList.remove('ew-free'); if (S.viewSource) viewSource(false); cancel(); E.tool = null; E.cursor = null; for (const k of Object.keys(lineMesh)) { destroyMesh(lineMesh[k]); lineMesh[k] = null; } }
    planRedraw(); if (window.TerrainStudioSync) TerrainStudioSync();
  }
  panel.querySelector('#ewStation').value = 500; panel.querySelector('#ewHalf').value = E.section.half;
  window.addEventListener('resize', () => { if (E.open) drawSections(); });
  if (window.PlanView) PlanView.overlay = overlay; else window.PlanView = { overlay };
  // Free sculpting: the brush alone, outside the earthworks workflow, for shaping what is SEEN. Its strokes are marked visual.
  function freeSculpt(on) { on = on == null ? !(E.open && E.free) : !!on; if (!on) { if (E.free) show(false); return; } show(true); E.free = true; panel.classList.add('ew-free'); E.collapsed = false; E.tab = 'tool'; if (E.tool !== 'brush') setTool('brush'); else render(); }
  window.Earthworks = { state: E, host: hostBy, clean, isClean, show: (on) => { if (on) byHost = false; if (on && E.free) { E.free = false; panel.classList.remove('ew-free'); render(); } show(on); }, freeSculpt, toggle: () => (E.open && E.free ? (E.free = false, panel.classList.remove('ew-free'), E.tool = null, render()) : show(!E.open)), setTool, addPoint, finishShape, apply, cancel, undo, redo, reset: resetToSource, setOps: (ops) => { pushUndo(); setOps(ops); }, preview: () => preview(true), previewSoon: () => preview(false), report, geojson, drainage, strokeBegin, strokeTo, strokeEnd, render,
    // for the Watercourse Studio (watercourse-studio.js)
    editOp, select: (i) => { E.selected = i; E.tool = 'select'; E.tab = 'tool'; E.linesDirty = true; render(); planRedraw(); }, persist: () => keep(), ctx, bind, dirtyLines: () => { E.linesDirty = true; planRedraw(); },
    kind: (t) => KIND[t], removeOp, drawShape, transformOp,
    beginLine: (tool, pts) => { show(true); setTool(tool); E.draft.pts = pts.map((p) => p.slice()); E.stage = 'draw'; finishShape(); }, goTo, goXZ, datum, lonLat: (p) => lonLat(p), fold: (on) => { E.collapsed = !!on; render(); } };
  // The terrain may already be up (this script loads after the first one is built).
  if (typeof sourceGrid === 'function') { try { window.earthNewTerrain(); if (E.ops.length) { refDesign(); setTimeout(recompute, 800); } } catch (err) { console.warn('[earthworks] start', err); } }
})();
