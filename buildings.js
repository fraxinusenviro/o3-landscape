/* OZONE — BUILDINGS' MATERIALS: what walls, roofs, street furniture and works are made of, for both views (2.3).
 *
 * osm.js builds the same mesh for the City Explorer (islandflight.js) and the Studio (layers.js); this file dresses it in both.
 * Walls and roofs are photographs with their relief (textures/build_*.jpg and _n.jpg: Poly Haven and ambientCG, CC0; see
 * textures/README.md), laid along each wall and up each roof; the windows, courses, shutters and shop fronts are drawn over
 * them. The light then does the rest: the relief turns the normal, a window's own head and jambs keep the sun off its glass,
 * and the glass mirrors the sky, so that a wall toward the sun, one it rakes and one turned from it are three different walls.
 *
 *   OzoneBuildings.GLSL            vec3 facade(colour, where, inout normal, view, part, info); sets bkAO, bkSun, bkGlass, bkRefl.
 *                                  The host shader supplies: float noise(vec2), hash(vec2), mgVis (midground.js), vec3 sky(vec3),
 *                                  vec3 glow, float night, commerce, bool city, vec3 uSunDir.
 *   OzoneBuildings.load(gl, then, seed)  the photographs in a context: { color, normal, on, avg }; seed: whose pictures hang there (cityart.js)
 *   OzoneBuildings.bind(gl, program, M, unit)   on two texture units from `unit`
 *   OzoneBuildings.SKIN            the props' materials (cityprops.js): part = 10 + SKIN.x
 * Parts 33 to 38 (thatch, limewash, field stone, timber, tiles, leaded glass: 4.14) are drawn by ruralkit.js's, likewise.
 * Parts 7, 8 and 9 (glass, concrete, planted roofs: 4.7) are drawn by buildforms.js's shaders, which are put in here. */
