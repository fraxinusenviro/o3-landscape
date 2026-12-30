/* OZONE LANDSCAPE — projects kept with an OZONE GIS mapping project (gisstore.js; classic script after projectsave.js).
 *
 * Only where this copy is served by an OZONE GIS (under its /landscape/, OzoneDeepLink.gisRoot): there the sign-in is the
 * site's own and its /scenes store is the same address. Anywhere else this file does nothing and projects stay on the device.
 *
 *   LINKED     A project is linked when its record carries `gis: { project: <mapping project id> }`. It still lives on this
 *              device, as every project does; a linked one is ALSO kept in OZONE GIS, as its project file (the same
 *              `.ozone.json` Export writes: the record, the per-terrain values, the named area, the layers' stored text).
 *   HOW        A tab opened from a mapping project (`?project=<id>`, what "Open here in 3D" and a scene's own link carry)
 *              links every project MADE in it. A project that was already on the device is linked only after asking.
 *   SAVING     A linked project is sent when it changes: a few seconds after a save, and once a minute for the changes the
 *              record does not see (paint, earthworks and the other per-terrain values). What is sent is compared first,
 *              so nothing unchanged goes twice. Every save names the stored copy it was made on top of (`base`); when
 *              someone else saved meanwhile the store refuses it (409), this says so once, and stops sending that project
 *              for the session. Someone who may read the mapping project and not change it keeps their changes here only.
 *   OPENING    `?scene=<id>&project=<id>` fetches the scene when OZONE GIS holds a newer copy than this device (or the
 *              device has none), brings it in as a project file is brought in, and opens it.
 *   NOT DONE   Deleting a project here does not delete its copy in OZONE GIS (that is done there, in the Workspace).
 *              Versions stay on the device. There is no merge: the newer whole copy wins.
 *
 * window.OzoneGisStore = { active, root, linked(), status(), openLinked(), sync(), link(projectId), unlink() }.
 * The pure parts (meta, signature, which copy wins) are also require()-able for the tests.
 */
