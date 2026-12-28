/* PIGEON CITY — DOORS (3.5): going into the buildings whose doors open (places.js), and down below them (underworld.js), and coming out again.
 *   const X = PigeonExplore.create({ g, P (OzonePlaces), state, …what play.js has of its own })
 *   X.near()            what can be done where one stands: { label, run } or null. Outside, a door; inside, the way out, a lift, a ladder, a thing to look at
 *   X.tick(dt)          while one is inside: whoever is in there, what they say, where one is
 *   X.place             where one is, or null when in the street · X.home() the doorstep, for a saved game · X.leave() out, at once
 *   X.doors, X.found(d) for the map · X.pack() what has been seen: { seen: { id: 1 } }
 *   PigeonExplore.label(d), step(P, s) pure, tested */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.PigeonExplore = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const EYE = 1.7, PAYS = { hero: 250, under: 150, plain: 40 }, angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const WHAT = { cafe: 'Something is always on the stove.', books: 'Second-hand, and some of it third.', hotel: 'Rooms by the night, or the hour before dawn.', flats: 'Mind the stairs.', offices: 'Nobody asks what you are here for.', gallery: 'Free on Tuesdays. It is always Tuesday.', warehouse: 'Everything in it belongs to somebody else.', workshop: 'Do not touch what is moving.', cathedral: 'A thousand years of candle smoke, and something in the rafters.', cityhall: 'All of this is decided here, apparently.', colosseum: 'The sand is raked every night. By morning there are footprints.', lookout: 'The whole of the city, at your feet.', observatory: 'It is pointed at one thing, and has been for years.', foundry: 'They pour at midnight.', yard: 'Everything arrives. Not everything leaves.', monolith: 'It was here before the street was.' };
  const TRADES = { cafe: ['behind the counter', 'a regular'], books: ['bookseller'], flats: ['caretaker', 'tenant'], offices: ['receptionist', 'clerk'], hotel: ['night porter', 'guest'], gallery: ['attendant', 'visitor'], warehouse: ['storekeeper'], workshop: ['machinist'], foundry: ['founder', 'pourer'], yard: ['crane driver'], cathedral: ['verger', 'come in out of the rain'], cityhall: ['town clerk', 'waiting for a permit'], colosseum: ['groundskeeper', 'between bouts'], lookout: ['ticket seller', 'visitor'], observatory: ['astronomer'], monolith: ['does not say'], under: ['does not say'] };
  const label = (d) => d.go || (d.kind === 'stones' ? 'Step in among the stones' : 'Enter ' + d.name), isUnder = (d) => !!d.under;
  const big = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  /** Which of a place's links is at hand for one standing at s. */
  function step(P, s) { let best = null, far = 1e9; for (const l of P.links) { const d = Math.hypot(l.x - s.x, l.z - s.z); if (d < l.r + .25 && d < far && Math.abs(l.y - (s.y - EYE)) < 1.4) { far = d; best = l; } } return best; }

  function create(o) {
    const { g, P: PL } = o, works = g.city && g.city.works, doors = works && works.doors || [], state = { seen: { ...(o.state && o.state.seen) } }; let place = null, from = null, zone = '', wait = 0, busy = false, veil = null, people = [];
    const door = (id) => doors.find((d) => d.id === id), kind = (d) => (d.hero ? 'hero' : isUnder(d) ? 'under' : 'plain'), found = (d) => !!state.seen[d.id];
    const stand = (x, z, y, yaw) => { const s = o.s; s.x = x; s.z = z; s.y = y + EYE; s.eyeY = null; s.fall = null; s.aloft = false; s.speed = 0; s.orbit = 0; s.back = null; s.pitch = -.05; if (yaw !== undefined) s.yaw = yaw; };
    /** A moment of dark, and one is through. */
    function through(fn) { if (busy) return; busy = true; const d = o.dialog; if (!veil && d && root.document) { veil = root.document.createElement('div'); veil.className = 'pc-veil'; veil.setAttribute('aria-hidden', 'true'); d.append(veil); } if (veil) veil.classList.add('on'); o.chime(0); const go = () => { try { fn(); } finally { busy = false; if (veil) veil.classList.remove('on'); } }; if (veil && root.setTimeout) root.setTimeout(go, 230); else go(); }
    function seen(id, d, name, pays) { if (state.seen[id]) return false; state.seen[id] = 1; o.pay(pays, big(name), 'intel'); o.save(); return true; }
    function enter(d, at) {
      const P = PL.inside(g, d); if (!P) { o.note('It will not open.'); return false; } const was = place; place = P; o.surface.enter(P); if (!was) o.dialog && o.dialog.classList.add('indoors');
      const e = at || (isUnder(d) ? P.spots[d.under] : P.entry) || P.entry; from = isUnder(d) && d.kind === undefined ? from : d; stand(e.x, e.z, e.y, e.yaw); P.feet = e.y; zone = ''; people = P.people.map((q, i) => ({ ...q, i, k: o.cast(q, i), trade: q.trade || (TRADES[P.kind] || TRADES.under)[Math.min(i, (TRADES[P.kind] || TRADES.under).length - 1)], home: q.yaw, tall: 2.05, gy: q.y, told: 0, ref: null })); o.render.insiders = people; for (const q of people) { q.ref = o.person(q); q.ref.here = () => place === P; }
      P.wet = P.kind === 'under' ? .4 : 0; P.odd = P.kind === 'monolith' ? .9 : P.kind === 'cathedral' ? .15 : 0; P.noise = P.kind === 'foundry' || P.kind === 'workshop' ? .8 : 0;
      if (P.kind !== 'under') { const first = seen(d.id, d, d.name, PAYS[kind(d)]); if (first && d.hero) o.banner('Inside', big(d.name), WHAT[d.kind] || ''); else o.where(big(d.name), WHAT[d.kind] || ''); } else if (!isUnder(d) || d.id) seen(d.id || 'under:' + d.under, d, d.name || 'the Underworld', PAYS.under);
      o.inside(true); return true;
    }
    /** The street again, by a door: a step out of it, where there is room to stand. */
    function outside(q) {
      place = null; people = []; o.surface.enter(null); o.render.insiders = null; o.dialog && o.dialog.classList.remove('indoors'); const yaw = q.yaw, fx = Math.sin(yaw), fz = -Math.cos(yaw); let at = null;
      for (let r = .5; r < 9 && !at; r += .7) for (let i = 0; i < 12 && !at; i++) { const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5, x = q.x + Math.sin(a) * r, z = q.z - Math.cos(a) * r; if (o.free(x, z, .45)) at = [x, z]; } at = at || [q.x + fx, q.z + fz]; stand(at[0], at[1], o.y(at[0], at[1]), yaw); from = null; o.inside(false); o.save(); }
    const homeOf = (d) => ({ x: d.x, z: d.z, yaw: d.h + Math.PI });
    function go(l) {
      if (l.look) { o.note(l.look, true); o.chime(0); if (l.label === 'Knock on the door' || /stone|glass|lake/i.test(l.label)) seen('look:' + l.label, null, l.label, 60); return; } const t = l.to;
      if (t === 'out') through(() => outside(l.out || homeOf(from || doors[0]))); else if (t && t.under) through(() => enter({ under: t.under, name: 'the Underworld' }));
      else if (t && t.place) { const d = door(t.place); if (d) through(() => { const P = PL.inside(g, d), k = P.links.find((q) => q.to && q.to.under === t.spot); enter(d, k ? { x: k.x, z: k.z, y: k.y, yaw: undefined } : null); }); }
      else if (t) through(() => { stand(t.x, t.z, t.y, t.yaw); place.feet = t.y; if (l.train) o.note('The doors close. Somebody plays an accordion for one stop, and gets off.'); });
    }
    const X = {
      doors, state, found, label, get place() { return place; }, get people() { return people; }, get busy() { return busy; },
      home: () => (place ? { ...homeOf(from && from.x !== undefined ? from : nearest(o.s.x, o.s.z)), mode: 'walk' } : null), pack: () => ({ seen: state.seen }),
      near() { const s = o.s; if (!s || s.mode !== 'walk' || s.down || busy) return null; if (place) { const l = step(place, s); return l ? { label: l.label, run: () => go(l) } : null; } if (s.aloft || s.fall) return null; let best = null, far = 1e9; for (const d of doors) { const l = Math.hypot(d.x - s.x, d.z - s.z), r = d.hero ? 4.5 : 2.1; if (l < r && l < far) { far = l; best = d; } } if (!best) return null; return { label: label(best), run: () => (o.hunted ? o.note('Not with them watching. Lose them first.') : through(() => enter(best))) }; },
      go, enter: (id, spot) => { const d = door(id); return !!d && enter(d, spot); }, leave() { if (place) outside(homeOf(from && from.x !== undefined ? from : nearest(o.s.x, o.s.z))); },
      tick(dt) {
        const s = o.s; if (!place || busy) return; if (!place.within(s.x, s.z, s.y - EYE)) { wait += dt; if (wait > .6) { wait = 0; const e = place.spots ? Object.values(place.spots).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) + 3 * Math.abs(a.y - s.y) - Math.hypot(b.x - s.x, b.z - s.z) - 3 * Math.abs(b.y - s.y))[0] : place.entry; stand(e.x, e.z, e.y, e.yaw); } } else wait = 0;
        for (const q of people) { const dx = s.x - q.x, dz = s.z - q.z, d = Math.hypot(dx, dz), near = d < 5 && Math.abs(q.y - s.y) < 3, to = q.ref && q.ref.talk ? q.ref.talk.h : near ? Math.atan2(dx, -dz) : q.home; q.yaw += angle(to - q.yaw) * Math.min(1, dt * 4); q.told -= dt; if (d < 3.6 && near && q.told <= 0 && q.say && !o.talking()) { q.told = 14; q.at = (q.at || 0) + 1; o.bubble(q, q.say[(q.at - 1) % q.say.length]); } }
        if (place.where) { const w = place.where(s.x, s.z, s.y - EYE); if (w && w !== zone) { zone = w; const first = seen('zone:' + w, null, w, PAYS.under); o.where(big(w), first ? 'You had not known it was here' : ''); } }
      },
    };
    function nearest(x, z) { return doors.slice().sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; }
    return X;
  }
  return { create, label, step, WHAT, PAYS };
});
