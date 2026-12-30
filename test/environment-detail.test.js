'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const AM = require('../atmosphere'), M = require('../marine'), R = require('../rockgen');
const I = require('../island'), T = require('../islandtravel'), WL = require('../waterlab');
const F = require('../veg/ferns'), Core = require('../veg/core');

test('cloud controls and night fill preserve the day sky and a user-selected dark night', () => {
  for (const id of ['squall', 'afterglow', 'moonbreak']) {
    const a = AM.compute(id, {}, AM.byId(id).hour, {glow:.55});
    assert.ok(a.towers > 0 && a.cirrus > 0 && a.cover > 0);
    const clear = AM.compute(id, {towers:0, cirrus:0}, 14);
    assert.equal(clear.towers + clear.cirrus, 0);
  }
  const amb = (hour, glow) => AM.compute('night', {}, hour, {moonOff:true, glow}).amb;
  assert.deepEqual(amb(13, 0), amb(13, .55));
  assert.deepEqual(amb(0, 0), amb(0, undefined));
  assert.ok(AM.lum(amb(0, .55)) > AM.lum(amb(0, 0)));
});

test('swell follows the wind, has bounded amplitude and disperses with wavelength', () => {
  const fromWest = M.state(123, 19, 270);
  assert.ok(Math.abs(fromWest[0]-1) < 1e-8 && Math.abs(fromWest[1]) < 1e-8);
  assert.equal(fromWest[3], 123);
  assert.ok(M.state(0, 3)[2] < fromWest[2]);
  assert.equal(M.state(0, 21)[2], M.state(0, 80)[2]);
  assert.ok(Math.abs(M.trains.reduce((a, b) => a+b.weight, 0)-1) < 1e-8);
  for (const t of M.trains) assert.ok(Math.abs(t.omega*t.omega-9.81*t.k) < 1e-8);
});

test('the trochoidal sea gathers its crests and can never fold over itself', () => {
  assert.ok(M.steepness > 0 && M.steepness <= 1);
  // The largest amplitude the shader allows: the strongest sea, shoaled by at most 1.8 (marine.js `incident`).
  const most = M.state(0, 80)[2]*1.8, pinch = M.trains.reduce((a, t) => a+M.steepness*t.k*t.weight*most, 0);
  assert.ok(pinch > .15 && pinch < .6, 'pinch ' + pinch);
  for (const word of ['oceanSurface', 'out vec3 drift', 'oceanWave']) assert.ok(M.GLSL.includes(word), word);
});

test('exposed rocky island cells produce ledges, lake cells have no marine energy', () => {
  const p = {seed:4211, size:1000, relief:1, forest:'mixed',
    island:I.settings({diameter:5000, type:'granite', settlement:0})};
  const g = I.generate(p), surface = T.surface(g,p);
  let shelves = 0, lakes = 0, shores = 0;
  for (let k = 0; k < g.H.length; k++) {
    const x = (k%g.n)*g.cell-g.span/2, z = Math.floor(k/g.n)*g.cell-g.span/2;
    if (g.lake[k]) {
      lakes++;
      assert.equal(g.exposure[k], 0);
      assert.equal(surface.sample(x,z).marine, 0);
    }
    if (I.names[g.biome[k]] !== 'wavecut') continue;
    assert.ok(!g.sea[k] && !g.lake[k] && g.exposure[k] >= 130);
    shores++;
    if (!shelves) {
      const groups = surface.rockBlock(Math.floor(x/16),Math.floor(z/16));
      shelves = groups[4].length/6;
    }
  }
  assert.ok(shores > 0 && shelves > 0 && lakes > 0);
  let ferns = 0;
  for (let i=0; i<8; i++) for (let j=0; j<8; j++) {
    for (const sites of surface.fernSites(surface.grassBlock(i,j))) {
      for (let k=0; k<sites.length; k+=6) {
        const a = surface.sample(sites[k],sites[k+2]);
        assert.ok(a.depth < 0 && a.road >= .9 && a.river >= .4);
        ferns++;
      }
    }
  }
  assert.ok(ferns > 0);
  const site = R.site({biome:'wavecut', slope:17, shore:.3, seaShore:true});
  assert.ok(site.kinds.some(([kind]) => kind === 'shelf') && site.wet > .5);
  assert.ok(surface.sample(-g.span*.45,0).marine > 0);
});

test('Water Lab supplies the actual seabed depth to the wave-cut preview', () => {
  const params = WL.defaults('rockyshore', 'wavecut');
  assert.equal(params.seed, 4871);
  const model = WL.build('rockyshore', params), v = model.parts.water;
  let max = 0;
  for (let k = 0; k < v.length; k += WL.FLOATS) {
    const depth = Math.max(0,v[k+1] - model.shape.floor(v[k],v[k+2]));
    assert.ok(Math.abs(depth-v[k+11]) < .001);
    max = Math.max(max, depth);
  }
  assert.ok(max > .5);
});

test('all fern and herb variants have valid close and distant meshes', () => {
  for (const id of Object.keys(F.FERN_PRESETS)) {
    const {lods} = F.generateFern(id, {seed:4211});
    assert.equal(lods.length, 3);
    for (const m of lods) assert.deepEqual(Core.validateMesh(m), [], id);
  }
  const window = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../trees'), 'utf8'),
    {window, VegAtlas:require('../veg/atlas'), OzoneRockGen:R, Float32Array});
  const models = window.HRDEMTrees.buildModels();
  for (const name of ['sedge','grass','rush','cattail','forb']) {
    for (const {lods} of models[name]) {
      assert.ok(lods[0].length > lods[1].length);
      for (const m of lods) assert.deepEqual(Core.validateMesh(m), [], name);
    }
  }
});

test('Island Travel binds the Studio sky in a separate WebGL context', () => {
  const node = {setAttribute(){}, append(){}, addEventListener(){}, querySelector(){return node;}, querySelectorAll(){return [];}};
  const window = {OzoneAtmosphere:AM};
  const context = {window, document:{...node,createElement:()=>node}, $:()=>node,
    matchMedia:()=>({matches:false}), gl:{}, ATMOS_GLSL:''};
  vm.runInNewContext(fs.readFileSync(require.resolve('../atmosphere-studio'), 'utf8'), context);
  const values = new Map(), record = (name,v) => values.set(name,v);
  const second = {useProgram(){}, getUniformLocation:(p,n)=>n, uniform1i:record, uniform1f:record,
    uniform2fv:record, uniform3fv:record, uniform4fv:record, drawArrays(){}};
  const sky = window.AtmosphereStudio.travelSky(second), a = AM.compute('squall',{},16.8);
  sky.draw({},a,[100,5,200],0,0,2,1);
  const first = values.get('uClouds');
  sky.draw({},a,[100,5,200],0,0,2,1.1);
  assert.notEqual(first[2],values.get('uClouds')[2]);
  assert.equal(first[1],a.cloudAlt);
  assert.equal(values.get('uShape')[0],a.towers);
  assert.equal(values.get('uHdr'),0);
  assert.equal(window.AtmosphereStudio.state.clock,0);
});
