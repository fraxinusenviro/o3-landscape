/* OZONE — VEHICLES YOU BRING (2.3): a vehicle whose model may be used but not passed on. Its description is here with the
 * others (drive.js VEHICLES, planetdrive.js SPECS: `own` says what file it is and where it comes from); the file itself is the
 * driver's: asked for the first time the vehicle is chosen, then kept in this browser (IndexedDB) and read from there. It is
 * never sent anywhere.
 *   OzoneOwnVehicle.bytes(id, own, name) → Promise of the file's ArrayBuffer (rejected if none is chosen)
 *   OzoneOwnVehicle.fits(buffer, own)    → is it that model? OzoneOwnVehicle.forget(id) */
(function (root) {
  'use strict';
  const STORE = 'files';
  const open = () => new Promise((ok, no) => { if (!root.indexedDB) { no(new Error('this browser keeps no files')); return; } const r = root.indexedDB.open('ozone-own-vehicles', 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = (mode, f) => open().then((db) => new Promise((ok, no) => { const t = db.transaction(STORE, mode), q = f(t.objectStore(STORE)); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }));
  /** A binary glTF whose node names hold what this vehicle's do (own.has). */
  function fits(buf, own) {
    try { const d = new DataView(buf); if (d.getUint32(0, true) !== 0x46546C67) return false; const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, d.getUint32(12, true)))); return own.has.every((h) => j.nodes.some((n) => (n.name || '').startsWith(h))); } catch (e) { return false; }
  }
  const asking = {};
  function ask(id, own, name) {
    if (asking[id]) return asking[id];
    return (asking[id] = new Promise((ok, no) => {
      const d = document.createElement('dialog'); d.className = 'own-vehicle'; d.style.cssText = 'max-width:30rem;padding:20px;border:1px solid #2c4a44;border-radius:10px;background:#10241f;color:#eef4f1;font:15px/1.5 system-ui';
      d.innerHTML = '<h3 style="margin:0 0 8px;font-size:18px"></h3><p class="ov-why" style="margin:0 0 12px"></p><p style="margin:0 0 14px"><a target="_blank" rel="noopener" style="color:#9fd6c4">Where to download it (choose the glTF binary, .glb)</a></p><p class="ov-bad" role="alert" style="margin:0 0 12px;color:#ffc2a8" hidden></p><div style="display:flex;gap:10px;flex-wrap:wrap"><label class="ov-pick" style="padding:9px 14px;border-radius:6px;background:#2c6b59;cursor:pointer">Choose the file<input type="file" accept=".glb,model/gltf-binary" style="position:absolute;width:1px;height:1px;opacity:0"></label><button type="button" style="padding:9px 14px;border-radius:6px;border:1px solid #47665e;background:transparent;color:inherit;font:inherit">Not now</button></div>';
      d.querySelector('h3').textContent = 'Add the ' + name; d.querySelector('.ov-why').textContent = 'This model’s licence does not let the app hand it out, so it uses your own copy. The file stays in this browser.'; d.querySelector('a').href = own.source;
      const bad = d.querySelector('.ov-bad'), input = d.querySelector('input'); let got = null;
      input.onchange = async () => { const f = input.files[0]; if (!f) return; const buf = await f.arrayBuffer(); if (!fits(buf, own)) { bad.hidden = false; bad.textContent = 'That is not the file this vehicle needs (“' + own.title + '”, as a .glb). Choose another.'; input.value = ''; return; } got = buf; d.close(); };
      d.querySelector('button').onclick = () => d.close(); for (const e of ['keydown', 'keyup']) d.addEventListener(e, (x) => x.stopPropagation());
      d.onclose = () => { d.remove(); delete asking[id]; if (got) { run('readwrite', (s) => s.put(got.slice(0), id)).catch((e) => console.warn('[vehicle] not kept: ' + (e && e.message || e))); ok(got); } else { const e = new Error('no file chosen'); e.declined = true; no(e); } };
      document.body.append(d); d.showModal();
    }));
  }
  const bytes = (id, own, name) => run('readonly', (s) => s.get(id)).catch(() => null).then((b) => (b && fits(b, own) ? b : ask(id, own, name)));
  root.OzoneOwnVehicle = { bytes, fits, forget: (id) => run('readwrite', (s) => s.delete(id)) };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.OzoneOwnVehicle;
})(typeof window !== 'undefined' ? window : globalThis);
