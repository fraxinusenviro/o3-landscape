/* OZONE Games — the site's background: a watercolour dawn over rolling hills, drawn by one fragment shader.
 *
 * It paints the logo's own picture, larger: a sky from deep blue to pale gold, a low sun in soft rings, and five bands of
 * hills from yellow-green to the deep blue of the sea, drifting slowly, with a paper grain over all. Standalone (no engine).
 * Drawn at a fraction of the screen's resolution, it stops while the tab is hidden, and draws one still frame for anyone who
 * asks for reduced motion. With no WebGL the page's own gradient shows instead.
 *
 *   OzoneDawn.run(canvas)   → { stop() }
 */
(function () {
  'use strict';
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes; uniform float uT; uniform float uScroll;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return s;}
// one band of hills: its crest height at x
float crest(float x,float base,float amp,float f,float sp,float ph){
  return base+amp*(.62*sin(x*f+uT*sp+ph)+.28*sin(x*f*2.3-uT*sp*.7+ph*1.7)+.1*sin(x*f*5.1+ph*3.))+.035*(fbm(vec2(x*3.+ph,uT*.03))-.5);}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y; vec2 q=vec2((uv.x-.5)*asp,uv.y);
  float sc=uScroll; // 0 at the top of the page, 1 a screen down: the view sinks into the hills
  // sky: deep blue at the top, through pale blue, to warm cream at the horizon
  float hz=.46+.08*sc;
  vec3 top=vec3(.10,.47,.74), mid=vec3(.47,.76,.88), low=vec3(.99,.93,.76);
  float gy=clamp((uv.y-hz)/(1.-hz),0.,1.);
  vec3 col=mix(low,mid,smoothstep(0.,.45,gy)); col=mix(col,top,smoothstep(.35,1.,gy));
  // the sun, low and soft, in rings like the logo's
  vec2 sp=vec2(0.,.70-.25*sc); float d=length(q-sp); // behind the logo's own sun
  float rings=.5+.5*cos(d*58.-uT*.35); rings=smoothstep(.15,.95,rings);
  float halo=exp(-d*3.2);
  col=mix(col,vec3(1.,.95,.78),halo*.45*(.82+.18*rings));
  // a few washes of cloud
  float cl=fbm(vec2(q.x*1.4+uT*.012,q.y*4.)+3.);
  col=mix(col,vec3(1.),smoothstep(.55,.85,cl)*.22*smoothstep(hz,hz+.25,uv.y));
  // five bands of hills, far (light) to near (deep sea blue); each edge darkened like a watercolour wash drying
  vec3 hc[5]; hc[0]=vec3(.62,.80,.34); hc[1]=vec3(.40,.70,.33); hc[2]=vec3(.17,.57,.40); hc[3]=vec3(.08,.55,.62); hc[4]=vec3(.05,.33,.62);
  float bases[5]; bases[0]=hz-.01; bases[1]=hz-.07; bases[2]=hz-.15; bases[3]=hz-.24; bases[4]=hz-.34;
  for(int i=0;i<5;i++){
    float fi=float(i);
    float y=crest(q.x,bases[i]-sc*.04*fi,.035+.012*fi,2.2-.25*fi,.06+.025*fi,fi*1.9+.7);
    float e=y-uv.y;
    float inside=smoothstep(-.0025,.0025,e);
    float rim=smoothstep(.0,.045,e);
    vec3 c=hc[i]*(.86+.22*fbm(q*vec2(3.,9.)+fi*7.));       // pigment
    c=mix(c*.82,c,rim);                                       // darker at the edge
    c=mix(c,c+vec3(.10,.10,.06),(1.-smoothstep(.0,.12,e))*.5*(1.-rim)); // light along the crest
    col=mix(col,c,inside*(.9+.08*fi/4.));
  }
  // the near water catches the sun: a few soft streaks
  float wy=bases[4]-sc*.16;
  if(uv.y<wy){ float s=sin(q.x*40.+uT*.6+fbm(q*8.)*6.)*.5+.5; col+=vec3(.25,.22,.12)*s*s*s*smoothstep(.45,0.,abs(q.x))*smoothstep(wy-.35,wy,uv.y)*.35; }
  // paper grain and a gentle vignette
  col*=.965+.07*(n2(gl_FragCoord.xy*.9)-.5)+.04*(fbm(uv*vec2(9.,13.))-.5);
  col*=1.-.18*pow(length((uv-.5)*vec2(1.,1.15)),2.2);
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}`;
  function run(canvas, opt) {
    opt = opt || {};
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) { canvas.hidden = true; return { stop() {} }; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    let pr; try { pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); } catch (e) { console.warn('OZONE Games background:', e); canvas.hidden = true; return { stop() {} }; }
    gl.useProgram(pr); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(pr, 'uRes'), uT = gl.getUniformLocation(pr, 'uT'), uScroll = gl.getUniformLocation(pr, 'uScroll');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, scale = opt.scale || 0.55, t0 = performance.now();
    let raf = 0, stopped = false, last = 0;
    function size() { const w = Math.max(1, Math.round(canvas.clientWidth * scale * Math.min(2, devicePixelRatio || 1))), h = Math.max(1, Math.round(canvas.clientHeight * scale * Math.min(2, devicePixelRatio || 1))); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } gl.viewport(0, 0, w, h); }
    function frame(now) {
      raf = 0; if (stopped) return; if (now - last < 32 && !still) { raf = requestAnimationFrame(frame); return; } last = now; // ~30 frames a second is plenty
      size(); const sc = Math.min(1, (window.scrollY || 0) / Math.max(1, innerHeight));
      gl.uniform2f(uRes, canvas.width, canvas.height); gl.uniform1f(uT, still ? 40 : (now - t0) / 1000 + 40); gl.uniform1f(uScroll, sc); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still && !document.hidden) raf = requestAnimationFrame(frame);
    }
    const wake = () => { if (!raf && !stopped && !document.hidden) raf = requestAnimationFrame(frame); };
    document.addEventListener('visibilitychange', wake); addEventListener('resize', wake); addEventListener('scroll', wake, { passive: true });
    wake();
    return { stop() { stopped = true; if (raf) cancelAnimationFrame(raf); } };
  }
  window.OzoneDawn = { run };
})();
