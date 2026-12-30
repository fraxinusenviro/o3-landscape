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

/* ---- station labels on a plan, and the key of a profile or a section ---- */
const overlap = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h / 2 < b.y + b.h / 2 && a.y + a.h / 2 > b.y - b.h / 2;
const along = (n, stepM, mmPerM, y = 40) => Array.from({ length: n }, (_, i) => ({ s: i * stepM, x: 5 + i * stepM * mmPerM, y, nx: 0, ny: -1 }));
test('station labels are thinned to one round interval at which none touch', () => {
  // ticks every 10 m, 2.5 mm apart (1:4000): a label is about 6 mm wide, so every 50 m is the closest that clears
  const st = along(56, 10, 0.25), L = S.stationLabels(st, { w: 160, h: 80, measure });
  assert.ok(L.length >= 5, String(L.length)); assert.equal(L[0].text, '0+000'); const gaps = new Set(L.slice(1).map((q, i) => q.s - L[i].s)); assert.equal(gaps.size, 1, [...gaps].join()); assert.equal([...gaps][0], 50);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].text} meets ${L[j].text}`);
  // with room to spare every tick is labelled
  assert.equal(S.stationLabels(along(6, 20, 1), { w: 160, h: 80, measure }).length, 6);
});
test('a station label keeps inside the frame, off the furniture, and stands off the line on the side asked', () => {
  const st = along(11, 20, 1), L = S.stationLabels(st, { w: 100, h: 80, measure }); assert.ok(L.length && L.every((q) => q.x + q.w / 2 <= 100 && q.x - q.w / 2 >= 0), 'inside the frame'); assert.ok(L.every((q) => q.y < 40), 'above the line (ny −1)');
  const under = S.stationLabels(st.map((q) => ({ ...q, ny: 1 })), { w: 300, h: 80, measure }); assert.ok(under.every((q) => q.y > 40));
  const avoid = [{ x: 45, y: 37, w: 12, h: 10 }], kept = S.stationLabels(st, { w: 300, h: 80, measure, avoid }); assert.ok(kept.length && kept.every((q) => !overlap(q, avoid[0])));
});
test('the two ends of a closed outline do not both take the same place', () => {
  const n = 36, st = Array.from({ length: n }, (_, i) => { const a = i / (n - 0.3) * 2 * Math.PI; return { s: i * 10, x: 60 + 30 * Math.cos(a), y: 60 + 30 * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) }; });
  const L = S.stationLabels(st, { w: 120, h: 120, measure }); assert.ok(L.length >= 4); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].text} meets ${L[j].text}`);
  for (const q of L) assert.ok(Math.hypot(q.x - 60, q.y - 60) > 30, 'outside the outline');
});
test('a plan frame writes its station labels as type, unless they are turned off', () => {
  const f = S.normFrame({ type: 'plan', id: 'pl', x: 0, y: 0, w: 160, h: 80 }), c = { measure, plans: { pl: { href: 'data:,', scale: 4000, stations: along(30, 10, 0.25) } } };
  assert.equal(f.stations, true); const svg = S.buildFrames([f], c, 160, 80); assert.ok(svg.includes('>0+000<') && svg.includes('>0+050<') && !svg.includes('>0+010<'));
  assert.ok(!S.buildFrames([{ ...f, stations: false }], c, 160, 80).includes('>0+000<'));
});
test('water in a section runs from shore to shore at its level', () => {
  const pts = []; for (let o = -10; o <= 10; o += 1) { const design = 20 + Math.abs(o) * 0.5; pts.push({ o, ground: 25, design, water: design < 22.2 ? 22.2 : NaN }); }
  const runs = S.waterRuns(pts); assert.equal(runs.length, 1); assert.ok(Math.abs(runs[0].level - 22.2) < 1e-9); assert.ok(Math.abs(runs[0].o0 + 4.4) < 1e-6 && Math.abs(runs[0].o1 - 4.4) < 1e-6, `${runs[0].o0}..${runs[0].o1}`);
  assert.equal(S.waterRuns(pts.map((p) => ({ ...p, water: NaN }))).length, 0);
});
test('cross-sections carry their key, with the water level only where there is water', () => {
  const sec = (wet) => ({ name: 'Pond', sections: [0, 10, 20].map((s) => ({ s, pts: Array.from({ length: 21 }, (_, i) => { const o = i - 10, design = 20 + Math.abs(o) * 0.5; return { o, ground: 25, design, water: wet && design < 22 ? 22 : NaN }; }) })) });
  const f = S.normFrame({ type: 'sections', id: 'x', x: 0, y: 0, w: 220, h: 120 }), dry = S.buildFrames([f], { measure, sections: { x: sec(false) } }, 220, 120), wet = S.buildFrames([f], { measure, sections: { x: sec(true) } }, 220, 120);
  for (const t of ['Existing terrain', 'Design surface', 'Cut', 'Fill']) assert.ok(dry.includes(`>${t}<`), t); assert.ok(!dry.includes('>Water level<')); assert.ok(wet.includes('>Water level<')); assert.ok(wet.includes(S.KEY.water.color) && !dry.includes(S.KEY.water.color));
  const ys = [...wet.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => +m[2]); assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 120, 'sections stay in the frame below the key');
  assert.deepEqual(S.terrainKey('#000', true).map((q) => q.label), ['Existing terrain', 'Design surface', 'Cut', 'Fill', 'Water level']);
});
test('a profile series with gaps is drawn as separate runs, not joined across them', () => {
  const rows = []; for (let s = 0; s <= 200; s += 10) rows.push({ s, ground: 100, design: 99, water: s < 50 || s > 150 ? 99.5 : NaN });
  const f = S.normFrame({ type: 'profile', id: 'p', x: 0, y: 0, w: 200, h: 80 }), svg = S.buildFrames([f], { measure, profiles: { p: { name: 'L', rows, series: [{ key: 'water', label: 'Water level', color: '#123456' }] } } }, 200, 80);
  assert.equal([...svg.matchAll(/<path[^>]*stroke="#123456"/g)].length, 2);
});

