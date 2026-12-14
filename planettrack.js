/* OZONE — the track log of a planet (planettrack.js).
 *
 * Where you have been on a planet, as lines: a new piece each time the way you travel changes (WALK, FLY, DRIVE; ORBIT is
 * not logged) or you jump (the map's GO, a hop across the globe). A point is added once you are a few metres on from the
 * last one (more for faster ways), and a point that only carries a straight line on is moved rather than added, so a long
 * straight walk costs two points. Points are latitude and longitude to five places (about a metre). The log is kept per
 * planet in this browser (planetview.js: ozone.planetTrack.<planet>), trimmed oldest first past MAX points, and can be
 * saved as GeoJSON.
 *
 * Nothing here draws: planetview.js draws the log on the map, the mini map and the globe, each way of travel in its own
 * line (STYLE). Usable in a page (window.OzonePlanetTrack) and in Node (the tests). */
(function (root) {
  'use strict';
  const D2R = Math.PI / 180, MODES = ['walk', 'fly', 'drive'];
  /** How each way of travel is drawn: colour, dash pattern (px) and width (px). */
  const STYLE = {
    walk: { name: 'Walked', col: '#ffb35c', dash: [2, 3], w: 2.2 },
    drive: { name: 'Driven', col: '#ff6b9a', dash: [], w: 2.6 },
    fly: { name: 'Flown', col: '#7fd3ff', dash: [8, 5], w: 1.7 },
  };
  /** Least spacing of points (m) and the most one step may cover before it counts as a jump (m), by way of travel. */
  const STEP = { walk: [4, 80], drive: [10, 400], fly: [25, 6000] };
  const MAX = 40000, TOL = 1.5; // the most points kept; how far (m) a straight line may bend before a point is kept
  const r5 = (v) => Math.round(v * 1e5) / 1e5;

  /** The distance in metres between two places on a sphere of radius R (haversine). */
  function dist(R, la1, lo1, la2, lo2) {
    const a = Math.sin((la2 - la1) * D2R / 2), b = Math.sin((lo2 - lo1) * D2R / 2), h = a * a + Math.cos(la1 * D2R) * Math.cos(la2 * D2R) * b * b;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /** A new, empty log. */
  function create() { return { v: 1, segs: [], cur: null, n: 0 }; }
  /** How far (m) the point b lies off the straight line from a to c, flattened about b (fine for the short spans compared). */
  function offLine(R, a0, a1, b0, b1, c0, c1) {
    const k = Math.cos(b0 * D2R) * R * D2R, m = R * D2R, ax = (a1 - b1) * k, ay = (a0 - b0) * m, cx = (c1 - b1) * k, cy = (c0 - b0) * m, L = Math.hypot(cx - ax, cy - ay);
    if (L < 1e-6) return Math.hypot(ax, ay);
    const t = Math.max(0, Math.min(1, -(ax * (cx - ax) + ay * (cy - ay)) / (L * L)));
    return Math.hypot(ax + (cx - ax) * t, ay + (cy - ay) * t);
  }
  /**
   * One look at where you are (call it a few times a second). `mode`: 'walk', 'fly' or 'drive' log; anything else ('orbit',
   * or null while travelling between places) ends the piece being drawn. R: the planet's radius (m). Returns true when the
   * log changed (worth saving).
   */
  function step(T, lat, lon, mode, R, now) {
    if (!MODES.includes(mode) || !isFinite(lat) || !isFinite(lon)) { T.cur = null; return false; }
    const s = STEP[mode]; let c = T.cur;
    if (c && c.m === mode) {
      const p = c.p, n = p.length, d = dist(R, p[n - 2], p[n - 1], lat, lon);
      if (d < s[0]) return false;
      if (d > s[1]) { T.cur = null; c = null; } // a jump: a new piece from here
      else {
        // The last point only carries a straight line on: move it here instead of adding one.
        if (n >= 4 && offLine(R, p[n - 4], p[n - 3], p[n - 2], p[n - 1], lat, lon) < TOL && dist(R, p[n - 4], p[n - 3], p[n - 2], p[n - 1]) < s[1]) { p[n - 2] = r5(lat); p[n - 1] = r5(lon); return true; }
        p.push(r5(lat), r5(lon)); T.n++; trim(T); return true;
      }
    }
    // A new piece. If the way of travel changed in place, it starts where the last one ended, so the line is unbroken.
    const prev = T.cur, p = [];
    if (prev && prev.m !== mode) { const q = prev.p, n = q.length; if (dist(R, q[n - 2], q[n - 1], lat, lon) < s[1]) p.push(q[n - 2], q[n - 1]); }
    p.push(r5(lat), r5(lon)); c = { m: mode, t: Math.round(now == null ? Date.now() : now), p };
    T.segs.push(c); T.cur = c; T.n += p.length / 2; trim(T); return true;
  }
  /** Keep the log to MAX points: the oldest pieces go first (the one being drawn is kept whole). */
  function trim(T) {
    while (T.n > MAX && T.segs.length > 1 && T.segs[0] !== T.cur) { T.n -= T.segs[0].p.length / 2; T.segs.shift(); }
  }
  /** The log's lengths (m) by way of travel, and its count of points and pieces. */
  function stats(T, R) {
    const o = { walk: 0, fly: 0, drive: 0, points: 0, pieces: T.segs.length };
    for (const g of T.segs) { const p = g.p; o.points += p.length / 2; for (let i = 2; i < p.length; i += 2) o[g.m] += dist(R, p[i - 2], p[i - 1], p[i], p[i + 1]); }
    return o;
  }
  /** The log as text to keep (the piece being drawn ends with it: the next look starts a new one). */
  function serialize(T) { return JSON.stringify({ v: 1, segs: T.segs.filter((g) => g.p.length >= 2).map((g) => ({ m: g.m, t: g.t, p: g.p })) }); }
  /** A log from text kept by serialize (an empty one from anything else). */
  function parse(text) {
    const T = create(); let o = null; try { o = JSON.parse(text); } catch (e) { return T; }
    if (!o || !Array.isArray(o.segs)) return T;
    for (const g of o.segs) {
      if (!g || !MODES.includes(g.m) || !Array.isArray(g.p) || g.p.length < 2 || g.p.length % 2) continue;
      const p = g.p.map(Number); if (p.some((v) => !isFinite(v))) continue;
      T.segs.push({ m: g.m, t: Number(g.t) || 0, p }); T.n += p.length / 2;
    }
    trim(T); return T;
  }
  /** Take away the whole log. */
  function clear(T) { T.segs.length = 0; T.cur = null; T.n = 0; }
  /** The log as GeoJSON: a LineString (or a Point, for a piece of one place) for each piece, with its way of travel. */
  function geojson(T, name, R) {
    const features = T.segs.map((g) => {
      const c = []; for (let i = 0; i < g.p.length; i += 2) c.push([g.p[i + 1], g.p[i]]);
      let len = 0; for (let i = 1; i < c.length; i++) len += dist(R || 6371000, c[i - 1][1], c[i - 1][0], c[i][1], c[i][0]);
      return { type: 'Feature', properties: { mode: g.m, travel: STYLE[g.m].name, started: g.t ? new Date(g.t).toISOString() : null, length_m: Math.round(len) }, geometry: c.length > 1 ? { type: 'LineString', coordinates: c } : { type: 'Point', coordinates: c[0] } };
    });
    return { type: 'FeatureCollection', name: name || 'track', features };
  }
  const API = { MODES, STYLE, STEP, MAX, create, step, stats, serialize, parse, clear, geojson, dist };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.OzonePlanetTrack = API;
})(typeof window !== 'undefined' ? window : null);
