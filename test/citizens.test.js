/* The city's citizens (citizens.js, library/people.bin): seventy rigged figures, and who appears at which setting of the dial. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const Z = require('../citizens.js'), P = require('../citypeople.js'), CA = require('../cityactivity.js'), at = (f) => path.join(__dirname, '..', f);
const b = fs.readFileSync(at('library/people.bin')), H = Z.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));

test('the file holds everyone in the cast, each at three levels, tied to bones that are there', () => {
  assert.equal(H.people.length, Z.CAST.length);
  H.people.forEach((p, k) => {
    assert.match(p.name, Z.CAST[k].odd ? /Monster|Killer/ : Z.CAST[k].own ? /^(denim_woman|adult_male|skeleton)$/ : /Citizen|Male|Female|Sheriff/, k + ' ' + p.name); if (/Sheriff/.test(p.name)) assert.equal(Z.CAST[k].kind, 'l'); if (/Female/.test(p.name)) assert.equal(Z.CAST[k].sex, 'f', p.name);
    assert.equal(p.lods.length, 3); assert.ok(p.height > 1.4 && p.height < 2.8, p.name); assert.ok(p.ankle[1] < p.knee[1] && p.knee[1] < p.hip[1] && p.hip[1] < p.elbow[1] + .06 * p.height && p.elbow[1] < p.shoulder[1] && p.shoulder[1] < p.neck[1], p.name); assert.equal(Z.body(p, k).length, 16);
    let last = 1e9; for (const l of p.lods) { const n = l.index.length / 3; assert.ok(n <= last && n > 100, p.name + ' ' + n); last = n; assert.ok(Math.max(...l.index) < l.verts.length / Z.VERTEX);
      for (let i = 0; i < l.verts.length; i += Z.VERTEX) { const t = l.verts[i + 10]; assert.ok(l.verts[i + 1] >= -.002 && t % 16 < 12 && t / 16 < 12 && l.verts[i + 5] === k); } }
  });
});

test('the arms hang and the legs are apart: right is right, and no hand is tied to a leg', () => {
  for (const p of H.people) { const v = p.lods[0].verts; for (let i = 0; i < v.length; i += Z.VERTEX) { const a = Math.floor(v[i + 10] / 16), c = v[i + 10] % 16, w = v[i + 11], z = v[i + 2];
    const main = w > .5 ? c : a; if (main === 3) assert.ok(z > 0, p.name); if (main === 5) assert.ok(z < 0, p.name); if (main === 8) assert.ok(z > -.03, p.name); if (main === 11) assert.ok(z < .03, p.name); if (main === 3 || main === 5) assert.ok(v[i + 1] < p.shoulder[1], p.name + ': a hand is down'); } }
});

test('the odd ones come with mayhem, the bears first; none is given to a camp', () => {
  const count = (o) => { const n = {}; for (let i = 0; i < 6000; i++) { const c = Z.CAST[Z.cast(i / 6000, o)]; n[c.odd ? c.kind : 'plain'] = (n[c.odd ? c.kind : 'plain'] || 0) + 1; } return n; };
  assert.deepEqual(Object.keys(count({ mayhem: 0 })), ['plain']); assert.deepEqual(Object.keys(count({ mayhem: 34 })), ['plain']); assert.deepEqual(Object.keys(count({ mayhem: 45 })).sort(), ['bear', 'plain']);
  const mid = count({ mayhem: 60 }), all = count({ mayhem: 100 }); assert.equal(Object.keys(all).length, 7); assert.ok(all.plain < mid.plain && all.plain > 4500);
  assert.deepEqual(Object.keys(count({ mayhem: 100, role: 'camp' })), ['plain']); assert.equal(Z.cast(.37, { mayhem: 60 }), Z.cast(.37, { mayhem: 60 }));
  const seen = new Set(); for (let i = 0; i < 9000; i++) seen.add(Z.cast(i / 9000, { mayhem: 100 })); assert.equal(seen.size, Z.CAST.filter((c) => !c.own).length, 'everyone is met somewhere'); assert.ok(![...seen].some((k) => Z.CAST[k].own), 'but for those who are only played (4.12)');
});

test('a variant and a citizen in one number, and what they say', () => {
  for (const k of [-1, 0, 12, 69]) for (const v of [0, 63]) { const c = Z.code(v, k); assert.equal(Z.of(c), k); assert.equal(c % 64, v); }
  const city = { settings: { manner: 'polite', arch: 1, pop: 5000, orient: 0 } }, bear = Z.CAST.findIndex((c) => c.kind === 'bear'), who = Z.persona(P.meet(city, .4, undefined, 'm'), bear);
  assert.equal(who.tone, 'unhinged'); assert.ok(Z.ODD.bear.names.includes(who.first)); const said = new Set(); for (let i = 0; i < 6; i++) { const t = P.talk(who, { street: 'Front Street' }); assert.ok(t.over && t.line.length > 10 && !/[{}]/.test(t.line)); said.add(t.line); } assert.ok(said.size >= 4);
  const plain = P.meet(city, .4, undefined, 'f'); assert.equal(Z.persona(plain, 3), plain);
  const f = new Set(), m = new Set(); for (let i = 0; i < 900; i++) { f.add(P.meet(city, i / 900, undefined, 'f').first); m.add(P.meet(city, i / 900, undefined, 'm').first); } assert.ok(f.has('Ingrid') && !m.has('Ingrid') && m.has('Omar') && !f.has('Omar'));
  for (const o of Object.values(Z.ODD)) assert.ok(o.names.length && o.trade.length && o.say.length >= 4);
});

test('on the page, kept offline, credited, and drawn by the city', () => {
  const src = (f) => fs.readFileSync(at(f), 'utf8'), html = src('index.html'), sw = src('sw.js'); assert.ok(html.indexOf('src="citizens.js"') > 0 && html.indexOf('src="citizens.js"') < html.indexOf('src="cityactivity.js"'));
  for (const f of ['citizens.js', 'library/people.bin', 'library/people_0.jpg', 'library/people_1.jpg', 'library/people_2.jpg', 'library/people_f.jpg']) { assert.ok(sw.includes(`'./${f}'`), f); assert.ok(fs.existsSync(at(f)), f); }
  for (const w of ['00amza', 'Elbolillo', 'CC BY 4.0']) { assert.ok(src('citizens.js').includes(w)); assert.ok(src('README.md').includes(w)); }
  assert.match(src('islandflight.js'), /CZ\.GLSL/); assert.ok(CA.STRIDE === 6);
});

// IN A CONVERSATION (2.7)
const Zc = require('../citizens.js');
test('whoever is talked to never stands still, and their hands go through more than one gesture', () => {
  const swing = {};
  for (const tone of ['polite', 'chatty', 'gruff', 'eccentric', 'unhinged']) {
    const A = Zc.actor(tone, 11), seen = new Set(), sway = [], hand = []; let last = null;
    for (let i = 0; i < 900; i++) {
      const n = Zc.act(A, 1 / 60, { speaking: i < 600 }); assert.equal(n.length, 16); assert.ok([...n].every((v) => Number.isFinite(v) && Math.abs(v) < 3), tone + ' ' + [...n]);
      if (last) for (let k = 0; k < 16; k++) assert.ok(Math.abs(n[k] - last[k]) < 0.5, 'no jump: ' + tone + ' ' + k); last = Float32Array.from(n);
      seen.add(A.hands); sway.push(n[13]); hand.push(n[0]);
    }
    assert.ok(seen.size >= 4, tone + ': ' + [...seen]); assert.ok(Math.max(...sway) > 0.015 && Math.min(...sway) < -0.015); swing[tone] = Math.max(...sway);
  }
  assert.ok(swing.unhinged > swing.chatty && swing.chatty > swing.gruff, 'the wilder the tone, the more of it');
  assert.equal(Zc.cue(Zc.actor('polite', 1), 'rude').hands, 'hips'); assert.equal(Zc.cue(Zc.actor('polite', 1), 'bye').hands, 'wave');
});

test('the eye goes where they fill the picture above the card', () => {
  for (const who of [{ top: 1.8, bottom: 0.8, eye: 1.58 }, { top: 2.75, bottom: 1.2, eye: 2.4 }, { top: 1, bottom: 0.02, eye: 1.05 }]) for (const b of [0.42, 0.6, 0.72]) {
    const q = Zc.shot(who, { a: 0.055, b }), at = (y) => (1 - 1.45 * Math.tan(Math.atan((y - who.eye) / q.d) - q.pitch)) / 2;
    assert.ok(q.d >= 1.05 && q.d <= 4); assert.ok(Math.abs(at(who.top) - 0.055) < 0.01, 'the head at the top: ' + at(who.top)); assert.ok(at(who.bottom) < b + 0.01, 'the hands above the card: ' + at(who.bottom) + ' ' + b);
  }
  assert.ok(Zc.shot({ top: 1.8, bottom: 0.8, eye: 1.58 }, { a: 0.055, b: 0.7 }).d < 1.4, 'an arm’s length off');
});
test('whoever a game walks: a pace, the air and a landing for the shader, and a picture made crisper', () => {
  const Zc = require('../citizens.js'), G = Zc.GLSL, f = require('fs').readFileSync(require('path').join(__dirname, '../islandflight.js'), 'utf8');
  for (const w of ['uniform vec4 uGait', 'uGait.x<.5?1.', 'uGait.y>.001', 'uGait.w>.001']) assert.ok(G.includes(w), w);
  for (const [a, b] of [['(', ')'], ['{', '}']]) assert.equal(G.split(a).length, G.split(b).length);
  assert.ok(f.includes("'uGait'") && f.includes('gl.uniform4fv(U.uGait,NOGAIT)'), 'set for the one who is played, and taken back for the rest');
  assert.ok(f.includes('drawFighter(f,time)') && /function pace\(S,x,z,yaw,faces,time,fall,held\)/.test(f), 'those a game poses go at a pace of their own');
  const flat = new Uint8ClampedArray(4 * 25).fill(90), edge = new Uint8ClampedArray(4 * 25).fill(90); for (let i = 0; i < 25; i++) if (i % 5 > 2) edge[i * 4] = 180;
  Zc.sharpen(flat, 5, 5, .85); assert.ok(flat.every((v) => v === 90), 'what is even stays as it was');
  Zc.sharpen(edge, 5, 5, .85); assert.ok(edge[(2 * 5 + 2) * 4] < 90 && edge[(2 * 5 + 3) * 4] > 180, 'an edge is steeper'); assert.equal(edge[(2 * 5 + 2) * 4 + 3], 90, 'alpha is left');
});
test('4.6: a car is stood on, a street has people doing things in it, and a yard has things in it', () => {
  const PH = require('../cityphysics.js'), WR = require('../citywear.js'), Zc = require('../citizens.js'), car = [{ kind: 'parked', x: 0, y: 0, z: 0, h: 0 }], rd = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  assert.ok(PH.standing(0, 1.2, 0, .42, car, []) && PH.standing(2.5, 0, 0, .42, car, []), 'from the ground it is in the way'); assert.equal(PH.perch(1.8, 0, 0, car, []), null, 'and too high to step onto');
  const bonnet = PH.perch(1.8, 0, 1.2, car, []), roof = PH.perch(0, 0, 2, car, []), boot = PH.perch(-2, 0, 2, car, []); assert.ok(bonnet.y > .8 && bonnet.y < 1.05 && roof.y > 1.4 && boot.y < roof.y && boot.y > bonnet.y - .2);
  for (let x = 1.9, y = bonnet.y; x > -2.1; x -= .3) { const on = PH.perch(x, 0, y, car, []); assert.ok(on && Math.abs(on.y - y) < .45, 'a step at a time, at ' + x.toFixed(1)); y = on.y; assert.equal(PH.standing(x - .3, 0, y, .42, car, []), null, 'and nothing of it in the way'); }
  assert.equal(PH.perch(0, 3, 2, car, []), null); assert.equal(PH.profile('bus', .9), 1);
  for (const w of ['int act=int(floor((-1.7-state)/.025+.5))', 'act==7']) assert.ok(Zc.GLSL.includes(w), w);
  const A = rd('cityactivity.js'), m = /POSES=\{([^}]+)\}/.exec(A)[1].split(',').map((q) => +q.split(':')[1]); assert.equal(m.length, 8); for (const v of m.slice(1)) assert.ok(v < -1.71 && v > -1.9 && Math.abs((-1.7 - v) / .025 - Math.round((-1.7 - v) / .025)) < 1e-6, String(v));
  for (const k of ['lawn', 'yardtools', 'appliance', 'junkpile', 'tires', 'lumber', 'dirtpile', 'fence', 'ramp', 'halfpipe', 'boombox', 'chess']) assert.ok(rd('citywear.js').includes('      ' + k + '(M'), k);
  assert.ok(WR.EVERYDAY.includes('fence') && !WR.EVERYDAY.includes('junkpile')); assert.match(rd('islandtravel.js'), /over!==undefined&&b\.height<=1\.35/); assert.match(rd('islandflight.js'), /!crowd\|\|crowd\.failed/);
});
test('4.6.1: no note in the shaders cuts off the rest of its line (the cars keep their paint)', () => {
  const f = require('fs').readFileSync(require('path').join(__dirname, '../islandflight.js'), 'utf8'), l = f.split('\n').find((q) => q.includes('relief=vec4(part,tint.z,call,'));
  assert.ok(l.indexOf('colour=PAINT[i]') > 0 && l.indexOf('colour=PAINT[i]') < l.indexOf('//'), 'the paint is chosen before the note begins');
});

// 4.12: the three walking figures given a skeleton here (figure.js) are people too, to be played: tools/pack-people-extra.py.
test('4.12: the woman in denim, the man in a T-shirt and the skeleton are people of twelve bones, standing, to be played and not met', () => {
  const extra = Z.CAST.map((c, k) => k).filter((k) => Z.CAST[k].own); assert.deepEqual(extra, [70, 71, 72]); assert.equal(Z.GUEST, 73);
  assert.deepEqual(extra.map((k) => H.people[k].name), ['denim_woman', 'adult_male', 'skeleton']);
  for (const k of extra) { const p = H.people[k], v = p.lods[0].verts, n = v.length / Z.VERTEX; assert.equal(p.lods.length, 3); assert.ok(n > 3000 && n < 8000, p.name + ' ' + n); assert.ok(p.lods[2].index.length < p.lods[1].index.length && p.lods[1].index.length < p.lods[0].index.length);
    assert.ok(p.height > 1.6 && p.height < 1.85 && p.hip[1] > .48 * p.height && p.hip[1] < .56 * p.height && p.knee[1] < p.hip[1] && p.ankle[1] < .1 * p.height && p.neck[1] > .8 * p.height && p.elbow[1] < p.shoulder[1], p.name);
    let lo = 9, hi = -9, left = 0, right = 0, hands = [9, -9]; for (let i = 0; i < v.length; i += Z.VERTEX) { const a = Math.floor(v[i + 10] / 16), b = v[i + 10] % 16; assert.ok(a < 12 && b < 12 && v[i + 11] <= 1); lo = Math.min(lo, v[i + 1]); hi = Math.max(hi, v[i + 1]);
      assert.ok(v[i + 3] >= 0 && v[i + 3] <= 1 && v[i + 4] >= 0 && v[i + 4] <= 1); if (a >= 6 && a <= 8) right += v[i + 2]; if (a >= 9) left += v[i + 2]; if (a === 3 || a === 5) { hands[0] = Math.min(hands[0], v[i + 1]); hands[1] = Math.max(hands[1], Math.abs(v[i + 2])); } }
    assert.ok(Math.abs(lo) < .005 && Math.abs(hi - p.height) < .005, p.name + ': on the ground'); assert.ok(right > 0 && left < 0, p.name + ': the right leg is on the right (+z)'); assert.ok(hands[0] < p.hip[1] && hands[1] < .24 * p.height, p.name + ': the arms hang at its sides');
    assert.equal(Z.body(p, k).length, 16); }
  for (let i = 0; i < 9000; i++) assert.ok(!Z.CAST[Z.cast(i / 9000, { mayhem: 100 })].own); for (let i = 0; i < 2000; i++) assert.ok(!Z.CAST[Z.cast(i / 2000, { role: 'camp' })].own);
});