/* ---- sections as wide as the design at each station ---- */
// a berm of height h on flat ground at 2.5:1 with a 1 m crest, read out to ±60 m every half metre
const bermPts = (h, reach = 60) => { const pts = []; for (let o = -reach; o <= reach + 1e-9; o += 0.5) pts.push({ o, ground: 100, design: 100 + Math.max(0, Math.min(h, (0.5 + 2.5 * h - Math.abs(o)) / 2.5)), water: NaN }); return pts; };
test('a section’s span follows the design, with a margin, in whole metres', () => {
  const [a0, a1] = S.designSpan(bermPts(2)); assert.ok(a0 <= -5 - 3 && a0 >= -11 && a1 >= 5 + 3 && a1 <= 11, `${a0}..${a1}`); assert.ok(Number.isInteger(a0) && Number.isInteger(a1));
  const [b0, b1] = S.designSpan(bermPts(8)); assert.ok(b1 > a1 * 2 && b0 < a0 * 2, 'a taller berm is drawn wider'); assert.ok(b1 >= 20.5 + 3 && b1 <= 27, String(b1));
  assert.deepEqual(S.designSpan(bermPts(0)), [-5, 5], 'untouched ground is the least width'); assert.deepEqual(S.designSpan(bermPts(40)), [-60, 60], 'never beyond the points read');
  const off = bermPts(2).map((p) => ({ ...p, o: p.o + 20 })), [c0, c1] = S.designSpan(off); assert.ok(c0 === -5 && c1 >= 28, 'a design off to one side keeps the centreline in the section');
  const wet = bermPts(0).map((p) => ({ ...p, water: p.o > 10 && p.o < 18 ? 101 : NaN })); assert.ok(S.designSpan(wet)[1] >= 20, 'standing water counts as the design');
});
test('sections of different widths share one scale, stay in the frame and say how far each reaches', () => {
  const cut = (h) => { const pts = bermPts(h), [o0, o1] = S.designSpan(pts); return pts.filter((p) => p.o >= o0 && p.o <= o1); }, hs = [0.5, 3, 8, 3, 0.5];
  const f = S.normFrame({ type: 'sections', id: 'v', x: 0, y: 0, w: 260, h: 150, span: 'design' }), svg = S.buildFrames([f], { measure, sections: { v: { name: 'Berm', sections: hs.map((h, i) => ({ s: i * 10, pts: cut(h) })) } } }, 260, 150);
  assert.ok(svg.includes('each section as wide as the design') && !svg.includes('offsets ±')); assert.ok(/CL 108\.00 m · \d+ m L, \d+ m R/.test(svg), 'the widest section writes its reach');
  const pts = [...svg.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [+m[1], +m[2]]); assert.ok(pts.every(([x, y]) => x >= 0 && x <= 260 && y >= 0 && y <= 150), 'in the frame');
  // the dashed existing-ground lines are as long as their sections: the middle one several times the first
  const gl = [...svg.matchAll(/<path d="M([\d.-]+) [\d.-]+L[^"]*?L([\d.-]+) [\d.-]+" fill="none" stroke="#7a5a34"/g)].map((m) => +m[2] - +m[1]); assert.equal(gl.length, 5); assert.ok(gl[2] > gl[0] * 2.5 && Math.abs(gl[1] - gl[3]) < 0.1, gl.join());
  // one fixed width still reads as before
  const same = S.buildFrames([{ ...f, span: 'fixed' }], { measure, sections: { v: { name: 'Berm', sections: hs.map((h, i) => ({ s: i * 10, pts: bermPts(h, 14) })) } } }, 260, 150); assert.ok(same.includes('offsets ±14 m') && !/m L, \d+ m R/.test(same));
  assert.equal(S.normFrame({ type: 'sections' }).span, 'fixed');
});
