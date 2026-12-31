/* node --test test/music.test.js — the soundtrack (music.js): what is written for a bar, and which piece goes with what is being done. */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), M = require('../music.js'), rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const VOICES = ['keys', 'pad', 'bass', 'lead', 'bell', 'pluck', 'kick', 'snare', 'hat', 'open'], DRUMS = ['kick', 'snare', 'hat', 'open'];

test('a bar is the same for the same city, mood and bar, and another for another', () => {
  for (const m of Object.keys(M.MOODS)) { assert.deepEqual(M.bar(m, 7, 3), M.bar(m, 7, 3)); assert.notDeepEqual(M.bar(m, 7, 3).events, M.bar(m, 7, 5).events, m); }
  const keys = new Set(); for (let s = 1; s < 40; s++) keys.add(M.bar('walk', s, 0).key); assert.ok(keys.size > 4, 'cities differ in key');
});
test('every note is in the bar, in the key and in reach; every voice is one that can be played', () => {
  for (const m of Object.keys(M.MOODS)) for (let s = 1; s < 6; s++) for (let n = 0; n < 32; n++) {
    const B = M.bar(m, s * 13, n), sc = M.SCALES[M.MOODS[m].scale]; assert.ok(B.events.length > 3 && B.events.length < 90, m + ' ' + B.events.length); assert.equal(B.bpm, M.MOODS[m].bpm);
    for (const e of B.events) { assert.ok(e.t >= 0 && e.t < 4 && e.d > 0 && e.v > 0 && e.v <= 1 && VOICES.includes(e.voice), JSON.stringify(e)); if (DRUMS.includes(e.voice)) continue; assert.ok(e.n >= 28 && e.n <= 100, m + ' ' + e.n);
      if (e.voice !== 'bass') assert.ok(sc.includes((((e.n - B.key) % 12) + 12) % 12), m + ': ' + e.n + ' is not in the key'); }
  }
});
test('each mood is its own: no kit on the wing, a kick on every beat in trouble, quicker at the wheel than on foot', () => {
  const all = (m, f) => { let k = 0; for (let n = 0; n < 16; n++) k += M.bar(m, 5, n).events.filter(f).length; return k; }, drum = (e) => DRUMS.includes(e.voice);
  assert.equal(all('fly', drum), 0); assert.ok(all('fly', (e) => e.voice === 'bell') > 20 && all('fly', (e) => e.voice === 'pad') > 20);
  assert.equal(all('tense', (e) => e.voice === 'kick'), 64); assert.ok(all('walk', drum) > 100 && all('walk', (e) => e.voice === 'lead') > 3);
  assert.ok(M.MOODS.drive.bpm > M.MOODS.walk.bpm && M.MOODS.walk.bpm > M.MOODS.night.bpm);
});
test('which piece: by what is being done, the hour, and whether there is trouble', () => {
  assert.equal(M.mood({ mode: 'walk', hour: 12 }), 'walk'); assert.equal(M.mood({ mode: 'walk', hour: 23 }), 'night'); assert.equal(M.mood({ mode: 'walk', hour: 3 }), 'night'); assert.equal(M.mood({ mode: 'walk', hour: 12, indoors: true }), 'night');
  assert.equal(M.mood({ mode: 'drive', hour: 23 }), 'drive'); assert.equal(M.mood({ mode: 'fly' }), 'fly'); assert.equal(M.mood({ mode: 'walk', tense: true }), 'tense'); assert.equal(M.mood({}), 'menu');
});
test('it is loaded, kept for offline, given a sound card and told what is being done', () => {
  assert.match(rd('games/pigeoncity/index.html'), /<script src="audio\.js" defer><\/script>\s*<script src="music\.js" defer><\/script>/); assert.ok(rd('sw.js').includes("'./music.js'")); assert.ok(rd('games/pigeoncity/index.html').includes('id="music"'));
  const A = rd('audio.js'); for (const w of ['N.music = gain(1, N.shut)', 'bus: () => (ctx && N.music) || null', 'window.OzoneMusic.feel(q)', 'window.OzoneMusic.tense(TROUBLE[name])']) assert.ok(A.includes(w), w);
});
test('played to a make-believe browser: a bar is scheduled ahead on the sound card, and nothing when it is turned off', () => {
  let made = 0, t = 10; const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} }), node = () => ({ connect(x) { return x; }, start() { made++; }, stop() {}, gain: param(), frequency: param(), detune: param(), delayTime: param(), Q: param(), type: '' });
  const ctx = { get currentTime() { return t; }, sampleRate: 8000, state: 'running', createGain: node, createBiquadFilter: node, createDelay: node, createOscillator: node, createBufferSource: node, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) };
  let run = null; const kept = {}, win = { document: { hidden: false }, localStorage: { getItem: (k) => kept[k] || null, setItem: (k, v) => { kept[k] = v; } }, performance: { now: () => t * 1000 }, setInterval: (f) => { run = f; }, dispatchEvent() {}, OzoneAudio: { state: { ctx }, bus: () => node(), on: () => true, start() {} } };
  global.Event = global.Event || class { constructor(n) { this.type = n; } }; const P = M.player(win);
  run(); assert.ok(made > 10, 'a bar of notes: ' + made); assert.equal(P.now().mood, 'menu'); P.feel({ env: 'island', mode: 'drive', hour: 12 }); t += 3; run(); assert.equal(P.now().mood, 'drive');
  P.tense(5); t += 3; run(); assert.equal(P.now().mood, 'tense'); t += 6; run(); t += 3; run(); assert.equal(P.now().mood, 'drive');
  P.set(false); const was = made; t += 5; run(); run(); assert.equal(made, was); assert.equal(JSON.parse(kept['ozone.music']).on, false);
});
