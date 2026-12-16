/* OZONE Terrain & Vegetation Engine — the atmosphere model (OzoneAtmosphere). Dependency-free, no DOM, no WebGL.
 *
 * Each SKY is a look: a set of parameters a person can move (cloud cover, cloud height and drift, wind, haze, stars, moon,
 * aurora, lightning, exposure) and a fixed artistic definition (palette, how strong the sun and sky light are, which special
 * layers it draws). compute() turns a sky, its parameters and the solar hour into ONE description of the atmosphere at that
 * moment — the sky's colours, the key light's direction, strength and colour, the sky's light on the ground, the haze colour
 * and how far one sees — and atmosphere-studio.js gives that same description to the sky shader and to every lit surface. So
 * the ground under a stormy sky is lit by a storm, not only backed by one.
 *
 * The skies are ILLUSTRATIVE. Nothing here is weather data, and only the sun's arc, the moon's phase and the order of twilight
 * colours follow nature; the rest is chosen to read well.
 *
 *  SUN        the arc app.js has always used by day (06:00 rising in the east, highest at 13:00 to the south, setting at 20:00
 *             in the west), continued below the horizon through the night, slowly near the horizon so that twilight lasts:
 *             20:30 is about 4° below, 21:00 about 9°, 21:30 about 15°. Morning mirrors it.
 *  MOON       its phase (0 new, 0.5 full) sets where it stands on the same arc (a full moon is opposite the sun) and how much of it
 *             is lit; moonPhase(date) gives the real phase for a date.
 *  LIGHT      the sun's and sky's light are given as strength and colour, relative to the engine's classic daylight (1 = the
 *             light the scene has always had at noon). Twilight and night are lit by the sky and the moon, brighter than nature
 *             so the ground still reads ("day for night").
 *  BLENDING   a change of sky is a short cross-fade of two computed atmospheres (blend()), not a jump. */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneAtmosphere = m;
})(typeof self !== 'undefined' ? self : this, function () {
  const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]], sc3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k], add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const grey = (c, k = 1) => { const l = lum(c) * k; return [l * 0.97, l, l * 1.04]; };
  const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return [1, 1, 1]; const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const toHex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

  /* ---------------------------------------------------------------- the sun and the moon */
  // Angle along the sun's circle for an hour of local solar time: 0 at 06:00, π at 20:00, 2π at 06:00 the next day. By day it
  // is app.js's own arc; by night it is eased (slow near the horizon, quicker toward midnight) so dusk and dawn have twilight.
  function arcAngle(hour) {
    const h = ((hour % 24) + 24) % 24;
    if (h >= 6 && h <= 20) return (h - 6) / 14 * PI;
    const u = (((h - 20) % 24) + 24) % 24 / 10;
    return PI + (u - 0.105 * Math.sin(2 * PI * u)) * PI;
  }
  const dirOnArc = (a) => norm([Math.cos(a) * 0.6, Math.sin(a), 0.47]);
  const sunDir = (hour) => dirOnArc(arcAngle(hour));
  const elevation = (d) => Math.asin(clamp(d[1], -1, 1)) * 180 / PI;
  const SYNODIC = 29.530588853, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
  /** Phase of the moon for a date: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
  function moonPhase(date) { const days = ((date instanceof Date ? date.getTime() : +date) - NEW_MOON) / 864e5; return (((days / SYNODIC) % 1) + 1) % 1; }
  /** Fraction of the moon's disc that is lit, for a phase. */
  const moonIllumination = (phase) => (1 - Math.cos(2 * PI * phase)) / 2;
  /** The moon on the sun's arc, behind it by its phase: new with the sun, full opposite it. */
  const moonDir = (hour, phase) => sunDir(hour - phase * 24);

  /* ---------------------------------------------------------------- the sky by the sun's height */
  // Key frames by solar elevation (degrees): the clear sky's zenith and horizon, the glow on the sun's side, the sun's light
  // (colour × strength) and the sky's light on the ground. Night and twilight are lifted for legibility.
  const EL = [-20, -12, -6, -2, 1, 5, 12, 25, 50];
  const K = {
    zen: [[.006, .009, .024], [.014, .02, .055], [.05, .08, .2], [.09, .15, .33], [.12, .21, .42], [.14, .27, .52], [.16, .32, .6], [.16, .35, .66], [.14, .33, .68]],
    hor: [[.016, .02, .04], [.045, .05, .095], [.26, .22, .33], [.55, .4, .38], [.8, .55, .4], [.86, .68, .52], [.76, .75, .74], [.66, .75, .83], [.62, .74, .85]],
    glow: [[0, 0, 0], [.012, .006, .012], [.24, .1, .08], [.6, .26, .12], [.8, .4, .16], [.7, .44, .22], [.42, .33, .23], [.2, .19, .15], [.13, .13, .12]],
    sun: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [.32, .14, .06], [.62, .36, .19], [.86, .66, .45], [.97, .87, .74], [1, .97, .92]],
    amb: [[.2, .23, .38], [.21, .24, .39], [.26, .26, .4], [.36, .33, .43], [.52, .46, .5], [.7, .64, .64], [.86, .85, .87], [.96, .97, 1], [1, 1, 1]],
  };
  function key(name, e) {
    const f = K[name]; if (e <= EL[0]) return f[0].slice(); if (e >= EL[EL.length - 1]) return f[f.length - 1].slice();
    for (let i = 1; i < EL.length; i++) if (e <= EL[i]) return mix3(f[i - 1], f[i], smooth(0, 1, (e - EL[i - 1]) / (EL[i] - EL[i - 1])));
    return f[f.length - 1].slice();
  }
  const baseSky = (e) => ({ zen: key('zen', e), hor: key('hor', e), glow: key('glow', e), sun: key('sun', e), amb: key('amb', e) });

  /* ---------------------------------------------------------------- the skies */
  // What a person can move. Every sky has all of them; a sky lists in `controls` the ones that matter to it beyond the common set.
  const PARAMS = {
    cover: { label: 'Cloud cover', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + ' %' },
    towers: { label: 'Vertical growth', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + ' %' },
    cirrus: { label: 'High wisps', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + ' %' },
    cloudAlt: { label: 'Cloud height', min: 300, max: 6000, step: 50, fmt: (v) => Math.round(v) + ' m' },
    cloudSpeed: { label: 'Cloud drift', min: 0, max: 40, step: 0.5, fmt: (v) => v.toFixed(1) + ' m/s' },
    windDir: { label: 'Wind from', min: 0, max: 359, step: 1, fmt: (v) => Math.round(v) + '° ' + ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(v / 45) % 8] },
    haze: { label: 'Haze density', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + ' %' },
    hazeTint: { label: 'Haze tint', color: true },
    exposure: { label: 'Exposure', min: 0.4, max: 2.5, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
    stars: { label: 'Stars', min: 0, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
    moon: { label: 'Moon phase', min: 0, max: 1, step: 0.01, fmt: (v) => phaseName(v) },
    aurora: { label: 'Aurora', min: 0, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
    auroraA: { label: 'Aurora low', color: true },
    auroraB: { label: 'Aurora high', color: true },
    lightning: { label: 'Lightning', min: 0, max: 1, step: 0.05, fmt: (v) => (v ? Math.round(v * 6) + ' / min' : 'none') },
    meteors: { label: 'Meteors', min: 0, max: 1, step: 0.05, fmt: (v) => (v ? Math.round(v * 30) + ' / min' : 'none') },
    nlc: { label: 'Noctilucent', min: 0, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
  };
  const COMMON = ['cover', 'towers', 'cirrus', 'cloudAlt', 'cloudSpeed', 'windDir', 'haze', 'hazeTint', 'exposure'];
  function phaseName(p) { const n = ['new', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent']; return n[Math.round(p * 8) % 8] + ' · ' + Math.round(moonIllumination(p) * 100) + ' %'; }
  const BASE_PARAMS = { towers: 0.36, cirrus: 0, cover: 0, cloudAlt: 1500, cloudSpeed: 6, windDir: 250, haze: 0.3, hazeTint: '#ffffff', exposure: 1, stars: 1, moon: 0.5, aurora: 0, auroraA: '#3dff9a', auroraB: '#b65cff', lightning: 0, meteors: 0, nlc: 0 };
  // The look: multipliers on the clear sky by elevation unless a palette is fixed (zenFix/horFix, dimmed with the sun's height).
  // mode: 0 the natural sky, 1 eclipse, 2 alien world, 3 painterly, 4 synthwave, 5 under water.
  const BASE_LOOK = { mode: 0, zen: [1, 1, 1], hor: [1, 1, 1], zenFix: null, horFix: null, glow: 1, horPow: 0.45, sun: [1, 1, 1], sunK: 1, disk: 1, amb: [1, 1, 1], ambK: 1, moonK: 1, fog: [1, 1, 1],
    cloudLit: [1, 1, 1], cloudShade: [1, 1, 1], cloudOpacity: 0.72, cloudSize: 1100, shelf: 0, milky: 0, starsAlways: 0, grid: 0, gridCol: [1, 0.2, 0.75], skyHaze: 0 };
  const P = (o) => Object.assign({}, BASE_PARAMS, o), L = (o) => Object.assign({}, BASE_LOOK, o);
  const SKIES = [
    { id: 'clear', name: 'Clear day', group: 'day', hour: 13, blurb: 'A clean blue sky; the sun’s colour and the sky’s light follow the hour.', params: P({ haze: 0.25 }), look: L({}) },
    { id: 'hazy', name: 'Hazy summer', group: 'day', hour: 15, blurb: 'Milky, humid air: a pale sky, a wide glow round the sun, soft shadows and a short view.', params: P({ towers: 0.16, cirrus: 0.25, haze: 0.55, cover: 0.08, cloudAlt: 2600 }),
      look: L({ zen: [1.25, 1.12, 0.95], hor: [1.15, 1.08, 0.98], glow: 1.7, sunK: 0.88, sun: [1, 0.97, 0.9], amb: [1.08, 1.06, 1.0], ambK: 1.08, fog: [1.08, 1.04, 0.96], skyHaze: 0.35 }) },
    { id: 'cumulus', name: 'Broken cumulus', group: 'day', hour: 14, blurb: 'Fair-weather cumulus drifting on the wind; their shadows cross the ground under them.', controls: [], params: P({ towers: 0.65, cirrus: 0.17, cover: 0.45, cloudAlt: 1300, cloudSpeed: 9, haze: 0.22 }),
      look: L({ cloudOpacity: 0.78, cloudLit: [1.12, 1.1, 1.06] }) },
    { id: 'overcast', name: 'Overcast', group: 'day', hour: 12, blurb: 'A low, unbroken stratus deck: no sun, flat grey light from the whole sky, no shadows to speak of.', params: P({ towers: 0.04, cirrus: 0, cover: 1, cloudAlt: 600, cloudSpeed: 4, haze: 0.48 }),
      look: L({ cloudOpacity: 0.92, ambK: 1.12, amb: [0.98, 1.0, 1.04], cloudLit: [0.92, 0.94, 0.97], cloudShade: [0.78, 0.8, 0.84], fog: [0.97, 0.98, 1.0], disk: 0 }) },
    { id: 'golden', name: 'Golden hour', group: 'day', hour: 19.5, blurb: 'The sun low in the west: long warm light, a glowing horizon and blue shade.', params: P({ towers: 0.36, cirrus: 0.52, haze: 0.38, cover: 0.12, cloudAlt: 2400, cloudSpeed: 3 }),
      look: L({ sun: [1.06, 0.98, 0.86], sunK: 1.35, glow: 1.35, amb: [0.94, 0.95, 1.1], ambK: 1.12, fog: [1.04, 0.98, 0.92], cloudLit: [1.15, 0.95, 0.8] }) },
    { id: 'winter', name: 'Winter clear', group: 'day', hour: 8, blurb: 'Cold, dry air after a front: a deep blue sky, a far view and pale low sunlight.', params: P({ towers: 0.1, cirrus: 0.18, haze: 0.08, cover: 0.05, cloudAlt: 3500 }),
      look: L({ zen: [0.85, 0.95, 1.12], hor: [0.94, 1.0, 1.08], sun: [0.97, 0.99, 1.05], glow: 0.7, amb: [0.94, 1.0, 1.12], fog: [0.95, 1.0, 1.07] }) },
    { id: 'storm', name: 'Storm front', group: 'weather', hour: 17, blurb: 'A thunderstorm’s shelf cloud coming in on the wind, bright sky beneath it, and distant lightning.', controls: ['lightning'],
      params: P({ towers: 1, cirrus: 0.35, cover: 0.9, cloudAlt: 900, cloudSpeed: 14, windDir: 260, haze: 0.5, lightning: 0.35 }),
      look: L({ cloudOpacity: 0.9, cloudLit: [0.62, 0.66, 0.7], cloudShade: [0.36, 0.4, 0.44], shelf: 1, sunK: 0.9, amb: [0.78, 0.86, 0.84], ambK: 0.78, hor: [0.85, 0.92, 0.95], fog: [0.72, 0.78, 0.8], zen: [0.6, 0.65, 0.7] }) },
    { id: 'squall', name: 'Atlantic squall', group: 'weather', hour: 16.8, blurb: 'A ragged low shelf races inland under slate towers. Sunlight breaks through over the water.', controls: ['lightning'],
      params: P({ cover: 0.74, towers: 0.98, cirrus: 0.48, cloudAlt: 650, cloudSpeed: 19, windDir: 235, haze: 0.41 }),
      look: L({ shelf: 0.78, cloudSize: 1750, cloudOpacity: 0.95, cloudLit: [1.04, 1.08, 1.1], cloudShade: [0.36, 0.46, 0.58], amb: [0.66, 0.78, 0.86], zen: [0.44, 0.55, 0.72], hor: [1.14, 1.08, 0.93] }) },
    { id: 'afterglow', name: 'Burning western sky', group: 'day', hour: 19.25, blurb: 'Copper light rims dark banks of cloud beneath long rose-coloured strands of cirrus.',
      params: P({ cover: 0.53, towers: 0.76, cirrus: 0.86, cloudAlt: 1700, cloudSpeed: 8, windDir: 295, haze: 0.28 }),
      look: L({ cloudSize: 1450, cloudOpacity: 0.87, cloudLit: [1.48, 0.78, 0.54], cloudShade: [0.55, 0.48, 0.76], sunK: 1.5, glow: 2.3, zen: [0.81, 0.68, 1.09], hor: [1.27, 0.81, 0.65], amb: [0.98, 0.85, 1.14] }) },
    { id: 'moonbreak', name: 'Moon through scud', group: 'night', hour: 0.75, blurb: 'A nearly full moon backlights fast, broken clouds above the dark coast.', controls: ['moon', 'stars'],
      params: P({ cover: 0.48, towers: 0.22, cirrus: 0.23, cloudAlt: 750, cloudSpeed: 13, windDir: 215, haze: 0.18, moon: 0.48, exposure: 1.25 }),
      look: L({ cloudSize: 850, cloudLit: [0.78, 0.9, 1.07], cloudShade: [0.38, 0.47, 0.65], moonK: 1.24, milky: 0.38 }) },
    { id: 'fog', name: 'Fundy fog bank', group: 'weather', hour: 10, blurb: 'Sea fog off the Bay of Fundy: the sun a pale silver disc, the view closed to about a hundred metres.', params: P({ haze: 0.9, cover: 0, cloudAlt: 500, cloudSpeed: 5, windDir: 200 }),
      look: L({ cloudOpacity: 0.5, sunK: 0.42, sun: [0.94, 0.97, 1.0], amb: [0.98, 1.02, 1.06], ambK: 1.05, hor: [1.18, 1.1, 1.0], fog: [1.06, 1.05, 1.03], glow: 0.9, disk: 0.55, skyHaze: 0.85 }) },
    { id: 'smoke', name: 'Wildfire smoke', group: 'weather', hour: 16, blurb: 'Smoke from distant fires: a sepia sky, a small red sun that can be looked at, everything orange and close.',
      params: P({ haze: 0.66, cover: 0, hazeTint: '#ffd2a8' }),
      look: L({ zen: [1.6, 0.95, 0.45], hor: [1.25, 0.85, 0.55], sun: [1.0, 0.6, 0.32], sunK: 0.52, glow: 2.2, amb: [1.0, 0.8, 0.62], ambK: 0.82, fog: [1.08, 0.85, 0.62], disk: 1.2, skyHaze: 0.55 }) },
    { id: 'blue', name: 'Blue hour', group: 'night', hour: 20.6, blurb: 'Just after sunset: the sky deep blue overhead, a last warm band in the west, the ground in cool shadowless light.',
      params: P({ towers: 0.28, cirrus: 0.27, haze: 0.3, stars: 0.8 }), look: L({ amb: [0.9, 0.95, 1.15], ambK: 1.1, zen: [0.9, 0.95, 1.1] }) },
    { id: 'night', name: 'Starry night', group: 'night', hour: 23, blurb: 'Stars, the Milky Way and the moon; the moon is the key light, so its phase sets the brightness.', controls: ['stars', 'moon'],
      params: P({ towers: 0.28, cirrus: 0.08, haze: 0.22, stars: 1.1, moon: 0.5, exposure: 1.1 }), look: L({ milky: 1 }) },
    { id: 'aurora', name: 'Aurora borealis', group: 'night', hour: 23.5, blurb: 'Curtains of aurora over the northern sky, as seen from Atlantic Canada on an active night; they tint the ground.', controls: ['stars', 'moon', 'aurora', 'auroraA', 'auroraB'],
      params: P({ haze: 0.2, stars: 1, moon: 0.12, aurora: 1, exposure: 1.2 }), look: L({ milky: 0.6 }) },
    { id: 'nlc', name: 'Noctilucent clouds', group: 'night', hour: 21.25, blurb: 'Electric-blue ice clouds at 80 km, still sunlit deep in a summer twilight, rippled like sand.', controls: ['nlc', 'stars'],
      params: P({ haze: 0.26, stars: 0.6, nlc: 1 }), look: L({ zen: [0.9, 0.95, 1.1] }) },
    { id: 'meteors', name: 'Aurora and meteors', group: 'imagined', hour: 1, blurb: 'A meteor shower through a moonless aurora: streaks across the stars while the curtains move.', controls: ['stars', 'aurora', 'auroraA', 'auroraB', 'meteors'],
      params: P({ haze: 0.18, stars: 1.25, moon: 0.02, aurora: 0.8, meteors: 0.6, auroraA: '#4dffc0', auroraB: '#ff5fa8', exposure: 1.1 }), look: L({ milky: 1 }) },
    { id: 'eclipse', name: 'Total eclipse', group: 'imagined', hour: 13, blurb: 'Totality: a black sun in its corona, stars by day and a sunset glow round the whole horizon.', controls: ['stars'],
      params: P({ haze: 0.12, stars: 0.45, exposure: 1.1 }),
      look: L({ mode: 1, zenFix: [0.02, 0.035, 0.12], horFix: [0.7, 0.36, 0.22], horPow: 0.24, glow: 0, sunK: 0.035, sun: [1, 0.85, 0.75], disk: 0, amb: [0.28, 0.22, 0.3], ambK: 1, fog: [0.62, 0.48, 0.5], starsAlways: 1, milky: 0.25 }) },
    { id: 'alien', name: 'Twin suns', group: 'imagined', hour: 17.5, blurb: 'Another world: two suns, a ringed gas giant on the horizon and a violet sky; lit by the brighter sun.',
      params: P({ towers: 0.82, cirrus: 0.46, haze: 0.36, cover: 0.18, cloudAlt: 3000, cloudSpeed: 4 }),
      look: L({ mode: 2, zenFix: [0.16, 0.08, 0.32], horFix: [0.92, 0.58, 0.52], horPow: 0.5, glow: 1.4, sun: [1.05, 0.88, 0.86], amb: [0.9, 0.74, 1.1], fog: [1, 0.86, 0.95], cloudLit: [1.2, 0.95, 1.0], cloudShade: [0.9, 0.7, 1.1] }) },
    { id: 'painterly', name: 'Impressionist', group: 'imagined', hour: 18, blurb: 'A sky in brush strokes and pastel bands, and soft painted light on the land.',
      params: P({ haze: 0.42, cover: 0.38, cloudAlt: 1800, cloudSpeed: 2 }),
      look: L({ mode: 3, zen: [1.3, 1.25, 1.1], hor: [1.15, 1.05, 0.9], glow: 1.4, sun: [1.04, 0.96, 0.84], sunK: 0.78, amb: [1.1, 1.0, 1.18], ambK: 1.25, fog: [1.12, 1.04, 0.92], cloudLit: [1.25, 1.1, 0.95], cloudShade: [1.1, 0.9, 1.2], cloudOpacity: 0.5 }) },
    { id: 'synthwave', name: 'Synthwave', group: 'imagined', hour: 19.5, blurb: 'A striped neon sun sinking into a magenta haze over a glowing grid laid on the land.', controls: ['stars'],
      params: P({ haze: 0.45, stars: 0.9 }),
      look: L({ mode: 4, zenFix: [0.05, 0.02, 0.14], horFix: [0.95, 0.22, 0.52], horPow: 0.42, glow: 0.8, sun: [1, 0.42, 0.78], sunK: 0.95, disk: 0, amb: [0.62, 0.42, 1.05], ambK: 1.05, fog: [0.62, 0.18, 0.55], starsAlways: 0.8, grid: 0.85 }) },
    { id: 'underwater', name: 'Flooded world', group: 'imagined', hour: 13, blurb: 'The land under a few metres of clear sea: the surface overhead, sun shafts, and caustics rippling on the ground.',
      params: P({ haze: 0.72, cloudSpeed: 3 }),
      look: L({ mode: 5, zenFix: [0.1, 0.45, 0.5], horFix: [0.02, 0.17, 0.22], horPow: 0.6, glow: 0.35, sun: [0.62, 1.0, 0.95], sunK: 0.75, disk: 0, amb: [0.35, 0.78, 0.86], ambK: 0.82, fog: [0.5, 1.12, 1.12] }) },
  ];
  const byId = (id) => SKIES.find((s) => s.id === id) || null;
  const isStudio = (id) => { const s = byId(id); return !!s && !s.engine; };
  /** Every parameter a sky shows in its panel: the common ones, then its own. */
  const controlsOf = (id) => { const s = byId(id); if (!s || s.engine) return []; return COMMON.concat(s.controls || []); };
  /** A sky's parameters with a person's changes laid over them, each kept within its range. */
  function paramsFor(id, overrides) {
    const s = byId(id), p = Object.assign({}, BASE_PARAMS, s && s.params, overrides || {});
    for (const [k, d] of Object.entries(PARAMS)) { if (d.color) { if (!/^#[0-9a-f]{6}$/i.test(p[k])) p[k] = (s && s.params && s.params[k]) || BASE_PARAMS[k]; } else { const v = Number(p[k]); p[k] = Number.isFinite(v) ? clamp(v, d.min, d.max) : BASE_PARAMS[k]; } }
    return p;
  }
  // Haze density (0..1) to a factor on the view distance: 0.3 is the classic haze, 1 a thick fog.
  const fogScale = (haze) => Math.exp(lerp(Math.log(2.4), Math.log(0.1), clamp(haze, 0, 1))) / Math.exp(lerp(Math.log(2.4), Math.log(0.1), 0.3));
  // The classic light's own warmth by hour (app.js lit()); the atmosphere's sun colour is divided by it, so it is not applied twice.
  const classicWarmth = (hour) => [1.06, 1, 1 - clamp((hour - 6) / 6, 0, 1) * 0.3];

  /**
   * The atmosphere for a sky, its parameters and the hour. Colours are display RGB; `amb` and the key light are relative to
   * the classic noon light. extra: { flash 0..1 (lightning) }.
   */
  function compute(id, params, hour, extra) {
    const s = byId(id); if (!s || s.engine) return null;
    const p = paramsFor(id, params), Lk = s.look, x = extra || {};
    const sd = sunDir(hour), e = elevation(sd), b = baseSky(e), day = smooth(-12, 8, e), dark = 1 - smooth(-13, -3, e);
    const fixK = lerp(0.08, 1, day);
    let zen = Lk.zenFix ? sc3(Lk.zenFix, fixK) : mul3(b.zen, Lk.zen), hor = Lk.horFix ? sc3(Lk.horFix, fixK) : mul3(b.hor, Lk.hor);
    let glow = sc3(b.glow, Lk.glow);
    const cov = p.cover, cloudy = cov * (Lk.mode === 5 ? 0 : 1);
    // Cloud greys the sky and dims the sun-side glow; haze pulls the zenith toward the horizon's colour.
    hor = mix3(hor, grey(hor, 1.02), cloudy * 0.75); zen = mix3(zen, grey(hor, 0.92), cloudy * 0.62); glow = sc3(glow, 1 - cloudy * 0.8);
    zen = mix3(zen, hor, clamp(p.haze * 0.5 + Lk.skyHaze * 0.4, 0, 0.92));
    // The key light: the sun, or the moon once the sun is down and the moon is up.
    const ph = p.moon, ill = moonIllumination(ph), md = moonDir(hour, ph), me = elevation(md);
    const sunC = mul3(b.sun, Lk.sun), sunP = lum(sunC) * Lk.sunK;
    const moonP = x.moonOff ? 0 : 0.34 * ill * smooth(-1, 10, me) * Lk.moonK * (1 - day * 0.9) * (x.moonGain || 1);
    let keyDir, power, tint;
    if (sunP >= moonP || Lk.mode === 1) { keyDir = sd; power = sunP; tint = sunP > 1e-4 ? sc3(sunC, 1 / Math.max(lum(sunC), 1e-4)) : [1, 1, 1]; }
    else { keyDir = md; power = moonP; tint = [0.62, 0.74, 1.06]; }
    if (Lk.mode === 1) power = Lk.sunK; // totality: almost no direct light, whatever the hour
    // The sky's light on the ground: from the clear-sky key frames, greyed and lifted by cloud, tinted by the look.
    let amb = sc3(mul3(b.amb, Lk.amb), Lk.ambK);
    amb = sc3(mix3(amb, grey(amb, 1.06), cloudy * 0.6), 1 + cloudy * 0.18);
    const aur = p.aurora * dark, aurA = hex(p.auroraA), aurB = hex(p.auroraB);
    if (aur > 0) amb = add3(amb, sc3(mix3(aurA, aurB, 0.25), 0.22 * aur));
    const flash = x.flash || 0; if (flash > 0) amb = add3(amb, sc3([0.78, 0.84, 1], flash * 1.4));
    // The night light (night.js): a cool, even light added as it gets dark, up to about a bright moonlit night's.
    const nglow = (x.glow ?? 0) * dark * (1 - 0.38 * Math.min(1, moonP / 0.34)); if (nglow > 0) amb = add3(amb, sc3([0.5, 0.58, 0.78], nglow * 0.52));
    const ex = p.exposure, hz = hex(p.hazeTint);
    const fog = mul3(mul3(hor, Lk.fog), hz).map((v) => Math.min(1, v * ex));
    const fogSun = sc3(mul3(glow, hz), 0.55 * ex);
    const kd = [keyDir[0], Math.max(0.05, keyDir[1]), keyDir[2]];
    // The sun disc and the clouds' colours, from the same light.
    const sunDisk = sc3(mix3(tint, [1, 1, 1], 0.35), (e > -1.5 ? 1 : 0) * Lk.disk * (1 - cloudy * 0.6));
    const cloudLit = mul3(add3(sc3(tint, power * 1.05 * (1 - 0.55 * smooth(0.85, 1, cloudy))), sc3(amb, 0.42)), Lk.cloudLit), cloudShade = mul3(add3(sc3(amb, 0.5), sc3(hor, 0.18)), Lk.cloudShade);
    const starVis = p.stars * Math.max(dark * (1 - cloudy * 0.85), Lk.starsAlways);
    return {
      id, mode: Lk.mode, hour, elevation: e, day, dark,
      sunDir: sd, moonDir: md, moonPhase: ph, moonVis: (x.moonOff ? 0 : 1) * smooth(-2, 3, me) * (0.25 + 0.75 * ill) * (1 - day * 0.75) * (1 - cloudy * 0.7) * (Lk.mode === 1 ? 0 : 1),
      keyDir: kd, power: power * ex, sunTint: tint, amb: sc3(amb, ex),
      zen, hor: mul3(hor, hz).map((v) => Math.min(1, v)), glow: sc3(mul3(glow, hz), 0.55), horPow: Lk.horPow, skyHaze: clamp(Lk.skyHaze + p.haze * 0.25, 0, 1),
      fog, fogSun, fogScale: fogScale(p.haze), exposure: ex,
      sunDisk, towers: p.towers, cirrus: p.cirrus, cover: cloudy, cloudAlt: p.cloudAlt, cloudSpeed: p.cloudSpeed, windDir: p.windDir, cloudOpacity: Lk.cloudOpacity, cloudSize: Lk.cloudSize, cloudLit, cloudShade,
      stars: starVis, milky: Lk.milky * dark * (1 - cloudy * 0.9), aurora: aur, aurA, aurB, nlc: p.nlc * smooth(-17, -7, e) * (1 - smooth(-6, -2, e)),
      meteors: p.meteors * dark, lightning: p.lightning, flash, shelf: Lk.shelf * cloudy, grid: Lk.grid * lerp(0.35, 1, dark) * ex, gridCol: Lk.gridCol,
      caustics: Lk.mode === 5 ? 1 : 0,
    };
  }

  /** The offsets app.js's shaders take (white = 0): the sun's tint with the classic warmth divided out, and the sky light's
   *  tint over what the classic ambient term already gives for this sun strength. */
  function shaderLight(A) {
    const w = classicWarmth(A.hour), kAmb = lerp(0.3, 1, A.power);
    return { sunTint: [A.sunTint[0] / w[0] - 1, A.sunTint[1] / w[1] - 1, A.sunTint[2] / w[2] - 1], ambTint: A.amb.map((v) => v / Math.max(kAmb, 0.05) - 1) };
  }

  /** A cross-fade of two computed atmospheres (t 0 → a, 1 → b): numbers and colours are mixed; what cannot be mixed (the
   *  sky's mode, its id) switches half way. Either may be null (the classic or simulated sky), and then the other is kept. */
  function blend(a, b, t) {
    if (!a || !b) return b || a || null; t = clamp(t, 0, 1); if (t <= 0) return a; if (t >= 1) return b;
    const o = {};
    for (const k of Object.keys(b)) {
      const va = a[k], vb = b[k];
      if (typeof vb === 'number' && typeof va === 'number') o[k] = k === 'mode' ? (t < 0.5 ? va : vb) : lerp(va, vb, t);
      else if (Array.isArray(vb) && Array.isArray(va) && va.length === vb.length) o[k] = va.map((v, i) => lerp(v, vb[i], t));
      else o[k] = t < 0.5 && va !== undefined ? va : vb;
    }
    // Directions are mixed and renormalised (the key light swings from sun to moon rather than jumping).
    for (const k of ['sunDir', 'moonDir', 'keyDir']) if (o[k]) o[k] = norm(o[k]);
    // Special layers keep their own sky through the fade: they fade out with it instead of blending into the other's mode.
    return o;
  }

  /** The hour moved toward a target the short way round the clock. */
  const hourToward = (from, to, t) => { let d = ((to - from) % 24 + 36) % 24 - 12; return ((from + d * clamp(t, 0, 1)) % 24 + 24) % 24; };

  return { VERSION: 1, PARAMS, COMMON, BASE_PARAMS, SKIES, byId, isStudio, controlsOf, paramsFor, compute, shaderLight, blend, hourToward,
    arcAngle, sunDir, moonDir, elevation, moonPhase, moonIllumination, phaseName, fogScale, baseSky, hex, toHex, lum };
});
