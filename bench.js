/* OZONE — the benchmark and telemetry harness (OzoneBench). Classic script, no dependencies; load it before the renderers
 * (they guard on the global, so it may also arrive late or never).
 *
 * Every renderer reports each frame it draws:   OzoneBench.frame(env, ms, info)
 *   env   'studio' | 'island' | 'planet'
 *   ms    the time since that renderer's previous frame (what the viewer sees: the frame interval, not the script time)
 *   info  an object the renderer keeps and overwrites (nothing is allocated a frame), any of FIELDS below:
 *         scale (render pixels per CSS pixel), width, height (the drawing buffer), tiles, chunks, queued (still to be made),
 *         cpuMs (script time of the frame), gpuMB (an estimate of what the renderer holds on the GPU, where it knows),
 *         draws, tris (where the renderer counts them itself)
 * Draw calls and triangles are otherwise counted by the harness: while the overlay is up or a run is recording, the
 * environment's WebGL2 context has its four draw functions wrapped (and unwrapped again afterwards). Nothing is wrapped,
 * and a frame costs a handful of assignments, when the benchmark is not in use.
 *
 *   OzoneBench.run({ seconds, env, label })   records the environment in front (or `env`) and resolves with a JSON summary:
 *                                             frame ms (avg, median, p95, p99, min, max), fps, hitches over 50 and 100 ms,
 *                                             the counts (avg and max), the resolution, JS heap, the device. Printed too.
 *   OzoneBench.suite({ seconds, settle })     Studio, then Island Travel, then Planet, by the shell's own doors
 *                                             (OzoneShell.home / resumeIsland / resumePlanet); resolves with the three
 *                                             reports and one comparative table (console.table).
 *   ?bench                                    (URL) a small overlay: live numbers, Run 10 s, Suite, Copy report.
 *
 * The statistics are pure (percentile, summarize, recorder, table: test/bench.test.js). Numbers taken in a software
 * rasteriser say nothing about a GPU: the report carries the GL renderer string so such a run can be told apart. */
