/* OZONE — THE CITY'S CITIZENS (2.6): seventy modelled people for the City Explorer's streets, and a few who are not quite people.
 * From "Citizen NPC Pack 1 Character Lowpoly Mobile" by 00amza, and "Characters_Extras_01" and "Characters_ Extras" by Elbolillo
 * (Sketchfab, all CC BY 4.0). They came as standing figures; tools/pack-people.py gives each a skeleton of twelve bones and leaves
 * library/people.bin (three levels of detail), people_0.jpg and people_1.jpg (their pictures) and people_f.jpg (their faces).
 * (4.12) Three more follow them, who are only ever played: the walking figures that were given a skeleton here (figure.js: a woman in
 * denim, a man in a T-shirt and a skeleton), folded into the same twelve bones by tools/pack-people-extra.py; people_2.jpg is theirs.
 * cityactivity.js gives everyone on the street one of them, islandflight.js draws them; until they are read, or where they cannot be,
 * the drawn person of cityactivity.js stands in.
 *   OzoneCitizens.CAST                      who there is, in the file's order: { sex, colour (of the clothes), kind, name }
 *   OzoneCitizens.cast(u, { mayhem, role }) → the index of one, from a draw u (0–1). The odd ones come with mayhem (city.js), from
 *                                             “A bit odd” on: first the bears, then the rest. Nobody at a camp or outdoors is an odd one.
 *   OzoneCitizens.persona(P, k)             → the person citypeople.js met, as k: an odd one has a trade and words of its own
 *   OzoneCitizens.code(variant, k), of(code)   a variant (0–63) and an index in one number, for the instance buffer; of → index or −1
 *   OzoneCitizens.actor(tone, seed)         → someone in a conversation (2.7); act(actor, dt, { speaking, sit }) → how they hold themselves
 *                                             now (uTalk): a sway that never stops, and hands that talk; cue(actor, topic) → an answer to it
 *   OzoneCitizens.shot(who, band)           → where the eye goes so that they fill the picture above the card
 *   OzoneCitizens.dress(person, picture)    → one more of them, GUEST, for a game's own player (3.5)
 *   OzoneCitizens.decode(buffer), load(gl, make), GLSL (the vertex shader's skeleton), body(person) → its uBody, palm(person) → where its hand is, face(canvas, k) */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneCitizens = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const VERTEX = 13, PART = 30; // GUEST, the guest (3.5), is defined below, after CAST: after everybody in the file, one more whom a game has dressed itself (dress()); nobody on the street is given it
  // sex (which first names suit; - either), the clothes' colour, kind: '' anyone, r dressed for outdoors, b no shirt on, l a sheriff, p only ever played (4.12: nobody on the street is one), or an odd one's name
  const CAST = ('m grey|f white|m navy|m black|f grey|m red|f white|m navy|f orange|m green|m blue|m navy|f cream|f cream|f black|m khaki|m grey|m blue|m cream|m green|m navy r|f green|f grey|m red|m white|f white|f black|m navy|m black|f black|' +
    'f grey|f pink|f black|m khaki b|m blue r|m grey r|m green r|m green|m white|- blue|m grey r|m navy|m blue|m navy|m green|f green|f black|f blue|f green|f grey|f green|f blue|f green|m black r|m green r|m green r|f brown r|f black|f green r|' +
    'm green swamp|m brown rat|m green butcher|m black tall|m brown bear|m brown bear|m black ape|m khaki l|m khaki l|f purple|m brown|' +
    'f black p|m grey p|- cream p').split('|').map((s) => { const [sex, colour, kind = ''] = s.split(' '); return { sex: sex === '-' ? '' : sex, colour, kind }; });
  /* The odd ones: from what mayhem on, how common among them, what they are called, what they do, how they carry themselves (GLSL
   * style: 1 arms out before them, 2 arms wide), and the one thing they say. */
  const ODD = {
    bear: { from: 34, w: 3, called: 'bear', style: 2, names: ['Gerald', 'Bernadette', 'Big Tomasz', 'Honey', 'Mr. Pawlak'], trade: ['definitely a bear', 'bear (seasonal)', 'mascot, team disbanded', 'accountant, inside the bear'], say: ['It’s not a costume. Stop looking for the zip.', 'Do you know how hard it is to use a parking meter with these?', 'The team folded in March. Nobody told the bear.', 'I’m hibernating. This is what it looks like. Mind your own winter.', 'Salmon is two for one on {street}. TWO. FOR. ONE.'] },
    rat: { from: 50, w: 1.4, called: 'rat person', names: ['Nibs', 'Cornelius', 'The Alderman of Drains'], trade: ['rat, by conviction', 'sewer liaison', 'cheese inspector, self-appointed'], say: ['The mask is on loan. The whiskers are mine.', 'Below {street} there is another {street}. The rents are better.', 'We voted. The pigeons abstained. You have been given Tuesday.', 'I smell a sandwich, and I smell that you know where it is.'] },
    butcher: { from: 50, w: 1.4, called: 'grinning man', names: ['Merv', 'Old Smiles', 'Uncle Lorne'], trade: ['smiling professionally', 'dentist’s cautionary tale', 'greeter, no known store'], say: ['This is just how my face goes. I had a normal day.', 'I smile and people cross {street}. I only wanted to talk about gutters!', 'My wife picked the mask. She has a whole cupboard. I’m the friendly one.', 'You have lovely eyebrows. I collect compliments. That one was mine, give it back.'] },
    swamp: { from: 56, w: 1, called: 'lagoon creature', style: 1, names: ['Something', 'Bog Colleen', 'It'], trade: ['from the lagoons', 'wetland, technically', 'damp'], say: ['Bluh. Sorry. Pond in the throat.', 'They delineated me in the spring. I am zero point two hectares.', 'Is it dry up here all the time? How do you all STAND it?', 'I came up for one thing and now I’ve got a library card.'] },
    tall: { from: 58, w: 1, called: 'tall stranger', names: ['Tall Dennis', 'The Night Clerk', 'Skull Kevin'], trade: ['night shift', 'haunting, part-time', 'stands in doorways'], say: ['I’m told it’s the skull. I had assumed it was the height.', 'I stood at the end of your bed once. Wrong house. Very embarrassing for both of us.', 'Everyone screams. Nobody asks how the weather is. It’s mild.', 'I’m not menacing you. I’m waiting for the bus.'] },
    ape: { from: 62, w: .8, called: 'sasquatch', style: 2, names: ['Definitely Doug', 'Mossy', 'Unconfirmed'], trade: ['unconfirmed', 'alleged', 'blurry in photographs'], say: ['No pictures. They only ever come out blurry, and then I get letters.', 'I moved downtown for the privacy.', 'Size twenty-six. Do you know what they charge for a size twenty-six?', '…  (It looks at you, then at the bus stop, then sighs.)'] }
  };
  CAST.forEach((c) => { c.odd = ODD[c.kind] || null; c.own = c.kind === 'p'; });
  const GUEST = CAST.length;
  const fract = (x) => x - Math.floor(x), mixed = (u, n) => fract(Math.sin(u * 12.9898 + n * 78.233) * 43758.5453);
  const share = (mayhem) => .25 * Math.max(0, (mayhem || 0) - 34) / 100; // how many of those about are odd ones: one in fifteen at 60, one in six at 100
  const anyone = CAST.map((c, i) => i).filter((i) => !CAST[i].odd && !/[blp]/.test(CAST[i].kind)), rough = CAST.map((c, i) => i).filter((i) => CAST[i].kind === 'r'), law = CAST.map((c, i) => i).filter((i) => CAST[i].kind === 'l'), bare = CAST.findIndex((c) => c.kind === 'b');
  function cast(u, o) {
    const m = (o && o.mayhem) || 0, a = mixed(u, 1), b = mixed(u, 2), of = (L) => L[Math.min(L.length - 1, Math.floor(b * L.length))];
    if (o && o.role) return a < .72 ? of(rough) : of(anyone);
    if (a < share(m)) { const L = CAST.map((c, i) => i).filter((i) => CAST[i].odd && CAST[i].odd.from <= m), w = L.map((i) => CAST[i].odd.w); let t = b * w.reduce((x, y) => x + y, 0); for (let k = 0; k < L.length; k++) if ((t -= w[k]) <= 0) return L[k]; }
    if (a > .985) return of(law);
    if (a > .978 && m >= 34) return bare;
    return of(anyone);
  }
  function persona(P, k) {
    const c = CAST[k]; if (!c || !c.odd) return P; const O = c.odd, pick = (L, n) => L[Math.floor(mixed(P.seed / 4294967296, n) * L.length)], first = pick(O.names, 3);
    return { ...P, first, name: first, tone: 'unhinged', trade: pick(O.trade, 4), brief: true, say: { brief: O.say }, odd: c.kind };
  }
  const code = (variant, k) => (k >= 0 ? (k + 1) * 64 + variant % 64 : variant), of = (x) => Math.floor(x / 64) - 1;

  /** → { cell, across, sheet, face, faces, people: [{ name, height, …, lods: [{ verts, index }] }] }; the vertices in cityactivity.js's
   *  layout: position 3, (u, v, picture) 3, normal 3, part, bones (first × 16 + second), the second's share, gloss. */
  function decode(buf) {
    const d = new DataView(buf), n = d.getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n;
    H.people.forEach((p, k) => {
      p.lods = p.lods.map((l) => {
        const v = new Float32Array(l.verts * VERTEX), o0 = at + l.at;
        for (let i = 0; i < l.verts; i++) {
          const o = o0 + i * 16, q = i * VERTEX;
          for (let j = 0; j < 3; j++) { v[q + j] = d.getInt16(o + j * 2, true) / 1000; v[q + 6 + j] = d.getInt8(o + 6 + j) / 127; }
          v[q + 3] = d.getUint16(o + 10, true) / 65535; v[q + 4] = d.getUint16(o + 12, true) / 65535; v[q + 5] = k; v[q + 9] = PART; v[q + 10] = d.getUint8(o + 9); v[q + 11] = d.getUint8(o + 14) / 255; v[q + 12] = .05;
        }
        return { verts: v, index: new Uint16Array(buf.slice(o0 + l.verts * 16, o0 + l.verts * 16 + l.tris * 6)) };
      });
    });
    return H;
  }
  /** What the shader is told of one: its joints (hip, knee; ankle, neck; shoulder, elbow), how far out the shoulder is, height, bearing. */
  const body = (p, k) => new Float32Array([...p.hip, ...p.knee, ...p.ankle, ...p.neck, ...p.shoulder, ...p.elbow, .102 * p.height, p.height, p.style || (CAST[k] && CAST[k].odd && CAST[k].odd.style) || 0, 0].map((v, i) => (i === 12 && p.wide ? p.wide : v)));

  /** Where the palm of the right hand is as the figure stands (4.8.1): the end of the forearm's own points, a palm short of the finger tips. → [x, y, z] */
  function palm(p) {
    const v = p.lods && p.lods[0] && p.lods[0].verts; if (!v || !v.length) return null; const own = (o) => (v[o + 11] > .5 ? v[o + 10] % 16 : Math.floor(v[o + 10] / 16)) === 3; let lo = 9, x = 0, z = 0, n = 0;
    for (let o = 0; o < v.length; o += VERTEX) if (own(o) && v[o + 1] < lo) lo = v[o + 1]; for (let o = 0; o < v.length; o += VERTEX) if (own(o) && v[o + 1] < lo + .1) { x += v[o]; z += v[o + 2]; n++; } return n ? [x / n, lo + .06, z / n] : null;
  }

  let bytes = null, turn = 0; const pics = {};
  const image = (src) => (pics[src] = pics[src] || new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => { delete pics[src]; rej(new Error('no picture ' + src)); }; im.src = src; }));
  const read = () => { if (!bytes) { bytes = fetch('library/people.bin').then((r) => { if (!r.ok) throw new Error('people.bin ' + r.status); return r.arrayBuffer(); }).then(decode); bytes.catch(() => { bytes = null; }); } return bytes; };
  let guest = null;
  /** A picture made crisper where it stands (rgba, w × h): each pixel pushed away from the mean of those round it, by `much`. */
  function sharpen(px, w, h, much) {
    const src = new Uint8ClampedArray(px), W = w * 4;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const o = (y * w + x) * 4; for (let j = 0; j < 3; j++) { const i = o + j, blur = (src[i - 4] + src[i + 4] + src[i - W] + src[i + W]) * .125 + (src[i - W - 4] + src[i - W + 4] + src[i + W - 4] + src[i + W + 4]) * .0625 + src[i] * .25; px[i] = src[i] + (src[i] - blur) * much; } }
    return px;
  }
  /** Somebody of a game's own, as one more of them, from the next load() on: a person as decode() gives them, and their picture, a square canvas. null: nobody. */
  const dress = (person, picture) => { guest = person ? { person, picture } : null; };
  /** → { on, people: [{ body, lods: [make's] }], tex }: make(verts, index) builds a level's buffers. */
  function load(gl, make, low) {
    const P = { on: false, failed: false, people: [], tex: null }; if (typeof fetch === 'undefined' || typeof Image === 'undefined') { P.failed = true; return P; }
    read().then(async (H) => {
      const n = H.people.length, sheets = await Promise.all(Array.from({ length: Math.ceil(n / H.sheet) }, (_, i) => image('library/people_' + i + '.jpg'))); if (gl.isContextLost()) return;
      const small = low || root.matchMedia && root.matchMedia('(pointer:coarse)').matches, S = small ? 256 : 384, T = gl.TEXTURE_2D_ARRAY, cv = document.createElement('canvas'); cv.width = cv.height = S;
      const g = cv.getContext('2d', { willReadFrequently: true }), kept = (f) => { const was = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY); f(); gl.bindTexture(T, was); }, tex = gl.createTexture(); g.imageSmoothingQuality = 'high';
      kept(() => { gl.bindTexture(T, tex); gl.texStorage3D(T, Math.floor(Math.log2(S)) + 1, gl.RGBA8, S, S, n + 1); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); });
      for (let l = 0; l < n; l++) {
        const im = sheets[Math.floor(l / H.sheet)], k = l % H.sheet, c = im.width / H.across; g.drawImage(im, (k % H.across) * c, Math.floor(k / H.across) * c, c, c, 0, 0, S, S); const a = g.getImageData(0, 0, S, S).data; sharpen(a, S, S, .55); // (4.5) made smaller than the file's, and crisper for it
        kept(() => { gl.bindTexture(T, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(T, 0, 0, 0, l, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(a.buffer)); });
        if (l % 5 === 4) { await new Promise((r) => setTimeout(r, 0)); if (gl.isContextLost() || !gl.isTexture(tex)) return; }
      }
      const G = guest; if (G) { g.drawImage(G.picture, 0, 0, S, S); const a = g.getImageData(0, 0, S, S).data; kept(() => { gl.bindTexture(T, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(T, 0, 0, 0, n, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(a.buffer)); }); }
      kept(() => { gl.bindTexture(T, tex); gl.generateMipmap(T); });
      // Whoever is talked to is seen from a metre off: their picture whole, in an array of one (a layer past the last is the last).
      // Three are kept: whoever one plays, and those one fights, are drawn in the same picture.
      const seen = []; P.closeup = (k) => {
        let it = seen.find((q) => q.k === k), close = it && it.close;
        if (!it) {
          it = seen.length < 3 ? null : seen.sort((a, b) => a.at - b.at).shift(); close = it && it.close;
          // (4.4) Twice the size of the file's, and sharpened, where there is the memory for it: one is seen from a metre off for a whole game.
          const B = H.cell, C = small ? B : 2 * B, im = sheets[Math.floor(k / H.sheet)], q = k % H.sheet, c = document.createElement('canvas'), cg = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = C; cg.imageSmoothingQuality = 'high';
          if (k === GUEST && G) cg.drawImage(G.picture, 0, 0, C, C); else cg.drawImage(im, (q % H.across) * B, Math.floor(q / H.across) * B, B, B, 0, 0, C, C);
          if (C > B) { const d = cg.getImageData(0, 0, C, C); sharpen(d.data, C, C, .85); cg.putImageData(d, 0, 0); }
          kept(() => { if (!close) { close = gl.createTexture(); gl.bindTexture(T, close); gl.texStorage3D(T, Math.floor(Math.log2(C)) + 1, gl.RGBA8, C, C, 1); for (const [p, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(T, p, v); } gl.bindTexture(T, close);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(T, 0, 0, 0, 0, C, C, 1, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(T); }); it = { k, close }; seen.push(it);
        }
        it.at = ++turn; return close;
      };
      P.people = H.people.map((p, k) => ({ body: body(p, k), palm: palm(p), height: p.height, lods: p.lods.map((l) => make(l.verts, l.index)) })); if (G) P.people[GUEST] = { body: body(G.person, GUEST), palm: palm(G.person), height: G.person.height, lods: G.person.lods.map((l) => make(l.verts, l.index)) }; P.tex = tex; P.on = true; image('library/people_f.jpg').catch(() => {});
    }).catch((e) => { P.failed = true; console.warn('[citizens] the streets keep their drawn people: ' + (e.message || e)); });
    return P;
  }
  /** One of them to paint without GL (games/pigeoncity/photo.js). → a promise of { person, image, x, y, cell }: their picture's place in the sheet. */
  const figure = (k) => (k === GUEST && guest) ? Promise.resolve({ person: guest.person, image: guest.picture, x: 0, y: 0, cell: guest.picture.width }) : read().then((H) => image('library/people_' + Math.floor(k / H.sheet) + '.jpg').then((im) => { const q = k % H.sheet, cell = im.width / H.across; return { person: H.people[k], image: im, x: (q % H.across) * cell, y: Math.floor(q / H.across) * cell, cell }; }));
  /** The face of k on the conversation card: once its picture is read. → a promise of whether it was drawn. */
  function face(canvas, k) {
    canvas.ozFace = k; // a picture that comes late is not drawn over the next one's card
    return image('library/people_f.jpg').then((im) => { if (canvas.ozFace !== k) return false; const c = im.width / 10, g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(im, (k % 10) * c, Math.floor(k / 10) * c, c, c, 0, 0, canvas.width, canvas.height); return true; }, () => false);
  }

  /* IN A CONVERSATION (2.7). The sway of someone in a game who is waiting to be spoken to, never quite still, and hands that go with
   * the words: each about a second, then another. How much of it depends on their tone. An arm: raised (+ forward), the elbow bent,
   * the forearm turned in across the body (− out), the arm away from the side. */
  const ENERGY = { polite: .85, chatty: 1.2, gruff: .7, eccentric: 1.3, unhinged: 1.75 }, HANG = [.04, .34, .25, .1], HIP = [-.32, 1.12, .92, .64];
  const HANDS = {
    rest: (t) => [HANG, HANG],
    wave: (t) => [[.62, 2.15, -.55 + .4 * Math.sin(t * 11), .42], HANG],
    open: (t) => { const o = .32 * Math.sin(t * 4.2); return [[.42, 1.3, -.2 + o, .16], [.42, 1.3, -.2 + o, .16]]; },
    shrug: (t) => [[.12, 1.75, -1, .3 + .06 * Math.sin(t * 5)], [.12, 1.75, -1, .3 + .06 * Math.sin(t * 5)]],
    you: (t) => [[.62 + .1 * Math.sin(t * 8), .62, -.08, .2], HIP],
    chop: (t) => [[.5 + .2 * Math.sin(t * 9), 1.5, .2, .1], [.25, 1.2, .35, .1]],
    count: (t) => [[.5, 1.55 + .22 * Math.sin(t * 7), .75, .12], [.48, 1.45, .7, .12]],
    hips: (t) => [HIP, HIP],
    heart: (t) => [[.5, 1.95, .95, .2], HANG],
    think: (t) => [[.72, 2.25, .5, .06], [.35, 1.55, 1.05, .1]],
    aside: (t) => [[.75, .35, -.7, .75 + .06 * Math.sin(t * 7)], HIP],
    flail: (t) => [[.4, .8, -1.25, .95 + .4 * Math.sin(t * 8)], [.4, .8, -1.25, .95 + .4 * Math.sin(t * 8 + 2)]]
  };
  const TALKING = { polite: ['open', 'heart', 'count', 'open', 'think'], chatty: ['open', 'count', 'you', 'shrug', 'open', 'heart', 'chop'], gruff: ['hips', 'chop', 'you', 'shrug', 'hips'], eccentric: ['think', 'open', 'aside', 'count', 'shrug', 'flail'], unhinged: ['flail', 'you', 'open', 'chop', 'flail', 'shrug', 'think'] };
  const WAITING = { gruff: 'hips', eccentric: 'think' }, CUES = { hello: 'wave', bye: 'wave', kind: 'heart', rude: 'hips', way: 'think', sight: 'aside', give: 'heart', work: 'count', town: 'aside' };
  const actor = (tone, seed) => ({ tone: ENERGY[tone] ? tone : 'chatty', seed: (seed || 0) % 97, t: 0, n: 0, speak: 0, hands: 'wave', until: 1.5, now: null });
  function cue(A, topic) { const h = CUES[topic]; if (h) { A.hands = h; A.until = A.t + 1.6; } return A; }
  function act(A, dt, o) {
    dt = Math.min(.1, Math.max(0, dt || 0)); A.t += dt; const t = A.t, sit = !!(o && o.sit), on = !!(o && o.speaking), E = ENERGY[A.tone] * (sit ? .6 : 1);
    A.speak += ((on ? 1 : 0) - A.speak) * (1 - Math.exp(-dt * 7));
    if (t >= A.until) { const L = TALKING[A.tone], was = A.hands; A.n++; let k = Math.floor(mixed(A.n + .37, A.seed + 5) * L.length); if (L[k] === was) k = (k + 1) % L.length; A.hands = on ? L[k] : WAITING[A.tone] || 'rest'; A.until = t + (on ? .8 + .7 * mixed(A.n, A.seed + 9) : .4); }
    const [R, L] = HANDS[A.hands](t), s = A.speak, beat = Math.sin(t * 9.5) * (.55 + .45 * Math.sin(t * 2.3 + 1)), sway = Math.sin(t * 2.3);
    const want = [...R, ...L, (sit ? .1 : -.02) + (.1 * beat * s + .035 * Math.sin(t * 4.6)) * E, (.085 * Math.sin(t * 2.3 + .7) + .05 * s * Math.sin(t * 5.1)) * E, .1 * Math.sin(t * 1.3) * E * (1 - .5 * s), .11 * Math.sin(t * 1.55 + .4) * E,
      .024 + (.013 * Math.cos(t * 4.6) + .014 * s * Math.abs(Math.sin(t * 5.3))) * E, .032 * sway * E, -.045 * sway * E, 1];
    const n = A.now || (A.now = new Float32Array(want)), k = 1 - Math.exp(-dt * 11);
    for (let i = 0; i < 16; i++) n[i] = i < 8 ? n[i] + (want[i] - n[i]) * k : want[i]; // the hands travel; the sway is smooth as it is
    n[15] = Math.min(1, t * 1.6); return n;
  }
  /** The eye for a conversation. who: { top, bottom, eye } the heights (m) from the feet to be seen between, and the eye's; band: { a, b }
   *  the free part of the picture, from its top (0–1). → { d, pitch }: how far off, and how far up it looks (rad). */
  function shot(who, band, lens) {
    const f = lens || 1.45, up = (y) => Math.atan((1 - 2 * y) / f), A = up(band.a), span = A - up(Math.max(band.a + .12, band.b)), seen = (d) => Math.atan((who.top - who.eye) / d) - Math.atan((who.bottom - who.eye) / d);
    let lo = who.near || 1.05, hi = 4; if (seen(lo) <= span) hi = lo; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (seen(m) > span) lo = m; else hi = m; }
    return { d: hi, pitch: Math.atan((who.top - who.eye) / hi) - A };
  }

  /* THE SKELETON (vertex shader). x forward, y up, z right. A turn is about z: + brings what hangs down forward. `state` is the
   * instance's phase (cityactivity.js): 0 … 2π walking, −1 standing, −1.3 sitting on the ground, −1.45 thrown, ≤ −2 talking (−2 − how
   * long), 100 less than that talking while sitting. A step's foot goes back at road speed, as the drawn person's does (0.73 m), and the
   * leg follows it: hip, knee and ankle are solved for. */
  const GLSL = `
  uniform vec4 uTalk[4]; // who is talked to: right arm (raise, elbow, turned in, out) | left | nod, tilt, look, twist | drop, sway, roll, light
  uniform vec4 uHold[3]; // the player's own, over whatever the legs are doing (3.0): foot (ahead, up, toe), on: 1 the arms and trunk, 2 the feet as well | other foot, lean | drop, spread, —, —
  uniform vec4 uBend[4]; // (4.8.1) what a held one does besides, where uHold's fourth is 3 (skate.js): the waist (fold, to the side, turned), the hips back | the right foot (out from under its hip, the knee out, the toes out, rolled over) | the left | the hips to the right, —, —, —
  uniform vec4 uBody[4]; // hip, knee | ankle, neck | shoulder, elbow | the shoulder's z, height, bearing
  uniform vec4 uGait; // how whoever a game walks is going (4.4), 0 for anyone else: 1 + how much of a stride (0–1) + of a run (0–1) + of a sprint (0–1) | in the air (0–1) | rising 1 … falling −1 | gone down on landing (0–1)
  float gArm[2],gFore[2],gOut[2],gThigh[2],gShin[2],gToe[2],gIn[2],gDrop,gLean,gNod,gLook,gTilt,gTwist,gRoll,gSway,gApart;
  float gStance=0.; // how one who is armed holds what they carry (a game's; islandflight.js sets it): 1 low and ready, 2 aimed, 3 raised to strike
  float gDead=0.; // 1: one of the dead (games/deadfall/; islandflight.js sets it from the instance): arms out, the head gone to one side
  vec2 gKnee[2],gFoot[2];
  float gWide=0.;vec2 gOver[2]; // 1: the legs stand where they are put, in all three directions (uBend); gOver: how a leg is swung out, its cosine and sine
  vec2 turnBy(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
  float hang(vec2 v){return atan(v.x,-v.y);}
  void leg(int s,vec2 foot,float toe){
    vec2 hip=uBody[0].xy,knee=uBody[0].zw,ankle=uBody[1].xy,h=hip-vec2(0.,gDrop),d=foot-h;
    float a=length(knee-hip),b=length(ankle-knee),l=clamp(length(d),abs(a-b)+.02,a+b-.002);
    float up=hang(d)+acos(clamp((a*a+l*l-b*b)/(2.*a*l),-1.,1.));
    vec2 k=h+a*vec2(sin(up),-cos(up)),f=h+l*normalize(d);
    gKnee[s]=k;gFoot[s]=f;gThigh[s]=up-hang(knee-hip);gShin[s]=hang(f-k)-hang(ankle-knee);gToe[s]=toe;
  }
  /** A leg whose foot is put anywhere (4.8.1): solved in its own plane, which is then swung out about the hip (bone). */
  void legTo(int s,vec3 foot,float toe){
    float H=uBody[3].y,side=s==0?1.:-1.;vec2 hip=uBody[0].xy-vec2(uBend[0].w,0.);
    float dy=foot.y-hip.y+gDrop,dz=foot.z-side*.052*H-uBend[3].x,l=max(.05,length(vec2(dy,dz)));
    leg(s,vec2(foot.x+uBend[0].w,hip.y-gDrop-l),toe);gOver[s]=vec2(-dy,dz)/l;
  }
  void pose(float state,float v,float now){
    gWide=0.;float H=uBody[3].y,style=uBody[3].z;vec2 hip=uBody[0].xy,ankle=uBody[1].xy;
    float talk=state<-90.?state+100.:state;bool sit=state<-90.||state<-1.2&&state>-1.4,ride=state<-1.5&&state>-1.7;gApart=0.;
    gOut[0]=gOut[1]=style==2.?.16:0.;gIn[0]=gIn[1]=0.;gTilt=gTwist=gRoll=gSway=0.;gLean=0.;gNod=0.;gLook=0.;gDrop=.004;
    if(state>=0.){
      // A stride (4.4). Whoever a game walks (uGait) goes at three paces, each fading into the next: a walk, a run in which both feet
      // leave the ground, and a sprint. The foot on the ground goes back at the speed of the ground, for as much of a stride as it is down.
      float going=uGait.x<.5?1.:clamp(uGait.x-1.,0.,1.),run=clamp(uGait.x-2.,0.,1.),dash=clamp(uGait.x-3.,0.,1.);
      float down=.5-.16*run-.08*dash,R=.5*down*(1.46+1.24*run+1.6*dash)*going,mid=3.14159265*down;
      gDrop=mix(.004,mix(.034+.028*cos(2.*state),.07+.045*cos(2.*(state-mid))+.025*dash,run),going);
      gLean=-(.045+.1*run+.1*dash)*going;gNod=-.55*gLean-.02;
      for(int s=0;s<2;s++){
        float f=fract(state/6.2831853+.5*float(s)),side=s==0?1.:-1.,reach,toe,lift=0.;
        if(f<down){float u=f/down;reach=1.-2.*u;toe=.26*(1.-.75*run)*(1.-smoothstep(0.,.18,u))-.55*smoothstep(.68,1.,u);}
        else{float u=(f-down)/(1.-down);reach=2.*smoothstep(0.,1.,u)-1.;toe=mix(-.55-.45*run,.26*(1.-.75*run),smoothstep(0.,.86,u));
          lift=.055*sin(u*3.14159265)+run*(.17+.1*dash)*sin(3.14159265*pow(u,.72));}
        leg(s,ankle+vec2(R*(reach-.2*run),going*(.15*max(0.,-toe)+lift)),toe*going);
        float a=-(.4+.3*run+.25*dash)*going*cos(state-.5*run)*side;
        gArm[s]=a+.12*run*going;gFore[s]=mix(.24+.45*max(0.,a),1.3+.45*a,run*going);gIn[s]=.22*run*going;gOut[s]=max(gOut[s],.05*run*going);
      }
      gTwist=(.075+.085*run)*going*cos(state);gRoll=(.022+.02*run)*going*sin(state);gSway=(.016-.006*run)*going*sin(state);
      gLook=.12*sin(now*.5+v*3.)*(1.-run)-.8*gTwist;
    }else{
      bool chat=talk<-1.9;float still=state>-1.2?1.:0.;
      float shift=(2.*smoothstep(-.35,.35,sin(now*.37+v*1.7))-1.)*still; // one who stands goes from one foot to the other now and then (4.4)
      gDrop=chat?uTalk[3].x:.007+.006*sin(now*2.2+v)*still;gRoll=chat?uTalk[3].z:.02*sin(now*1.1+v)*still-.03*shift;gSway=chat?uTalk[3].y:.014*sin(now*1.1+v+.4)*still+.03*shift;
      if(sit){gDrop=hip.y-.072*H;leg(0,vec2((.25+.12*fract(v*.31))*H,ankle.y),0.);leg(1,vec2((.27+.12*fract(v*.77))*H,ankle.y),0.);gLean=-.16;}
      else{leg(0,ankle,0.);leg(1,ankle,0.);}
      for(int s=0;s<2;s++){float w=sin(now*1.1+v+float(s));gArm[s]=sit?1.02+.02*w:.02*w;gFore[s]=sit?.42:.14+.03*w;if(sit)gOut[s]=.05;}
      gNod=sit?.08:.02*sin(now*.9+v);gLook=.42*sin(now*.31+v*2.)*smoothstep(.1,.7,abs(sin(now*.17+v)));
      if(state<-1.4&&state>-1.5){ // thrown
        float air=smoothstep(.25,.75,(state+1.5)*10.),w=now*11.+v*5.; // all four going while in the air (-1.41), limp where they lie (-1.49; cityphysics.js)
        gArm[0]=mix(.35,1.5+.7*sin(w),air);gFore[0]=mix(.3,.5+.3*sin(w*1.3),air);gOut[0]=mix(.75,.9,air);gArm[1]=mix(-.2,-.4+.8*sin(w+2.),air);gFore[1]=mix(.55,.8,air);gOut[1]=mix(.45,.7,air);gNod=mix(-.12,.2,air);gLook=mix(.5,0.,air);
        leg(0,ankle+mix(vec2(.1,.02),vec2(.36+.12*sin(w),.2),air),mix(-.35,.1,air));leg(1,ankle+mix(vec2(-.02,.16),vec2(-.42+.14*sin(w+1.5),.16),air),mix(-.5,-.7,air));
      }
      if(ride){ // astride a machine: the feet on its pegs, the hands on its grips
        gDrop=hip.y-.58;gLean=-.24;gNod=.12;gLook=0.;gApart=.2;leg(0,ankle+vec2(.26,0.),0.);leg(1,ankle+vec2(.26,0.),0.);
        for(int s=0;s<2;s++){gArm[s]=.86;gFore[s]=.42;gOut[s]=.12;}
      }
      if(state<-1.71&&state>-1.9){ // WHAT PEOPLE DO IN THE STREET (4.6; cityactivity.js POSES): 1 dancing, 2 talking it over, 3 jeering, 4 begging, 5 at chess, 6 passed out, 7 lounging
        int act=int(floor((-1.7-state)/.025+.5));float t=now+v*1.7,own=fract(v*.61);gLook=0.;
        if(act==4||act==5||act==7){gDrop=hip.y-.072*H;gLean=-.16;gNod=.08;leg(0,vec2((.25+.12*fract(v*.31))*H,ankle.y),0.);leg(1,vec2((.27+.12*fract(v*.77))*H,ankle.y),0.);}
        if(act==1){ // dancing, each to a way of their own: hands in the air, elbows going, or arms wide
          float b=t*(4.6+1.4*own),k=fract(v*.37);gDrop=.05+.04*cos(b);gSway=.05*sin(b*.5);gRoll=.06*sin(b*.5);gTwist=.24*sin(b*.5+1.);gNod=.06*sin(b);gLook=.2*sin(b*.25);
          leg(0,ankle+vec2(.07*sin(b*.5),.06*max(0.,sin(b*.5))),0.);leg(1,ankle+vec2(-.07*sin(b*.5),.06*max(0.,-sin(b*.5))),0.);
          for(int s=0;s<2;s++){float e=float(s)*3.14159;
            if(k<.34){gArm[s]=1.9+.5*sin(b*.5+e);gFore[s]=.6+.4*sin(b+e);gOut[s]=.35;}
            else if(k<.67){gArm[s]=.5+.5*sin(b+e);gFore[s]=1.3;gIn[s]=.3;gOut[s]=.15;}
            else{gArm[s]=.3*sin(b*.5+e);gFore[s]=.9+.4*sin(b+e);gOut[s]=.55+.3*sin(b*.5);}}
        }else if(act==2){ // talking it over: a hand that goes with the words, when it is their turn
          float on=smoothstep(-.2,.5,sin(t*.5+v*2.3)),a=sin(t*1.9+own*6.),two=step(.5,own);
          gArm[0]=mix(.03,.45+.15*sin(t*4.2),on);gFore[0]=mix(.2,1.25+.2*a,on);gIn[0]=-.2*on*a;gOut[0]=.1*on;gArm[1]=mix(.03,.32,on*two);gFore[1]=mix(.2,1.1,on*two);
          gNod=.05*sin(t*3.1)*on;gLook=.3*sin(t*.4+v);gSway=.02*sin(t*.9);gRoll=.015*sin(t*.9);
        }else if(act==3){ // jeering: one arm pointing, the other up and down, and laughing
          float b=t*6.;gDrop=.02+.015*abs(sin(b*.5));gLean=-.14+.03*sin(b);gNod=.05+.1*sin(b*.5);gTilt=.12*sin(t*1.1+v);gRoll=.03*sin(b*.5);
          leg(0,ankle+vec2(.14,0.),0.);leg(1,ankle+vec2(-.1,0.),0.);
          gArm[0]=1.35+.08*sin(b);gFore[0]=.1;gOut[0]=.05;gArm[1]=mix(.2,2.5,smoothstep(-.3,.3,sin(t*1.3+v)))+.2*sin(b);gFore[1]=1.1;gOut[1]=.25;
        }else if(act==4){ // begging: sat, a hand held out
          gArm[0]=.95+.04*sin(t*1.4);gFore[0]=.25;gOut[0]=.1;gIn[0]=-.1;gArm[1]=1.02;gFore[1]=.42;gOut[1]=.05;gNod=-.1+.04*sin(t*.6+v);gLook=.35*sin(t*.33+v);gRoll=.03*sin(t*.8);
        }else if(act==5){ // at chess: bent over it, chin in hand, and now and then a move
          float move=smoothstep(.8,1.,sin(t*.42+v*3.));gLean=-.36;gNod=-.1;gLook=.06*sin(t*.3);
          gArm[0]=mix(.72,1.2,move);gFore[0]=mix(2.25,.35,move);gIn[0]=mix(.5,0.,move);gOut[0]=.06;gArm[1]=.75;gFore[1]=.9;gIn[1]=.5;gOut[1]=.1;
        }else if(act==6){ // passed out: on their back, one knee up, an arm flung out
          gDrop=hip.y-.17;gLean=1.42+.012*sin(t*1.5);gNod=.12;gLook=own-.5;gRoll=gSway=0.;leg(0,vec2(.8,.16),-.5);leg(1,vec2(.5,.12),-.1);
          gArm[0]=.12;gFore[0]=.2;gOut[0]=1.15;gArm[1]=.5;gFore[1]=1.4;gIn[1]=.8;gOut[1]=.1;
        }else if(act==7){ // lounging: leant back on their hands, legs out
          gLean=.3;gNod=-.2;gLook=.4*sin(t*.2+v);leg(0,vec2(.44*H,ankle.y),.25);leg(1,vec2(.38*H,ankle.y),.25);
          for(int s=0;s<2;s++){gArm[s]=-.6;gFore[s]=.1;gOut[s]=.62;}
        }
      }
      if(chat){ // how they hold themselves comes from act()
        for(int k=0;k<2;k++){gArm[k]=uTalk[k].x;gFore[k]=uTalk[k].y;gIn[k]=uTalk[k].z;gOut[k]=max(gOut[k],uTalk[k].w);}
        gNod=uTalk[2].x;gTilt=uTalk[2].y;gLook=uTalk[2].z;gTwist=uTalk[2].w;
      }
    }
    if(style==1.&&state>-1.4)for(int s=0;s<2;s++){gArm[s]=gArm[s]*.4+1.05;gFore[s]=.35+.1*sin(now*1.3+float(s));gLean=-.13;}
    if(gDead>.5&&state>-1.4){
      for(int s=0;s<2;s++){gArm[s]=gArm[s]*.3+(s==0?1.2:.86)+.1*sin(now*1.7+v+2.*float(s));gFore[s]=.28+.16*sin(now*1.3+float(s)+v);gOut[s]=.06+.1*fract(v*.61+float(s)*.3);}
      gLean=-.19;gTilt=.36*sin(v*1.7);gNod=.2;gLook=.22*sin(now*.7+v);gRoll+=.06*sin(now*2.1+v);gSway+=.02*sin(now*1.6+v);
    }
    if(gStance>.5&&state>-1.2){
      gOut[0]=gOut[1]=0.;gLook=0.;
      if(gStance<1.5){gArm[0]=.5;gFore[0]=1.05;gIn[0]=.3;gArm[1]=.8;gFore[1]=.8;gIn[1]=.6;}
      else if(gStance<2.5){gArm[0]=1.44;gFore[0]=.06;gIn[0]=.16;gArm[1]=1.34;gFore[1]=.26;gIn[1]=.5;gLean-=.05;gNod=.05;}
      else{gArm[0]=2.55;gFore[0]=.7;gOut[0]=.18;gArm[1]=.55;gFore[1]=.7;gLean-=.1;}
    }
    if(uHold[0].w>.5){ // fists up, a blow, a kick: the trunk and the arms are held over the walk; the legs too, once they are planted
      for(int k=0;k<2;k++){gArm[k]=uTalk[k].x;gFore[k]=uTalk[k].y;gIn[k]=uTalk[k].z;gOut[k]=uTalk[k].w;}
      gNod=uTalk[2].x;gTilt=uTalk[2].y;gLook=uTalk[2].z;gTwist=uTalk[2].w;gLean=uHold[1].w;
      if(uHold[0].w>1.5){gDrop=uHold[2].x;gApart=uHold[2].y;gRoll=gSway=0.;if(uHold[0].w>2.5){gWide=1.;gApart=0.;legTo(0,vec3(ankle+uHold[0].xy,uBend[1].x),uHold[0].z);legTo(1,vec3(ankle+uHold[1].xy,uBend[2].x),uHold[1].z);}
        else{leg(0,ankle+uHold[0].xy,uHold[0].z);leg(1,ankle+uHold[1].xy,uHold[1].z);}}
    }
    if(uGait.w>.001&&state>-1.2&&uHold[0].w<1.5){ // come down: the knees take it, the trunk goes forward and the arms out before them
      float c=uGait.w;vec2 a=gFoot[0],b=gFoot[1];gDrop+=.3*c;gLean-=.3*c;gNod+=.16*c;gApart=max(gApart,.05*c);
      for(int k=0;k<2;k++){gArm[k]=mix(gArm[k],.5,c);gFore[k]=mix(gFore[k],.6,c);gOut[k]=max(gOut[k],.3*c);}
      leg(0,a,gToe[0]*(1.-c));leg(1,b,gToe[1]*(1.-c));
    }
    if(uGait.y>.001&&state>-1.2&&uHold[0].w<1.5){ // in the air: one knee up while rising, the feet reaching down for the ground while falling, and all the way the arms going round and the legs treading air (4.6)
      float air=uGait.y,up=uGait.z*.5+.5,w=now*10.5;vec2 a=gFoot[0],b=gFoot[1];
      gDrop=mix(gDrop,.004,air);gLean=mix(gLean,mix(.05,-.12,up)+.05*sin(w*.6),air);gNod=mix(gNod,mix(-.1,.06,up),air);gRoll=mix(gRoll,.07*sin(w*.5),air);gSway*=1.-air;gTwist=mix(gTwist,.1*up+.12*sin(w*.55),air);
      leg(0,mix(a,ankle+mix(vec2(.14,.09),vec2(.24,.4),up)+.13*vec2(sin(w),.6*cos(w)),air),mix(gToe[0],mix(-.3,-.15,up),air));
      leg(1,mix(b,ankle+mix(vec2(-.1,.11),vec2(-.24,.22),up)-.13*vec2(sin(w),.6*cos(w)),air),mix(gToe[1],mix(-.45,-.8,up),air));
      gArm[0]=mix(gArm[0],mix(.3,-.3,up)+.65*sin(w*1.1),air);gArm[1]=mix(gArm[1],mix(.25,.9,up)+.65*sin(w*1.1+2.6),air);
      for(int k=0;k<2;k++){float e=float(k)*2.;gFore[k]=mix(gFore[k],mix(.5,.95,up)+.3*sin(w*1.3+e),air);gOut[k]=mix(gOut[k],mix(.7,.45,up)+.28*sin(w*.8+e),air);gIn[k]*=1.-air;}
    }
  }
  void bone(int k,inout vec3 q,inout vec3 n){
    if(k>5){
      int s=(k-6)/3,j=(k-6)%3;float a=j==0?gThigh[s]:j==1?gShin[s]:gToe[s];
      vec2 from=j==0?uBody[0].xy:j==1?uBody[0].zw:uBody[1].xy,to=j==0?uBody[0].xy-vec2(0.,gDrop):j==1?gKnee[s]:gFoot[s];
      q.xy=to+turnBy(q.xy-from,a);n.xy=turnBy(n.xy,a);
      if(gWide>.5){ // the knee turned out about the line from hip to ankle, the whole swung out at the hip; the foot lies as it is told to
        float side=s==0?1.:-1.;vec4 b=uBend[1+s];vec2 h=uBody[0].xy-vec2(0.,gDrop),w=gOver[s];vec3 o=vec3(h,side*.052*uBody[3].y);
        if(j<2){
          vec3 x=normalize(vec3(gFoot[s]-h,0.)),r=q-o;float c=cos(b.y*side),t=sin(b.y*side);
          r=r*c+cross(x,r)*t+x*dot(x,r)*(1.-c);n=n*c+cross(x,n)*t+x*dot(x,n)*(1.-c);
          r.yz=vec2(r.y*w.x+r.z*w.y,r.z*w.x-r.y*w.y);n.yz=vec2(n.y*w.x+n.z*w.y,n.z*w.x-n.y*w.y);q=o+r;
        }else{
          vec3 r=q-vec3(to,o.z);r.yz=turnBy(r.yz,b.w);n.yz=turnBy(n.yz,b.w);r.xz=turnBy(r.xz,b.z*side);n.xz=turnBy(n.xz,b.z*side);
          vec2 f=gFoot[s]-h;q=o+vec3(f.x,f.y*w.x,-f.y*w.y)+r;
        }
        q.x-=uBend[0].w;q.z+=uBend[3].x;return;
      }
      q.z+=gApart*(s==0?1.:-1.)*smoothstep(.62,.2,q.y);return;
    }
    if(k==1){
      vec2 o=uBody[1].zw;q.xy=o+turnBy(q.xy-o,gNod);n.xy=turnBy(n.xy,gNod);
      q.xz=vec2(o.x,0.)+turnBy(q.xz-vec2(o.x,0.),gLook);n.xz=turnBy(n.xz,gLook);
      q.yz=vec2(o.y,0.)+turnBy(q.yz-vec2(o.y,0.),gTilt);n.yz=turnBy(n.yz,gTilt);
    }else if(k>1){
      int s=(k-2)/2;vec2 o=uBody[2].xy,e=uBody[2].zw;float side=s==0?1.:-1.;
      if(k%2==1){q.xy=e+turnBy(q.xy-e,gFore[s]);n.xy=turnBy(n.xy,gFore[s]);}
      vec2 y=vec2(o.x,side*uBody[3].x);q.xz=y+turnBy(q.xz-y,-side*gIn[s]);n.xz=turnBy(n.xz,-side*gIn[s]);
      q.xy=o+turnBy(q.xy-o,gArm[s]);n.xy=turnBy(n.xy,gArm[s]);
      vec2 w=vec2(o.y,side*uBody[3].x);float g=-gOut[s]*side;
      q.yz=w+turnBy(q.yz-w,g);n.yz=turnBy(n.yz,g);
    }
    if(gWide>.5){ // the waist: the pelvis stays with the legs, what is over it folds, leans and turns, more the higher it is
      float H=uBody[3].y,t=k==0?smoothstep(-.005,.17,q.y/H-uBody[0].y/H):1.;vec3 o=vec3(uBody[0].x,uBody[0].y+.055*H,0.),b=uBend[0].xyz*t;vec3 r=q-o;
      r.xy=turnBy(r.xy,b.x);n.xy=turnBy(n.xy,b.x);r.yz=turnBy(r.yz,b.y);n.yz=turnBy(n.yz,b.y);r.xz=turnBy(r.xz,b.z);n.xz=turnBy(n.xz,b.z);q=o+r;
    }
    vec2 h=uBody[0].xy;q.xy=h-vec2(0.,gDrop)+turnBy(q.xy-h,gLean);n.xy=turnBy(n.xy,gLean);
    vec2 m=vec2(h.x,0.),u=vec2(h.y-gDrop,0.);q.xz=m+turnBy(q.xz-m,gTwist);n.xz=turnBy(n.xz,gTwist);q.yz=u+turnBy(q.yz-u,gRoll);n.yz=turnBy(n.yz,gRoll);
    if(gWide>.5){q.x-=uBend[0].w;q.z+=uBend[3].x;}
  }
  void citizen(inout vec3 q,inout vec3 n,vec2 tie,float state,float v,float now){
    pose(state,v,now);int k=int(tie.x+.5);vec3 q2=q,n2=n;
    bone(k/16,q,n);
    if(tie.y>.002){bone(k%16,q2,n2);q=mix(q,q2,tie.y);n=normalize(mix(n,n2,tie.y)+vec3(0.,1e-5,0.));}
    q.z+=gSway*smoothstep(0.,uBody[0].y,q.y);
  }`;
  return { GUEST, dress, sharpen, CAST, ODD, VERTEX, PART, cast, share, persona, actor, act, cue, shot, HANDS, code, of, decode, body, palm, load, face, figure, GLSL };
});
