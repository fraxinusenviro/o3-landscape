/* OZONE Games — the site's background: high ground in mist at first light, drawn by one fragment shader.
 *
 * Seven ridgelines go back into a pale haze, each a little fainter than the one before; mist lies in the valleys between them and
 * drifts; the nearest slopes carry the thin contour lines of a survey sheet; a paper grain lies over all. It is nearly without
 * colour, so that a game's own logo, whatever its colours, is what is looked at. As the page is scrolled the ground rises and
 * darkens behind the list. Standalone (no engine); drawn at a fraction of the screen's resolution; it stops while the tab is
 * hidden and draws one still frame for anyone who asks for reduced motion. With no WebGL the page's own gradient shows instead.
 *
 *   OzoneRelief.run(canvas, { scale })   → { stop() }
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
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float ridge(float x){float a=.5,s=0.,f=1.;for(int i=0;i<5;i++){s+=a*n1(x*f);f*=2.03;a*=.5;}return s;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.02+7.3;a*=.5;}return s;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y, x=(uv.x-.5)*asp, t=uT*.012, sc=clamp(uScroll,0.,1.);
  float y=uv.y-.2*sc;                                             // scrolled: the ground comes up
  vec3 paper=vec3(.925,.935,.915), haze=vec3(.80,.845,.84), ink=vec3(.075,.17,.20);
  vec3 col=mix(haze,paper,smoothstep(.25,.95,y));                 // the sky: pale, a little warmer at the top
  float sun=length(vec2(x-.22,(y-.74)*1.05)); col+=vec3(.055,.048,.02)*smoothstep(.6,0.,sun);
  col=mix(col,vec3(.87,.89,.875),.35*smoothstep(.45,.75,fbm(vec2(x*1.2-t*2.,y*3.+2.)))*smoothstep(.45,.8,y)); // high cloud
  for(int i=0;i<7;i++){
    float k=float(i)/6., far=1.-k;                                // k: 0 the farthest ridge, 1 the nearest
    float base=mix(.60,.07,pow(k,1.15)), amp=mix(.10,.20,k), fr=mix(1.5,.75,k);
    float top=base+amp*(ridge(x*fr+float(i)*13.7+t*mix(.6,2.2,k))-.5)*1.5;
    float edge=smoothstep(.0035,-.0035,y-top);                   // under this ridge's line
    float d=top-y;                                                // how far under it
    vec3 tone=mix(haze*1.02,ink,pow(k,1.55)*.92+.03);
    float mist=smoothstep(.0,.2+.1*k,d)*(.55-.3*k)*(.75+.5*fbm(vec2(x*1.6+t*3.+float(i)*5.,d*5.)));
    tone=mix(tone,haze,clamp(mist,0.,.8));                        // mist in the valley at its foot
    if(i>4){                                                      // the two nearest carry contour lines
      float e=fbm(vec2(x*1.7+float(i)*3.1,d*4.6))*1.2+d*7.;
      float w=fwidth(e)*1.3+.004, line=1.-smoothstep(0.,w*16.,abs(fract(e*9.)-.5));
      float major=1.-smoothstep(0.,w*10.,abs(fract(e*1.8)-.5));
      tone=mix(tone,mix(tone,paper,.5),(line*.2+major*.2)*smoothstep(.0,.03,d)*(1.-clamp(mist*1.4,0.,1.)));
    }
    tone*=1.-.25*sc*k;
    col=mix(col,tone,edge);
    col=mix(col,mix(col,paper,.25*far),smoothstep(.012,0.,abs(y-top))*edge*.5); // a light along the crest
  }
  col+=(h2(gl_FragCoord.xy+fract(uT)*91.)-.5)*.022;               // grain
  col*=1.-.22*pow(length((uv-.5)*vec2(.9,1.1)),2.4);
  gl_FragColor=vec4(col,1.);
}`;
  function run(canvas, opt) {
    opt = opt || {}; const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return { stop() {} };
    gl.getExtension('OES_standard_derivatives'); const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    let prog; try { prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#extension GL_OES_standard_derivatives : enable\n' + FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog)); } catch (e) { console.warn('[relief]', e.message); canvas.style.display = 'none'; return { stop() {} }; }
    gl.useProgram(prog); const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'uRes'), uT = gl.getUniformLocation(prog, 'uT'), uScroll = gl.getUniformLocation(prog, 'uScroll');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, scale = opt.scale || 0.7, t0 = performance.now(); let raf = 0, stopped = false, last = 0, drawn = -1;
    function frame(now) {
      raf = 0; if (stopped) return; if (now - last < 32 && !still) { raf = requestAnimationFrame(frame); return; } last = now; // ~30 frames a second is plenty
      const k = Math.min(devicePixelRatio || 1, 2) * scale, w = Math.max(2, Math.round(canvas.clientWidth * k)), h = Math.max(2, Math.round(canvas.clientHeight * k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      const sc = Math.min(1, (window.scrollY || 0) / Math.max(1, innerHeight * .8)); if (still && drawn === sc + w * 7 + h) return; drawn = sc + w * 7 + h;
      gl.uniform2f(uRes, canvas.width, canvas.height); gl.uniform1f(uT, still ? 40 : (now - t0) / 1000 + 40); gl.uniform1f(uScroll, sc); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf && !stopped && !document.hidden) raf = requestAnimationFrame(frame); };
    document.addEventListener('visibilitychange', kick); addEventListener('resize', kick); addEventListener('scroll', kick, { passive: true }); kick();
    return { stop() { stopped = true; if (raf) cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', kick); removeEventListener('resize', kick); removeEventListener('scroll', kick); } };
  }
  window.OzoneRelief = { run };
})();
