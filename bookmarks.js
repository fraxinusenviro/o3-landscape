/* OZONE LANDSCAPE — places kept: bookmarks, and where each world was left (1.80).
 *
 * A BOOKMARK is a camera pose with a name, kept for one world: a Studio terrain (by its source id), an island (by its
 * settings, whichever square is placed on it) or a planet (by its settings). Each renderer says what a pose is — Studio
 * { mode, x, y, z, yaw, pitch, … }, an island { mode, x, y, z, yaw, pitch }, a planet { mode, lat, lon, alt, heading, pitch } —
 * and this file only keeps it, so a pose is plain numbers and short strings and nothing else.
 *
 * Beside the bookmarks, each world has one LAST pose: where the camera was when the world was left (Home, Close), which
 * Resume goes back to. Both live in one localStorage entry ('ozone.places'), the least recently used worlds dropped first.
 *
 * Pure but for store(), which takes the storage to use; tested in test/bookmarks.test.js. */
(function (root, factory) { const M = factory(); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneBookmarks = M; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KEY = 'ozone.places', MAX_MARKS = 24, MAX_WORLDS = 40, NAME_MAX = 48;
  /** A short stable name for a long id (a terrain source id, a planet's settings as JSON). */
  function hash(s) { let a = 2166136261, b = 5381; s = String(s); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
  const stable = (o) => (o && typeof o === 'object' ? JSON.stringify(o, Object.keys(o).sort()) : String(o == null ? '' : o));
  /** The key a world's places are kept under: its environment and what makes it that world (a source id, or its settings). */
  function worldKey(env, id) { const s = stable(id); return s ? String(env || 'studio') + ':' + hash(s) : ''; }
  /** A pose with only what can be kept: finite numbers, short strings, booleans, and one level of the same inside. */
  function clean(pose, deep) {
    if (!pose || typeof pose !== 'object') return null; const o = {}; let n = 0;
    for (const k of Object.keys(pose)) {
      const v = pose[k]; if (n >= 24) break;
      if (typeof v === 'number') { if (Number.isFinite(v)) { o[k] = Math.round(v * 1e6) / 1e6; n++; } }
      else if (typeof v === 'string') { if (v.length <= 64) { o[k] = v; n++; } }
      else if (typeof v === 'boolean') { o[k] = v; n++; }
      else if (v && typeof v === 'object' && !deep) { const c = Array.isArray(v) ? (v.length <= 4 && v.every(Number.isFinite) ? v.slice() : null) : clean(v, true); if (c) { o[k] = c; n++; } }
    }
    return n ? o : null;
  }
  const nameOf = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  /** The first of 'Bookmark 1', 'Bookmark 2', … that the list does not have. */
  function freeName(list) { const have = new Set((list || []).map((m) => m.name)); for (let i = 1; ; i++) if (!have.has('Bookmark ' + i)) return 'Bookmark ' + i; }
  /** A list with one more bookmark, newest first; the oldest go when there are more than MAX_MARKS. → { list, mark } (mark null for a pose that cannot be kept). */
  function add(list, pose, name, now) {
    const L = Array.isArray(list) ? list : [], p = clean(pose); if (!p) return { list: L, mark: null };
    const t = now == null ? Date.now() : now, mark = { id: t.toString(36) + '-' + hash(JSON.stringify(p) + L.length).slice(0, 5), name: nameOf(name) || freeName(L), when: t, pose: p };
    return { list: [mark, ...L].slice(0, MAX_MARKS), mark };
  }
  const remove = (list, id) => (list || []).filter((m) => m.id !== id);
  const rename = (list, id, name) => (list || []).map((m) => (m.id === id && nameOf(name) ? { ...m, name: nameOf(name) } : m));
  const find = (list, id) => (list || []).find((m) => m.id === id) || null;

  /* ---------------------------------------------------------------------------------------------- going to a pose */
  const smooth = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  const ANGLES = { yaw: 1, heading: 360, lon: 360 };
  /** The pose a fraction t (0…1, eased) of the way from one to another: numbers are mixed, angles the short way round
   *  (yaw in radians; heading and lon in degrees), anything else is `to`'s from the start. */
  function ease(from, to, t) {
    const s = smooth(t), o = { ...to }; if (!from || s >= 1) return o;
    for (const k of Object.keys(to)) {
      const a = from[k], b = to[k]; if (typeof a !== 'number' || typeof b !== 'number') continue;
      if (ANGLES[k]) { const turn = ANGLES[k] === 1 ? 2 * Math.PI : 360; let d = (b - a) % turn; if (d > turn / 2) d -= turn; if (d < -turn / 2) d += turn; o[k] = a + d * s; }
      else o[k] = a + (b - a) * s;
    }
    return o;
  }
  /** How long a move between two poses should take (s): longer the farther it is, never abrupt, never tedious. */
  function duration(from, to) { if (!from || !to) return 0.9; const d = Math.hypot((to.x || 0) - (from.x || 0), (to.y || 0) - (from.y || 0), (to.z || 0) - (from.z || 0)); return Math.max(0.6, Math.min(2.6, 0.6 + Math.log10(1 + d / 40) * 0.9)); }
  /** A move in progress: step(dt) → the pose now, and `done` once it has arrived. */
  function glide(from, to, dur) { const T = dur || duration(from, to); let t = 0; const g = { done: false, to, step(dt) { t = Math.min(1, t + (dt > 0 ? dt : 0) / T); if (t >= 1) g.done = true; return ease(from, to, t); } }; return g; }

  /* ------------------------------------------------------------------------------------------------- the store */
  /** The places kept in `storage` (localStorage by default; anything with getItem and setItem). Every call reads and writes
   *  the whole entry, so two tabs do not lose each other's bookmarks for long. A storage that refuses is an empty one. */
  function store(storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const read = () => { try { const o = JSON.parse((st && st.getItem(KEY)) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } };
    const write = (all) => { const keys = Object.keys(all); if (keys.length > MAX_WORLDS) for (const k of keys.sort((a, b) => (all[a].used || 0) - (all[b].used || 0)).slice(0, keys.length - MAX_WORLDS)) delete all[k]; try { if (st) st.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; } };
    const world = (all, key, now) => { const w = all[key] && typeof all[key] === 'object' ? all[key] : {}; if (!Array.isArray(w.marks)) w.marks = []; w.used = now == null ? Date.now() : now; all[key] = w; return w; };
    return {
      /** The bookmarks of a world, newest first. */
      list(key) { const w = read()[key]; return w && Array.isArray(w.marks) ? w.marks.filter((m) => m && m.id && m.pose) : []; },
      /** Keep a pose as a bookmark. → the bookmark, or null. */
      add(key, pose, name, now) { if (!key) return null; const all = read(), w = world(all, key, now), r = add(w.marks, pose, name, now); w.marks = r.list; return r.mark && write(all) ? r.mark : null; },
      remove(key, id) { const all = read(); if (!all[key]) return; const w = world(all, key); w.marks = remove(w.marks, id); write(all); },
      rename(key, id, name) { const all = read(); if (!all[key]) return; const w = world(all, key); w.marks = rename(w.marks, id, name); write(all); },
      /** Where a world was left, or null. */
      last(key) { const w = read()[key]; return (w && w.last && clean(w.last)) || null; },
      /** Keep where a world is being left. */
      setLast(key, pose, now) { const p = clean(pose); if (!key || !p) return false; const all = read(), w = world(all, key, now); w.last = p; return write(all); },
      clearLast(key) { const all = read(); if (all[key]) { delete all[key].last; write(all); } },
    };
  }
  let shared = null;
  const places = () => shared || (shared = store());

  return { KEY, MAX_MARKS, MAX_WORLDS, hash, worldKey, clean, add, remove, rename, find, freeName, ease, duration, glide, store, places,
    list: (key) => places().list(key), save: (key, pose, name) => places().add(key, pose, name), drop: (key, id) => places().remove(key, id), last: (key) => places().last(key), setLast: (key, pose) => places().setLast(key, pose) };
});
