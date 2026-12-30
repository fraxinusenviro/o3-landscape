// Models put down on a new terrain before its project record has opened are kept when it opens (projectsave.js), and an
// empty scene waits for that record (procworld.js). Seen as a tree placed right after OzoneProcUI.emptyScene() vanishing
// from S.placed some seconds later (the record's 'open' read back an empty list over it).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function harness() {
  const win = new EventTarget(), timers = [];
  const doc = new EventTarget(); doc.hidden = false;
  const records = { A: { id: 'pA', key: 'A', name: 'Old', state: { placed: [{ id: 'a1', item: 'rock', x: 1, z: 1 }] }, versions: [] }, B: { id: 'pB', key: 'B', name: 'New', state: undefined, versions: [] } };
  const S = { placed: [], source: 'A' };
  const P = {
    cur: null,
    model: {}, current: () => P.cur, terrainKey: () => S.source, flush: () => Promise.resolve(), touch: () => {},
    storage: () => ({ label: 'This device' }), lastSaved: () => 0,
  };
  const ctx = {
    window: win, document: doc, S, Project: P, console, prompt: () => null,
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: () => {}, setInterval: () => 0,
    afterPlacing: () => win.dispatchEvent(new Event('ozone-placed-changed')),
  };
  win.window = win; win.Project = P;
  vm.createContext(ctx); ctx.Event = Event; ctx.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o && o.detail; } };
  vm.runInContext(read('projectsave.js'), ctx);
  const open = (k) => { P.cur = records[k]; win.dispatchEvent(new ctx.CustomEvent('ozone-project', { detail: { reason: 'open' } })); };
  const place = (id) => { S.placed.push({ id, item: 'maple', x: 3, z: 3 }); ctx.afterPlacing(); };
  const run = () => { while (timers.length) timers.shift()(); };
  return { S, P, open, place, run, records, win };
}

test('scene bind: a model put down before the new terrain\'s record opens stays, and is written into it', () => {
  const h = harness();
  h.open('A'); assert.deepEqual(h.S.placed.map((i) => i.id), ['a1']);
  // the terrain becomes B (an empty scene is made); the record still is A's for a while
  h.S.source = 'B'; h.place('m1');
  h.open('B');
  assert.deepEqual(h.S.placed.map((i) => i.id), ['m1'], 'A\'s own model goes, the one put down on B stays');
  h.run(); assert.deepEqual(JSON.parse(JSON.stringify((h.records.B.state.placed || []).map((i) => i.id))), ['m1'], 'and B\'s record has it');
});

test('scene bind: models of the record left behind are not carried into the next one', () => {
  const h = harness();
  h.open('A'); h.place('a2'); // put down on A while A is bound
  h.S.source = 'B'; h.open('B');
  assert.deepEqual(h.S.placed.map((i) => i.id), [], 'B opens with its own (empty) list');
});

test('scene bind: an early model removed before the record opens is not brought back', () => {
  const h = harness();
  h.open('A'); h.S.source = 'B'; h.place('m1'); h.S.placed.pop(); h.open('B');
  assert.deepEqual(h.S.placed.map((i) => i.id), []);
});

test('scene bind: the empty scene waits for its record, and the Scene Editor survives switches', () => {
  const pw = (read('procworld.js') + read('procworldui.js'));
  assert.match(pw, /function boundSoon\(\)/);
  assert.match(pw, /const bound = boundSoon\(\); await generate\(p, nm, false\)/);
  assert.match(pw, /await bound.wait\(/);
  const ps = read('projectsave.js');
  assert.match(ps, /earlyFor\(p\)/);
});