(function (root, factory) {
  const pure = factory();
  if (typeof module === 'object' && module.exports) { module.exports = pure; return; }
  root.OzoneGisStorePure = pure;
  if (!root.Project || !root.OzoneDeepLink || root.OZONE_GAME) return;
  const base = root.OzoneDeepLink.gisRoot(root.location); if (!base) return;

  const Project = root.Project, ask = root.OzoneDeepLink.gis(root.location.search), started = Date.now();
  const G = { sent: new Map(), stopped: new Map(), declined: new Set(), timer: 0, run: null, opening: false, last: 0, error: '' };
  const toast = (t) => { if (typeof root.showToast === 'function') root.showToast(t); };
  const url = (path, project) => base + '/scenes' + path + '?project_id=' + encodeURIComponent(project);
  const cur = () => Project.current();
  const linkOf = (p) => (p && p.gis && typeof p.gis.project === 'string' ? p.gis.project : '');
  const fire = () => root.dispatchEvent(new CustomEvent('ozone-gis-store'));

  /** Send the current project if it is linked and what would be sent differs from what was last sent. */
  async function send(now) {
    const p = cur(), project = linkOf(p); if (!project || G.stopped.has(p.id) || !navigator.onLine) return false;
    try {
      let f = await Project.packFile(p.id); if (!f) return false;
      const sig = pure.signature(f); let was = G.sent.get(p.id);
      if (was && was.sig === sig) return false;
      // The first look of a session: what OZONE GIS holds may already be this copy (nothing is sent), may be a copy this
      // device has not seen (nothing is sent: that copy is not ours to replace), or the copy this one was made on top of.
      if (!was) {
        const r = await fetch(url('/' + encodeURIComponent(p.id), project), { credentials: 'same-origin', redirect: 'manual' });
        if (r.ok) {
          const held = Number((await r.json()).scene.updated);
          if (held === f.project.updated) { G.sent.set(p.id, { sig, updated: held }); fire(); return false; }
          if (held > f.project.updated) { const why = pure.refusal(409); G.error = why.text; G.stopped.set(p.id, why.text); toast(why.text); fire(); return false; }
          was = { sig: '', updated: held };
        } else if (r.status !== 404) { const why = pure.refusal(r.status); G.error = why.text; if (why.stop) G.stopped.set(p.id, why.text); if (why.stop || now) toast(why.text); fire(); return false; }
      }
      // A change only the per-terrain values saw leaves the record's time where it was: move it, or the copy would not read as newer.
      if (was && p.updated <= was.updated) { Project.touch(true); f = await Project.packFile(p.id); }
      const text = JSON.stringify(f), form = new FormData();
      form.set('meta', JSON.stringify(pure.meta(f.project, was ? was.updated : null))); form.set('file', new Blob([text], { type: 'application/json' }), 'scene.ozone.json');
      const r = await fetch(url('/' + encodeURIComponent(p.id), project), { method: 'PUT', body: form, credentials: 'same-origin', redirect: 'manual' });
      if (r.ok) { G.sent.set(p.id, { sig: pure.signature(f), updated: f.project.updated }); G.last = Date.now(); G.error = ''; if (now) toast('Saved to OZONE GIS'); fire(); return true; }
      const why = pure.refusal(r.status); G.error = why.text; if (why.stop) G.stopped.set(p.id, why.text);
      if (why.stop || now) toast(why.text); fire(); return false;
    } catch (e) { G.error = 'OZONE GIS could not be reached; this project is saved on this device and will be sent later'; if (now) toast(G.error); fire(); return false; }
  }
  /** One send at a time: a call made while one is under way waits for it, then looks again (what it would send may have changed since). */
  function sync(now) { const next = (G.run || Promise.resolve()).then(() => send(now)); G.run = next.catch(() => false).finally(() => { if (G.run === mine) G.run = null; }); const mine = G.run; return next; }
  const soon = (ms) => { clearTimeout(G.timer); G.timer = setTimeout(() => sync(false), ms); };

  function link(project) { const p = cur(); if (!p || !project || p.terrain.source === 'demo') return false; p.gis = { project }; G.stopped.delete(p.id); Project.touch(true); soon(1500); fire(); return true; }
  function unlink() { const p = cur(); if (!p || !p.gis) return false; delete p.gis; Project.touch(true); fire(); return true; }

  /** A project was opened in a tab that came from a mapping project: one made here is linked, one that was here already is asked about. */
  function adopt() {
    const p = cur(); if (!p || G.opening) return; if (linkOf(p)) { soon(4000); return; }
    if (!ask.project || p.terrain.source === 'demo' || G.declined.has(p.id)) return;
    if (p.id === ask.scene) { link(ask.project); return; } // the scene this tab was opened for: already OZONE GIS's
    if (p.created >= started - 2000) { link(ask.project); toast('This project is kept with the OZONE GIS project it was opened from'); return; }
    if (root.confirm(`Keep “${p.name}” with the OZONE GIS project this tab was opened from as well? It stays on this device either way.`)) link(ask.project); else G.declined.add(p.id);
  }

  /** `?scene=` : fetch it if OZONE GIS holds the newer copy, then open it. True when a scene was asked for (app.js then leaves Home alone). */
  function openLinked() {
    if (!ask.scene || !ask.project) return false;
    G.opening = true;
    (async () => {
      try {
        const r = await fetch(url('/' + encodeURIComponent(ask.scene), ask.project), { credentials: 'same-origin', redirect: 'manual' });
        if (!r.ok) { toast(r.status === 404 ? 'This scene is not in OZONE GIS any more, or you cannot open its project' : pure.refusal(r.status).text); return; }
        const remote = (await r.json()).scene, local = await Project.get(ask.scene);
        if (pure.takeRemote(local, remote)) {
          const others = (await Project.list()).filter((x) => x.key === remote.terrain_key && x.id !== ask.scene);
          if (others.length && !root.confirm(`“${others[0].name}” is already on this device for the same terrain. Replace it with “${remote.name}” from OZONE GIS?`)) return;
          const fr = await fetch(url('/' + encodeURIComponent(ask.scene) + '/file', ask.project), { credentials: 'same-origin', redirect: 'manual' });
          if (!fr.ok) { toast('The scene could not be fetched from OZONE GIS'); return; }
          const text = await fr.text(), f = Project.model.unpack(text);
          f.project.gis = { project: ask.project };
          const p = await Project.importFile(JSON.stringify({ ...JSON.parse(text), project: f.project }), { quiet: true, keep: { updated: f.project.updated } });
          if (p) G.sent.set(p.id, { sig: pure.signature(await Project.packFile(p.id)), updated: p.updated });
        }
        if (cur() && cur().id === ask.scene) return;
        if (root.OzoneShell && root.OzoneShell.home) root.OzoneShell.home();
        await Project.open(ask.scene);
      } catch (e) { console.warn('[gis]', e); toast('The scene could not be opened from OZONE GIS'); if (root.OzoneShell && root.OzoneShell.home) root.OzoneShell.home(); }
      finally { G.opening = false; adopt(); }
    })();
    return true;
  }

  root.addEventListener('ozone-project', (e) => { if (e.detail && e.detail.reason === 'open') adopt(); });
  root.addEventListener('ozone-project-saved', (e) => { const p = cur(); if (!p || !linkOf(p) || !e.detail || e.detail.id !== p.id) return; const was = G.sent.get(p.id); if (!was || p.updated > was.updated) soon(5000); });
  setInterval(() => { if (!document.hidden) sync(false); }, 60e3);
  root.addEventListener('online', () => soon(2000));
  document.addEventListener('visibilitychange', () => { if (document.hidden) sync(false); });

  // Where the project is kept reads off the store's adapter (projectsave.js status, the Workspace): the same device store, named for what a linked project also has.
  const local = Project.adapters.local;
  // (An object literal, not Object.assign: assign would read the two getters once and keep what they said then.)
  Project.useAdapter({
    ...local, id: 'gis',
    get label() { return linkOf(cur()) ? 'This device and OZONE GIS' : 'This device'; },
    get note() { const p = cur(); return linkOf(p) ? (G.stopped.get(p.id) || G.error || 'Kept on this device and with its OZONE GIS project' + (G.last ? ', last sent ' + new Date(G.last).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '') + '.') : local.note; },
  });

  root.OzoneGisStore = { active: true, root: base, project: ask.project, linked: () => linkOf(cur()), status: () => ({ linked: linkOf(cur()), last: G.last, error: G.error, stopped: cur() ? G.stopped.get(cur().id) || '' : '' }), openLinked, sync: () => sync(true), link, unlink };
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** What a list shows of a scene: the store's `meta` (cloud/src/scenesModel.ts readSceneMeta in OZONE GIS). */
  function meta(p, base) { const t = p.terrain || {}; return { base: Number.isFinite(base) ? base : null, name: String(p.name || '').trim() || 'Untitled terrain', terrain_key: p.key, terrain: { source: t.source, origin: (t.origin || []).slice(0, 2), width: t.width, depth: t.depth, georef: !!t.georef }, thumb: p.thumb || null, updated: p.updated }; }
  /** What is in a project file, as one short string. Left out: when it was written, saved and last opened, and what
   *  merely LOOKING at a project changes — where the camera stands, and a picture taken again of the same scene (a first
   *  picture still counts, so the list gets one). Opening a project must not read as changing it: a save made for that
   *  would put everyone else's copy out of date. */
  function signature(f) {
    const p = { ...(f.project || {}) }; delete p.updated; delete p.opened; p.thumb = p.thumb ? 1 : 0;
    if (p.state && typeof p.state === 'object') { p.state = { ...p.state }; delete p.state.camera; }
    const s = JSON.stringify([p, f.legacy || {}, f.blobs || {}]); let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  /** Bring OZONE GIS's copy in? Yes when the device has none, or holds an older one. A device copy as new or newer is kept and sent. */
  const takeRemote = (local, remote) => !!remote && (!local || Number(remote.updated) > Number(local.updated));
  /** What a refused save means, and whether to stop sending this project for the session. */
  function refusal(status) {
    if (status === 409) return { stop: true, text: 'This project was changed in OZONE GIS since this device took its copy. This device keeps its own; open the scene from OZONE GIS to take the other one.' };
    if (status === 403 || status === 404) return { stop: true, text: 'You can open this OZONE GIS project but not change it: your changes are kept on this device only.' };
    if (status === 413) return { stop: true, text: 'This project is too large to keep in OZONE GIS (its layers hold more than 32 MB). It is saved on this device.' };
    if (status === 0 || status === 302 || status === 401) return { stop: false, text: 'Sign in to OZONE GIS again to keep sending this project. It is saved on this device.' };
    return { stop: false, text: 'OZONE GIS did not take this save (' + status + '). The project is saved on this device and will be sent again.' };
  }
  return { meta, signature, takeRemote, refusal };
});