(function (root, factory) { const M = factory(root); if (typeof module === 'object' && module.exports) module.exports = M; else root.OzoneBench = M; })(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const FIELDS = ['draws', 'tris', 'scale', 'width', 'height', 'tiles', 'chunks', 'queued', 'cpuMs', 'gpuMB'], NF = FIELDS.length, F = {};
  FIELDS.forEach((k, i) => { F[k] = i; });
  const ENVS = ['studio', 'island', 'planet'];
  const round = (v, d) => { const k = Math.pow(10, d == null ? 2 : d); return Math.round(v * k) / k; };

  /* ------------------------------------------------------------------------------------------------ pure statistics */
  /** The p-th percentile (0..1) of the first n values of an ascending array: nearest rank. */
  function percentile(sorted, n, p) { if (!n) return 0; return sorted[Math.min(n - 1, Math.max(0, Math.ceil(p * n) - 1))]; }
  /** A fixed store of frame times: push() never allocates; what does not fit is counted in `dropped`. */
  function recorder(capacity) {
    const R = { ms: new Float32Array(capacity || 36000), n: 0, dropped: 0, push(v) { if (R.n < R.ms.length) R.ms[R.n++] = v; else R.dropped++; }, reset() { R.n = 0; R.dropped = 0; } };
    return R;
  }
  /** Frame times (ms) to the summary every report carries. */
  function summarize(ms, n) {
    n = n == null ? ms.length : n; const out = { frames: n, seconds: 0, frameMs: { avg: 0, median: 0, p95: 0, p99: 0, min: 0, max: 0 }, fps: { avg: 0, median: 0, low1: 0 }, hitches: { over50: 0, over100: 0 } };
    if (!n) return out; const s = Float64Array.from(n === ms.length ? ms : ms.subarray ? ms.subarray(0, n) : ms.slice(0, n)).sort(); let sum = 0, h50 = 0, h100 = 0;
    for (let i = 0; i < n; i++) { const v = s[i]; sum += v; if (v > 50) h50++; if (v > 100) h100++; }
    const avg = sum / n, med = percentile(s, n, 0.5), p99 = percentile(s, n, 0.99);
    out.seconds = round(sum / 1000, 2); out.frameMs = { avg: round(avg), median: round(med), p95: round(percentile(s, n, 0.95)), p99: round(p99), min: round(s[0]), max: round(s[n - 1]) };
    out.fps = { avg: avg > 0 ? round(1000 / avg, 1) : 0, median: med > 0 ? round(1000 / med, 1) : 0, low1: p99 > 0 ? round(1000 / p99, 1) : 0 }; out.hitches = { over50: h50, over100: h100 };
    return out;
  }
  /** Reports to the rows of the comparative table (one a report; a skipped environment keeps its reason). */
  function table(reports) {
    return reports.map((r) => r.skipped ? { env: r.env, skipped: r.skipped } : {
      env: r.env, fps: r.fps.avg, 'ms avg': r.frameMs.avg, 'ms median': r.frameMs.median, 'ms p95': r.frameMs.p95, 'ms p99': r.frameMs.p99, 'hitches >50': r.hitches.over50,
      resolution: r.resolution ? r.resolution.join('×') : '', scale: r.scale == null ? '' : r.scale, draws: r.counts.draws ? r.counts.draws.avg : '', 'tris (k)': r.counts.tris ? round(r.counts.tris.avg / 1000, 1) : '',
      tiles: r.counts.tiles ? r.counts.tiles.max : '', chunks: r.counts.chunks ? r.counts.chunks.max : '', 'queued max': r.counts.queued ? r.counts.queued.max : '', 'gpu MB': r.counts.gpuMB ? r.counts.gpuMB.max : '', 'heap MB': r.heapMB ? r.heapMB.end : '' });
  }
  /** The table as text (for the overlay and for pasting). */
  function tableText(rows) {
    if (!rows.length) return ''; const cols = []; for (const r of rows) for (const k in r) if (!cols.includes(k)) cols.push(k);
    const cell = (r, c) => (r[c] == null ? '' : String(r[c])), w = cols.map((c) => Math.max(c.length, ...rows.map((r) => cell(r, c).length)));
    return [cols.map((c, i) => c.padEnd(w[i])).join('  '), ...rows.map((r) => cols.map((c, i) => cell(r, c).padEnd(w[i])).join('  '))].join('\n');
  }

  /* ------------------------------------------------------------------------------------------------ what is reported */
  const envs = {};
  function slot(env) { return envs[env] || (envs[env] = { env, frames: 0, lastMs: 0, ema: 0, at: 0, last: new Float64Array(NF).fill(NaN), sum: new Float64Array(NF), max: new Float64Array(NF), cnt: new Float64Array(NF), gl: null, counter: null }); }
  const M = { FIELDS, ENVS, percentile, recorder, summarize, table, tableText, envs, current: '', reports: [], last: null, enabled: false };
  let rec = null; // the run being recorded: { env, R (recorder), skip (warm-up frames left) }
  /** A frame was drawn. See the head of this file. */
  M.frame = function (env, ms, info) {
    const E = envs[env] || slot(env); E.frames++; M.current = env; if (!(ms > 0) || ms > 10000) return; /* the first frame, or the tab was away */
    E.lastMs = ms; E.ema = E.ema ? E.ema + (ms - E.ema) * 0.1 : ms; const L = E.last;
    if (info) for (let i = 0; i < NF; i++) { const v = info[FIELDS[i]]; if (typeof v === 'number') L[i] = v; }
    const c = E.counter; if (c) { L[0] = c.draws; L[1] = c.tris; c.draws = 0; c.tris = 0; }
    if (rec !== null && rec.env === env) {
      if (root.PERF) root.PERF.lastInput = root.performance.now(); // Studio's power saving (30 fps when still) is not what is being measured
      if (rec.skip > 0) { rec.skip--; return; } rec.R.push(ms);
      const S = E.sum, X = E.max, N = E.cnt; for (let i = 0; i < NF; i++) { const v = L[i]; if (v === v) { S[i] += v; N[i]++; if (v > X[i]) X[i] = v; } }
    }
  };

  /* ------------------------------------------------------------------------------- counting draw calls and triangles */
  const DRAWS = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
  const trisOf = (mode, count, inst) => (mode === 4 ? (count / 3 | 0) : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0) * inst;
  /** Wrap a context's draw functions to count calls and triangles; returns the counter ({ draws, tris }, zeroed by frame()). */
  function instrument(gl) {
    if (!gl || gl.__ozBench) return gl ? gl.__ozBench : null; const c = { draws: 0, tris: 0, orig: {} };
    for (const k of DRAWS) c.orig[k] = Object.prototype.hasOwnProperty.call(gl, k) ? gl[k] : null;
    const a = gl.drawArrays, e = gl.drawElements, ai = gl.drawArraysInstanced, ei = gl.drawElementsInstanced;
    gl.drawArrays = function (m, f, n) { c.draws++; c.tris += trisOf(m, n, 1); return a.call(gl, m, f, n); };
    gl.drawElements = function (m, n, t, o) { c.draws++; c.tris += trisOf(m, n, 1); return e.call(gl, m, n, t, o); };
    gl.drawArraysInstanced = function (m, f, n, i) { c.draws++; c.tris += trisOf(m, n, i); return ai.call(gl, m, f, n, i); };
    gl.drawElementsInstanced = function (m, n, t, o, i) { c.draws++; c.tris += trisOf(m, n, i); return ei.call(gl, m, n, t, o, i); };
    gl.__ozBench = c; return c;
  }
  function restore(gl) { const c = gl && gl.__ozBench; if (!c) return; for (const k of DRAWS) { if (c.orig[k]) gl[k] = c.orig[k]; else delete gl[k]; } delete gl.__ozBench; }
  M.instrument = instrument; M.restore = restore;
  const doc = root.document;
  function canvasOf(env) { if (!doc || !doc.querySelector) return null; return env === 'studio' ? doc.getElementById('world') : env === 'planet' ? doc.getElementById('planetCanvas') : doc.querySelector('dialog.is-trip[open] canvas.scene'); }
  /** Count the draws of an environment (its canvas may be a new one: Island Travel makes its own each time it opens). */
  function watch(env) {
    const E = slot(env), cv = canvasOf(env); let gl = null; try { gl = cv && cv.getContext('webgl2'); } catch (e) { gl = null; }
    if (gl === E.gl && (!gl || gl.__ozBench)) return; if (E.gl && E.gl !== gl) restore(E.gl); E.gl = gl; E.counter = gl ? instrument(gl) : null;
  }
  function unwatch(env) { const E = envs[env]; if (!E) return; if (E.gl) restore(E.gl); E.gl = null; E.counter = null; E.last[0] = E.last[1] = NaN; }

  /* ------------------------------------------------------------------------------------------------ the environment */
  const heapMB = () => { const m = root.performance && root.performance.memory; return m ? round(m.usedJSHeapSize / 1048576, 1) : null; };
  let deviceCache = null;
  function device() {
    if (deviceCache) return deviceCache; const n = root.navigator || {}, sc = root.screen || {}, d = { ua: n.userAgent || '', dpr: root.devicePixelRatio || 1, screen: [sc.width || 0, sc.height || 0], cores: n.hardwareConcurrency || null, memoryGB: n.deviceMemory || null, touch: (n.maxTouchPoints || 0) > 0, gpu: '' };
    try { const c = doc.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'), x = g && g.getExtension('WEBGL_debug_renderer_info'); d.gpu = g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'no WebGL'; const l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { d.gpu = 'unknown'; }
    d.software = /swiftshader|llvmpipe|software/i.test(d.gpu); return (deviceCache = d);
  }
  function quality(env) {
    const q = {}, P = root.PERF, Q = root.OzoneQuality;
    if (P && P.cfg && env === 'studio') { q.preset = P.cfg.preset; q.adaptive = P.cfg.adaptive; q.target = P.cfg.target; q.cap = P.cfg.cap; q.adapt = P.adapt; q.msaa = P.cfg.msaa; }
    if (Q && Q.state) { const s = Q.state(env); if (s) q.governor = s; }
    return q;
  }
  const active = () => (root.OzonePlanetView && root.OzonePlanetView.active ? 'planet' : root.IslandFlight && root.IslandFlight.active ? 'island' : 'studio');
  M.active = active;
  const sleep = (ms) => new Promise((r) => root.setTimeout(r, ms));

  /* ------------------------------------------------------------------------------------------------ a run */
  /** Record `seconds` of the environment in front (or opts.env) and resolve with its report. One run at a time. */
  M.run = async function (opts) {
    opts = opts || {}; if (rec) throw new Error('OzoneBench: a run is already recording');
    const env = opts.env || active(), seconds = Math.max(0.2, +opts.seconds || 10), E = slot(env), R = M._rec || (M._rec = recorder(36000));
    watch(env); R.reset(); E.sum.fill(0); E.max.fill(-Infinity); E.cnt.fill(0);
    const heap0 = heapMB(), f0 = E.frames; rec = { env, R, skip: opts.warmup == null ? 2 : opts.warmup | 0 };
    try { await sleep(seconds * 1000); } finally { rec = null; if (!M.enabled) unwatch(env); }
    const r = summarize(R.ms, R.n), L = E.last, counts = {};
    for (let i = 0; i < NF; i++) if (E.cnt[i] > 0 && i !== F.scale && i !== F.width && i !== F.height) counts[FIELDS[i]] = { avg: round(E.sum[i] / E.cnt[i], FIELDS[i] === 'cpuMs' || FIELDS[i] === 'gpuMB' ? 2 : 0), max: round(E.max[i], 2) };
    const cv = canvasOf(env), report = Object.assign({ label: opts.label || '', env, version: root.OZONE_VERSION || '', when: new Date().toISOString(), asked: seconds }, r, {
      counts, scale: L[F.scale] === L[F.scale] ? round(L[F.scale], 3) : null, resolution: L[F.width] === L[F.width] ? [L[F.width], L[F.height]] : cv ? [cv.width, cv.height] : null,
      dropped: R.dropped, heapMB: heap0 == null ? null : { start: heap0, end: heapMB() }, quality: quality(env), device: device() });
    if (!r.frames) report.note = E.frames === f0 ? 'no frames were reported by ' + env + ' (is it in front, and is the tab visible?)' : 'only warm-up frames were drawn';
    if (report.device.software) report.note = (report.note ? report.note + '; ' : '') + 'software rasteriser: these times say nothing about a GPU';
    M.reports.push(report); M.last = report; if (!opts.quiet && root.console) root.console.log('[OzoneBench] ' + JSON.stringify(report));
    return report;
  };

  /* ------------------------------------------------------------------------------------------------ the suite */
  const until = async (test, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (test()) return true; await sleep(250); } return !!test(); };
  /** Bring an environment to the front by the shell's own doors. Resolves true when it is drawing. */
  async function enter(env, timeout) {
    const SH = root.OzoneShell; if (!SH || !SH.home) return 'no shell on this page';
    const E = slot(env); SH.home(); await sleep(300);
    if (env === 'studio') { if (SH.closeHome) SH.closeHome(); }
    else if (env === 'island') { if (!SH.resumeIsland) return 'no Island Travel'; await SH.resumeIsland(); if (!(await until(() => root.IslandFlight && root.IslandFlight.active, timeout))) return 'no island to resume (make one first)'; }
    else if (env === 'planet') { if (!SH.resumePlanet || !root.OzonePlanetUI) return 'no Planet'; SH.resumePlanet(); if (!(await until(() => root.OzonePlanetView && root.OzonePlanetView.active, timeout))) return 'the planet did not open'; }
    const f0 = E.frames; return (await until(() => E.frames > f0 + 2, timeout)) ? '' : 'it drew no frames';
  }
  /** Studio, Island Travel, Planet: each entered, left to settle (until nothing is queued, `settle` seconds at most), and
   *  recorded for `seconds`. Resolves with { when, device, reports, table, text }. Ends on Home. */
  M.suite = async function (opts) {
    opts = opts || {}; const seconds = +opts.seconds || 10, settle = (opts.settle == null ? 20 : +opts.settle) * 1000, list = opts.envs || ENVS, reports = [];
    for (const env of list) {
      let why = ''; try { why = await enter(env, opts.timeout || 180000); } catch (e) { why = String(e && e.message || e); }
      if (why) { reports.push({ env, skipped: why }); continue; }
      const E = slot(env), t0 = Date.now(); await sleep(Math.min(2000, settle));
      await until(() => !(E.last[F.queued] > 0), Math.max(0, settle - (Date.now() - t0))); // streaming has caught up, or time is up
      if (M.onstatus) M.onstatus('recording ' + env + '…');
      reports.push(await M.run({ seconds, env, label: opts.label || 'suite', quiet: true }));
    }
    if (root.OzoneShell && root.OzoneShell.home && opts.stay !== true) root.OzoneShell.home();
    const rows = table(reports), out = { suite: true, label: opts.label || '', version: root.OZONE_VERSION || '', when: new Date().toISOString(), device: device(), table: rows, text: tableText(rows), reports };
    M.last = out; if (M.onstatus) M.onstatus(out.text); if (root.console) { if (root.console.table) root.console.table(rows); root.console.log('[OzoneBench] ' + JSON.stringify(out)); }
    return out;
  };

  /* ------------------------------------------------------------------------------------------------ the overlay */
  /** What the overlay shows, as one line of text a environment (also handy from the console). */
  M.live = function () {
    const env = active(), E = envs[env]; if (!E || !E.ema) return env + ' · waiting for a frame';
    const L = E.last, has = (i) => L[i] === L[i], h = heapMB();
    return env + ' · ' + (1000 / E.ema).toFixed(1) + ' fps · ' + E.ema.toFixed(1) + ' ms (last ' + E.lastMs.toFixed(1) + ')'
      + (has(F.width) ? '\n' + L[F.width] + ' × ' + L[F.height] + (has(F.scale) ? ' · scale ' + L[F.scale].toFixed(2) : '') : '')
      + (has(F.draws) ? '\n' + L[F.draws] + ' draws · ' + (L[F.tris] / 1000).toFixed(1) + 'k tris' : '')
      + (has(F.tiles) || has(F.chunks) || has(F.queued) ? '\n' + (has(F.tiles) ? L[F.tiles] + ' tiles ' : '') + (has(F.chunks) ? L[F.chunks] + ' chunks ' : '') + (has(F.queued) ? '· ' + L[F.queued] + ' queued' : '') : '')
      + (has(F.cpuMs) || has(F.gpuMB) || h != null ? '\n' + (has(F.cpuMs) ? L[F.cpuMs].toFixed(1) + ' ms script ' : '') + (has(F.gpuMB) ? '· ~' + L[F.gpuMB].toFixed(0) + ' MB GPU ' : '') + (h != null ? '· heap ' + h + ' MB' : '') : '');
  };
  async function copy(text) {
    try { await root.navigator.clipboard.writeText(text); return true; } catch (e) { /* no permission: the old way */ }
    try { const t = doc.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0'; (doc.querySelector('dialog[open]') || doc.body).append(t); t.select(); const ok = doc.execCommand('copy'); t.remove(); return ok; } catch (e) { return false; }
  }
  /** Show the overlay (what ?bench does). */
  M.show = function () {
    if (M.el || !doc || !doc.body) return; M.enabled = true;
    const el = doc.createElement('div'); el.id = 'ozBench'; M.el = el;
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483000;max-width:min(92vw,560px);padding:7px 9px;border-radius:8px;background:#0b1512e6;color:#d8f0c8;border:1px solid #d2e3cb55;font:11px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre;pointer-events:auto;user-select:text;-webkit-user-select:text';
    const text = doc.createElement('div'), note = doc.createElement('div'), bar = doc.createElement('div'); note.style.cssText = 'color:#ffd9a0;white-space:pre;overflow:auto;max-height:40vh'; bar.style.cssText = 'display:flex;gap:5px;margin-top:5px;flex-wrap:wrap';
    const btn = (label, fn) => { const b = doc.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'font:600 11px system-ui;height:26px;padding:0 8px;border-radius:5px;border:1px solid #c1d6ce66;background:#132e2b;color:#fff;cursor:pointer'; b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); }); bar.append(b); return b; };
    const busy = (b, on) => { for (const x of bar.querySelectorAll('button')) x.disabled = on; };
    M.onstatus = (s) => { note.textContent = s; };
    btn('Run 10 s', async (b) => { busy(b, true); note.textContent = 'recording ' + active() + '…'; try { const r = await M.run({ seconds: 10 }); note.textContent = tableText(table([r])) + (r.note ? '\n' + r.note : ''); } catch (e) { note.textContent = String(e.message || e); } busy(b, false); });
    btn('Suite', async (b) => { busy(b, true); note.textContent = 'Studio → Island Travel → Planet…'; try { const r = await M.suite({}); note.textContent = r.text; } catch (e) { note.textContent = String(e.message || e); } busy(b, false); });
    btn('Copy report', async (b) => { const ok = M.last ? await copy(JSON.stringify(M.last, null, 1)) : false; b.textContent = ok ? 'Copied' : M.last ? 'Copy failed (see console)' : 'Nothing yet'; if (M.last && !ok && root.console) root.console.log(JSON.stringify(M.last, null, 1)); root.setTimeout(() => { b.textContent = 'Copy report'; }, 1600); });
    btn('×', () => M.hide());
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'keydown']) el.addEventListener(ev, (e) => e.stopPropagation());
    el.append(text, note, bar);
    const tick = () => { const host = doc.querySelector('dialog.is-trip[open]') || doc.body; if (el.parentNode !== host) host.append(el); /* Island Travel is a modal dialog: only what is inside it shows */
      const env = active(); for (const k in envs) if (k !== env && envs[k].gl && !(rec && rec.env === k)) unwatch(k); watch(env); text.textContent = M.live(); };
    tick(); M.timer = root.setInterval(tick, 500);
  };
  M.hide = function () { if (!M.el) return; root.clearInterval(M.timer); M.el.remove(); M.el = null; M.enabled = false; for (const k in envs) if (!(rec && rec.env === k)) unwatch(k); };
  try { if (doc && root.location && new root.URLSearchParams(root.location.search).has('bench')) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', M.show); else M.show(); } } catch (e) { /* not a page */ }
  return M;
});
