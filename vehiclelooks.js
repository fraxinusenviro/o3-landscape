/* OZONE — how the driveable vehicles are finished (classic script, before drive.js and planetdrive.js; no DOM): for each model file, which of its
 * nodes are wheels and hubs, the finish (a MAT key; null leaves it out) of each of its materials (mats), and its lamps; and MAT, the
 * finishes themselves. drive.js draws with it in the Studio, planetdrive.js on a planet, in a city and in games/pigeoncity/. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneVehicleLooks = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  // Materials: colour (null = the paint), and uMat = specular, gloss, reflectivity, self-lit.
  const MAT = {
    paint: [null, [0.9, 90, 0.26, 0]], cabPaint: [null, [0.9, 90, 0.26, 0]], glass: [[0.05, 0.08, 0.1], [1.4, 160, 0.85, 0]], chrome: [[0.75, 0.77, 0.8], [1.2, 70, 0.8, 0]],
    trim: [[0.11, 0.115, 0.12], [0.25, 18, 0.08, 0]], cabTrim: [[0.11, 0.115, 0.12], [0.25, 18, 0.08, 0]], gauge: [[0.86, 0.88, 0.84], [0.5, 30, 0.1, 0.35]], dark: [[0.05, 0.052, 0.055], [0.15, 12, 0.04, 0]], tyre: [[0.045, 0.045, 0.048], [0.12, 8, 0.03, 0]],
    rim: [[0.62, 0.64, 0.66], [1, 55, 0.55, 0]], rimDark: [[0.1, 0.1, 0.11], [0.7, 40, 0.3, 0]], light: [[1, 0.98, 0.88], [1.2, 120, 0.5, 0.75]], red: [[0.75, 0.05, 0.04], [1, 90, 0.4, 0.45]],
    amber: [[1, 0.58, 0.06], [1, 90, 0.4, 0.5]], lime: [[0.79, 0.93, 0.62], [0.6, 60, 0.2, 0]], inside: [[0.13, 0.135, 0.14], [0.2, 14, 0.05, 0]], seat: [[0.09, 0.085, 0.08], [0.35, 25, 0.06, 0]],
    orange: [[0.93, 0.42, 0.08], [0.3, 20, 0.05, 0]], cooler: [[0.9, 0.92, 0.94], [0.5, 40, 0.15, 0]], vest: [[0.95, 0.42, 0.07], [0.2, 14, 0.03, 0]], cloth: [[0.17, 0.19, 0.2], [0.1, 10, 0.02, 0]], enamel: [[0.68, 0.68, 0.68], [0.7, 60, 0.18, 0]],
    skin: [[0.82, 0.63, 0.51], [0.2, 16, 0.02, 0]], helmet: [[0.92, 0.93, 0.92], [1, 80, 0.4, 0]], band: [[0.86, 0.88, 0.74], [0.6, 40, 0.1, 0.15]],
  };

  return { MAT,
    raptor: { wheels: /^Wheel_/, hubs: /^Steer_/,
      mats: { 'Graphite satin paint': 'paint', 'Paint highlight': 'enamel', 'Fender polymer': 'trim', 'Black grille': 'trim', 'Window tint': 'glass', 'Glass edge': 'dark', 'Lens clear': null,
        Gunmetal: 'rim', Alloy: 'rim', 'Dark alloy': 'rim', Steel: 'rim', 'Skid plate': 'rim', 'Shock blue': 'enamel', 'Tow red': 'enamel',
        Interior: 'inside', Leather: 'seat', 'Seat fabric': 'seat', 'Orange stitch': 'cloth', Display: 'gauge', 'Screen glyph': 'gauge', Rubber: 'tyre', Tread: 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' } },
    atv: { wheels: /^Wheel_/, hubs: /^Steer_/,
      mats: { 'Olive metallic paint': 'paint', 'Olive accent': 'enamel', 'Fender polymer': 'trim', 'Black grille': 'trim', 'Rack coating': 'trim', Decal: 'enamel', 'Lens clear': null,
        Gunmetal: 'rim', Alloy: 'rim', 'Dark alloy': 'rim', Steel: 'rim', 'Skid plate': 'rim', 'Engine alloy': 'rim', 'Exhaust steel': 'rim', 'Spring red': 'enamel', 'Tow red': 'enamel',
        Leather: 'seat', 'Orange stitch': 'cloth', Display: 'gauge', 'Screen glyph': 'gauge', Rubber: 'tyre', Tread: 'tyre', 'Grip rubber': 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' } },
    wrx: { wheels: /^Wheel_/, hubs: /^Steer_/,
      mats: { Paint: 'paint', Window: 'glass', 'Glass edge': 'dark', Trim: 'trim', Grille: 'dark', Underbody: 'dark', Interior: 'inside', Alloy: 'rim', 'Dark alloy': 'rim', 'Brake disc': 'rim', Caliper: 'enamel', Rubber: 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' } },
  };
});