(function (root) {
  'use strict';
  // The layers, in the shader's order: [file, metres one picture spans].
  const LAYERS = [['siding', 1.44], ['shakes', 2.8], ['brick', 1.15], ['plaster', 2.2], ['concrete', 2.7], ['stone', 2.3], ['metal', 2.7], ['shingle', 4.4], ['clay', 2.5], ['slate', 2.2], ['flatroof', 2.4], ['paving', 3.2]];
  const ART = 13, SIGNS = LAYERS.length, N = LAYERS.length + 3 + ART; // after the photographs: the signs, the graffiti, the advertisements, and the sheets of cityart.js (3 …)
  const SKIN = { paint: 0, wood: 1, concrete: 2, corrugated: 3, brick: 4, steel: 5, mesh: 6, sign: 7, water: 8, glass: 9, gravel: 10, lamp: 11, wire: 12, asphalt: 13, poster: 14, stone: 15, slate: 16, plaster: 17, enamel: 18, canvas: 19, rubber: 20, smoked: 21, moulded: 22,
    thatch: 23, daub: 24, masonry: 25, timber: 26, tile: 27, pane: 28 }; // 23 on: the country's (ruralkit.js, whose shaders are put in here)
  const fl = (x) => { const s = String(+x.toFixed(5)); return s.indexOf('.') < 0 ? s + '.' : s; };
  const GLSL = `
  uniform highp sampler2DArray uBC,uBN;uniform vec3 uBAvg[${N}];uniform float bkOn;
  const float BK_SIZE[${N}]=float[${N}](${LAYERS.map((l) => fl(1 / l[1])).join(',')},${Array(3 + ART).fill('1.').join(',')});
  vec3 bkWall=vec3(0.); // (4.9) a house's wall, as osm.js lays it out (its walls): the host sets it before facade(); 0: none, the windows on the world's own grid
  float bkAO=1.,bkSun=1.,bkGlass=0.;vec3 bkRefl=vec3(0.); // hollows, sun kept off, how much of a mirror this is, and what it mirrors
  // Per-fragment finish. Negative roughness leaves signs, vegetation and water alone.
  float bkRough=-1.,bkMetal=0.;
  // Broad sky/ground radiance for rough surfaces, GGX for direct sun. Work in
  // linear light before the host applies fog, exposure and the glazing pass.
  vec3 bkFinish(vec3 diffuse,vec3 base,vec3 n,vec3 V,vec3 L,vec3 sunlight,vec3 ambient,float shadow){
    if(bkRough<0.||bkGlass>.0)return diffuse;
    float nv=clamp(dot(n,V),.001,1.),nl=max(dot(n,L),0.);
    vec3 h=V+L;h*=inversesqrt(max(dot(h,h),1e-6));
    float nh=clamp(dot(n,h),0.,1.),vh=clamp(dot(V,h),0.,1.);
    float r=bkRough,a2=r*r*r*r,k=(r+1.)*(r+1.)*.125;
    float d=nh*nh*(a2-1.)+1.;
    float spec=a2*nl/(4.*d*d*mix(nv,1.,k)*mix(nl,1.,k));
    vec3 f0=mix(vec3(.04),clamp(base,.12,.8),bkMetal);
    vec3 F=mix(f0,vec3(1.),pow(1.-vh,5.));
    vec3 envF=mix(f0,max(f0,vec3(1.-r)),pow(1.-nv,5.));
    float y=reflect(-V,n).y;
    vec3 env=mix(vec3(.24,.21,.19),vec3(1.15,1.28,1.48),smoothstep(-r,r,y))*ambient;
    return diffuse*(1.-bkMetal)*(1.-envF)+env*envF*bkAO+sunlight*shadow*F*(spec/(1.+spec*.42));
  }
  // A photographed surface over a colour: at (along, up) in metres, T and B the two ways along the surface, n its normal (turned
  // by the relief), hue how far the photograph's own colours show. Its brightness is about its mean, so the colour asked for stays.
  vec3 skin(vec3 c,float l,vec2 at,vec3 T,vec3 B,inout vec3 n,float hue){
    float s=BK_SIZE[int(l)];vec2 u=vec2(at.x,-at.y)*s;vec4 t=texture(uBC,vec3(u,l));vec3 av=uBAvg[int(l)];
    float fp=max(length(dFdx(at)),length(dFdy(at))),near=1.-smoothstep(.02,.16,fp);
    vec3 r=t.rgb/av,q=mix(vec3(dot(t.rgb,vec3(.3,.59,.11))/dot(av,vec3(.3,.59,.11))),r,hue);
    if(l>1.5&&l<2.5){float mortar=1.-smoothstep(.2,.42,t.a);q=mix(q,(vec3(.62,.59,.53)/max(c,.05))*mix(.85,1.1,t.r),mortar*.85);}
    // The blue channel stores height. Use it for cavity occlusion and
    // exposed peaks, never as the Z component of a unit normal.
    bool sheet=l==6.,board=l==0.,castWall=l==4.;
    bkRough=sheet?.49:board?.58:castWall?.84:.76;
    bkMetal=sheet?.38:0.;
    bkRough=clamp(bkRough+near*(.5-t.a)*.18+.12*(1.-near),.3,.95);
    if(near>0.){vec3 m=texture(uBN,vec3(u,l)).xyz;vec2 g=(m.xy*2.-1.)*(castWall?1.85:sheet?.94:1.25)*near;n=normalize(n+T*g.x+B*g.y);bkAO*=mix(1.,.62+.38*smoothstep(0.,.5,t.a),near);}
    // Break up repeated paint and aggregate without shifting laps or form joints.
    if(near>0.&&(board||castWall)){
      vec2 scale=board?vec2(1.7,48.):vec2(36.);
      float detail=(noise(at*scale)-.5)*(1.-smoothstep(.006,.025,fp));
      float wear=noise(at*(board?vec2(.45,4.):vec2(1.3,.7)))-.5;
      q*=1.+near*(.10*wear+.12*detail);
      bkRough+=near*(.08*wear+.06*detail);
    }
    return c*q;
  }
  ${'@FACADE@'}`;
  const PROPS = `
  // STREET FURNITURE AND WORKS (cityprops.js): laid on by whichever way each face looks. info: a glow, a gloss, a scale; a sign's
  // picture is at info.xy.
  vec3 propSkin(vec3 c,vec3 p,inout vec3 n,vec3 view,float k,vec3 info){
    //@RURAL@
    // Moulded polyethylene. info.z distinguishes the door from a wall.
    if(k>21.5 && k<22.5){
      vec2 q=info.xy;
      float door=step(2.,info.z), seed=info.z-door*2.;
      float fp=max(length(dFdx(q)),length(dFdy(q)));
      float vis=1.-smoothstep(.008,.06,fp);
      float band=abs(q.x)-mix(.422,.325,door);
      float vent=1.-smoothstep(0.,.012,max(band,abs(q.y-1.89)-.084));
      float slat=sin(q.y*137.);
      float rib=sin(q.x*41.);
      float body=1.-smoothstep(0.,.022,max(band,abs(q.y-.986)-.739));
      float grime=noise(q*vec2(11.,1.7)+seed*19.);
      float mud=1.-smoothstep(.12,.49,q.y-.14*grime);
      float grain=vis*(noise(q*93.)-.5);
      c*=.92+.11*grime+.075*grain+.088*body*vis*rib;
      c*=1.-vent*(.56+.34*vis*slat);
      c=mix(c,vec3(.19,.14,.096),mud*(.21+.32*grime));
      bkRough=.39+.25*mud+.17*grain;
      return c;
    }
    // Washer porthole or oven door. Bend the reflected ray across the
    // porthole and shade the interior separately from the outer glass.
    if(k>20.5 && k<21.5){
      vec2 q=info.xy;
      float r=info.z>.5?length(q):max(abs(q.x),abs(q.y));
      vec3 right=normalize(cross(vec3(0.,1.,0.),n)+vec3(1e-6,0.,0.));
      vec3 lens=normalize(n+info.z*.34*(right*q.x+cross(n,right)*q.y));
      vec3 ray=reflect(-view,lens);
      float edge=smoothstep(.78,.99,r);
      bkGlass=(.14+.62*pow(clamp(1.-abs(dot(view,lens)),0.,1.),4.))*(1.-edge*.8);
      bkRefl=sky(normalize(vec3(ray.x,max(.03,ray.y),ray.z)))*mix(.26,1.,smoothstep(-.14,.08,ray.y));
      float seal=info.z*smoothstep(.55,.68,r)*(1.-smoothstep(.72,.8,r));
      return c*(1.-edge*.64)+vec3(.125,.135,.14)*seal;
    }
    // Yard props carry local metre coordinates and a stable wear seed.
    if(k>17.5 && k<20.5){
      vec2 uv=info.xy;
      float fp=max(length(dFdx(uv)),length(dFdy(uv)));
      float fine=1.-smoothstep(.002,.015,fp),age=info.z;
      float dirt=noise(uv*5.+age*29.);
      float grain=fine>0.?fine*(noise(uv*66.)-.5):0.;
      if(k<18.5){
        float worn=smoothstep(.18,.75,age);
        float runs=noise(uv*vec2(38.,2.4)+age*17.);
        float chip=smoothstep(.69,.89,dirt+grain*.31)*worn;
        float oxide=smoothstep(.55,.8,dirt+.25*(runs-.5))*worn;
        c=mix(c,vec3(.49,.225,.076),oxide*.46);
        c*=1.-.22*worn*smoothstep(.61,.88,runs);
        c=mix(c*(.94+.08*dirt+.055*grain),vec3(.32,.17,.085),chip*.74);
        bkRough=.31+.16*dirt+.34*chip;
      }else if(k<19.5){
        vec2 weave=sin(uv*840.);
        float visible=1.-smoothstep(.001,.004,fp);
        c*=.91+.13*dirt+.16*grain+.064*visible*(weave.x+weave.y);
        float blotch=smoothstep(.54,.84,dirt+.11*grain)*age;
        c=mix(c,c*vec3(.56,.47,.34),blotch);
        c+=vec3(.063,.058,.044)*age*(1.-dirt);
        bkRough=.89;
      }else{
        c=c*(.92+.19*dirt)+vec3(.027,.024,.02)*smoothstep(.39,.8,dirt+grain*.3);
        float crack=abs(noise(uv*vec2(17.,51.)+age*7.)-.51);
        c*=1.-fine*age*.45*(1.-smoothstep(.008,.044,crack));
        bkRough=.73+.14*dirt;
      }
      return c;
    }
    vec3 wn=n;vec2 t2=abs(n.y)>.9?vec2(1.,0.):normalize(vec2(-n.z,n.x));vec3 T=vec3(t2.x,0.,t2.y),B=abs(n.y)>.9?vec3(0.,0.,-1.):normalize(cross(n,T));if(B.y<0.)B=-B;
    vec2 at=abs(n.y)>.9?p.xz*vec2(1.,-1.):vec2(dot(p.xz,t2),p.y);float grime=noise(at*2.1+7.)*.6+noise(at*9.)*.4,fre=pow(1.-abs(dot(n,view)),4.);
    if(k<.5){c*=.88+.2*grime;bkGlass=info.y*(.07+.5*fre);bkRefl=sky(reflect(-view,n)*vec3(1.,sign(reflect(-view,n).y),1.));if(info.x>0.)glow+=c*info.x*night;}
    else if(k<1.5){if(bkOn>.5)c=skin(c,0.,at.yx*vec2(1.,1.),B,T,n,.4);c*=.86+.22*grime;}
    else if(k<2.5){if(bkOn>.5)c=skin(c,4.,at,T,B,n,.4);c*=(.86+.2*grime)*(1.-.2*smoothstep(.55,.8,noise(vec2(at.x*1.3,at.y*.12))));}
    else if(k<3.5){if(bkOn>.5)c=skin(c,6.,at,T,B,n,.3);c*=.86+.22*grime;if(bkOn<.5){bkRough=.49;bkMetal=.38;}
      float oxide=smoothstep(.62,.86,noise(vec2(at.x*1.1,at.y*.3)))*clamp(info.z,0.,1.);
      c=mix(c,vec3(.36,.2,.12),.5*oxide);bkMetal*=1.-oxide;bkRough=mix(bkRough,.87,oxide);
#ifndef BK_LINEAR_FINISH
      bkGlass=(.06+.25*fre)*(1.-oxide);bkRefl=sky(vec3(n.x,.3,n.z));
#endif
    }
    else if(k<4.5){if(bkOn>.5)c=skin(c,2.,at,T,B,n,.6);c*=(.84+.24*grime)*(1.-.3*smoothstep(.5,.8,noise(vec2(at.x*1.6,at.y*.05))));}
    else if(k<5.5){c*=.91+.10*grime;
      // Fine brushed variation fades before individual scratches alias.
      float closeUp=1.-smoothstep(.005,.04,max(fwidth(at.x),fwidth(at.y)));
      float brush=(noise(at*vec2(2.,78.))-.5)*closeUp;
      c*=1.+.09*brush;
      bkRough=.42+.18*grime+.10*brush;bkMetal=.72;
#ifndef BK_LINEAR_FINISH
      bkGlass=.1+.4*fre;bkRefl=sky(vec3(n.x,.35,n.z));
#endif
    }
    else if(k<6.5){ // chain link: open diamonds near, a thin screen far off
      vec2 q=vec2(at.x+at.y,at.x-at.y)/.075;vec2 w=fwidth(q),e=abs(fract(q)-.5);float line=max(smoothstep(.5-.09-w.x,.5-.04,e.x),smoothstep(.5-.09-w.y,.5-.04,e.y));
      if(line<.45||max(w.x,w.y)>.55)discard;c*=.9;} // past where its wires can be told apart, only its posts and rails
    else if(k<7.5){vec4 s=texture(uBC,vec3(info.xy,${fl(SIGNS)}));if(bkOn>.5){if(s.a<.45)discard;c=dot(n,view)*info.z>0.||info.z==0.?s.rgb:vec3(.55,.56,.57);}c*=.93+.1*grime;glow+=c*.12*night;}
    else if(k<8.5){ // a lagoon: dark, still, a little wind on it
      vec2 q=p.xz*.9;vec3 wv=normalize(vec3((noise(q+info.xx)-.5)*.07,1.,(noise(q*1.3-info.xx+9.)-.5)*.07));vec3 r=reflect(-view,wv);n=wv;c*=.85+.3*noise(p.xz*.12);bkGlass=.08+.8*pow(1.-max(dot(wv,view),0.),4.);bkRefl=sky(vec3(r.x,abs(r.y),r.z));}
    else if(k<9.5){c*=.6;bkGlass=.3+.6*fre;bkRefl=sky(reflect(-view,n)*vec3(1.,sign(reflect(-view,n).y),1.));glow+=vec3(1.,.8,.5)*info.x*night;}
    else if(k<10.5){if(bkOn>.5)c=skin(c,10.,p.xz*1.7,vec3(1.,0.,0.),vec3(0.,0.,-1.),n,.4);c*=.91+.10*grime;}
    else if(k<11.5){glow+=c*info.x*(.3+night)*(info.y>0.?step(.5,fract(info.z*.7+bkClock*info.y)):1.);}
    else if(k>16.5){if(bkOn>.5)c=skin(c,3.,at,T,B,n,.3);c*=(.84+.2*grime)*(1.-.25*smoothstep(.5,.8,noise(vec2(at.x*1.5,at.y*.12))));}
    else if(k>15.5){if(bkOn>.5)c=skin(c,9.,at*1.2,T,B,n,.25);c*=.84+.26*grime;c=mix(c,c*vec3(.72,.78,.66),smoothstep(.5,.8,noise(vec2(at.x*1.7,at.y*.2)+3.)));}
    else if(k>14.5){ // dressed stone in courses, rain-washed and sooty by turns
      vec2 s=vec2(1.15,.52),q=at/s;if(abs(n.y)<.9)q.x+=.5*mod(floor(q.y),2.);vec2 e=floor(q),f=abs(fract(q)-.5)*s;float fp=max(length(dFdx(at)),length(dFdy(at)));if(bkOn>.5)c=skin(c,5.,at+hash(e)*3.,T,B,n,.4);c*=.86+.22*hash(e+.5);
      c*=1.-.42*max(smoothstep(.5*s.x-.012-fp,.5*s.x-.004,f.x),smoothstep(.5*s.y-.012-fp,.5*s.y-.004,f.y))*mgVis(.4,fp);c*=(.88+.2*grime)*(1.-.34*smoothstep(.48,.82,noise(vec2(at.x*.9,at.y*.1)+5.)));}
    else if(k>13.5){ // paint on a wall, or an advertisement: the picture at info.xy of the sheet info.z; the paint takes the wall's own dirt
      vec4 s=texture(uBC,vec3(info.xy,${fl(SIGNS)}+info.z));if((info.z<1.5||info.z>14.5)&&(bkOn<.5||s.a<.42))discard;c=bkOn>.5?s.rgb*(info.z<1.5?.62+.42*grime:.93+.1*grime):vec3(.5);if(info.z>1.5)glow+=c*.55*night;}
    else if(k>12.5){ // a street: worn asphalt, cracked in places, its gutters (info: m in from the edge, m across, half its width)
      float fp=max(fwidth(p.x),fwidth(p.z)),a=noise(p.xz*.045+7.),w=noise(p.xz*.9);if(bkOn>.5)c=skin(c,10.,p.xz*1.9,vec3(1.,0.,0.),vec3(0.,0.,-1.),n,.3);
      c*=.93+.14*w;vec2 cw=p.xz+.8*vec2(noise(p.xz*1.3),noise(p.zx*1.3+7.))+.16*vec2(noise(p.xz*6.1+3.),noise(p.zx*6.1));float cn=noise(cw*.42)-.5,cm=abs(cn)*fp/max(length(vec2(dFdx(cn),dFdy(cn))),1e-5);c*=1.-.38*(1.-smoothstep(.006,.022+fp*.6,cm))*smoothstep(.5,.64,a)*mgVis(.35,fp); // cm: metres to the crack
      float q=info.x;c*=1.-.07*(exp(-pow((q-1.05)/.35,2.))+exp(-pow((q-2.75)/.35,2.)))-.12*exp(-pow((q-1.9)/.25,2.))*noise(p.xz*.6);
    }
    return c;
  }
  float seam(float x,float spacing,float width){
    float f=abs(fract(x/spacing+.5)-.5)*spacing;
    float aa=max(.001,fwidth(x));
    return (1.-smoothstep(width,width+aa,f))*mgVis(spacing,aa);
  }
  // WHAT IS BEHIND THE GLASS (3.5): a room, worked out from where one looks in and at what slant, with nothing built. o: where the
  // look goes through the pane, metres from the middle of the room; w its width, y0 to y1 floor to ceiling, far its depth; d the
  // look, along the wall, up, and in; s which room. shop: shelves of goods. a: how much of the lamp's light falls there.
  vec4 roomIn(vec2 o,float w,float y0,float y1,float far,vec3 d,vec2 s,float shop){
    d.z=max(d.z,.02);float tx=((d.x>0.?.5:-.5)*w-o.x)/(abs(d.x)<1e-4?1e-4:d.x),ty=((d.y>0.?y1:y0)-o.y)/(abs(d.y)<1e-4?1e-4:d.y),tz=far/d.z,t=min(tz,min(tx,ty));
    vec3 q=vec3(o,0.)+d*t;float h1=hash(s*1.7+3.),h2=hash(s*2.3+11.),h=q.y-y0;
    vec3 wall=h1<.3?vec3(.74,.7,.6):h1<.5?vec3(.5,.6,.56):h1<.68?vec3(.62,.44,.36):h1<.84?vec3(.44,.52,.62):vec3(.8,.79,.76),k=wall;
    if(ty<=t+1e-4)k=d.y>0.?vec3(.8):mix(vec3(.4,.27,.16),vec3(.36,.36,.38),step(.6,h2))*(.86+.2*step(.5,fract(q.x*2.8+.5*step(.5,fract(q.z*.7)))));
    else if(tz<=t+1e-4){
      if(shop>.5){float sh=floor(h/.42),b=floor(q.x/.16+hash(vec2(sh,h1))*9.);vec3 g=.25+.6*vec3(hash(vec2(b,sh)+s),hash(vec2(b,sh+7.)+s),hash(vec2(b+5.,sh)+s));float in1=step(fract(h/.42),.35+.55*hash(vec2(b,sh+3.)))*step(h,2.1);k=mix(k*.55,g,in1);k=mix(k,vec3(.3,.22,.14),step(.93,fract(h/.42))*step(h,2.2));}
      else{ // a door, or a picture, and what stands along the wall
        float at=(h2-.5)*w*.5;k=mix(k,k*.45+vec3(.1,.07,.04),step(abs(q.x-at),.42)*step(h,2.05));
        float b=floor(q.x/.7+h1*5.),top=.35+1.35*hash(vec2(b,h2*9.));k=mix(k,vec3(.26,.18,.12)*(.6+.9*hash(vec2(b,h1))),step(h,top)*step(.35,hash(vec2(b*3.,h2)))*step(.42,abs(q.x-at)));
        vec2 f=abs(vec2(q.x+at*1.3,h-1.75));k=mix(k,vec3(hash(s+1.),hash(s+2.),hash(s+4.))*.7,step(f.x,.36)*step(f.y,.26));}
    }else k*=.8;
    float corner=smoothstep(0.,.5,min(min(.5*w-abs(q.x),far-q.z+.12),min(h,y1-q.y)+.1));
    return vec4(k*(.72+.28*corner),1./(1.+.22*dot(q-vec3(0.,y1-.5,far*.5),q-vec3(0.,y1-.5,far*.5)))*(.6+.4*corner));
  }
  vec3 facade(vec3 c,vec3 p,inout vec3 n,vec3 view,float part,vec3 info){
    bkAO=1.;bkSun=1.;bkGlass=0.;bkRefl=vec3(0.);
    if(part>9.5)return propSkin(c,p,n,view,part-10.,info);
    // An empty building (citywear.js) carries 64 with its material, and a ruin 128.
    float gone=floor(info.z/64.+.01);info.z-=64.*gone;
    vec3 wn=n;
    vec2 tan2=abs(n.y)>.98?vec2(1.,0.):normalize(vec2(-n.z,n.x)+vec2(1e-6));
    float along=dot(p.xz,tan2);
    float fam=floor(info.z/8.+.01);
    float up=p.y-info.x,seed=floor(info.y*4096.+.5)/4096.,mat=info.z-8.*fam;
    float age=noise(vec2(along*.38,p.y*.51));
    vec3 stone=mix(vec3(.84,.82,.76),c*1.12,.25);
    if(part<.5){
      // The wall's own stuff, photographed: clapboard, shakes, brick, stucco or concrete (stone on the classical), metal, and
      // under a shop's sign, brick. Its relief turns the normal, so each course and joint takes the light from where it is.
      float layer=mat<.5?0.:mat<1.5?1.:mat<2.5?2.:mat<3.5?(fam>3.5&&fam<4.5?4.:fam>.5&&fam<1.5||fam>2.5&&fam<3.5?5.:3.):mat<4.5?6.:2.;
      vec2 at=vec2(along+seed*37.,up+seed*3.);
      if(mat>1.5&&mat<2.5&&bkOn>.5)c=mix(c,vec3(.60,.38,.29)*(.75+.5*seed),step(c.r,c.b)*.75+.2); // brick is seldom painted blue
      if(bkOn>.5)c=skin(c,layer,at,vec3(tan2.x,0.,tan2.y),vec3(0.,1.,0.),n,layer<3.5&&layer>2.5||layer>3.5&&layer<4.5?.25:.55);
      else if(mat<.5)c*=1.-.16*seam(up,.18,.012);
      else if(mat<2.5&&mat>1.5)c*=1.-.2*max(seam(along+.115*mod(floor(up/.075),2.),.23,.005),seam(up,.075,.005));
      // Weather: rain streaks from the eaves and sills, damp and dirt at the foot, a little unevenness of age.
      float streak=noise(vec2(along*2.3,up*.22+seed*9.));
      // Close by: rust and soot run down from here and there, the splash of the street along the foot, and where it has been mended.
      {float fp=max(fwidth(along),fwidth(up)),nr=mgVis(.7,fp);if(nr>.01){float run=noise(vec2(along*5.1+seed*40.,floor(up/3.5)*3.1)),dn=fract(up/3.5),drip=smoothstep(.7,.9,run)*smoothstep(.0,.75,dn)*(.6+.4*noise(vec2(along*23.,up*1.7)));
        c*=1.-.2*drip*nr;float foot=(1.-smoothstep(.05,.42+.3*noise(vec2(along*3.3,seed*9.)),up));c=mix(c,c*vec3(.6,.57,.5)+vec3(.02,.018,.012),foot*.62*nr);
        c=mix(c,c*vec3(.74,.86,.66),smoothstep(.62,.84,noise(vec2(along*1.3+4.,up*.8)))*(1.-smoothstep(.2,1.7,up))*.6*nr);
        if(mat>2.5&&mat<3.5||mat>1.5&&mat<2.5&&seed>.5){vec2 pc=floor(vec2(along,up)/vec2(1.9,1.3)+seed*5.);vec2 pf=abs(fract(vec2(along,up)/vec2(1.9,1.3)+seed*5.)-.5);float pw=step(.9,hash(pc+seed))*step(pf.x+.05*noise(vec2(up*9.,1.)),.36)*step(pf.y+.05*noise(vec2(along*9.,3.)),.34);c=mix(c,c*1.1+vec3(.035),pw*.8*nr);}
        c*=1.+(.12*noise(vec2(along,up)*13.)-.06)*nr;}}
      c*=(.88+.17*age)*(1.-.09*smoothstep(.55,.85,streak))*(1.-.16*(1.-smoothstep(0.,1.1,up))*(.5+noise(vec2(along*1.7,2.))));
      bool house=mat<1.5;
      float bay=house?2.7:mat>3.5&&fam<.5?6.:fam>6.5?4.2:3.2;
      float storey=house?2.8:3.5;
      vec2 cell=vec2(floor(along/bay+seed*7.),floor(up/storey));
      vec2 uv=vec2(fract(along/bay+seed*7.)-.5,fract(up/storey)-.59);
      vec2 a=abs(uv);
      vec2 inset=vec2(house?.15:.28,.215);
      float omitK=.14,frameW=.022;
      if(fam>.5&&fam<1.5){inset=vec2(.17,.27);}
      else if(fam<2.5&&fam>.5){inset=vec2(.2,.25);}
      else if(fam<3.5&&fam>.5){inset=vec2(.21,.3);omitK=0.;}
      else if(fam<4.5&&fam>.5){inset=vec2(.5,.3);omitK=0.;frameW=0.;}
      else if(fam<5.5&&fam>.5){inset=vec2(.15,.23);}
      else if(fam<6.5&&fam>.5){inset=vec2(.22,.22);frameW=.04;}
      else if(fam>6.5){inset=vec2(.33,.3);omitK=.06;}
      /* (4.9) A HOUSE'S WALL IN BAYS OF ITS OWN (bkWall, from osm.js). The bays are set out from the wall's middle, clear of its
         corners by 0.8 m, each as wide as the wall allows (about 2.5 m); every floor's windows stand on the same centrelines; a row
         that would not clear the eaves is left out; in a gable one smaller window on its centreline, where the triangle has room
         for it and its trim, and none where it has not. The street wall has a door: in the middle bay, or the first of two. */
      float laid=1.,doorAt=0.;bool own=house&&bkWall.y<-.1;
      if(own){
        float hl=-bkWall.y,wtop=floor(bkWall.z)/50.,fr=fract(bkWall.z),hasDoor=step(.5,fr),grise=(fr-hasDoor*.5)*64.;
        float mid=along-bkWall.x;if(abs(mid)>hl+.05)mid=-along-bkWall.x; // a host that turns a back face's normal round turns along with it
        float usable=2.*hl-1.6,nb=max(1.,floor(usable/2.5+.3)),s=mid+usable*.5,row=floor(up/storey);
        bay=max(usable,.1)/nb;inset=vec2(.46/bay,.26);frameW=.09/bay;omitK=.04;
        float col=clamp(floor(s/bay),0.,nb-1.),dcol=mod(nb,2.)>.5?floor(nb*.5):0.;
        cell=vec2(col+floor(bkWall.x*3.)*17.,row);uv.x=s/bay-col-.5;
        // under the eaves; in a gable wall, under the roof's line over that bay
        float xc=abs((col+.5)*bay-usable*.5),roofAt=wtop+(grise>.3?grise*(1.-(xc+.46+.3)/hl):0.);
        laid=step(1.5,usable)*step(0.,s)*step(s,usable)*step((row+.59+inset.y)*storey+.38,max(wtop,roofAt));
        doorAt=hasDoor*step(abs(col-dcol),.1)*step(row,.5)*step(2.2,usable)*step(0.,s)*step(s,usable);laid*=1.-doorAt;
        if(laid<.5&&doorAt<.5&&grise>.3&&up>wtop-.2){
          float x0=mod(nb,2.)>.5?0.:bay*.5,r0=wtop+grise*(1.-(x0+.76)/hl),rm=floor((max(wtop,r0)-.38)/storey-.59-.26); // the highest row that stands in the bay nearest the middle
          float ah=min(.5,grise*.17),aw=ah*.72,ay=max(wtop+max(.3,grise*.1),(rm+.85)*storey+.55)+ah;
          float ok=step(aw+.32,hl*(1.-(ay+ah+.22-wtop)/grise))*step(.28,ah);
          uv=vec2(mid/bay,(up-ay)/storey);inset=vec2(aw/bay,ah/storey);frameW=.07/bay;cell=vec2(77.+floor(bkWall.x*3.),9.);
          laid=ok*step(abs(uv.x),.5)*step(abs(uv.y),.5);
        }
        a=abs(uv);
      }
      // Victorian upper windows: round-headed.
      float archTop=inset.y;
      if(fam>1.5&&fam<2.5&&up>storey)archTop=inset.y-inset.x*bay/storey*(1.-sqrt(max(0.,1.-uv.x*uv.x/(inset.x*inset.x))));
      float omit=step(omitK,hash(cell+seed));if(own)omit*=laid;
      float opening=step(a.x,inset.x)*step(-inset.y,uv.y)*step(uv.y,archTop)*step(.1,up)*omit;
      float frame=step(a.x,inset.x+frameW)*step(-inset.y-frameW,uv.y)*step(uv.y,archTop+frameW)*step(.1,up)*omit*step(.001,frameW);
      // Set into the wall: the glass shifted against the view by the reveal's depth; between them, the reveal in shade.
      float facing=max(.3,dot(wn,view)),depth=fam>3.5&&fam<4.5?.05:.16;
      vec2 shift=vec2(dot(view.xz,tan2)/bay,view.y/storey)*depth/facing;
      vec2 g=uv-shift;
      float glass=step(abs(g.x),inset.x)*step(-inset.y,g.y)*step(g.y,archTop)*opening;
      float sash=max(1.-smoothstep(.006,.013,a.x),1.-smoothstep(.008,.017,a.y));
      if(fam>6.5)sash=max(1.-smoothstep(.012,.022,abs(fract(g.x*5.+.5)-.5)/5.),1.-smoothstep(.012,.022,abs(fract(g.y*5.)-.5)/5.)); // many panes
      if(fam>3.5&&fam<4.5)sash=1.-smoothstep(.006,.014,.5-a.x); // mullions at the bay lines
      float wavy=(hash(cell+seed*7.)-.5)*.05; // each pane hangs a hair out of true, so no two windows mirror quite the same sky
      vec3 mirror=reflect(-view,normalize(wn+wavy*vec3(tan2.x,.6,tan2.y)));
      vec3 seenIn=sky(normalize(vec3(mirror.x,max(mirror.y,.03),mirror.z)))*mix(.36,1.,smoothstep(-.09,.06,mirror.y));
      float clear=.34+.5*pow(1.-abs(dot(wn,view)),3.);
      vec3 inside=vec3(.085,.095,.105)+.3*step(.6,hash(cell+seed*2.))*vec3(1.,.95,.84)*smoothstep(-.02,.0,g.y-inset.y*(hash(cell*3.+seed)*1.4-.8)); // blinds drawn in some
      // Near enough to see in: a room behind each window, its blind or its curtains; by day only what the window lets in.
      vec3 look=vec3(-dot(view.xz,tan2),-view.y,dot(view,wn));float peep=gone<.5?mgVis(bay*.5,max(fwidth(along),fwidth(up))):0.,lampOn=.25;
      if(peep>.01){vec2 me=cell+seed*31.;vec4 room=roomIn(vec2(g.x*bay,g.y*storey),bay,-.59*storey+.06,.41*storey-.1,3.2+2.4*hash(me+5.),look,me,0.);
        float blind=step(.6,hash(cell+seed*2.))*smoothstep(-.02,.0,g.y-inset.y*(hash(cell*3.+seed)*1.4-.8)),cw=inset.x*(.2+.35*hash(me+8.)),drape=step(.45,hash(me+7.))*(1.-blind)*step(inset.x-cw,abs(g.x))*(house||fam>4.5&&fam<5.5?1.:0.);
        vec3 cloth=mix(vec3(.62,.58,.5),vec3(hash(me+1.),hash(me+2.),hash(me+3.))*.6+.1,.6)*(.72+.28*sin(g.x*bay*46.));
        vec3 see=room.rgb*(.4+.42*smoothstep(.15,.8,room.a));see=mix(see,vec3(.5,.48,.42)*(.8+.2*step(.5,fract(g.y*storey/.05))),blind);see=mix(see,cloth*.6,drape);
        inside=mix(inside,see,peep);clear=mix(clear,.085+.85*pow(clamp(1.-abs(dot(wn,view)),0.,1.),4.),peep);lampOn=mix(.25,mix(mix(room.a*1.25,.4,blind),.22,drape)*dot(room.rgb,vec3(.45)),peep);}
      vec3 reflection=inside;
      vec3 trimC=fam>.5?stone:vec3(.78,.77,.71);
      if(fam>5.5&&fam<6.5)trimC=vec3(.93,.93,.9);
      if(fam>3.5&&fam<4.5){
        // Modern: floor bands between the ribbons of glass.
        c=mix(c,c*.82+vec3(.04),1.-step(a.y,inset.y+.06));
      }else if(fam>2.5&&fam<3.5&&up>storey){
        // Art Deco: piers between the bays, dark spandrels between the windows.
        float pier=step(inset.x+.08,a.x);
        c=mix(c,stone*(.95+.1*age),pier);
        c=mix(c,c*.55+vec3(.02,.025,.03),step(a.x,inset.x)*(1.-step(a.y,inset.y))*(1.-pier));
      }
      if(fam>.5&&fam<2.5||fam>4.5&&fam<5.5){
        // A string course at each floor above the ground, a lintel over and a sill under each window.
        float f=fract(up/storey)*storey;
        c=mix(c,stone,step(storey*.9,up)*(1.-step(.24,f))*step(.02,f)*(fam<4.5?1.:.6));
        float lintel=step(a.x,inset.x+.06)*step(archTop+frameW,uv.y)*step(uv.y,archTop+frameW+.07)*step(storey,up)*omit;
        float sill=step(a.x,inset.x+.05)*step(-inset.y-frameW-.035,uv.y)*step(uv.y,-inset.y-frameW)*step(.1,up)*omit;
        c=mix(c,stone*.96,max(lintel*(fam<4.5?1.:0.),sill));
      }
      if(fam>4.5&&fam<5.5&&up>storey*.9){
        // Shutters either side of each window, in one of three colours, with slats.
        float sw=step(inset.x+frameW,a.x)*step(a.x,2.*inset.x+frameW)*step(-inset.y,uv.y)*step(uv.y,inset.y)*omit;
        vec3 sc=hash(vec2(seed*5.,1.))<.4?vec3(.22,.38,.28):hash(vec2(seed*5.,2.))<.5?vec3(.25,.38,.52):vec3(.48,.32,.2);
        c=mix(c,sc*(.85+.2*step(.5,fract(uv.y*storey/.06))),sw);
      }
      c=mix(c,trimC,frame*(1.-opening));
      if(own){ // a head casing with its drip cap over the window, a sill standing out under it
        float hd=step(a.x,inset.x+frameW+.012)*step(archTop+frameW,uv.y)*step(uv.y,archTop+frameW+.016)*omit,sl=step(a.x,inset.x+frameW+.02)*step(-inset.y-frameW-.02,uv.y)*step(uv.y,-inset.y-frameW+.006)*omit;
        c=mix(c,trimC*.86,hd);c=mix(c,trimC*1.04,sl);
      }
      // THE SUN ON IT. The opening's own head and jamb keep the sun off the glass behind them, a course or a sill off the wall
      // below it: worked out from where the sun stands to this wall, so each side of a building is shaded its own way.
      vec3 L=normalize(uSunDir);float ln=dot(L,wn);vec2 slant=vec2(dot(L.xz,tan2)/bay,L.y/storey)/max(ln,.06);
      if(ln>0.){
        vec2 hit=g+slant*depth,blur=max(fwidth(hit),vec2(.004));
        float in1=smoothstep(inset.x+blur.x,inset.x-blur.x,abs(hit.x))*smoothstep(archTop+blur.y,archTop-blur.y,hit.y);
        bkSun=mix(bkSun,in1,opening);
        float drop=min(slant.y*.09,.3),under=-inset.y-frameW-.035;
        bkSun*=1.-.75*step(a.x,inset.x+.05)*step(uv.y,under)*smoothstep(under-drop-.01,under-drop*.6,uv.y)*step(.1,up)*omit*step(.001,frameW);
        if(fam>.5&&fam<2.5&&up>storey*.6)bkSun*=1.-.7*smoothstep(1.-drop*.8-.02,1.-drop*.5,fract(up/storey));
      }
      float rev=opening*(1.-glass);
      if(rev>.5)n=abs(g.x)>inset.x?normalize(vec3(-sign(g.x)*tan2.x,.05,-sign(g.x)*tan2.y)+wn*.15):g.y>0.?normalize(vec3(0.,-1.,0.)+wn*.15):normalize(vec3(0.,1.,0.)+wn*.15); // head, jambs and sill face their own ways
      if(glass+frame+sash*opening>.5){n=wn;bkAO=1.;bkMetal=0.;bkRough=.48;}
      if(rev>.5){bkMetal=0.;bkRough=.78;}
      c=mix(c,trimC*.9,rev);bkAO*=1.-.45*rev;
      float pane=glass*(1.-sash*.93);
      c=mix(c,trimC,glass*sash);
      c=mix(c,reflection,pane);
      bkGlass=pane*clear;bkRefl=seenIn;glow+=inside*.3*pane*peep*(1.-night);
      if(city&&night>0.){
        // Some windows lit after dark: more in houses than in offices, a few in sheds.
        float on=step(hash(cell+seed*3.1+17.),house?.42:mat>3.5?.14:.3);
        glow+=mix(vec3(1.,.76,.45)*.7,mix(vec3(1.,.8,.5),inside*2.6,.45)*lampOn*2.2,peep)*on*glass*(1.-sash*.93)*night*(.55+.45*hash(vec2(seed,cell.y)));
      }
      if(doorAt>.5){ // the door: a painted leaf of panels under a light, in its casing
        float dx=abs(uv.x)*bay,leaf=step(dx,.47)*step(.05,up)*step(up,2.06),cas=step(dx,.6)*step(up,2.2)*(1.-leaf),lite=leaf*step(1.72,up)*step(up,1.98)*step(dx,.36);
        vec3 dc=hash(vec2(seed*3.,4.))<.4?vec3(.15,.21,.3):hash(vec2(seed*5.,8.))<.5?vec3(.4,.12,.1):vec3(.13,.24,.17);
        float pan=step(abs(dx-.235),.15)*(step(abs(up-.55),.33)+step(abs(up-1.3),.3));
        c=mix(c,trimC,cas);c=mix(c,dc*(1.-.22*pan),leaf);c=mix(c,vec3(.09,.1,.11),lite);
        if(leaf+cas>.5){n=wn;bkAO=1.;bkGlass=lite*.4;bkRefl=seenIn;}
      }
      if(city&&mat>4.5&&up>=0.&&up<3.5){
        float u=fract(along/3.4+seed);
        float trim=step(.045,u)*step(u,.955)*step(.24,up)*step(up,2.61);
        vec3 shopIn=vec3(.10,.09,.075);float shopLamp=1.,near2=mgVis(1.4,max(fwidth(along),fwidth(up)));
        if(near2>.01){vec4 room=roomIn(vec2((u-.5)*3.4,up),3.4,.04,3.05,4.6,vec3(-dot(view.xz,tan2),-view.y,dot(view,wn)),vec2(floor(along/3.4+seed),seed*61.),1.);shopIn=mix(shopIn,room.rgb*(.5+.5*smoothstep(.15,.8,room.a)),near2);clear=mix(clear,.12+.62*pow(1.-abs(dot(wn,view)),2.6),near2);shopLamp=mix(1.,.35+1.5*dot(room.rgb,vec3(.4))*(.4+room.a),near2);}
        c=mix(c,shopIn,trim);glow+=shopIn*.5*trim*near2*(1.-night);n=mix(n,wn,trim);bkGlass=max(bkGlass*(1.-trim),trim*clear);bkRefl=seenIn;bkSun=mix(bkSun,1.,trim);
        glow+=mix(vec3(1.,.86,.62),shopIn*2.2,.5*near2)*shopLamp*trim*night*(.25+1.1*commerce)*step(.25,hash(vec2(seed*9.,floor(along/3.4+seed))));
        if(up>2.65)c=mix(vec3(.15,.26,.24),vec3(.68,.31,.14),step(.5,seed));
        if(up>3.28)c*=.66;
      }
      if(gone>.5){
        // Shut up: some windows under plywood, some only holes; the wall washed with soot and damp, its render off in patches.
        float h=hash(cell*1.7+seed*11.),fall=noise(vec2(along*1.1,up*.16+seed*5.));
        bool ground=up<storey&&mat>4.5;float shop=ground?step(.045,fract(along/3.4+seed))*step(fract(along/3.4+seed),.955)*step(.24,up)*step(up,2.61):0.,hole=max(opening,shop);
        if(gone>1.5&&hole>.5)discard;
        glow=vec3(0.);bkSun=mix(bkSun,1.,hole);
        float ply=ground||cell.y<.5?step(h,.8):step(h,.42);
        vec2 b=vec2(fract((ground?along/1.13:g.x*2.+.5)),uv.y);
        vec3 board=vec3(.50,.39,.25)*(.72+.35*noise(vec2(along*1.3,p.y*14.)))*(1.-.5*(1.-step(.02,b.x)))*(.8+.25*hash(cell+3.));
        vec3 dark=vec3(.018)+.03*step(.62,noise(uv*vec2(9.,7.)+cell));
        c=mix(c,ply>.5?board:dark,hole);bkGlass=hole>.5?(ply>.5?0.:.12*step(.55,noise(uv*6.+cell*3.))):0.;if(hole>.5)n=wn;
        float soot=opening<.5&&ply<.5?step(a.x,inset.x+.05)*smoothstep(.62,.3,uv.y)*step(archTop,uv.y):0.;
        c*=1.-.6*soot*step(h,.75)*(1.-hole);
        c*=mix(1.,.55+.45*smoothstep(.62,.35,fall),1.-hole);
        float off=smoothstep(.6,.64,noise(vec2(along,p.y)*.55+seed*17.)+.12*noise(vec2(along,p.y)*5.))*(1.-hole);
        c=mix(c,(mat>1.5&&mat<2.5?vec3(.30,.24,.21):vec3(.42,.27,.21))*(.8+.35*noise(vec2(along,p.y)*7.)),off*.8);
        c=mix(c,vec3(.17,.21,.09),smoothstep(.9,0.,up+.7*noise(vec2(along*1.9,1.)))*.55*(1.-hole));
      }
      c*=1.-.14*(1.-smoothstep(0.,.5,up))-(fam>.5?.1*(1.-step(.42,up)):0.);
    }else if(part<1.5){ // a flat roof: ballast and bitumen, patched, with its puddle stains
      if(bkOn>.5)c=skin(c*1.12,10.,p.xz+seed*31.,vec3(1.,0.,0.),vec3(0.,0.,-1.),n,.5);
      c*=(.84+.2*age)*(1.-.18*smoothstep(.58,.72,noise(p.xz*.21+seed*20.)))*(1.-.1*seam(p.x*tan2.x+p.z*tan2.y,1.9,.02));
    }else if(part<3.5){ // a pitched roof, laid along its own eaves: shingles, clay tiles or slates, or metal in standing seams
      float kind=part>2.5?6.:info.z>1.5?9.:info.z>.5?8.:7.,rise=max(length(n.xz),.05);
      vec3 T=vec3(tan2.x,0.,tan2.y),B=normalize(cross(n,T));if(B.y<0.)B=-B;
      if(bkOn>.5)c=skin(c,kind,vec2(along+seed*11.,p.y/rise),T,B,n,.6);
      else c*=1.-.16*seam(p.y,.11,.009);
      c*=(.84+.24*age)*(1.-.15*smoothstep(.5,.8,noise(vec2(along*.9,p.y*.3+seed*8.))));
    }
    else if(part>5.5){
      // Stone trim: cornices, plinths, corner piers. Quoins on a classical building, coursing on the rest.
      float q=fract(up/.42*.5),side=step(.5,q);
      if(bkOn>.5)c=skin(c,4.,vec2(along,up),vec3(tan2.x,0.,tan2.y),vec3(0.,1.,0.),n,.4);
      c*=.9+.12*hash(floor(vec2(along/.6,up/.42)))-.12*seam(up,.42,.012);
      if(fam>.5&&fam<1.5)c*=.94+.1*side;
      c*=.9+.12*age;
    }
    else{if(bkOn>.5)c=skin(c,part>4.5?2.:4.,vec2(along,p.y),vec3(tan2.x,0.,tan2.y),vec3(0.,1.,0.),n,.4);c*=.82+.2*age;}
    return c;
  }
`;

  /* GRAFFITI AND ADVERTISEMENTS (2.4), painted: two more 512² layers, each of eight pictures twice as wide as high. */
  const posterUV = (i) => { const x = i % 2, y = Math.floor(i / 2) % 4, e = 0.004; return [x / 2 + e, y / 4 + e, (x + 1) / 2 - e, (y + 1) / 4 - e]; };
  function paintGraffiti(g, S) {
    const W = S / 2, H = S / 4, FAT = '"Marker Felt","Chalkboard SE","Arial Rounded MT Bold","Comic Sans MS",Impact,sans-serif', HAND = '"Bradley Hand","Snell Roundhand","Segoe Script","Brush Script MT",cursive';
    g.clearRect(0, 0, S, S); const at = (i, f) => { g.save(); g.beginPath(); g.rect((i % 2) * W, Math.floor(i / 2) * H, W, H); g.clip(); g.translate((i % 2 + .5) * W, (Math.floor(i / 2) + .5) * H); g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; f(); g.restore(); };
    // A piece: fat letters that lean on one another, filled in two colours, outlined twice, on a cloud.
    const piece = (word, a, b, line, cloud) => () => {
      if (cloud) { g.fillStyle = cloud; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse((i - 4) * W * .1, Math.sin(i * 2.1) * H * .1, W * .1, H * .3, 0, 0, 7); g.fill(); } }
      const n = word.length, step = W * .84 / n; g.font = `900 ${H * .72}px ${FAT}`;
      for (const pass of [0, 1, 2]) [...word].forEach((ch, i) => { g.save(); g.translate((i - (n - 1) / 2) * step, Math.sin(i * 1.9 + n) * H * .07); g.rotate(Math.sin(i * 2.7) * .16); g.scale(1.12, 1.1); if (pass === 0) { g.strokeStyle = line[1]; g.lineWidth = H * .2; g.strokeText(ch, H * .03, H * .04); } else if (pass === 1) { g.strokeStyle = line[0]; g.lineWidth = H * .12; g.strokeText(ch, 0, 0); } else { const G = g.createLinearGradient(0, -H * .35, 0, H * .35); G.addColorStop(0, a); G.addColorStop(1, b); g.fillStyle = G; g.fillText(ch, 0, 0); g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(-step * .18, -H * .17, H * .05, H * .025, -.6, 0, 7); g.fill(); } g.restore(); });
    };
    const tag = (word, col, px) => () => { g.rotate(-.07); g.transform(1, 0, -.18, 1, 0, 0); g.font = `700 ${H * px}px ${HAND}`; g.strokeStyle = g.fillStyle = col; g.lineWidth = H * .045; g.strokeText(word, 0, -H * .04); g.fillText(word, 0, -H * .04); g.lineWidth = H * .035; g.beginPath(); g.moveTo(-W * .36, H * .27); g.quadraticCurveTo(0, H * .17, W * .38, H * .24); g.stroke(); for (let i = 0; i < 4; i++) { const x = (-.3 + i * .19) * W; g.lineWidth = H * .02; g.beginPath(); g.moveTo(x, H * .22); g.lineTo(x, H * (.33 + .1 * ((i * 7) % 3) / 2)); g.stroke(); } };
    at(0, piece('RIZO', '#ff4f9a', '#ffb03a', ['#1a1022', '#f3eee2'], '#58c6d9')); at(1, piece('KOMA', '#7cf06a', '#128a8f', ['#0c1613', '#e8e5d8'])); at(2, piece('FOGS', '#dfe6ea', '#7d8ea0', ['#101418', '#d8402c'])); at(3, piece('TIDE', '#48a7ff', '#7a35c9', ['#0c0f22', '#ffe14d'], '#f0633c'));
    at(4, tag('Nemo 63', '#e9ecee', .6)); at(5, tag('gulls rule', '#d12f2a', .52)); at(6, tag('KAZE', '#15161a', .66));
    at(7, () => { // a gull with somebody's sandwich
      g.fillStyle = '#2b7f9c'; g.beginPath(); g.ellipse(0, 0, W * .46, H * .46, 0, 0, 7); g.fill(); g.fillStyle = '#ffcf4a'; g.beginPath(); g.arc(W * .27, -H * .2, H * .13, 0, 7); g.fill(); g.strokeStyle = '#11161a'; g.lineWidth = H * .035; g.fillStyle = '#f5f3ec'; g.beginPath(); g.ellipse(-W * .04, H * .08, W * .19, H * .2, -.15, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(W * .13, -H * .12, H * .15, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#8f9aa3'; g.beginPath(); g.ellipse(-W * .1, H * .05, W * .16, H * .1, -.3, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#f0a52c'; g.beginPath(); g.moveTo(W * .19, -H * .15); g.lineTo(W * .31, -H * .06); g.lineTo(W * .19, -H * .03); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#11161a'; g.beginPath(); g.arc(W * .15, -H * .16, H * .028, 0, 7); g.fill(); g.fillStyle = '#d9a45f'; g.fillRect(W * .27, -H * .08, W * .1, H * .13); g.strokeRect(W * .27, -H * .08, W * .1, H * .13); g.fillStyle = '#5da344'; g.fillRect(W * .27, -H * .03, W * .1, H * .03); });
  }
  function paintAds(g, S) {
    const W = S / 2, H = S / 4; g.clearRect(0, 0, S, S);
    const ad = (i, top, low, big, small, ink, draw, font = 'Georgia,serif') => { g.save(); g.beginPath(); g.rect((i % 2) * W, Math.floor(i / 2) * H, W, H); g.clip(); g.translate((i % 2) * W, Math.floor(i / 2) * H); const G = g.createLinearGradient(0, 0, 0, H); G.addColorStop(0, top); G.addColorStop(1, low); g.fillStyle = G; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; draw(); g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'middle'; big.forEach((t, k) => { g.font = `700 ${H * (big.length > 1 ? .2 : .25)}px ${font}`; g.fillText(t, W * .06, H * (.2 + k * .22), W * .6); }); g.font = `600 ${H * .105}px Arial,sans-serif`; g.fillText(small, W * .06, H * .86, W * .88); g.restore(); };
    const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(W * x, H * y, H * r, 0, 7); g.fill(); }, path = (P, c) => { g.fillStyle = c; g.beginPath(); P.forEach(([x, y]) => g.lineTo(W * x, H * y)); g.closePath(); g.fill(); };
    ad(0, '#22384a', '#6f8c9b', ['Fog & Sons', 'Umbrellas'], 'Rated for sideways.', '#f4f1e6', () => { g.fillStyle = '#d8432e'; g.beginPath(); g.arc(W * .8, H * .5, H * .3, Math.PI, 0); g.fill(); g.strokeStyle = '#1b1b1b'; g.lineWidth = H * .03; g.beginPath(); g.moveTo(W * .8, H * .2); g.lineTo(W * .8, H * .74); g.arc(W * .775, H * .74, H * .05, 0, Math.PI); g.stroke(); });
    ad(1, '#f1c232', '#f0a01e', ['Gull', 'Insurance'], 'They took your lunch. We cover it.', '#20150a', () => { disc(.81, .5, .34, '#fff8e6'); path([[.7, .5], [.79, .42], [.81, .52], [.84, .42], [.93, .5], [.84, .5], [.81, .62], [.78, .5]], '#38454d'); });
    ad(2, '#6b2c1c', '#a44e2a', ['Lorraine’s', 'Bakery'], 'New flour. We’re sorry. It’s delicious.', '#fdf0d8', () => { g.fillStyle = '#e2a65a'; g.beginPath(); g.ellipse(W * .8, H * .5, W * .13, H * .2, -.2, 0, 7); g.fill(); g.strokeStyle = '#8a5222'; g.lineWidth = H * .03; for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(W * (.79 + k * .06), H * .37); g.lineTo(W * (.81 + k * .06), H * .55); g.stroke(); } });
    ad(3, '#f5f3ec', '#dfe5df', ['VOTE', 'DEBORAH'], 'For Traffic Cone, Ward 3', '#1c2b4a', () => { path([[.8, .14], [.88, .74], [.72, .74]], '#e2621b'); path([[.78, .32], [.82, .32], [.846, .5], [.754, .5]], '#f7f4ee'); g.fillStyle = '#222'; g.fillRect(W * .69, H * .73, W * .22, H * .06); }, 'Arial,sans-serif');
    ad(4, '#0f5c4d', '#8fc7a0', ['Lagoon View', 'Residences'], 'From the low 300s. Windows stay shut.', '#f3fbf0', () => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#d9e7dd' : '#eef6ee'; const h = [.34, .52, .44, .28][i]; g.fillRect(W * (.66 + i * .075), H * (.74 - h), W * .065, H * h); g.fillStyle = '#2f6d62'; for (let k = 0; k < 4; k++) if (k * .1 < h - .08) g.fillRect(W * (.675 + i * .075), H * (.7 - k * .1), W * .035, H * .05); } g.fillStyle = '#5c5a24'; g.fillRect(W * .6, H * .73, W * .4, H * .05); });
    ad(5, '#241a4a', '#7a3f8f', ['Late Ferry', 'Loans'], 'Pay us back whenever it gets in.', '#ffe9b8', () => { path([[.66, .56], [.96, .56], [.91, .72], [.7, .72]], '#f3ede0'); g.fillStyle = '#f3ede0'; g.fillRect(W * .74, H * .4, W * .14, H * .16); g.fillStyle = '#d8432e'; g.fillRect(W * .79, H * .26, W * .035, H * .14); });
    ad(6, '#0d6a94', '#38b2c6', ['Big Stu’s', 'Snow Tires'], 'You waited. Everyone waited.', '#ffffff', () => { disc(.81, .47, .32, '#15171a'); disc(.81, .47, .18, '#c9d0d4'); disc(.81, .47, .06, '#15171a'); g.strokeStyle = '#2f3338'; g.lineWidth = H * .035; for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; g.beginPath(); g.moveTo(W * .81 + Math.cos(a) * H * .24, H * .47 + Math.sin(a) * H * .24); g.lineTo(W * .81 + Math.cos(a + .1) * H * .31, H * .47 + Math.sin(a + .1) * H * .31); g.stroke(); } }, 'Impact,"Arial Black",sans-serif');
    ad(7, '#e7502f', '#f58f3a', ['Third Lamp', 'Post Tour'], 'It’s shy. Please don’t wave.', '#fff6df', () => { g.strokeStyle = '#26190f'; g.lineWidth = H * .045; g.beginPath(); g.moveTo(W * .84, H * .76); g.lineTo(W * .84, H * .2); g.lineTo(W * .73, H * .17); g.stroke(); path([[.7, .19], [.77, .19], [.82, .5], [.64, .5]], 'rgba(255,240,170,.75)'); });
  }

  /* THE SIGNS, painted (one 512² layer, 4 × 4 cells): each [column, row, columns wide], drawn by its name. */
  const CELL = { stop: [0, 0], yield: [1, 0], parking: [2, 0], noparking: [3, 0], crossing: [0, 1], speed: [1, 1], works: [2, 1], volts: [3, 1], bus: [0, 2], oneway: [1, 2], recycle: [2, 2], menu: [3, 2], billA: [0, 3, 2], billB: [2, 3, 2] };
  /** Where a sign is in the picture: [u0, v0, u1, v1], v down. */
  const signUV = (name) => { const [x, y, w] = CELL[name] || CELL.stop, e = 0.004; return [x / 4 + e, y / 4 + e, (x + (w || 1)) / 4 - e, (y + 1) / 4 - e]; };
  function paintSigns(g, S) {
    const q = S / 4, font = (px, w) => { g.font = `${w || 700} ${px * q}px "Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; };
    const at = (name, f) => { const [x, y] = CELL[name]; g.save(); g.translate((x + .5) * q, (y + .5) * q); f(); g.restore(); };
    const poly = (n, r, a0, col) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = a0 + i * 2 * Math.PI / n; g.lineTo(Math.cos(a) * r * q, Math.sin(a) * r * q); } g.closePath(); g.fillStyle = col; g.fill(); };
    const box = (w, h, col) => { g.fillStyle = col; g.fillRect(-w * q / 2, -h * q / 2, w * q, h * q); }, text = (t, y, px, col, w) => { font(px, w); g.fillStyle = col; g.fillText(t, 0, y * q, .86 * q); };
    g.clearRect(0, 0, S, S);
    at('stop', () => { poly(8, .49, Math.PI / 8, '#f4f1ea'); poly(8, .455, Math.PI / 8, '#b3201c'); text('STOP', .01, .3, '#f7f4ee'); });
    at('yield', () => { g.translate(0, -.1 * q); poly(3, .55, Math.PI / 2, '#b8231d'); poly(3, .34, Math.PI / 2, '#f4f1ea'); });
    at('parking', () => { box(.72, .94, '#f3f1ea'); box(.66, .88, '#1f6b3a'); text('P', -.08, .56, '#f3f1ea'); text('2 h', .32, .18, '#f3f1ea'); });
    at('noparking', () => { box(.72, .94, '#f3f1ea'); text('P', -.1, .5, '#1d1d1d'); g.strokeStyle = '#b8231d'; g.lineWidth = .06 * q; g.beginPath(); g.arc(0, -.1 * q, .28 * q, 0, 7); g.moveTo(-.2 * q, -.3 * q); g.lineTo(.2 * q, .1 * q); g.stroke(); text('ANY TIME', .34, .14, '#b8231d'); });
    const walker = (col) => { g.strokeStyle = g.fillStyle = col; g.lineCap = 'round'; g.lineWidth = .065 * q; g.beginPath(); g.arc(.02 * q, -.27 * q, .06 * q, 0, 7); g.fill(); g.beginPath(); for (const [a, b, c, d] of [[.02, -.17, 0, .06], [0, .06, .13, .3], [0, .06, -.12, .3], [.02, -.14, .16, 0], [.02, -.14, -.13, .02]]) { g.moveTo(a * q, b * q); g.lineTo(c * q, d * q); } g.stroke(); };
    at('crossing', () => { box(.84, .84, '#f3f1ea'); box(.78, .78, '#1c4f97'); poly(3, .4, -Math.PI / 2, '#f3f1ea'); walker('#1b1b1b'); });
    at('speed', () => { box(.7, .94, '#f3f1ea'); g.strokeStyle = '#1b1b1b'; g.lineWidth = .02 * q; g.strokeRect(-.32 * q, -.44 * q, .64 * q, .88 * q); text('MAXIMUM', -.3, .15, '#1b1b1b'); text('50', .1, .46, '#1b1b1b'); });
    at('works', () => { poly(4, .49, 0, '#1b1b1b'); poly(4, .465, 0, '#e0781e'); text('ROAD', -.1, .2, '#1b1b1b'); text('WORK', .1, .2, '#1b1b1b'); });
    at('volts', () => { box(.8, .92, '#f0c419'); g.fillStyle = '#1b1b1b'; g.beginPath(); for (const [x, y] of [[.06, -.42], [-.16, -.06], [-.02, -.06], [-.1, .2], [.16, -.14], [.02, -.14], [.12, -.42]]) g.lineTo(x * q, y * q); g.fill(); text('DANGER', .27, .17, '#1b1b1b'); text('HIGH VOLTAGE', .39, .1, '#1b1b1b'); });
    at('bus', () => { box(.62, .94, '#1c4f97'); box(.44, .3, '#f3f1ea'); box(.36, .12, '#1c4f97'); g.fillStyle = '#f3f1ea'; g.beginPath(); g.arc(-.12 * q, .17 * q, .05 * q, 0, 7); g.arc(.12 * q, .17 * q, .05 * q, 0, 7); g.fill(); text('BUS', .34, .17, '#f3f1ea'); });
    at('oneway', () => { box(.96, .4, '#1b1b1b'); g.fillStyle = '#f3f1ea'; g.beginPath(); for (const [x, y] of [[-.4, -.07], [.18, -.07], [.18, -.16], [.42, 0], [.18, .16], [.18, .07], [-.4, .07]]) g.lineTo(x * q, y * q); g.fill(); });
    at('recycle', () => { box(.9, .9, '#2b6fae'); g.strokeStyle = '#f3f1ea'; g.lineWidth = .09 * q; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, .25 * q, i * 2.094 + .3, i * 2.094 + 1.9); g.stroke(); } });
    at('menu', () => { box(.8, .98, '#6b4a2c'); box(.7, .88, '#23292a'); text('TODAY', -.3, .17, '#f0e6c8'); text('chowder', -.08, .16, '#e8b9a0', 500); text('rye & jam', .1, .16, '#cfe0c0', 500); text('hot coffee', .28, .16, '#f0e6c8', 500); });
    const bill = (name, sky, land, a, b) => { const [x, y] = CELL[name]; g.save(); g.translate(x * q, y * q); const G = g.createLinearGradient(0, 0, 0, q); G.addColorStop(0, sky[0]); G.addColorStop(1, sky[1]); g.fillStyle = G; g.fillRect(0, 0, 2 * q, q); g.fillStyle = land; g.beginPath(); g.moveTo(0, q); for (let i = 0; i <= 16; i++) g.lineTo(i * q / 8, q * (.72 - .12 * Math.sin(i * .9) - .06 * Math.sin(i * 2.3))); g.lineTo(2 * q, q); g.fill();
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fbf7ee'; g.font = `700 ${.26 * q}px Georgia,serif`; g.fillText(a, .12 * q, .27 * q, 1.8 * q); g.font = `500 ${.13 * q}px Arial,sans-serif`; g.fillText(b, .13 * q, .5 * q, 1.75 * q); g.restore(); };
    bill('billA', ['#1d5f7c', '#e9b87a'], '#173b35', 'Come for the fog', 'Stay because the ferry is late'); bill('billB', ['#7d2f3a', '#e6a24d'], '#3a1c26', 'Harbour Radio 98.3', 'All the weather, all the time');
  }
  const cache = new WeakMap();
  /** The photographs in a context: { color, normal, avg, on (0 until they are there) }; then() at that moment. One set a context. */
  function load(gl, then, seed = 1) {
    const had = cache.get(gl); if (had) { had.dress(seed); if (then) (had.on ? then() : had.wait.push(then)); return had; }
    const T = gl.TEXTURE_2D_ARRAY, TS = 512, M = { color: gl.createTexture(), normal: gl.createTexture(), avg: new Float32Array(N * 3).fill(0.5), on: 0, wait: then ? [then] : [], seed, dress(n) { if (n !== M.seed) { M.seed = n; if (M.hang) M.hang(); } } }; cache.set(gl, M);
    if (typeof Image === 'undefined' || typeof document === 'undefined') return M;
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const t of [M.color, M.normal]) { gl.bindTexture(T, t); gl.texStorage3D(T, 10, gl.RGBA8, TS, TS, t === M.color ? N : SIGNS); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    const cv = document.createElement('canvas'); cv.width = cv.height = TS; const g = cv.getContext('2d', { willReadFrequently: true });
    const img = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('no picture ' + src)); im.src = src; }), px = (im) => { g.clearRect(0, 0, TS, TS); g.drawImage(im, 0, 0, TS, TS); return g.getImageData(0, 0, TS, TS).data; };
    const kept = (f) => { const was = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY); f(); gl.bindTexture(T, was); }; // whatever was bound on the unit in hand stays bound
    const put = (t, l, d) => kept(() => { gl.bindTexture(T, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(T, 0, 0, 0, l, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.buffer, d.byteOffset, d.length)); });
    (async () => {
      const pics = await Promise.all(LAYERS.map(([n]) => Promise.all([img(`textures/build_${n}.jpg`), img(`textures/build_${n}_n.jpg`)])));
      for (let l = 0; l < pics.length; l++) {
        const c = px(pics[l][0]), n = px(pics[l][1]), m = [0, 0, 0]; for (let i = 0; i < c.length; i += 4) { m[0] += c[i]; m[1] += c[i + 1]; m[2] += c[i + 2]; c[i + 3] = n[i + 2]; }
        for (let k = 0; k < 3; k++) M.avg[l * 3 + k] = Math.max(0.02, m[k] / (TS * TS * 255));
        await new Promise((r) => setTimeout(r, 0)); if (gl.isContextLost() || !gl.isTexture(M.color)) return; put(M.color, l, c); put(M.normal, l, n);
      }
      [paintSigns, paintGraffiti, paintAds].forEach((paint, k) => { paint(g, TS); put(M.color, SIGNS + k, g.getImageData(0, 0, TS, TS).data); });
      const mips = (L) => kept(() => { for (const t of L) { gl.bindTexture(T, t); gl.generateMipmap(T); } }), art = async () => {
        const A = root.OzoneCityArt, n = M.seed; if (!A) return true; const late = [], gone = () => n !== M.seed || gl.isContextLost() || !gl.isTexture(M.color);
        for (let k = 3; k < 3 + ART; k++) {
          if (k > 3) await new Promise((r) => setTimeout(r, 0)); if (gone()) return false; g.save(); A.paint(k, g, TS, n); g.restore(); put(M.color, SIGNS + k, g.getImageData(0, 0, TS, TS).data);
          for (const f of A.files(k, n)) late.push(img(f.src).then((im) => ({ k, f, im }), () => null)); // one that does not come leaves what is painted there
        }
        Promise.all(late).then(async (all) => {
          for (let k = 3, any = false; k < 3 + ART; k++) {
            const L = all.filter((q) => q && q.k === k); if (L.length) { await new Promise((r) => setTimeout(r, 0)); if (gone()) return; any = true; g.save(); A.paint(k, g, TS, n); g.restore(); g.imageSmoothingQuality = 'high'; for (const { f, im } of L) { g.clearRect(f.x * TS, f.y * TS, f.w * TS, f.h * TS); g.drawImage(im, f.x * TS, f.y * TS, f.w * TS, f.h * TS); } put(M.color, SIGNS + k, g.getImageData(0, 0, TS, TS).data); }
            if (k === 2 + ART && any && !gone()) { mips([M.color]); M.files = all.filter(Boolean).length; }
          }
        }).catch((e) => console.warn('[buildings] the painted pictures stay up: ' + (e.message || e))); return true;
      };
      M.hang = () => art().then((ok) => ok && mips([M.color])); await art(); if (gl.isContextLost() || !gl.isTexture(M.color)) return; // another city in the same context has other pictures
      mips([M.color, M.normal]); M.on = 1; for (const f of M.wait.splice(0)) f();
    })().catch((e) => console.warn('[buildings] drawn without their photographs: ' + (e.message || e)));
    return M;
  }
  /** Both pictures on units `unit` and `unit` + 1 of a program that has the chunk (and is in use). */
  function bind(gl, program, M, unit, clock) {
    const at = (n) => gl.getUniformLocation(program, n), T = gl.TEXTURE_2D_ARRAY, L = program.__bk || (program.__bk = { c: at('uBC'), n: at('uBN'), a: at('uBAvg[0]'), on: at('bkOn'), t: at('bkClock') });
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(T, M.color); gl.activeTexture(gl.TEXTURE0 + unit + 1); gl.bindTexture(T, M.normal); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(L.c, unit); gl.uniform1i(L.n, unit + 1); gl.uniform3fv(L.a, M.avg); gl.uniform1f(L.on, M.on); if (L.t) gl.uniform1f(L.t, clock || 0);
  }
  // Glass, concrete and planted roofs (4.7): buildforms.js's shaders, put in before facade() and called at its head.
  const BF = typeof module !== 'undefined' && module.exports ? require('./buildforms.js') : root.OzoneBuildForms;
  // The country's stuff (4.14): ruralkit.js's shaders, before propSkin() and called at its head. roomIn() and seam() come after it, so they are named first.
  const RU = typeof module !== 'undefined' && module.exports ? require('./ruralkit.js') : root.OzoneRuralKit, AHEAD = '\n  vec4 roomIn(vec2 o,float w,float y0,float y1,float far,vec3 d,vec2 s,float shop);float seam(float x,float spacing,float width);';
  const props = RU ? AHEAD + RU.GLSL + PROPS.replace('//@RURAL@', RU.CALL) : PROPS, dressed = BF ? BF.dress(props) : props;
  root.OzoneBuildings = { GLSL: GLSL.replace('@FACADE@', 'uniform float bkClock;' + dressed), LAYERS, SKIN, SIGNS: Object.keys(CELL), signUV, posterUV, load, bind };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.OzoneBuildings;
})(typeof window !== 'undefined' ? window : globalThis);
