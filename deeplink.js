/* OZONE LANDSCAPE — opened from somewhere else (deeplink.js): the address that asks for a place, and the OZONE GIS this copy is served by.
 *
 *   OzoneDeepLink.parse(search)   '?at=44.65,-63.57&size=500&name=Site%204' → { lat, lon, size, name }, or null when no place is asked for
 *                                 or what is asked is not a place. at: latitude,longitude in degrees (WGS 84); size: the square's side
 *                                 in metres, 50 to 2000 (left out or out of range: the picker's own); name: up to 80 characters.
 *                                 Refused, not repaired: a latitude past 90 or a longitude past 180 is no place, and opens Home as usual.
 *   OzoneDeepLink.gisBase(loc)    the OGC API of the OZONE GIS this copy is served under: '<origin>/ogc/v1' when the page is under
 *                                 /landscape/ of a site, else ''. There the sign-in is the site's own, so no token is needed.
 *   OzoneDeepLink.gisRoot(loc)    the address of that OZONE GIS itself ('<origin><its path>'), or '' when this copy is not served by one.
 *   OzoneDeepLink.gis(search)     '?project=<id>&scene=<id>' → { project, scene } ('' for one not asked for, or not shaped like an id):
 *                                 the mapping project the work in this tab is for, and a scene kept with it to open (gisstore.js).
 *   OzoneDeepLink.link(base, p)   the address that opens p = { lat, lon, size, name } in the copy at base (what OZONE GIS writes).
 *
 * Pure. UMD: window.OzoneDeepLink / require('./deeplink.js'). app.js asks parse() once the splash is done; datalayers.js asks gisBase(). */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.OzoneDeepLink = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = (s) => (/^-?\d+(\.\d+)?$/.test(String(s).trim()) ? Number(s) : NaN);
  function parse(search) {
    const q = new URLSearchParams(String(search || '').replace(/^\?/, '')), at = q.get('at'); if (!at) return null;
    const parts = at.split(','); if (parts.length !== 2) return null;
    const lat = num(parts[0]), lon = num(parts[1]); if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
    const s = num(q.get('size') ?? ''), name = (q.get('name') || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80);
    return { lat, lon, size: s >= 50 && s <= 2000 ? Math.round(s) : null, name };
  }
  function gisBase(loc) {
    const p = String((loc && loc.pathname) || ''), o = String((loc && loc.origin) || '');
    return /^https?:\/\//.test(o) && /(^|\/)landscape\//.test(p) ? o + p.slice(0, p.search(/(^|\/)landscape\//)) + '/ogc/v1' : '';
  }
  const gisRoot = (loc) => gisBase(loc).replace(/\/ogc\/v1$/, '');
  function gis(search) {
    const q = new URLSearchParams(String(search || '').replace(/^\?/, '')), project = q.get('project') || '', scene = q.get('scene') || '';
    return { project: /^[A-Za-z0-9_.:@-]{1,200}$/.test(project) && !project.includes('..') ? project : '', scene: /^[A-Za-z0-9_-]{4,64}$/.test(scene) ? scene : '' };
  }
  function link(base, p) {
    const q = new URLSearchParams({ at: `${Number(p.lat).toFixed(6)},${Number(p.lon).toFixed(6)}` });
    if (p.size) q.set('size', String(Math.round(p.size))); if (p.name) q.set('name', String(p.name).slice(0, 80)); if (p.project) q.set('project', String(p.project));
    return String(base).replace(/[?#].*$/, '').replace(/\/?$/, '/') + '?' + q;
  }
  return { parse, gisBase, gisRoot, gis, link };
});
