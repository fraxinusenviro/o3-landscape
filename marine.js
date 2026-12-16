/* Wind sea and swell. Metres, seconds, +x east, +z south on flat terrain.
 * Generate one analytic wave field for the three renderers. A position on
 * the globe is sampled in planet space so cube faces share the same phase.
 * Bed elevations, navigation and hydrology stay at mean sea level. */
(function(root, factory) {
  const ocean = factory();
  if (typeof module === 'object' && module.exports) module.exports = ocean;
  else root.OzoneMarine = ocean;
})(typeof self !== 'undefined' ? self : this, function() {
  'use strict';
  // Long incoming swell, two shorter crossed trains. Fixed frequencies
  // keep crests coherent as depth or wind strength varies along a transect.
  const trains = [[38,0,.54,0],[22,.49,.29,1.7],[12,-.77,.17,4.2]].map(([length,angle,weight,phase]) => {
    const k = 2*Math.PI/length;
    return {length,k,omega:Math.sqrt(9.81*k),angle,weight,phase};
  });
  function state(seconds, speed=9, from=250) {
    const a = from*Math.PI/180;
    // A light local breeze still leaves some swell from offshore.
    return [-Math.sin(a), Math.cos(a), .14 + .88*Math.min(1,Math.max(0,speed)/21)**1.35, seconds];
  }
  const f = v => v.toFixed(8);
  const components = trains.map(({k,angle,omega,weight,phase},i) => `
    {
      vec2 dir=mat2(${f(Math.cos(angle))},${f(Math.sin(angle))},${f(-Math.sin(angle))},${f(Math.cos(angle))})*uSea.xy;
      vec3 K=vec3(dir.x,${f([.23,-.56,.69][i])},dir.y)*${f(k)};
      float phi=dot(position,K)-${f(omega)}*uSea.w+${f(phase)};
      float a=${f(weight)}*amplitude;
      elevation+=a*sin(phi);
      gradient+=K*(a*cos(phi));
    }`).join('');
  const GLSL = `
uniform vec4 uSea; // travel direction xz, offshore crest amplitude, seconds
// x is vertical displacement, yzw is the local slope. Breaking is
// evaluated before clipping height, otherwise the limit hides the surf.
vec4 oceanWave(vec3 position,vec3 vertical,float depth,float exposure,out float foam){
  float h=max(.001,depth);
  // Approximate kh from the finite-depth dispersion relation for the
  // dominant train. Conserve energy flux using group speed until breaking.
  float kd=h*${f(trains[0].k)};
  float kh=min(8.,kd*inversesqrt(max(.00001,tanh(kd))));
  float speedRatio=tanh(kh)*(1.+2.*kh/sinh(2.*kh));
  float incident=uSea.z*exposure*min(1.8,inversesqrt(speedRatio));
  float amplitude=min(.39*h,incident); // depth-limited H/h = 0.78
  float elevation=0.;vec3 gradient=vec3(0.);
  ${components}
  float crest=elevation/max(amplitude,.0001);
  foam=smoothstep(.48,.88,2.*incident/h)*smoothstep(-.18,.75,crest)
      *smoothstep(.0,.13,depth)*smoothstep(.03,.32,exposure);
  return vec4(elevation,gradient-vertical*dot(gradient,vertical));
}`;
  return {GLSL,trains,state};
});
