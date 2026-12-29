/* OZONE games — the stage: the few things the shared scripts expect of the page they are on (app.js in Studio), for a game's page
 * that shows nothing but an island or a city. Classic script, loaded first, with the game's id on its own tag:
 *   <script src="games/stage.js" data-game="deadfall"></script>
 * One file for every such game (it was a copy in each until 4.0). */
'use strict';
window.OZONE_GAME = (document.currentScript && document.currentScript.dataset.game) || '';
window.S = { hour: 14, camera: { x: 0, y: 0, z: 0 }, view: '', hyd: {}, keys: new Set(), origin: [44, -63] };
window.$ = (id) => document.getElementById(id);
window.SHADOW = { pass: false }; window.SKY = {}; window.gl = { getExtension: () => null }; window.canvas = document.createElement('canvas');
window.bindRange = window.showToast = window.setRangeBackground = window.updateSkyPanel = () => {};
