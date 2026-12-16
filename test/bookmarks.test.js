const test = require('node:test'), assert = require('node:assert'), B = require('../bookmarks.js');
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m }; };

test('a world has one key, whatever order its settings are written in, and another world another', () => {
  assert.equal(B.worldKey('planet', { seed: 7, radius: 6000 }), B.worldKey('planet', { radius: 6000, seed: 7 }));
  assert.notEqual(B.worldKey('planet', { seed: 7, radius: 6000 }), B.worldKey('planet', { seed: 8, radius: 6000 }));
  assert.notEqual(B.worldKey('island', 'proc:island:1'), B.worldKey('studio', 'proc:island:1'));
  assert.match(B.worldKey('studio', 'hrdem:44.6,-63.5'), /^studio:[a-z0-9]+$/); assert.equal(B.worldKey('studio', ''), '');
});
test('a pose is kept as plain finite numbers and short strings, and nothing else', () => {
  const p = B.clean({ mode: 'fly', x: 1.23456789, y: NaN, z: Infinity, yaw: 2, fn() {}, deep: { a: 1, b: { c: 2 } }, v: [1, 2, 3], long: 'x'.repeat(200) });
  assert.deepStrictEqual(p, { mode: 'fly', x: 1.234568, yaw: 2, deep: { a: 1 }, v: [1, 2, 3] }); assert.equal(B.clean(null), null); assert.equal(B.clean({ y: NaN }), null);
});
test('bookmarks: newest first, named in turn, capped, removed and renamed without touching the list given', () => {
  let list = []; const a = B.add(list, { mode: 'walk', x: 1, z: 2 }, '', 1000); list = a.list; assert.equal(a.mark.name, 'Bookmark 1'); assert.equal(a.mark.pose.x, 1);
  const b = B.add(list, { mode: 'fly', x: 5, z: 6 }, '  The   ridge ', 2000); assert.equal(b.mark.name, 'The ridge'); assert.equal(b.list[0].id, b.mark.id); assert.equal(list.length, 1); list = b.list;
  assert.equal(B.add(list, { nothing: NaN }, 'x').mark, null); assert.notEqual(a.mark.id, b.mark.id);
  assert.equal(B.add(list, { x: 0, z: 0 }, '', 3000).mark.name, 'Bookmark 2');
  assert.deepStrictEqual(B.remove(list, a.mark.id).map((m) => m.name), ['The ridge']); assert.equal(B.rename(list, b.mark.id, 'Col')[0].name, 'Col'); assert.equal(B.rename(list, b.mark.id, '  ')[0].name, 'The ridge'); assert.equal(B.find(list, b.mark.id).pose.mode, 'fly');
  let many = []; for (let i = 0; i < B.MAX_MARKS + 6; i++) many = B.add(many, { x: i, z: 0 }, '', 5000 + i).list; assert.equal(many.length, B.MAX_MARKS); assert.equal(many[0].pose.x, B.MAX_MARKS + 5);
});
test('the store keeps bookmarks and the last pose by world, and survives a storage that refuses or is spoiled', () => {
  const st = mem(), S = B.store(st), k1 = B.worldKey('island', 'a'), k2 = B.worldKey('planet', 'b');
  assert.deepStrictEqual(S.list(k1), []); assert.equal(S.last(k1), null);
  const m = S.add(k1, { mode: 'walk', x: 10, y: 3, z: -4, yaw: 1, pitch: 0 }, 'Harbour', 10); assert.equal(m.name, 'Harbour'); S.add(k1, { mode: 'fly', x: 1, z: 1 }, '', 20); S.add(k2, { mode: 'orbit', lat: 1, lon: 2, alt: 3 }, '', 30);
  assert.deepStrictEqual(S.list(k1).map((x) => x.name), ['Bookmark 1', 'Harbour']); assert.equal(S.list(k2).length, 1);
  assert.ok(S.setLast(k1, { mode: 'drive', x: 7, y: 1, z: 8, yaw: 0.5, pitch: -0.1 }, 40)); assert.deepStrictEqual(S.last(k1), { mode: 'drive', x: 7, y: 1, z: 8, yaw: 0.5, pitch: -0.1 }); assert.equal(S.last(k2), null);
  assert.equal(B.store(st).list(k1).length, 2, 'another reader of the same storage sees them'); S.remove(k1, m.id); assert.deepStrictEqual(S.list(k1).map((x) => x.name), ['Bookmark 1']);
  S.rename(k1, S.list(k1)[0].id, 'Peak'); assert.equal(S.list(k1)[0].name, 'Peak'); S.clearLast(k1); assert.equal(S.last(k1), null); assert.equal(S.setLast('', { x: 1 }), false);
  st.setItem(B.KEY, '{not json'); assert.deepStrictEqual(S.list(k1), []); assert.ok(S.add(k1, { x: 1, z: 1 }));
  const bad = B.store({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } }); assert.deepStrictEqual(bad.list(k1), []); assert.equal(bad.add(k1, { x: 1, z: 1 }), null); assert.equal(bad.setLast(k1, { x: 1 }), false);
});
test('only the most recently used worlds are kept', () => {
  const st = mem(), S = B.store(st); for (let i = 0; i < B.MAX_WORLDS + 5; i++) S.setLast('w:' + i, { x: i }, 1000 + i);
  const all = JSON.parse(st.getItem(B.KEY)); assert.equal(Object.keys(all).length, B.MAX_WORLDS); assert.equal(all['w:0'], undefined); assert.ok(all['w:' + (B.MAX_WORLDS + 4)]);
});
test('going to a pose is eased: it starts and ends exactly, turns the short way round, and takes longer the farther it is', () => {
  const from = { mode: 'walk', x: 0, y: 10, z: 0, yaw: 0.1, heading: 350, lon: 170, pitch: 0 }, to = { mode: 'fly', x: 100, y: 50, z: -40, yaw: 2 * Math.PI - 0.1, heading: 10, lon: -170, pitch: -0.5 };
  assert.deepStrictEqual(B.ease(from, to, 1), to); const a = B.ease(from, to, 0); assert.equal(a.x, 0); assert.equal(a.mode, 'fly'); assert.equal(a.yaw, 0.1);
  const h = B.ease(from, to, 0.5); assert.ok(Math.abs(h.x - 50) < 1e-9); assert.ok(Math.abs(h.yaw) < 1e-9, 'yaw goes through 0, not through π'); assert.ok(Math.abs(h.heading - 360) < 1e-9); assert.ok(Math.abs(h.lon - 180) < 1e-9);
  assert.ok(B.ease(from, to, 0.1).x < 10, 'slow away'); assert.ok(B.ease(from, to, 0.9).x > 90, 'slow in');
  assert.ok(B.duration(from, { ...from, x: 5 }) < B.duration(from, { ...from, x: 5000 })); assert.ok(B.duration(from, { ...from, x: 1e7 }) <= 2.6); assert.ok(B.duration(from, from) >= 0.6);
  const g = B.glide(from, to, 2); let p = g.step(0.5); assert.equal(g.done, false); assert.ok(p.x > 0 && p.x < 100); p = g.step(5); assert.equal(g.done, true); assert.deepStrictEqual(p, to);
});
