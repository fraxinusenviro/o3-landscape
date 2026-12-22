const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), H = require('../hud.js'), C = require('../controls.js'), B = require('../bookmarks.js');

test('headings, heights, speeds, times and places read the same in every environment', () => {
  assert.deepStrictEqual([0, 44, 90, 135, 180, 225, 270, 315, 359, -45, 720].map(H.compass), ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NW', 'N']);
  assert.equal(H.fmtHeading(5.4), '005°'); assert.equal(H.fmtHeading(359.7), '000°'); assert.equal(H.fmtHeading(-90), '270°'); assert.equal(H.fmtHeading(NaN), '—');
  assert.equal(H.fmtMetres(12.4), '12 m'); assert.equal(H.fmtMetres(1234), '1,234 m'); assert.equal(H.fmtMetres(12340), '12.3 km'); assert.equal(H.fmtMetres(2500000), '2,500 km'); assert.equal(H.fmtMetres(-3), '-3 m'); assert.equal(H.fmtMetres(undefined), '—');
  assert.equal(H.fmtSpeed(10), '36 km/h'); assert.equal(H.fmtSpeed(-4), '14 km/h'); assert.equal(H.fmtTime(14.5), '14:30'); assert.equal(H.fmtTime(24), '00:00'); assert.equal(H.fmtTime(-1), '23:00'); assert.equal(H.fmtTime(undefined), '');
  assert.equal(H.fmtCoords({ lat: -12.3456, lon: 190 }), '12.346° S 170.000° W'); assert.equal(H.fmtCoords({ lat: 45, lon: 63.5 }), '45.000° N 63.500° E');
  assert.equal(H.fmtCoords({ x: 120.4, z: 33 }), 'E +120 · N −33 m', 'z runs south'); assert.equal(H.fmtCoords({}), ''); assert.equal(H.fmtCoords({ lat: 1, lon: 2, x: 5, z: 5 }), '1.000° N 2.000° E', 'a real place wins over metres');
});
test('the mode selector: Walk, Drive, Fly, Orbit of those an environment has, the Map last where there is one', () => {
  assert.deepStrictEqual(H.modeItems(C.modesOf('island'), 'fly', false).map((m) => m.id + (m.on ? '*' : '')), ['walk', 'drive', 'fly*']);
  const pl = H.modeItems(C.modesOf('planet'), 'orbit', true, false); assert.deepStrictEqual(pl.map((m) => m.id), ['walk', 'drive', 'fly', 'orbit', 'map']); assert.deepStrictEqual(pl.map((m) => m.key), ['1', '4', '2', '3', 'M']); assert.equal(pl[3].on, true);
  const mp = H.modeItems(C.modesOf('planet'), 'orbit', true, true); assert.equal(mp[3].on, false); assert.equal(mp[4].on, true); assert.match(pl[0].hint, /Shift to run/);
});
test('a state becomes the text of the bar', () => {
  const v = H.view({ mode: 'fly', heading: -45, elevation: 1234, agl: 120, speed: 10, lat: 10, lon: 20, biome: 'Boreal forest', status: 'drawing…', hour: 6.25 });
  assert.deepStrictEqual(v, { mode: 'fly', modeLabel: 'Fly', heading: '315°', point: 'NW', needle: -315, elevation: '1,234 m', agl: '120 m up', speed: '36 km/h', coords: '10.000° N 20.000° E', biome: 'Boreal forest · drawing…', time: '06:15' });
  assert.equal(H.view({ mode: 'walk', agl: 120, elevation: 5 }).agl, '', 'height above the ground only where you can be above it'); assert.equal(H.view({ mode: 'walk', running: true }).modeLabel, 'Run'); assert.equal(H.view(null).elevation, '—');
  assert.equal(H.poseText({ mode: 'orbit', lat: 1, lon: 2, alt: 5000 }), 'Orbit · 1.000° N 2.000° E · 5,000 m'); assert.equal(H.poseText({ mode: 'walk', x: 3, y: 40, z: -9 }), 'Walk · E +3 · N +9 m · 40 m');
});

/* The page part, on a small stand-in for the DOM: enough to mount the bar, press its buttons and read it back. */
function fakeDom() {
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.style = {}; this.listeners = {}; this._text = ''; this.innerHTML = ''; this.hidden = false; this.disabled = false; this.value = ''; this.className = '';
      const self = this; this.classList = { add: (...c) => { for (const x of c) if (!self.classList.contains(x)) self.className = (self.className + ' ' + x).trim(); }, remove: (...c) => { self.className = self.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); }, contains: (c) => self.className.split(/\s+/).includes(c), toggle: (c, on) => { const has = self.classList.contains(c), want = on === undefined ? !has : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; } }; }
    setAttribute(k, v) { v = String(v); this.attrs[k] = v; if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v; if (k === 'hidden') this.hidden = true; if (k === 'title') this.title = v; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    append(...kids) { for (const k of kids) { k.parentNode = this; this.children.push(k); } } replaceChildren(...kids) { this.children = []; this.append(...kids); } remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
    get lastChild() { return this.children[this.children.length - 1] || null; } get firstChild() { return this.children[0] || null; }
    set textContent(v) { this._text = String(v); this.children = []; } get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; } closest(tag) { for (let x = this; x; x = x.parentNode) if (x.tagName === tag.toUpperCase()) return x; return null; }
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); } removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); }
    fire(t, e) { const ev = { type: t, target: this, detail: 1, stopPropagation() {}, preventDefault() {}, ...e }; for (let x = this; x; x = x.parentNode) for (const f of x.listeners[t] || []) f(ev); }
    click() { this.fire('click'); } blur() { this.blurred = true; } focus() {}
    all(pred, out = []) { for (const c of this.children) { if (pred(c)) out.push(c); c.all(pred, out); } return out; }
  }
  const body = new El('body'), doc = { body, activeElement: null, createElement: (t) => new El(t), addEventListener() {}, removeEventListener() {} };
  return { doc, body, El };
}
function mountIn(opts, extra) {
  const { doc, body } = fakeDom(), st = new Map(), win = { document: doc, OzoneControls: C, console, localStorage: { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)) }, ...extra };
  win.self = win; vm.createContext(win); for (const f of ['bookmarks.js', 'hud.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), win, { filename: f });
  const host = doc.createElement('div'); body.append(host); const hud = win.OzoneHud.mount(host, typeof opts === 'function' ? opts(win) : opts);
  const by = (pred) => (hud ? hud.el.all(pred) : []);
  return { win, doc, host, hud, mode: (id) => by((e) => e.dataset.oznMode === id)[0], act: (id) => by((e) => e.dataset.act === id), field: (f) => by((e) => e.dataset.f === f)[0], by };
}
test('the bar mounts, shows a state, and tells the renderer what was pressed', () => {
  const got = []; const M = mountIn({ env: 'planet', modes: C.modesOf('planet'), map: true, onMode: (m) => got.push('mode:' + m), onMap: () => got.push('map'), onHome: () => got.push('home'), onStudio: () => got.push('studio'), refocus: () => got.push('focus') });
  assert.ok(M.hud && M.host.children[0] === M.hud.el); assert.equal(M.hud.el.dataset.env, 'planet'); assert.deepStrictEqual(M.by((e) => e.dataset.oznMode).map((e) => e.dataset.oznMode), ['walk', 'drive', 'fly', 'orbit', 'map']);
  M.hud.update({ mode: 'fly', heading: 90, elevation: 300, agl: 50, speed: 20, lat: 1, lon: 2, biome: 'Steppe', hour: 12 });
  assert.equal(M.mode('fly').getAttribute('aria-checked'), 'true'); assert.equal(M.mode('walk').getAttribute('aria-checked'), 'false'); assert.ok(M.mode('fly').classList.contains('ozn-on'));
  assert.equal(M.field('elevation').textContent, '300 m'); assert.equal(M.field('agl').textContent, '50 m up'); assert.equal(M.field('speed').textContent, '72 km/h'); assert.equal(M.field('biome').textContent, 'Steppe'); assert.equal(M.field('time').textContent, '12:00'); assert.match(M.field('compass').textContent, /090°E/);
  M.mode('walk').click(); M.mode('fly').click(); M.mode('map').click(); M.act('home')[0].click(); M.act('studio')[0].click();
  assert.deepStrictEqual(got, ['mode:walk', 'focus', 'focus', 'map', 'focus', 'home', 'studio'], 'the way you already travel is not asked for again');
  M.hud.update({ mode: 'fly', studio: false }); got.length = 0; M.act('studio')[0].click(); assert.deepStrictEqual(got, []); assert.equal(M.act('studio')[0].disabled, true);
  M.hud.update({ mode: 'walk', running: true, mapOpen: true }); assert.equal(M.mode('map').getAttribute('aria-checked'), 'true'); assert.equal(M.mode('walk').getAttribute('aria-checked'), 'false'); assert.equal(M.mode('walk').textContent, 'Run');
  M.hud.destroy(); assert.equal(M.host.children.length, 0);
});
test('an island has no orbit, no map, and no Open in Studio when the trip cannot give one', () => {
  const M = mountIn({ env: 'island', modes: ['walk', 'fly', 'drive'], onMode() {}, onHome() {}, onStudio: null, map: true });
  assert.deepStrictEqual(M.by((e) => e.dataset.oznMode).map((e) => e.dataset.oznMode), ['walk', 'drive', 'fly']); assert.equal(M.act('studio').length, 0); assert.equal(M.act('home').length, 2, 'in the bar, and in the panel for a small screen');
});
test('bookmarks: saved for the world in front, listed, gone to, and taken away', () => {
  let pose = { mode: 'walk', x: 10, y: 5, z: -20, yaw: 1, pitch: 0 }; const went = [];
  const M = mountIn((win) => ({ env: 'studio', modes: C.modesOf('studio'), onMode() {}, bookmarks: { key: () => win.OzoneBookmarks.worldKey('studio', 'demo'), pose: () => pose, go: (p, m) => went.push([p.x, m.name]) } }));
  const panel = M.by((e) => e.classList.contains('ozn-hud-panel'))[0], name = M.by((e) => e.tagName === 'INPUT')[0]; assert.equal(panel.hidden, true);
  M.act('marks')[0].click(); assert.equal(panel.hidden, false); assert.match(M.by((e) => e.classList.contains('ozn-hud-empty'))[0].textContent, /No bookmarks here yet/);
  name.value = 'The ford'; M.act('save')[0].click(); assert.equal(name.value, ''); pose = { ...pose, x: 99 }; M.act('save')[0].click();
  const marks = () => M.by((e) => e.classList.contains('ozn-hud-mark')); assert.deepStrictEqual(marks().map((b) => b.children[0].textContent), ['Bookmark 1', 'The ford']); assert.match(marks()[1].children[1].textContent, /Walk · E \+10 · N \+20 m/);
  assert.equal(M.win.OzoneBookmarks.list(M.win.OzoneBookmarks.worldKey('studio', 'demo')).length, 2, 'kept in storage'); assert.equal(M.win.OzoneBookmarks.list(M.win.OzoneBookmarks.worldKey('studio', 'other')).length, 0);
  marks()[1].click(); assert.deepStrictEqual(went, [[10, 'The ford']]); assert.equal(panel.hidden, true, 'the panel is put away on the way');
  M.act('marks')[0].click(); M.by((e) => e.dataset.del)[0].click(); assert.deepStrictEqual(marks().map((b) => b.children[0].textContent), ['The ford']);
});
test('the bar keeps out of a game\'s own page, and is not there without a page', () => {
  const k = mountIn({ env: 'studio' }, { OZONE_GAME: true }); assert.equal(k.hud, null); assert.equal(k.host.children.length, 0);
  const { doc, body } = fakeDom(); body.dataset.play = 'deadfall'; const win = { document: doc, OzoneControls: C }; win.self = win; vm.createContext(win); vm.runInContext(fs.readFileSync('hud.js', 'utf8'), win); assert.equal(win.OzoneHud.mount(doc.createElement('div'), {}), null);
  assert.equal(H.mount({ append() {} }, {}), null, 'node has no document'); assert.equal(H.mount(null, {}), null);
});
test('every environment mounts the bar if it is there, feeds it, and goes on without it', () => {
  const app = fs.readFileSync('app.js', 'utf8'), pv = fs.readFileSync('planetview.js', 'utf8'), fl = fs.readFileSync('islandflight.js', 'utf8'), css = fs.readFileSync('hud.css', 'utf8');
  assert.ok(fl.includes('if(root.OzoneHud?.mount){') && fl.includes("hud=root.OzoneHud.mount(d,{env:'island'") && fl.includes('hud.update({mode:s.mode'));
  assert.ok(pv.includes('if (window.OzoneHud && OzoneHud.mount)') && pv.includes("env: 'planet'") && pv.includes('hudFeed(ll, id, hr);'));
  assert.ok(app.includes('if(window.OzoneHud&&OzoneHud.mount)') && app.includes("env:'studio'") && app.includes("if(!document.body.classList.contains('oz-explore')||document.body.dataset.play)return;"), 'Studio shows it in Explore only, and never on a game page');
  assert.ok(fl.includes("onStudio:$('.studio').hidden?null:()=>$('.studio').click()") && pv.includes("onStudio: () => $p('gvLand').click()"), 'Open in Studio presses the environment\'s own button (extract.js decides what that does)');
  assert.ok(fl.includes("BM.worldKey('island'") && pv.includes("BMK.worldKey('planet'") && app.includes("OzoneBookmarks.worldKey('studio',S.source"), 'bookmarks are kept by world');
  assert.ok(fl.includes('BM.setLast(worldKey,') && fl.includes('BM.last(worldKey)') && pv.includes('BMK.setLast(k, poseNow())') && pv.includes('BMK.last(placeKey())'), 'where an island or a planet was left is kept, and come back to');
  assert.ok(css.includes('body.oz-explore:not([data-play]) #app>.ozn-hud{display:flex}') && css.includes('.is-trip.ozn-hud-on output') && css.includes('.planet-view.ozn-hud-on .gv-modes'));
  for (const m of css.matchAll(/(^|[},\s])\.([a-z][\w-]*)/g)) assert.ok(/^(ozn-|is-trip$|gv-|planet-view$|planet-open$|oz-explore$|route-panel$|keyboard-tips$|home$|studio$|hint$)/.test(m[2]), 'hud.css only names its own classes and the hosts it sits in: .' + m[2]);
});

test('compact exploration speaker toggles the shared mixer and removes its listener', () => {
  for (const env of ['island','planet']) {
    const state = { on:true, muted:false }; let sync;
    const M = mountIn({env, modes:C.modesOf(env), compact:true}, {
      OzoneAudio:{state, mute(on){state.muted=on;sync();}},
      addEventListener(name,fn){if(name==='ozone-audio')sync=fn;},
      removeEventListener(name,fn){if(name==='ozone-audio' && fn===sync)sync=null;}
    });
    const [button] = M.act('mute');
    assert.equal(button.getAttribute('aria-pressed'),'false');
    button.click();assert.equal(state.muted,true);
    assert.equal(button.getAttribute('aria-label'),'Unmute sound');
    button.click();assert.equal(state.muted,false);
    M.hud.destroy();assert.equal(sync,null);
  }
});
