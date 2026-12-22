/* PIGEON CITY — the few things the engine's files expect of the page they are on (app.js in the explorer), for a page that shows
 * nothing but a city: classic script, loaded first. */
'use strict';
window.OZONE_GAME = 'pigeoncity';
window.S = { hour: 14, camera: { x: 0, y: 0, z: 0 }, view: '', hyd: {}, keys: new Set(), origin: [44, -63] };
window.$ = (id) => document.getElementById(id);
window.SHADOW = { pass: false }; window.SKY = {}; window.gl = { getExtension: () => null }; window.canvas = document.createElement('canvas');
window.bindRange = window.showToast = window.setRangeBackground = window.updateSkyPanel = () => {};
