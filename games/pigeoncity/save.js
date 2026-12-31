/* PIGEON CITY — SAVED GAMES. On this device (localStorage): the last picture of a game every so often and two older ones, for the
 * story, for the random cities and for free play each; three slots one fills oneself; and a file, to keep or to take to another device. A saved game
 * is what one did, not the city: the same numbers make the same city again. Pure but for the storage it is given.
 *   const K = PigeonSave.create(localStorage)
 *   K.auto(game) · K.put('slot1', game) · K.get(id) · K.list() → newest first [{ id, auto, …head }] · K.latest() · K.drop(id) · K.shelve('story')
 *   PigeonSave.toText(game), fromText(text) → game, or throws what is wrong with it, in words
 * game: { v, version, when, mode: 'story' | 'random' | 'free', params (random, free), cross, wild, who, ride, at: { x, z, y, yaw, mode, boom, vehicle }, quest, seen, score, mayhem, pets, doors, made, isle, water, head } (doors: which have been
 * gone in at; made: what one looked like and drove; isle: whether its land is an island; water (4.7): whether it has streams and ponds. Older games have none of them) */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonSave = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const V = 1, PRE = 'pigeoncity.save.', KEEP = 4 * 60e3, SLOTS = ['slot1', 'slot2', 'slot3'];
  const ok = (g) => !!(g && typeof g === 'object' && g.v === V && (g.mode === 'story' || (g.mode === 'random' || g.mode === 'free') && g.params && Number.isFinite(g.params.seed) && g.params.island) && g.quest && typeof g.quest === 'object' && g.at && Number.isFinite(g.at.x) && Number.isFinite(g.at.z));
  function create(store) {
    const read = (id) => { try { const g = JSON.parse(store.getItem(PRE + id)); return ok(g) ? g : null; } catch (e) { return null; } };
    const write = (id, g) => { try { store.setItem(PRE + id, JSON.stringify(g)); return true; } catch (e) { return false; } };
    const get = (id) => read(id), put = (id, g) => write(id, { ...g, v: V }), drop = (id) => { try { store.removeItem(PRE + id); } catch (e) { /* not there */ } };
    /** The newest is written over; what it was moves back a place once it is some minutes older than the one behind it. */
    function auto(g) { const k = g.mode + '.', a = read(k + 0), b = read(k + 1); if (a && (!b || a.when - b.when > KEEP)) { if (b) write(k + 2, b); write(k + 1, a); } return put(k + 0, g); }
    function list() { const out = []; for (const m of ['story', 'random', 'free']) for (let i = 0; i < 3; i++) out.push([m + '.' + i, true]); for (const s of SLOTS) out.push([s, false]); return out.map(([id, au]) => { const g = read(id); return g && { id, auto: au, back: au ? +id.slice(-1) : 0, when: g.when, mode: g.mode, head: g.head || {}, version: g.version }; }).filter(Boolean).sort((p, q) => q.when - p.when); }
    /** Before another story is begun: the last one, if only the autosaves have it, goes into a free slot. → false when there is none. */
    function shelve(mode) { const q = list().find((k) => k.mode === mode); if (!q || !q.auto) return true; const free = SLOTS.find((k) => store.getItem(PRE + k) == null); return !!free && put(free, read(q.id)); }
    return { get, put, drop, auto, shelve, list, latest: (mode) => list().find((q) => !mode || q.mode === mode) || null, slots: SLOTS };
  }
  const toText = (g) => JSON.stringify({ game: 'Pigeon City', ...g, v: V }, null, 1);
  function fromText(t) { let g = null; try { g = JSON.parse(t); } catch (e) { throw Error('That file is not a saved game.'); } if (!g || g.game !== 'Pigeon City') throw Error('That file is not a Pigeon City game.'); if (g.v > V) throw Error('That game was saved by a newer Pigeon City. Reload to get it.'); if (!ok(g)) throw Error('That saved game is damaged.'); delete g.game; return g; }
  /** How long ago, in words. */
  function ago(when, now = Date.now()) { const m = (now - when) / 60e3; return m < 1.5 ? 'just now' : m < 55 ? Math.round(m) + ' minutes ago' : m < 90 ? 'an hour ago' : m < 1410 ? Math.round(m / 60) + ' hours ago' : m < 2880 ? 'yesterday' : Math.round(m / 1440) + ' days ago'; }
  return { V, create, toText, fromText, ago, ok };
});
