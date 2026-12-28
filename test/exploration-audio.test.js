/* node test/exploration-audio.test.js — the mixer (audio.js) and its recordings (assets/sound), played to a make-believe browser. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.join(__dirname, '..'), list = require('../assets/sound/manifest.json'), code = fs.readFileSync(path.join(root, 'audio.js'), 'utf8');
const filesOf = (id) => (list[id].n ? Array.from({ length: list[id].n }, (_, i) => id + (i + 1)) : [id]);

test('the bank: every file is there, none is left over, loops have a length, engines a speed, and each its source', () => {
  const src = require('../assets/sound/sources.json'), want = new Set(Object.keys(list).flatMap(filesOf)), have = [];
  for (const d of fs.readdirSync(path.join(root, 'assets/sound'), { withFileTypes: true })) if (d.isDirectory()) for (const f of fs.readdirSync(path.join(root, 'assets/sound', d.name))) have.push(d.name + '/' + f.replace(/\.mp3$/, ''));
  assert.deepEqual(have.sort(), [...want].sort()); let bytes = 0; for (const f of have) bytes += fs.statSync(path.join(root, 'assets/sound', f + '.mp3')).size; assert.ok(bytes < 9e6, bytes + ' bytes');
  for (const id in list) { assert.ok(list[id].s > 0.05, id); if (id.startsWith('engine/')) assert.ok(list[id].loop && list[id].rpm > 500, id); assert.ok(src.sounds[id].length && src.sounds[id].every((i) => src.clips[i][0] && src.clips[i][1]), id); }
});
test('every sound audio.js names is in the bank', () => {
  const named = new Set(code.match(/'(?:step|engine|drive|traffic|city|wind|nature|sky|call|hit|fight|fx|ui|voice|place)\/[a-z]+'/g).map((q) => q.slice(1, -1))); assert.ok(named.size > 50);
  for (const s of ['hard', 'grass', 'litter', 'gravel', 'sand', 'mud', 'water', 'snow']) named.add('step/' + s); for (const s of ['truck', 'car', 'atv']) named.add('drive/start-' + s).add('engine/' + s + '-1'); for (const s of ['goat', 'goose', 'dog', 'cat', 'moose']) named.add('call/' + s);
  for (const id of named) assert.ok(list[id], id);
});

/** A browser with an AudioContext that only notes what is started and stopped. */
async function browser(t, o = {}) {
  const { bank } = await import('../assets/sound/bank.mjs'), played = [], stopped = [], missing = [], storage = o.storage || new Map(), clock = { t: 0 };
  const param = () => ({ value: 0, setTargetAtTime(v, at, tc) { assert.ok(Number.isFinite(v) && Number.isFinite(at) && tc > 0, 'a value for the sound card: ' + v); this.value = v; }, setValueAtTime(v) { assert.ok(Number.isFinite(v)); }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(v) { assert.ok(v > 0); } });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), pan: param(), ratio: param(), threshold: param(), knee: param(), attack: param(), release: param(),
    connect(to) { return to; }, disconnect() {}, start() { if (this.buffer?.id) played.push(this.buffer.id); }, stop() { if (this.buffer?.id) stopped.push(this.buffer.id); } });
  class Context { constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = node(); } createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } decodeAudioData(id) { return { id }; } resume() {} suspend() {} }
  for (const k of ['Gain', 'Oscillator', 'BufferSource', 'Analyser', 'DynamicsCompressor', 'BiquadFilter', 'StereoPanner', 'Convolver']) Context.prototype['create' + k] = node;
  t.mock.method(globalThis, 'fetch', async (url) => { if (String(url).endsWith('manifest.json')) return { ok: true, json: () => list }; const id = decodeURIComponent(url.pathname).split('/assets/sound/')[1].replace(/\.mp3$/, ''); if (o.fail) return { ok: false, status: 404 }; if (!fs.existsSync(url)) missing.push(id); return { ok: true, arrayBuffer: () => id }; });
  let tick; const win = { AudioContext: Context, IslandFlight: { active: true }, OzonePlanetView: { active: false }, addEventListener(ev, fn, how) { if (how && how.capture) heard[ev] = fn; }, dispatchEvent() {}, navigator: o.navigator }, heard = {}, now = () => clock.t * 1000;
  vm.runInNewContext(code.replace("import('./assets/sound/bank.mjs')", 'Promise.resolve({ bank })'), { bank, self: win, window: win, fetch, document: { getElementById: () => null, addEventListener() {} }, performance: { now }, Event, setTimeout, S: { camera: { x: 0, y: 2, z: 0 } }, setInterval: (f) => { tick = f; }, localStorage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) } });
  const A = win.OzoneAudio, flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  return { win, heard, A, played, stopped, missing, storage, flush, async run(s, q) { for (let i = 0; i < s * 5; i++) { clock.t += 0.2; if (A.state.ctx) A.state.ctx.currentTime += 0.2; if (q) A.travel(typeof q === 'function' ? q(clock.t) : q); tick(); await flush(); } }, now: () => [...A.playing()].map((k) => k[1]), clear() { played.length = stopped.length = 0; } };
}
const town = { env: 'island', mode: 'walk', hard: true, alt: 0, speed: 0, hour: 12, urban: 1, park: 0.3, people: 3, wind: 0.3, freeway: null, me: { x: 0, z: 0, yaw: 0, vx: 0, vz: 0 }, cars: [], flocks: [], beasts: [] };
const car = (key, x, z, o) => ({ key, kind: 'car', x, z, vx: 0, vz: 8, ...o });

