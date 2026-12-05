const test = require('node:test'), assert = require('node:assert');
const S = require('../sheet.js');
const measure = (t, size) => String(t).length * size * 0.5;

test('pages are in millimetres and turn', () => { const a = S.pageDims('tabloid', 'landscape'), b = S.pageDims('tabloid', 'portrait'); assert.deepEqual([a.w, a.h], [431.8, 279.4]); assert.deepEqual([b.w, b.h], [279.4, 431.8]); });
test('the fitted scale is one a person writes, and the extent fits at it', () => { const n = S.fitScale(520, 520, 300, 200); assert.ok(S.SCALES.includes(n)); assert.ok(520 * 1000 / n <= 200 + 1e-9); assert.ok(520 * 1000 / S.SCALES[S.SCALES.indexOf(n) - 1] > 200); });
test('stations read km+m', () => { assert.equal(S.fmtSta(0), '0+000'); assert.equal(S.fmtSta(1234.5), '1+235'); assert.equal(S.fmtSta(20), '0+020'); });
test('a step is 1, 2 or 5 times a power of ten', () => { for (const r of [3, 47, 430, 9000]) { const s = S.niceStep(r, 6), m = s / 10 ** Math.floor(Math.log10(s)); assert.ok([1, 2, 5].some((k) => Math.abs(m - k) < 1e-9), `${r} → ${s}`); } });
test('every template makes a sheet whose frames lie on the page, clear of the title block', () => {
  for (const t of Object.keys(S.TEMPLATES)) for (const page of ['letter', 'tabloid', 'a3', 'arch-d'].filter((p) => S.PAGES[p])) { const s = S.create(t, { page }), d = S.pageDims(s.page, s.orient), tb = S.titleBox(s);
    for (const f of s.frames) { assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= d.w + 1e-6 && f.y + f.h <= d.h + 1e-6, `${t}/${page}/${f.type} on the page`); const over = f.x < tb.x + tb.w - 1e-6 && f.x + f.w > tb.x + 1e-6 && f.y < tb.y + tb.h - 1e-6 && f.y + f.h > tb.y + 1e-6; assert.ok(!over, `${t}/${page}/${f.type} clear of the title block`); } }
});
test('normalising a stored sheet keeps it, and drops a frame of an unknown type', () => { const s = S.create('plan-profile', {}); const j = JSON.parse(JSON.stringify(s)); j.frames.push({ type: 'hologram', x: 1, y: 1, w: 50, h: 50 }); assert.deepEqual(S.normalize(j).frames.map((f) => f.type), s.frames.map((f) => f.type)); });
test('a change of page lays the frames out again inside the new page', () => { const s = S.create('grading', { page: 'tabloid' }), was = { page: s.page, orient: s.orient, margin: s.margin }; s.page = 'letter'; S.relayout(s, was); const d = S.pageDims('letter', s.orient); for (const f of s.frames) assert.ok(f.x + f.w <= d.w + 1e-6 && f.y + f.h <= d.h + 1e-6); });
test('a point at a station lies on the line', () => { const line = [[0, 0], [100, 0], [100, 100]], ch = S.chain(line), p = S.pointAt(line, ch, 150); assert.deepEqual(ch, [0, 100, 200]); assert.deepEqual(p, [100, 50]); assert.deepEqual(S.pointAt(line, ch, 999), [100, 100]); });
test('strip pages run end to end with no gap and cover the whole line', () => {
  const r = S.stripPlan([[0, 0], [1000, 0]], 300, 150, 1000); assert.equal(r.pages[0].s0, 0); assert.equal(r.pages[r.pages.length - 1].s1, 1000);
  for (let i = 1; i < r.pages.length; i++) assert.equal(r.pages[i].s0, r.pages[i - 1].s1); for (const p of r.pages) assert.ok(p.s1 - p.s0 <= 300 + 1e-9);
  assert.ok(S.stripPlan([[0, 0], [0, 0]], 300, 150, 1000).warn.length);
});
test('a strip page turns with the line', () => { const r = S.stripPlan([[0, 0], [0, -500]], 300, 150, 1000); assert.ok(Math.abs(Math.abs(r.pages[0].rot) - 90) < 1e-6 || Math.abs(Math.abs(r.pages[0].rot) - 270) < 1e-6, String(r.pages[0].rot)); });
test('the sheet is one SVG in millimetres that carries the project’s words, escaped', () => {
  const s = S.create('plan-profile', {}); s.title = 'A & B <road>';
  const svg = S.buildSvg(s, { measure, project: { name: 'Site "one"', client: 'Client', number: 'P-1', location: 'NS', company: 'Fraxinus' }, date: '2026-01-01' });
  const d = S.pageDims(s.page, s.orient); assert.ok(svg.startsWith('<svg')); assert.ok(svg.includes(`width="${d.w}mm"`)); assert.ok(svg.includes('A &amp; B &lt;ROAD&gt;') || svg.includes('A &amp; B &lt;road&gt;')); assert.ok(!svg.includes('<road>'));
});
test('a profile is drawn whole whatever exaggeration is asked', () => {
  const rows = []; for (let s = 0; s <= 400; s += 20) rows.push({ s, ground: 100 + s * 0.2, design: 100 + s * 0.15 });
  for (const ve of [0, 1, 10, 100]) { const f = S.normFrame({ type: 'profile', id: 'p', x: 0, y: 0, w: 200, h: 80, ve }), svg = S.buildFrames([f], { measure, profiles: { p: { name: 'L', rows } } }, 200, 80);
    const ys = [...svg.matchAll(/[ML]([\d.-]+)[ ,]([\d.-]+)/g)].map((m) => +m[2]); assert.ok(ys.length > 10); assert.ok(Math.min(...ys) >= -0.01 && Math.max(...ys) <= 80.01, `ve ${ve}: ${Math.min(...ys)}..${Math.max(...ys)}`); }
});
