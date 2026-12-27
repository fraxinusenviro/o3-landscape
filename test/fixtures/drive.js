/* What the driving and road tests and tools/measure-roads.js share: the flat fixture of the engineering review (paved, road = −3, y = 0,
 * dry, nothing in the way), a run of it at a frame rate, and the U of streets that a straight line used to cut across. No assertions here. */
'use strict';
const T = require('../../islandtravel.js'), PD = require('../../planetdrive.js');

/** The ground of the fixture; o: anything of it to be otherwise (road, paved, y(x, z) …). */
const flat = (o = {}) => ({ limit: 5000, blocked: () => false, trunk: () => false, sample: (x, z) => ({ y: typeof o.y === 'function' ? o.y(x, z) : o.y || 0, depth: -10, road: typeof o.road === 'function' ? o.road(x, z) : o.road ?? -3, paved: typeof o.paved === 'function' ? o.paved(x, z) : o.paved ?? true, deck: -Infinity }) });
/** Under way north at 20 m/s on it. vehicle: undefined for the controller's own, or an id of planetdrive.js. */
function start({ vehicle, speed = 20, boost = 1, ground, profile } = {}) {
  const c = T.controller(ground || flat(), 0, 0); if (vehicle) c.s.vehicle = PD.SPECS[vehicle]; if (!c.mode('drive')) throw Error(c.s.message);
  Object.assign(c.s, { yaw: 0, speed, boost }); if (profile) c.s.profile = profile; return c;
}
/** `seconds` of one command at `hz` frames a second. */
function run(input, hz, o = {}) {
  const c = start(o), s = c.s, events = [], n = Math.round((o.seconds || 2) * hz); let way = 0, stopped = null;
  for (let i = 0; i < n; i++) { const x = s.x, z = s.z; c.tick(input, 1 / hz); way += Math.hypot(s.x - x, s.z - z); for (const e of s.events) events.push(e.type); if (stopped == null && Math.abs(s.speed) < .01) stopped = way; }
  return { x: s.x, z: s.z, speed: s.speed, yaw: s.yaw, way, stopped, events };
}
const COMMANDS = { brake: { brake: true }, keys: { forward: 1, side: 1 }, stick45: { forward: Math.SQRT1_2, side: Math.SQRT1_2 } };
const RATES = [15, 30, 60, 120];
/** What is driven: the review's own, what a Pigeon City game starts with, and the fast car with a race's tailwind. */
const CARS = { fixture: {}, starter: { vehicle: 'raptor' }, racer: { vehicle: 'wrx', boost: 1.26, speed: 30 } };
/** Every car, command and rate, and how far the rates are apart. */
function table() {
  const out = {};
  for (const [car, o] of Object.entries(CARS)) for (const [cmd, input] of Object.entries(COMMANDS)) {
    const at = {}; for (const hz of RATES) at[hz] = run(input, hz, o); const L = Object.values(at), spread = (f) => Math.max(...L.map(f)) - Math.min(...L.map(f));
    let ends = 0; for (const a of L) for (const b of L) ends = Math.max(ends, Math.hypot(a.x - b.x, a.z - b.z));
    out[car + ' ' + cmd] = { at, spread: { stop: spread((q) => q.stopped ?? q.way), end: ends, yaw: spread((q) => q.yaw) * 180 / Math.PI, speed: spread((q) => q.speed) } };
  } return out;
}
/** The U: two legs of 100 m and 40 m between their far ends. */
const U = { roads: [{ city: true, line: [[0, 0], [0, 100], [40, 100], [40, 0]], half: 4, paved: true, name: 'Horseshoe Street' }] };
const length = (line) => line.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
module.exports = { flat, start, run, table, COMMANDS, RATES, CARS, U, length };