test('on foot in a town: its beds, the cars that pass, steps on the pavement, pigeons that take off', async (t) => {
  const b = await browser(t); b.A.start(); await b.flush(); let up = 0;
  const q = () => ({ ...town, speed: 1.6, cars: [car(1, 6, -5), car(2, -9, 20, { kind: 'bus', big: true }), car(3, 300, 0), car(4, 5, 5, { kind: 'parked', vz: 0 })], flocks: [{ key: 'f1', kind: 'pigeon', x: 5, z: -8, up }] });
  await b.run(8, q); const on = b.now(); for (const id of ['city/hum', 'city/street', 'city/walla', 'city/birds', 'traffic/roll', 'traffic/idle', 'traffic/bus']) assert.ok(on.includes(id), id + ' of ' + on);
  assert.equal(on.filter((k) => k === 'traffic/roll').length, 2, 'not the one 300 m off, nor the parked one'); assert.ok(!on.includes('nature/stream') && !on.includes('city/freeway') && !on.some((k) => k.startsWith('engine/')));
  assert.ok(b.played.filter((k) => k.startsWith('step/hard')).length > 6); assert.ok(b.played.some((k) => k.startsWith('call/coo')) && !b.played.some((k) => k.startsWith('call/wings')));
  up = 1; await b.run(0.4, q); assert.ok(b.played.some((k) => k.startsWith('call/wings')));
  await b.run(1, { ...town, cars: [] }); assert.ok(!b.now().includes('traffic/roll') && b.stopped.includes('traffic/roll')); assert.deepEqual(b.missing, []);
});
test('at the wheel: the vehicle\'s own engine, tyres by the ground, a squeal, and knocks by what is hit', async (t) => {
  const b = await browser(t); b.A.start(); await b.flush(); const at = (o) => ({ ...town, mode: 'drive', vehicle: 'raptor', top: 30, speed: 12, throttle: 0.6, brake: 0, slip: 0, ...o });
  await b.run(2, at({})); assert.ok(b.now().some((k) => /^engine\/truck-/.test(k)) && b.now().includes('drive/asphalt') && !b.now().includes('drive/skid'));
  await b.run(1, at({ slip: 5 })); assert.ok(b.now().includes('drive/skid')); await b.run(1, at({ hard: false, gravel: true, vehicle: 'wrx' })); assert.ok(b.now().includes('drive/gravel') && b.now().some((k) => /^engine\/car-/.test(k)) && !b.now().some((k) => /^engine\/truck/.test(k)));
  await b.run(1, at({ vehicle: 'atv' })); assert.ok(b.now().some((k) => /^engine\/atv-/.test(k))); b.clear();
  b.A.impact(true, 0.5, [{ kind: 'person', speed: 12 }, { kind: 'prop', name: 'bench', speed: 9 }]); await b.flush(); assert.ok(b.played.some((k) => k.startsWith('hit/body')) && b.played.some((k) => k.startsWith('hit/wood')) && b.played.some((k) => k.startsWith('voice/ow')));
  const n = b.played.length; b.A.impact(false, 0.3, []); await b.flush(); assert.equal(b.played.length, n, 'nothing hit, nothing heard'); assert.deepEqual(b.missing, []);
});
test('the menu shuts the door, another world takes over, orbit and mute are silent, and mute is remembered', async (t) => {
  const b = await browser(t); b.A.start(); await b.flush(); const q = { ...town, mode: 'drive', vehicle: 'raptor', speed: 20, top: 30, throttle: 1, cars: [car(1, 6, -5)] };
  await b.run(2, q); b.A.pause(true); await b.run(1); assert.ok(b.now().includes('city/hum') && !b.now().includes('traffic/roll') && !b.now().includes('drive/asphalt')); b.A.pause(false);
  b.win.IslandFlight.active = false; b.win.OzonePlanetView.active = true; await b.run(2, { env: 'planet', mode: 'walk', biome: 'Mixed forest', speed: 6, run: true, rain: true, alt: 1, hour: 9 });
  assert.ok(b.now().includes('nature/rain') && b.now().includes('nature/forest') && !b.now().includes('city/hum') && !b.now().some((k) => k.startsWith('engine/'))); assert.ok(b.played.some((k) => k.startsWith('step/litter')));
  await b.run(1, { env: 'planet', mode: 'orbit', alt: 2000 }); assert.deepEqual(b.now(), []);
  b.A.mute(true); b.clear(); b.A.impact(true, 1); b.A.effect('boom'); b.A.chime(2); await b.run(1, { env: 'planet', mode: 'walk', speed: 3, alt: 1 }); assert.deepEqual(b.played, []);
  assert.equal((await browser(t, { storage: b.storage })).A.state.muted, true);
});
test('Pigeon City\'s own: the square of the lobby, and every noise its powers, fights and pets ask for', async (t) => {
  const b = await browser(t); b.win.IslandFlight.active = false; b.win.OZONE_GAME = 'pigeoncity'; b.A.start(); await b.flush(); await b.run(8); assert.ok(b.now().includes('city/walla') && b.played.some((k) => k.startsWith('call/coo')));
  const dir = path.join(root, 'games/pigeoncity'), asked = new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.js')).flatMap((f) => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/\bsound\('([a-z]+)'/g)].map((m) => m[1]))); assert.ok(asked.size >= 12);
  for (const n of asked) { if (n === 'fall') continue; await b.run(3); b.clear(); b.A.effect(n, 'goat'); await b.flush(); assert.ok(b.played.length, n); } b.clear(); b.A.effect('lore', { near: 0.5, pan: -1 }); await b.flush(); assert.deepEqual([...b.played], ['ui/mallet']); for (const k of [0, 1, 2, 3]) { b.clear(); b.A.chime(k); await b.flush(); assert.ok(b.played.length, 'chime ' + k); } assert.deepEqual(b.missing, []);
});
test('without its files the game goes on in silence', async (t) => { const b = await browser(t, { fail: true }); b.A.start(); await b.flush(); await b.run(3, { ...town, speed: 2 }); b.A.impact(true, 1); b.A.effect('boom'); await b.run(1, town); assert.deepEqual(b.now(), []); assert.deepEqual(b.played, []); });

test('a touch gets it going: the page says it is to be heard, a sound card that has stopped is given up, and a muted one is left alone', async (t) => {
  const navigator = { audioSession: { type: 'auto' }, maxTouchPoints: 5 }, b = await browser(t, { navigator }); for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) assert.equal(typeof b.heard[ev], 'function', ev);
  b.heard.pointerup(); await b.flush(); const first = b.A.state.ctx; assert.ok(first && b.A.heard()); assert.equal(navigator.audioSession.type, 'playback');
  first.state = 'interrupted'; let asked = 0; first.resume = () => { asked++; first.state = 'running'; return Promise.reject(Error('not now')); }; b.heard.click(); assert.equal(asked, 1); await b.flush();
  await b.run(2, town); b.heard.click(); await b.run(2, town); b.heard.click(); assert.equal(b.A.state.ctx, first, 'it runs, and is kept');
  const stuck = first.currentTime; await b.run(3, town); first.currentTime = stuck; b.heard.click(); await b.flush(); assert.notEqual(b.A.state.ctx, first, 'it says it runs, and does not'); await b.run(3, town); assert.ok(b.now().includes('city/hum'));
  b.A.mute(true); assert.equal(navigator.audioSession.type, 'auto'); assert.equal(b.A.on(), false); b.heard.click(); assert.equal(b.A.on(), false); b.A.mute(false); assert.ok(b.A.on());
});
