/* Island travel view. World coordinates stay fixed while a bounded set of
 * terrain tiles and deterministic 96 m forest blocks follows the camera. */
(function(root,T){
  'use strict';
  // The application's controls (controls.js): mode keys, key tips and how far a drag turns the view.
  const NAV=root.OzoneControls||(typeof require==='function'?require('./controls'):null),ISLAND_MODES=['walk','fly','drive'];
  // How the planet draws plants, grass, ground and shadows (naturekit.js). Without it Travel draws its own simple crowns.
  const NK=root.OzoneNature,BK=root.OzoneBuildings,CZ=root.OzoneCitizens;
  // The small wild animals, and the lichens and mosses on roofs, walls and kerbs (4.7, wildlife.js).
  const WL=root.OzoneWildlife||null;
  // Dents and broken glass (4.7, cardamage.js): what the vertex shader does to a car that has been hit.
  const DMG=root.OzoneCarDamage||null,HARM=DMG?DMG.GLSL.uniforms+DMG.GLSL.dent:'uniform vec4 uDent[4],uDentP[4],uGlassH,uHarm;float dentIn(inout vec3 q,inout vec3 data,vec3 at){return 0.;}';
  const vertex=`#version 300 es
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 tint;
  layout(location=2) in vec3 params;
  layout(location=3) in vec4 tree;
  layout(location=4) in vec2 species;
  layout(location=5) in vec4 mat;
  layout(location=6) in float buildingPart;
  layout(location=7) in vec3 slope; // the ground's: its gullies' map, its bog's, how much is open bog (islandtravel.js mesh). And in xy a street vehicle's: rise over run along it and across it (cityactivity.js seat)
  ${root.OzoneMarine.GLSL}
  out float marine;
  out vec3 marks;
  out vec4 weights;
  uniform float clock;
  ${CZ?CZ.GLSL:'uniform vec4 uTalk[4];vec2 turnBy(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}'}
  uniform float detailed;
  uniform vec3 vehicleOrigin;
  uniform mat3 vehicleAxes;
  // A loose body's rotation (cityphysics.js): a car rolled over, a person thrown, a lamp or a tree fallen. Identity else.
  uniform mat3 tilt;
  uniform vec4 moved; // what a game moves (drawMovers): where, and how large; 0: nothing is
  uniform vec3 eye;
  uniform vec4 rot;
  uniform vec3 lens;
  uniform float lensK; // the lens: 1.45, more when a game looks through a glass (s.zoom)
  uniform highp int kind;
  uniform vec2 morph; // where this tile eases onto the next coarser one (m from the eye)
  out vec4 relief; // the ground's normal (x, z) and the crowns' shade on it
  out vec3 delta, colour, data;
  out vec4 harm; // (4.7) a car that has been hit: how dented here, its glass (1 crazed, 2 gone), and where on it (two of its own axes)
  ${HARM}
  void main(){
    weights=mat;harm=vec4(0.);
    marine=kind==0?buildingPart:0.;marks=kind==0?slope:kind==1?tree.xyz:vec3(0.); // (4.9) for a building, its wall as osm.js lays it out (location 3; nothing else drawn as kind 1 has y under 0 there)
    if(kind==3){
      vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(p,1.,1.);
      delta=vec3(p.x*lens.x,p.y,lensK);colour=data=vec3(0.);return;
    }
    vec3 world=pos;
    relief=kind==0?tree:vec4(0.,0.,-1.,0.);
    if(kind==0&&morph.y>0.)world.y+=tree.w*smoothstep(morph.x,morph.y,length(pos.xz-eye.xz));
    colour=tint;data=params;if(kind==14)weights=mat;
    if(marine>0.&&params.x>0.){
      float foam;vec3 drift;
      vec4 swell=oceanSurface(vec3(pos.x,0.,pos.z),vec3(0.,1.,0.),params.x,marine,foam,drift);
      world+=(vec3(0.,swell.x,0.)+drift)*(1.-smoothstep(115.,320.,length(world-eye)));
    }
    if(kind==1){vec3 look=mat.xyz;if(moved.w>0.){world=tilt*(pos*moved.w)+moved.xyz;look=tilt*look;}weights=vec4(look,buildingPart);}
    if(kind==13){
      // Small ground patches share the Studio geometry. species is the
      // terrain gradient, so both the bases and the normals follow the slope.
      float fade=1.-smoothstep(8.,12.,length(tree.xyz-eye));
      if(fade<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float angle=fract(dot(tree.xz,vec2(7.13,3.71)))*6.2831853;
      mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      vec3 q=pos*tree.w*fade;
      q.xz=turn*q.xz;q.y+=dot(q.xz,species)+.004;
      world=tree.xyz+q;
      data.xz=turn*data.xz-species*data.y;
      colour*=.88+.22*fract(angle*2.7);
    }
    if(kind==10){
      float a=species.y*6.2831853;
      mat2 yaw=mat2(cos(a),sin(a),-sin(a),cos(a));
      // A boulder (its turn is given a whole turn on) is seen from across the valley; the stones underfoot are not.
      float fade=1.-(species.y>=1.?smoothstep(470.,520.,length(tree.xyz-eye)):smoothstep(45.,60.,length(tree.xyz-eye)));
      if(fade<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
      vec3 q=pos*tree.w*fade;
      q.xz=yaw*q.xz;
      world=tree.xyz+q;
      data.xz=yaw*data.xz;
      weights.y=species.x;
      colour*=.83+.3*fract(species.y);
    }
    if(kind==7){
      // A part of the vehicle (or its rider): its own axes and place, the body's pose and the part's rig in one (planetdrive.js rig).
      vec3 q7=pos,n7=params;
      if(uHarm.x>0.){vec3 a7=pos.zyx;q7=q7.zyx;n7=n7.zyx;harm.x=dentIn(q7,n7,a7);q7=q7.zyx;n7=n7.zyx;harm.y=max(uGlassH.x,uGlassH.y);harm.zw=pos.xy+pos.z*vec2(.7,.3);} // (4.7) the driven one's dents: in a car's axes (ahead, up, right), which are its own turned round
      world=vehicleOrigin+vehicleAxes*q7;
      data=vehicleAxes*n7;
    }
    if(kind==5){
      // Two tapered sections per blade give the bend a continuous shape.
      int index=gl_VertexID%9;
      float blade=float(gl_VertexID/9);
      float t=index<2||index==3?0.:index==8?1.:.48;
      float side=index==0||index==2||index==5||index==6?-1.:1.;
      float a=species.y*6.283+blade*2.4;
      vec2 dir=vec2(cos(a),sin(a));
      float h=tree.w*(1.-smoothstep(16.,27.,length(tree.xyz-eye)));
      h*=.75+.25*sin(blade*2.4+species.y*5.);
      world=tree.xyz;
      float rush=step(1.5,species.x);
      float heath=step(.5,species.x)*(1.-rush);
      float roll=a+t*.85*sin(3.*a);
      weights.xy=vec2(index==8?0.:side,t);
      world.xz+=dir*(blade*.014+t*t*h*mix(.61,.32,rush))+vec2(sin(roll),-cos(roll))*side*.010*(1.-t)*(1.+.75*heath);
      world.x+=t*t*h*.23*sin(clock*1.7+tree.x*.18+tree.z*.22);
      world.y+=t*h;
      colour=mix(vec3(.31,.40,.13),vec3(.41,.31,.19),heath);
      colour=mix(colour,vec3(.52,.49,.22),rush);
      colour*=.56+.39*t+.30*species.y;
    }
    if(kind==11){
      float k=1.-smoothstep(11.,19.,length(tree.xyz-eye));
      if(k<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float a=species.y*6.2831853;
      mat2 yaw=mat2(cos(a),sin(a),-sin(a),cos(a));
      vec3 q=pos*tree.w*k;
      q.xz=yaw*q.xz;
      q.x+=.035*pos.y*q.y*sin(clock*1.35+tree.x);
      world=tree.xyz+q;
      data=tint;data.xz=yaw*data.xz;
      colour=mix(vec3(.18,.34,.095),vec3(.45,.57,.15),clamp(params.x,0.,1.))
        *clamp(params.y,.52,1.35)*(.48+.57*mat.x);
    }
    if(kind==4){
      if(length(tree.xyz-eye)>=93.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float a=species.y*6.2831853;
      mat2 yaw=mat2(cos(a),sin(a),-sin(a),cos(a));
      vec3 q=pos*tree.w;
      q.xz=yaw*q.xz;
      q.x+=.024*tree.w*pos.y*pos.y*sin(clock*1.7+tree.z+pos.y*6.);
      world=tree.xyz+tilt*q;
      colour=mix(vec3(.13,.29,.18),vec3(.32,.46,.18),mod(species.x,2.))*(.73+.45*species.y);
      weights=vec4(mat.x,mod(species.x,2.),pos.y,0.);
    }
    if(kind==8){
      float range=length(tree.xyz-eye);
      float fade=smoothstep(265.,350.,range)*(1.-smoothstep(1050.,1450.,range));
      world=tree.xyz+vec3(pos.x*1.6,pos.y,pos.z*1.6)*tree.w*fade;
      colour=mix(vec3(.16,.26,.16),vec3(.30,.40,.18),mod(species.x,2.))*(.72+.52*species.y);
    }
    if(kind==2){
      float broad=mod(species.x,2.);
      float range=length(tree.xyz-eye);
      float h=tree.w*(1.-smoothstep(244.,350.,range));
      if(detailed>.5&&range<93.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float crown=mix(pos.x,params.x,broad);
      vec3 o=vec3(crown,mix(pos.y,params.y,broad),mix(pos.z,params.z,broad))*h;
      colour=mix(vec3(.12,.26,.16),vec3(.31,.45,.17),broad);
      colour*=.67+.56*species.y;
      colour*=.68+.43*pos.y;
      if(tint.r>.5){
        float variation=sin(dot(tree.xz,vec2(.52,.84))+pos.y*22.+pos.z*12.);
        o.xz+=vec2(pos.x,pos.z)*h*.24*variation;
        o.x+=species.y*.08*h*pos.y;
      }
      world=tree.xyz+tilt*o;
      if(tint.r<.5)colour=vec3(.27,.2,.14);
    }
    if(kind==12){
      // Street life (cityactivity.js): a car, person, bus, tram or lamp at tree.xyz turned to heading tree.w; species is
      // its variant and walk phase (negative at rest) or wheel rotation. mat: part, swing, glow, gloss.
      if(length(tree.xyz-eye)>480.){gl_Position=vec4(0.,0.,2.,1.);return;}
      float part=mat.x,v=species.x;
      mat2 yaw=mat2(cos(tree.w),sin(tree.w),-sin(tree.w),cos(tree.w));
      vec3 q=pos;
      ${CZ?'if(part>29.5){gDead=step(40.,tree.w)*step(tree.w,200.);gStance=tree.w>200.?floor(tree.w/251.3274+.5):0.;v=mod(v,64.);citizen(q,data,mat.yz,species.y,v,clock);q*=(.96+.08*fract(v*.37))*(1.+.24*step(100.,tree.w)*step(tree.w,200.));}':''}
      if(part>4.5&&part<7.5){
        // Some variants carry a pack or wear a cap. Cull whole accessories.
        if((mat.w==1.&&mod(v,3.)!=1.)||(mat.w==2.&&mod(v,3.)!=0.)||(mat.w==3.&&mod(v,5.)!=2.)||(mat.w==4.&&mod(v,7.)!=4.)||(mat.w==5.&&mod(v,9.)!=5.)||(mat.w==6.&&(mod(v,8.)!=1.||fract(v*.43)>.57))){
          gl_Position=vec4(0.,0.,2.,1.);return;
        }
        if(species.y>=0.){
          float phase=species.y,lead=cos(phase)*mat.y;
          float lift=max(0.,-sin(phase)*mat.y);
          float bob=.029*sin(phase)*sin(phase);
          q.y+=bob*smoothstep(.1,.86,pos.y);
          q.z+=.021*sin(phase)*smoothstep(.08,.84,pos.y);
          if(part>6.5&&mat.y!=0.){
            // Move the supporting shoe back at road speed. On recovery
            // lift the heel and bring the knee ahead of the toe.
            float f=fract(phase/6.2831853+(mat.y<0.?.5:0.));
            float reach=f<.5?1.-4.*f:2.*smoothstep(.5,1.,f)-1.;
            float foot=1.-smoothstep(.11,.875,pos.y);
            float knee=1.-smoothstep(.0,.38,abs(pos.y-.44));
            q.x+=.365*reach*foot+.145*knee*lift;
            q.y+=lift*foot*(.103-.23*pos.x);
          }else if(mat.y!=0.){
            float angle=.43*lead;
            mat2 swing=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
            vec2 pivot=vec2(0.,1.38);
            q.xy=pivot+swing*(q.xy-pivot);
            q.x+=.09*max(lead,0.)*(1.-smoothstep(.8,1.15,pos.y));
            data.xy=swing*data.xy;
          }
        }
        // Sitting on the ground (species.y −1.3, or 100 less than it would be while talking): hips down, knees up, feet flat.
        bool sit=species.y<-90.||species.y<-1.2&&species.y>-1.4;float said=species.y<-90.?species.y+100.:species.y;
        if(sit&&(mat.w==3.||mat.w==5.)){gl_Position=vec4(0.,0.,2.,1.);return;}
        if(sit&&part<6.5&&abs(mat.y)>.5&&said>-1.5){mat2 rest=mat2(.8,.6,-.6,.8);q.xy=vec2(0.,1.38)+rest*(q.xy-vec2(0.,1.38));data.xy=rest*data.xy;}
        if(said<-1.5&&part<6.5&&abs(mat.y)>.5){
          // Talking: the hands go with the words (citizens.js act).
          vec4 hand=mat.y>0.?uTalk[0]:uTalk[1];float side=sign(mat.y),up=hand.x,el=hand.y;
          mat2 low=mat2(cos(el),sin(el),-sin(el),cos(el)),all=mat2(cos(up),sin(up),-sin(up),cos(up));float fore=1.-smoothstep(1.06,1.14,pos.y);vec2 elbow=vec2(-.005,1.1);
          q.xy=mix(q.xy,elbow+low*(q.xy-elbow),fore);data.xy=mix(data.xy,low*data.xy,fore);
          vec2 y=vec2(0.,.27*side),w=vec2(1.38,.27*side);q.xz=y+turnBy(q.xz-y,-side*hand.z);data.xz=turnBy(data.xz,-side*hand.z);
          q.xy=vec2(0.,1.38)+all*(q.xy-vec2(0.,1.38));data.xy=all*data.xy;q.yz=w+turnBy(q.yz-w,-side*hand.w);data.yz=turnBy(data.yz,-side*hand.w);
        }
        if(said<-1.5){
          if(pos.y>1.49&&(part<6.5||part>8.5||pos.y>1.5))q.xy=vec2(0.,1.49)+turnBy(q.xy-vec2(0.,1.49),uTalk[2].x);
          if(pos.y>.88){vec2 u=vec2(.88,0.);q.yz=u+turnBy(q.yz-u,uTalk[3].z);}
          q.z+=uTalk[3].y*smoothstep(0.,.88,pos.y);
        }
        if(sit){
          if(part>6.5&&mat.y!=0.&&pos.y<.95){
            mat2 thigh=mat2(-.65,.76,-.76,-.65),shin=mat2(.87,.5,-.5,.87);
            vec2 knee=vec2(0.,.16)+thigh*vec2(0.,-.39),a=vec2(0.,.16)+thigh*vec2(q.x,pos.y-.88),b=knee+shin*vec2(q.x,pos.y-.49),f=vec2(knee.x+.245+q.x,pos.y);
            float up=smoothstep(.44,.54,pos.y);q.xy=pos.y<.1?f:mix(b,a,up);if(pos.y>=.1)data.xy=mix(shin*data.xy,thigh*data.xy,up);q.z*=1.4;
          }else q.y-=.72;
          q.x-=.06*max(0.,q.y-.2);
        }
        if(part>6.5&&pos.y>1.5&&tint.r<.8&&tint.r>.55){
          if(pos.y<1.61)q.y-=.235*step(.57,fract(v*.43));
          else if(mod(v,3.)!=0.)q.y+=.044*fract(v*.73); // flat under a cap
        }
        q*=.9+.17*fract(v*.37);
        q.z*=.92+.18*fract(v*.61);
      }
      if((part==2.||part==20.||part==21.)&&mat.y!=0.&&species.y>0.){
        float a=-species.y;
        mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
        vec2 hub=vec2(mat.y,part>19.5?mat.z:.34); // a scanned car's wheel holds its own hub height (carpack.js)
        q.xy=hub+spin*(q.xy-hub);data.xy=spin*data.xy;
      }
      float body=floor(v/8.+.01); // which car (cityactivity.js CARS)
      if(part<4.5&&mat.y<8.&&(body==1.||body==5.||body==7.||body==8.)){
        // Extend the wheelbase without stretching the wheels. A taller, longer roof for estates. (The drawn car's only: a
        // photographed car's glass has 9 for its mat.y, carpack.js, and is the right shape already.)
        q.x+=.5*clamp(q.x,-1.,1.);
        float roof=smoothstep(.96,1.47,pos.y);
        q.x-=roof*.56*(1.-smoothstep(-1.,0.,pos.x));
        q.y+=.17*roof;
      }
      if(uHarm.x>0.&&part<29.5&&(part>19.5||part==1.)){
        // DENTS (4.7, cardamage.js): pushed in where it was struck, and its windows by the way they face.
        harm.x=dentIn(q,data,pos);
        if(part==1.){vec3 a=abs(params);bool flank=a.z>.6;harm.y=flank?(params.z<0.?uGlassH.z:uGlassH.w):((a.x>.25?params.x:pos.x)>0.?uGlassH.x:uGlassH.y);harm.zw=(flank?pos.xy:pos.zy)+uHarm.z*.37;}
      }
      if(slope.xy!=vec2(0.)){
        // On a hill a vehicle lies along the street: its axes from the slope along it and across it.
        vec3 ahead=normalize(vec3(1.,slope.x,0.)),right=vec3(0.,slope.y,1.);
        right=normalize(right-ahead*dot(ahead,right));
        mat3 lie=mat3(ahead,cross(right,ahead),right);
        q=lie*q;data=lie*data;
      }
      q.xz=yaw*q.xz;world=tree.xyz+tilt*q;
      data.xz=yaw*data.xz;data=tilt*data;
      int i=int(mod(v,8.));
      const vec3 PAINT[8]=vec3[8](vec3(.70,.71,.72),vec3(.06,.065,.07),vec3(.86,.86,.84),vec3(.55,.07,.06),vec3(.12,.22,.45),vec3(.35,.36,.37),vec3(.12,.26,.18),vec3(.66,.58,.44));
      const vec3 SHIRT[8]=vec3[8](vec3(.75,.2,.17),vec3(.2,.35,.6),vec3(.85,.83,.78),vec3(.15,.15,.17),vec3(.3,.5,.3),vec3(.85,.62,.2),vec3(.5,.3,.55),vec3(.55,.6,.65));
      const vec3 ROUTE[8]=vec3[8](vec3(.78,.2,.17),vec3(.16,.44,.7),vec3(.89,.64,.11),vec3(.18,.56,.33),vec3(.48,.31,.64),vec3(.82,.4,.16),vec3(.12,.55,.55),vec3(.71,.2,.48));
      colour=part<.5?PAINT[i]:part>4.5&&part<5.5?mix(vec3(.93,.76,.62),vec3(.38,.25,.17),fract(v*.618+.17)):
        part>5.5&&part<6.5?SHIRT[i]:part>6.5&&part<7.5?mix(vec3(.13,.15,.24),vec3(.34,.3,.24),fract(v*.41)):
        part>9.5&&part<10.5?mix(ROUTE[i],vec3(.92,.9,.84),step(15.5,v)*.35):
        part>11.5&&part<12.5?mix(SHIRT[i],vec3(.9),.15)*(.9+.12*step(.5,fract(pos.z*1.6))):
        part>16.5&&part<17.5?mix(vec3(.25,.45,.18),SHIRT[i]*1.1,step(.45,fract(sin(dot(pos.xz,vec2(41.,17.))+v)*93.))):
        part>13.5&&part<14.5&&v>1.5&&v<2.5?vec3(.35,.45,.5):tint;
      if(part>4.5&&part<7.5)colour*=tint;
      if(part>6.5&&part<7.5&&pos.y>1.5&&tint.r<.8)
        colour=mix(vec3(.075,.052,.04),vec3(.79,.57,.32),pow(fract(v*.38),2.));
      if(part==6.&&mat.w==1.)colour=tint*mix(vec3(.12,.15,.18),vec3(.49,.29,.12),fract(v*.49));
      if(part==6.&&mat.w==2.)colour=SHIRT[(i+3)%8]*.78;
      // Short sleeves, short trousers, a coat's own colour, and what has a colour of its own (eyes, spectacles).
      if(part==6.&&mat.y!=0.&&pos.y<1.2025&&mod(v,4.)==2.&&mod(v,9.)!=5.||part==7.&&mat.y!=0.&&pos.y>.12&&pos.y<.5025&&mod(v,11.)==6.)colour=mix(vec3(.93,.76,.62),vec3(.38,.25,.17),fract(v*.618+.17));
      if(part==6.&&mod(v,9.)==5.&&mat.w!=1.&&mat.w!=2.)colour=mix(vec3(.34,.27,.2),vec3(.16,.19,.27),fract(v*.29))*(mat.w==5.?vec3(1.):tint);
      if(part==7.&&mat.w==3.)colour=SHIRT[(i+5)%8]*.8;
      if((part==5.||part==7.)&&(mat.w==9.||mat.w==4.))colour=tint;
      weights=vec4(mat.z,part>4.5&&part<7.5?mat.w==4.||mat.w==9.?.5:0.:mat.w,0.,0.);
      if(part>19.5){
        // A light on the roof: flashing, one side and then the other, on a police car, an ambulance or a fire engine on call, slowly on a
        // tow or road truck at work; a taxi's sign is lit after dark.
        float call=part!=25.||species.y<0.?0.:(body==11.||body==13.||body==17.)&&mod(v,8.)<3.?(pos.z<0.?2.:3.):(body==14.||body==15.||body==16.)&&mod(v,8.)<4.?4.:1.;
        relief=vec4(part,tint.z,call,clamp(pos.y,0.,3.9)+4.*floor(mod(v,8.)));weights=vec4(part>21.5&&part!=24.?mat.z:0.,mat.w,tint.xy);colour=PAINT[i]*(.9+.2*fract(v*.37+dot(tree.xz,vec2(.013,.021))*step(species.y,0.))); // w: how high on the car, and which of eight ages it is (4.6: its patina)
      } // a photographed car: (u, v), the picture's layer, its paint
      if(uHarm.x>0.&&part>21.5&&part<23.5){if(harm.x>.3)weights.x=0.;else if(uHarm.y>.5){weights.x=1.;harm.y=-1.;}} // (4.7) a lamp in a dent is out; the others flash while its alarm goes
      if(part<29.5&&species.y>99.5&&species.y<100.5){weights.x=0.;relief.z=0.;} // parked (cityactivity.js PARKED): nobody is in it, and its lamps are out
      if(part>29.5){relief=vec4(part,tint.z,species.y<-1.9?uTalk[3].w:0.,-1.-step(40.,tree.w)*step(tree.w,200.));weights=vec4(0.,mat.w,tint.xy);} // a citizen (citizens.js): the same, in the people's pictures
    }
    delta=world-eye;
    float side=dot(delta.xz,vec2(rot.x,rot.y));
    float forward=dot(delta.xz,vec2(rot.y,-rot.x));
    float up=rot.z*delta.y-rot.w*forward, depth=rot.w*delta.y+rot.z*forward;
    float nearZ=lens.y,farZ=lens.z;
    gl_Position=vec4(side*lensK/lens.x,up*lensK,((farZ+nearZ)*depth-2.*nearZ*farZ)/(farZ-nearZ),depth);
  }`;
  // The same things seen from the sun, for its shadow map: only where they are.
  const casting=vertex.replace('  void main(){','  uniform mat4 sunView;\n  void main(){').replace(/gl_Position=vec4\(side[^;]*;/,'gl_Position=sunView*vec4(delta,1.);');
  // Without the kit: no shadow, no photographs with relief, and the light as it was.
  const natureGLSL=NK?NK.SHADOW+NK.ENC+NK.STONES+NK.GROUND+NK.LIT+NK.HAZE:`
  float hazeAt(float d,float edge){return 0.;}
  const vec3 uSunCol=vec3(0.),uAmbC=vec3(0.);vec2 shadowAt(vec3 a,vec3 b){return vec2(1.,0.);}vec3 enc(vec3 c){return c;}const vec3 uFogC=vec3(0.);
  vec3 gV=vec3(0.),gL=vec3(0.,1.,0.);float gHole=1.;vec3 groundMat(vec3 P,vec2 dx,vec2 dy,float m,float w[10],vec3 base,float hue,float fp,inout vec3 n,out float ao){ao=1.;return base;}
  uniform highp sampler2DArray uGT,uGN;uniform vec4 uGM[10];const float uTexOn=0.;vec4 gLay(highp sampler2DArray t,vec2 u,vec2 a,vec2 b,float l,float m){return vec4(.5);}
  vec3 stoneWalk(highp sampler2DArray t,float l,vec2 u,vec2 a,vec2 b,float s,vec3 V,vec3 L,float d,float k){return vec3(u,1.);}
  vec3 lit(vec3 n,float diff,float sh,float ao){return vec3(1.);}`;
  const fragment=`#version 300 es
  precision highp float;
  in vec3 delta,colour,data;
  ${root.OzoneMarine.GLSL}
  in float marine;
  in vec3 marks;
  in vec4 weights,relief;
  in vec4 harm; // (4.7) a car that has been hit (cardamage.js)
  uniform float nature; // 1: drawn with the nature kit's light, ground and shadows
  uniform vec3 uSunDir;
  ${natureGLSL}
  uniform highp sampler2DArray photos;
  uniform sampler2D leaves;
  uniform float loaded;
  uniform bool city;
  uniform sampler2D uYard;uniform vec3 uYardBox;
  uniform sampler2D cityPlan;
  uniform vec3 cityBox;
  ${root.OzoneMidground.GLSL}
  ${root.OzoneStreetMarks?'float hash(vec2 q);float noise(vec2 q);'+root.OzoneStreetMarks.GLSL+root.OzoneStreetMarks.NEAR+root.OzoneStreetMarks.WALK:'vec4 streetMark(float k,vec2 m,vec2 h,float s,vec2 line,float a,float dir,vec3 p,vec3 view,float fp,float t,inout vec3 n,out float wet){wet=0.;return vec4(0.);}void nearRoad(inout vec3 c,inout vec3 n,vec3 p,float fp,float k){}void nearWalk(inout vec3 c,inout vec3 n,vec3 p,vec2 f,float fp,float k){}vec3 walkway(inout vec3 n,vec3 p,vec2 q,vec2 T,float kind,float vw,float hard,float fp,float macro,out float soft,out float cut){soft=smoothstep(2.28,2.4,q.y);cut=0.;return vec3(.62,.61,.57);}'}
  uniform vec3 eye,lens;
  // Ground contact and dipped beams for a driven wheeled vehicle.
  uniform vec4 carPose;  // x, ground y, z, body pitch
  uniform vec4 carSize;  // right axis in xz, half-track, half-length
  uniform vec3 keyLight, skyTop, horizon, sceneLight;
  uniform float daylight;
  uniform vec4 rot;
  uniform highp int kind;
  uniform float clock;
  // City night (cityactivity.js): how dark it is (0 day, 1 night), the street lighting and shop settings, and the light
  // the street lamps throw on the ground, over the same square as cityPlan.
  uniform float night,cityLighting,commerce;
  uniform float blast; // a shot just fired from the eye: how much of its light is left
  uniform float ruin; // 0 to 1: a town let go for years (a game's ruin): moss and grass on its paving, rust on its cars, stains on its walls
  // THE WEATHER AND FIRE (4.7, weather.js and fire.js): how wet the ground is, how much water stands on it, how much snow lies, how hard it rains;
  // and the three fires that light this place most: where each is, and how strong.
  uniform vec4 uWx;
  uniform vec4 uFire[3];
  uniform sampler2D cityLight;
  uniform highp sampler2DArray uPeopleT; // the citizens' (citizens.js)
  uniform highp sampler2DArray uCarT; // the cars' pictures (carpack.js): alpha is where the paint is
  out vec4 frag;
  vec3 glow=vec3(0.);
  float hash(vec2 q){
    vec3 p=fract(q.xyx*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec2 q){
    vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  // Blend two orientations at different scales in world metres. Use
  // explicit gradients so oblique surfaces keep their mip level at seams.
  float mineral(vec3 p){return noise(p.xz+vec2(.47,-.72)*p.y);}
  ${root.OzoneRockGen.finishGLSL('mineral')}
  float steepK(float y){return 1.-smoothstep(.62,.84,y);}
  vec3 material(vec2 uv,vec2 dx,vec2 dy,float layer,float mask){
    mat2 turn=mat2(.73,.56,-.56,.73);
    vec3 c=textureGrad(photos,vec3(uv,layer),dx,dy).rgb;
    vec3 alt=textureGrad(photos,vec3(turn*uv+vec2(.38,.74),layer),turn*dx,turn*dy).rgb;
    return mix(c,alt,mask);
  }
  // The facade samples the sky along the tilted pane normal. Save that
  // direction's solar disc until the reveal and shadow map have been evaluated.
  float paneSun=0.;
  vec3 sky(vec3 ray){
    vec3 sun=keyLight;
    float y=max(.0,ray.y),glint=max(0.,dot(ray,sun));
    vec3 base=mix(horizon,skyTop,sqrt(clamp(y*1.37,0.,1.)));
    if(y>.025){
      vec2 q=ray.xz/(y+.04)*1.7+clock*.0015;
      float cloud=noise(q)*.57+noise(q*3.8)*.28+noise(q*10.)*.15;
      base=mix(base,vec3(.985,.968,.945)*sceneLight,smoothstep(.49,.74,cloud)*smoothstep(.025,.28,y)*.75);
    }
    if(kind==1){
      paneSun=pow(clamp(glint,0.,1.),650.)*smoothstep(.0,.035,y);
      return base;
    }
    return base+mix(vec3(.38,.48,.65),vec3(1.,.87,.65),daylight)*(.24*pow(glint,15.)+.88*pow(glint,1400.));
  }
  #define BK_LINEAR_FINISH
  ${BK?BK.GLSL:'const float bkOn=0.;vec3 bkWall=vec3(0.);vec3 bkFinish(vec3 c,vec3 b,vec3 n,vec3 v,vec3 l,vec3 s,vec3 a,float sh){return c;}vec3 skin(vec3 c,float l,vec2 at,vec3 T,vec3 B,inout vec3 n,float hue){return c;}float bkAO=1.,bkSun=1.,bkGlass=0.;vec3 bkRefl=vec3(0.);vec3 facade(vec3 c,vec3 p,inout vec3 n,vec3 view,float part,vec3 info){return c;}'}
  ${WL?WL.GLSL:'vec3 epiphyte(vec3 c,vec3 p,vec3 n,float part,vec3 info,float d){return c;}vec3 kerbMoss(vec3 c,vec3 p,float edge,float d){return c;}'}
  void main(){
    vec3 haze=horizon;
    glow=vec3(0.);
    if(kind==3){
      float f=rot.z*delta.z-rot.w*delta.y;
      frag=vec4(sky(normalize(vec3(rot.x*delta.x+rot.y*f,rot.z*delta.y+rot.w*delta.z,rot.y*delta.x-rot.x*f))),1.);return;
    }
    vec3 n=normalize(cross(dFdx(delta),dFdy(delta)));
    vec3 p=delta+eye,c=colour,view=normalize(-delta);
    vec3 sun=keyLight;
    if(kind==1)n=normalize(weights.xyz);
    if(kind==7||kind==10||kind==12||kind==13)n=normalize(data);
    if(kind==0&&relief.z>=0.)n=vec3(relief.x,sqrt(max(0.,1.-dot(relief.xy,relief.xy))),relief.y);
    float cover=1.,wetness=0.;
    if(kind==14){ // what lies on the road (streetmarks.js)
      if(n.y<-.2)n=-n;vec2 half_=data.xy,fw=fwidth(delta.xz);vec4 q=streetMark(colour.z,colour.xy*half_,half_,data.z,normalize(weights.xy),weights.z,weights.w,p,view,max(length(dFdx(delta.xz)),length(dFdy(delta.xz))),clock,n,wetness);if(q.a<.01)discard;c=q.rgb;cover=q.a;
    }
    vec3 flatN=n;bool water=false;float hollow=1.;
    bool finished=false;vec3 finishLight=vec3(0.);
    if(kind==0)c*=1.-max(0.,relief.z)*(nature>.5?smoothstep(90.,300.,length(delta))*.8:1.);
    float d=length(delta),light=.52+.17*max(n.y,0.)+.58*max(0.,dot(n,sun));
    if(kind==0||kind==6){
      vec2 dx=dFdx(delta.xz),dy=dFdy(delta.xz);
      float fp=max(length(dx),length(dy));
      float macro=noise(p.xz*.071),det=.77+.34*noise(p.xz*1.42)+.13*macro;
      float mask=smoothstep(.30,.69,noise(p.xz*.38));
      // (4.10) The sidewalk's own slab (islandtravel.js streetChunk) says what it is made of in marks; the rest of the ground has its gullies there.
      bool slab=kind==0&&marks.z<-9.5;vec3 mk=slab?vec3(0.):marks;
      float edge=slab?max(data.y,0.):data.y+(macro-.5)*.22;vec3 walkN=vec3(0.);
      float road=slab?0.:1.-smoothstep(-.13,.13,edge);
      float paved=smoothstep(.15,.83,data.z);
      if(data.x>0.&&road<.45){
        // Short ripples ride longer crossing swells. Screen footprint
        // suppresses unresolved waves at the horizon.
        vec2 q=p.xz;
        float warp=noise(q*.09+clock*.04)*4.;
        float wave=(.58*sin(dot(q,vec2(.43,.18))+clock*1.15+warp)
                   +.42*sin(dot(q,vec2(-.19,.61))+clock*.82+warp))*mgVis(10.,fp);
        float chop=(noise(q*vec2(.62,1.8)+clock*vec2(.28,.57))-.5)*mgVis(1.3,fp);
        float fine=(noise(q*vec2(4.,7.)-clock*.75)-.5)*mgVis(.56,fp);
        vec3 wn=normalize(vec3(.066*wave+.23*chop,1.,.15*chop+.18*fine));
        float surf=0.;
        if(marine>0.&&fp<12.){
          vec4 swell=oceanWave(vec3(q.x,0.,q.y),vec3(0.,1.,0.),data.x,marine,surf);
          wn=normalize(wn-swell.yzw*mgVis(18.,fp));
        }
        // (4.7) RUNNING WATER (cityhydro.js; mk: which way and how fast in xy, and in z -1 to -2, the more the more it breaks). Its ripples are
        // carried down the current and drawn out along it; where a riffle breaks it is white. Still water has none of this.
        float flowK=clamp(-mk.z,0.,1.)*(1.-min(1.,marine*4.))*(1.-smoothstep(.7,1.7,fp)),rush=0.,white=0.;
        if(flowK>.02){
          vec2 fd=normalize(mk.xy+vec2(1e-5,0.));float sp=clamp(length(mk.xy)/max(clamp(-mk.z,0.,1.),.05),0.,1.2),rf=clamp(-mk.z-1.,0.,1.);
          float t0=fract(clock*.42),t1=fract(clock*.42+.5),w0=1.-abs(1.-2.*t0);vec2 run=fd*(.5+2.1*sp)*2.4,u0=(q-run*t0)*2.6,u1=(q-run*t1)*2.6+vec2(3.7,1.9),e=fd*.9;
          float n0=(noise(u0)+noise(u0+e)+noise(u0-e))/3.,n1=(noise(u1)+noise(u1+e)+noise(u1-e))/3.;rush=(mix(n1,n0,w0)-.5)*flowK;
          vec2 v0=u0*1.7+7.,v1=u1*1.7+7.,e2=fd*1.25;float f0=(noise(v0)+noise(v0+e2)+noise(v0-e2))/3.,f1=(noise(v1)+noise(v1+e2)+noise(v1-e2))/3.;
          white=rf*flowK*smoothstep(.57-.07*rf,.7,mix(f1,f0,w0)+.1*(noise(q*.8)-.5))*.85;
          wn=normalize(mix(wn,vec3(0.,1.,0.),.7*flowK)+vec3(-fd.y,0.,fd.x)*rush*.5+vec3(fd.x,0.,fd.y)*rush*.22);
          wave*=1.-.85*flowK;chop*=1.-.7*flowK;
        }
        vec3 v=normalize(delta),r=reflect(v,wn);
        float fresnel=.045+.77*pow(1.-abs(dot(v,wn)),4.);
        vec3 bed=mix(vec3(.11,.47,.45),vec3(.025,.16,.23),smoothstep(0.,10.,data.x));
        float shallow=1.-smoothstep(.15,2.4,data.x);
        // A stream a foot deep is clear: its bed is seen, stones and all, with little light thrown about on it.
        float clear=(1.-min(1.,marine*4.))*(1.-smoothstep(.36,.9,data.x));
        vec2 floorUV=(q+wn.xz*min(data.x,3.)*.48)*.34;
        vec3 floorColor=weights.w>.4?vec3(.58,.52,.38):vec3(.34,.36,.27);
        if(loaded>.5&&d<150.)floorColor=texture(photos,vec3(floorUV,weights.w>.4?4.:5.)).rgb;
        float rays=pow(1.-abs(sin(q.x*2.6+clock*.7+warp)*sin(q.y*3.8-clock*.55)),8.);
        bed=mix(bed,floorColor*mix(vec3(.64,.86,.76),vec3(.6,.74,.62),clear)+mix(.14,.06,clear)*rays*mgVis(1.3,fp),shallow*mix(.78,.84,clear));
        vec3 reflected=sky(normalize(vec3(r.x,max(0.,r.y),r.z)));
        c=mix(bed,reflected,fresnel)+mix(1.,.8,clear)*(.027*wave+.12*chop+.18*fine);
        c*=mix(1.,.82,shallow*(1.-weights.w));
        c+=vec3(1.,.92,.78)*pow(max(0.,dot(r,sun)),240.);
        float wash=noise(q*.30+clock*.13);
        float foam=marine*(1.-smoothstep(.04,.55,data.x))*smoothstep(.42,.78,wash+chop*.65+wave*.18);
        foam*=.4+.6*mgVis(2.,fp);
        foam=max(foam,surf*(.55+.45*wash)*mgVis(12.,fp));
        c=mix(c,vec3(.86,.94,.9),foam*.76);
        c+=rush*.15;c=mix(c,vec3(.9,.95,.93),white*.8);
        light=1.;water=true;
      }else{
        float grass=max(0.,1.-dot(weights,vec4(1.)));
        float near=1.-smoothstep(36.,190.,d);
        if(nature>.5&&kind==0&&relief.z>=0.){
          // The planet's ground: soil shows through the turf, needles lie among the leaves, gravel round the rock, and
          // the bedrock comes out where it is steep.
          float bare=smoothstep(.5,.8,noise(p.xz*.31+5.))*.35+.1,pines=smoothstep(.35,.65,noise(p.xz*.05+9.)),steep=1.-smoothstep(.62,.84,n.y+(macro-.5)*.16);
          c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.8); // the map's colours are a map's: a little stronger than the land
          float w[10]=float[10](grass*(1.-bare),weights.y*(1.-bare*.6),weights.x*(1.-pines)*(1.-bare*.3),weights.x*pines*(1.-bare*.3),weights.z*.35,weights.w,weights.y*bare*.6,(grass+weights.x*.3)*bare,weights.z*.3,weights.z*.35);
          for(int i=0;i<10;i++)w[i]*=1.-steep;
          w[9]+=steep;
          // A forest's floor is not one colour: moss in the hollows, leaf litter and needles between.
          vec3 floorTint=mix(vec3(1.32,1.,.68),vec3(.8,1.06,.8),smoothstep(.32,.68,noise(p.xz*.13+21.)*.7+noise(p.xz*.55)*.3));
          gV=view;gL=sun;
          c=pow(groundMat(p,dx,dy,smoothstep(.4,.6,mask),w,pow(c,vec3(2.2))*mix(vec3(1.),floorTint*floorTint,weights.x),mix(.42,.2,weights.x),fp,n,hollow),vec3(1./2.2));bkSun=min(bkSun,gHole);
        }else if(near>0.&&loaded>.5){
          vec2 u=p.xz*.29;
          vec3 soil=material(u,dx*.29,dy*.29,0.,mask)*grass;
          if(weights.x>.001)soil+=material(u,dx*.29,dy*.29,1.,mask)*weights.x;
          if(weights.y>.001)soil+=material(u,dx*.29,dy*.29,2.,mask)*weights.y;
          if(weights.z>.001||n.y<.8){
            vec2 rockUV=abs(n.y)>.68?p.xz:(abs(n.z)>abs(n.x)?p.xy:p.zy);
            vec3 rock=material(rockUV*.18,dx*.18,dy*.18,3.,mask);
            soil+=rock*weights.z;soil=mix(soil,rock,1.-smoothstep(.35,.8,abs(n.y)));
          }
          if(weights.w>.001)soil+=material(u,dx*.29,dy*.29,4.,mask)*weights.w;
          c=mix(c,soil*(.62+c*.83),near*.91);
        }
        float damp=max(weights.w,marine*weights.z)*(1.-smoothstep(.05,.58,-data.x));
        c*=1.-.24*damp;
        c=mgCover(c,p,fp,vec4(grass,weights.y,weights.z*.5,weights.x),1.,nature>.5?near*.35:near,nature>.5?mix(1.,det,.35):det);
        if(kind==0){ // as on a planet and in the Studio (midground.js): the gullies' darker beds, heath, sand and open peat near the eye
          float rg=0.,stony=clamp(weights.z+1.-smoothstep(.62,.84,n.y),0.,1.);vec3 U=vec3(0.,1.,0.),lean=U;
          c*=1.-mgGully(mk.x,1.-flatN.y)*step(0.,mk.z)*(1.-max(mk.z,0.))*mix(.35,1.1,stony); // mk.z under 0: by running water (4.7), no gully
          float hk=weights.y*(1.-max(mk.z,0.))*(1.-steepK(n.y));
          if(nature>.5&&weights.w>.04)mgSand(c,lean,vec3(p.x,0.,p.z),U,fp,weights.w,1.);
          if(nature>.5&&hk>.05)mgHeath(c,lean,rg,mgFray(vec3(p.x,0.,p.z),fp),U,fp,hk*.75,0.,1.,vec3(.5,.47,.42));
          if(mk.z>.01){float pl=mgPeat(c,vec3(p.x,0.,p.z),fp,mk.y,mk.z,1.);n=normalize(mix(n,U,pl*.85));
            vec3 v=normalize(delta),r=reflect(v,n);c=mix(c,sky(normalize(vec3(r.x,max(0.,r.y),r.z))),pl*(.05+.7*pow(1.-abs(dot(v,n)),4.)));}
          n=normalize(n+vec3(lean.x,0.,lean.z));
        }
        float slabN=0.,forecourt=0.;
        if(slab){
          float code=-marks.z-10.,kind_=floor(code+.01),hard=step(.25,code-kind_),soft,cut;
          // which way the street runs here: the way its edge distance does not change
          vec2 ge=vec2(dFdx(data.y)*dy.y-dFdy(data.y)*dx.y,dFdy(data.y)*dx.x-dFdx(data.y)*dy.x);ge=length(ge)>1e-9?normalize(ge):vec2(1.,0.);vec2 T=vec2(-ge.y,ge.x);
          vec3 wn=vec3(0.,1.,0.),walk=walkway(wn,p,vec2(marks.x,data.y),T,kind_,marks.y,hard,fp,macro,soft,cut);
          if(nature>.5&&bkOn>.5&&kind_<1.5&&soft<.99&&data.y>.17){vec3 w0=walk;walk=skin(walk,4.,vec2(marks.x*1.7,-data.y*1.7)+17.*floor(vec2(marks.x/1.5,data.y)),vec3(T.x,0.,T.y),vec3(-ge.x,0.,-ge.y),wn,.35);walk=mix(w0,walk,.6);}
          if(d<30.&&kind_<3.5)nearWalk(walk,wn,p,floor(vec2(marks.x/1.5,data.y*.9)),fp,kind_>1.5&&kind_<2.5?.35:1.);
          // the grass strip: kept, but trodden thin where people step out of their cars, and dusty by the kerb
          vec3 turf=c*(.94+.16*noise(p.xz*5.3));float bare=smoothstep(.68,.84,noise(p.xz*.42+13.)+.16*(1.-smoothstep(.17,.5,data.y)))*step(.3,marks.y)*step(data.y,marks.y+.1);turf=mix(turf,vec3(.42,.35,.25)*(.85+.3*noise(p.xz*11.)),bare*.75);
          c=mix(walk,turf,soft);slabN=1.-soft;walkN=(wn-vec3(0.,1.,0.))*slabN;forecourt=hard*smoothstep(2.5,2.52,data.y);
        }else if(city&&kind==0&&edge<2.65){
          // from further off than the slabs are laid: its tone, and the kerb (not by a farm's lane, which is gravel: paved is 0 all about it)
          float apron=(1.-smoothstep(2.28,2.65,edge))*smoothstep(0.,.06,paved),curb=1.-smoothstep(.06,.16+fp,abs(edge-.15)),stain=smoothstep(.62,.8,noise(p.xz*.8+3.))*.12;
          c=mix(c,vec3(.62,.61,.57)*(.98+.1*macro+.19*curb-stain),apron);
        }
        float shoulder=slab?0.:1.-smoothstep(.08,city?.19:.85,edge);
        if(city)det=mix(1.,det,.35);
        if(nature>.5){float made=slab?slabN:max(shoulder,city?(1.-smoothstep(2.28,2.65,edge))*smoothstep(0.,.06,paved):0.);n=normalize(mix(n,flatN,made)+walkN*(1.-shoulder));hollow=mix(hollow,1.,made);}
        if(shoulder>.0){
          vec3 gravel=vec3(.56,.50,.42),asphalt=vec3(.29,.3,.3);
          if(near>.0&&loaded>.5){
            if(nature>.5&&uTexOn>.5&&paved*road<.97){
              // Loose stone (2.3): the scanned gravel with its relief; close by, the stones hide and shade one another.
              float s=uGM[8].x,loose=shoulder*(1.-paved*road);vec2 u=p.xz*s;
              vec3 q=stoneWalk(uGT,8.,u,dx*s,dy*s,s,view,sun,.035,(1.-smoothstep(.004,.014,fp))*smoothstep(.2,.7,loose));
              vec4 t=gLay(uGT,q.xy,dx*s,dy*s,8.,mask*smoothstep(.004,.02,fp)),r=gLay(uGN,q.xy,dx*s,dy*s,8.,mask*smoothstep(.004,.02,fp));
              gravel=mix(gravel,pow(t.rgb/uGM[8].w*.75,vec3(1./2.2)),near);
              float k=loose*(1.-smoothstep(.06,.4,fp));n=normalize(n+vec3(r.x*2.-1.,0.,r.y*2.-1.)*1.3*k);hollow=mix(hollow,r.w,k);bkSun=mix(1.,q.z,loose);
            }else gravel=mix(gravel,material(p.xz*.31,dx*.31,dy*.31,5.,mask),near);
            vec2 uv=p.xz*.126+vec2(macro,noise(p.xz*.06+31.))*.24;
            asphalt=mix(asphalt,material(uv,dx*.126,dy*.126,6.,mask)*.79,near*(.45+.52*macro));
          }
          vec3 lane=mix(gravel,asphalt,paved*road);
          float stripe=city?0.:(1.-smoothstep(.042,.088+fp,abs(edge+.38)))*mgVis(.4,fp);
          lane=mix(lane,vec3(.87,.86,.76),stripe*paved*.76);
          float grit=noise(p.xz*13.)*mgVis(.15,fp);
          float wear=(noise(p.xz*.9)-.5)*.14*(1.-smoothstep(16.,75.,d));
          lane*=.96+wear+.11*grit;
          if(city){
            // CITY ASPHALT (2.0): crack networks in places, darker patches of newer asphalt, the polished tyre paths and the
            // oil line down the middle of the lane.
            float field=smoothstep(.5,.64,noise(p.xz*.045+7.));
            vec2 cw=p.xz+.8*vec2(noise(p.xz*1.3),noise(p.zx*1.3+7.))+.16*vec2(noise(p.xz*6.1+3.),noise(p.zx*6.1));float cn=noise(cw*.42)-.5,crack=(1.-smoothstep(.006,.022+fp*.6,abs(cn)*fp/max(length(vec2(dFdx(cn),dFdy(cn))),1e-5)))*field*mgVis(.35,fp); // metres to the crack
            vec2 cell=floor(p.xz/vec2(3.2,2.4));
            float patchy=step(.9,fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453))*smoothstep(.55,.7,noise(p.xz*.03));
            float tyres=exp(-pow((edge+1.05)/.35,2.))+exp(-pow((edge+2.75)/.35,2.));
            float oil=exp(-pow((edge+1.9)/.25,2.))*noise(p.xz*.6);
            float spill=smoothstep(.7,.82,noise(p.xz*.55+19.))*smoothstep(.55,.75,noise(p.xz*.08+3.))*mgVis(1.2,fp); // (4.6) where something stood and dripped for a year
            lane*=(1.-.38*crack)*(1.-.07*tyres*paved)*(1.-.12*oil*paved)*(1.-.3*spill*paved);
            lane=mix(lane,lane*.7,patchy*paved);
            if(kind==0&&d<30.&&paved*road>.3){vec3 rn=vec3(0.,1.,0.);nearRoad(lane,rn,p,fp,paved*road);if(nature>.5)n=normalize(n+(rn-vec3(0.,1.,0.))*shoulder);}
          }
          if(ruin>0.&&kind==0){
            // RUIN (2.13): grass and moss come in from the verge and up through the cracks; the paint is nearly gone.
            float creep=smoothstep(-3.6,.15,edge),patchy=noise(p.xz*.055+19.)*.7+noise(p.xz*.33+5.)*.3,seam=smoothstep(.42,.5,noise(p.xz*.8+3.))*smoothstep(.5,.42,noise(p.xz*.8+3.)-.06);
            float grow=ruin*clamp(smoothstep(.62-.5*creep,.86-.5*creep,patchy)+.55*seam*(.4+creep),0.,1.);
            vec3 moss=mix(vec3(.2,.27,.1),vec3(.34,.36,.16),noise(p.xz*1.9))*(.8+.4*noise(p.xz*9.));
            lane=mix(lane*(1.-.22*ruin),moss,grow*paved*road);lane=mix(lane,c,grow*.6*(1.-paved*road));
          }
          c=mix(c,lane*det,shoulder);
          // CURB AND GUTTER (2.0): the concrete gutter pan at the kerb's foot, its joint with the asphalt, and the grime
          // that gathers in it.
          if(city&&kind==0&&edge<.02&&edge>-.62){
            float pan=smoothstep(-.5,-.44,edge);
            float joint=(1.-smoothstep(.012,.03+fp,abs(edge+.45)))*mgVis(.2,fp);
            float cut=(1.-smoothstep(.008,.02+fp,abs(fract(p.x*.33+p.z*.33)-.5)*2.))*mgVis(.3,fp)*.4;
            float grime=(1.-smoothstep(-.2,0.,edge))*(.6+.4*noise(p.xz*2.3));
            vec3 g=vec3(.58,.57,.53)*(.92+.1*macro)*(1.-.22*grime)*(1.-.25*cut);
            c=mix(c,g*det,pan*paved);
            c*=1.-.35*joint*paved;
          }
          if(city&&kind==0&&!slab&&edge<.1&&edge>-.62)c=mix(c,kerbMoss(c,p,edge,d),paved); // moss in the gutter (4.7)
        }
        if(city&&kind==0&&max(abs(p.x-cityBox.x),abs(p.z-cityBox.y))<cityBox.z){
          float side=2.*cityBox.z;
          vec3 urban=textureGrad(cityPlan,(p.xz-cityBox.xy)/side+.5,dx/side,dy/side).rgb;
          if(slab)urban.g=forecourt;
          vec3 paving=vec3(.49,.48,.44)*det;
          if(nature>.5){
            // Paved ground up close: slabs, each its own shade, their joints, grit and stains.
            vec2 e=abs(fract(p.xz/2.4)-.5)*2.4;
            float gap=(1.-smoothstep(.008,.022+fp,1.2-max(e.x,e.y)))*mgVis(.3,fp),slabs=mgVis(2.4,fp);
            float own=hash(floor(p.xz/2.4)+3.)-.5,spot=smoothstep(.6,.85,noise(p.xz*.7+11.))*.13+smoothstep(.72,.9,noise(p.xz*.33+41.))*.16,grit=1.;
            if(loaded>.5)grit=mix(1.,dot(textureGrad(photos,vec3(p.xz*.31,5.),dx*.31,dy*.31).rgb,vec3(.8)),.35*(1.-smoothstep(.01,.12,fp)));
            paving=vec3(.53,.52,.48)*(.94+.1*macro)*(1.+.12*own*slabs)*(1.-spot)*(1.-.3*gap)*grit;
            if(bkOn>.5&&urban.g*(1.-road)>.01){vec3 pn=vec3(0.,1.,0.);paving=skin(vec3(.54,.52,.48),11.,p.xz*vec2(1.,-1.),vec3(1.,0.,0.),vec3(0.,0.,-1.),pn,.5)*(.94+.1*macro)*(1.-spot);n=normalize(mix(n,flatN+pn-vec3(0.,1.,0.),urban.g*(1.-road)));}
            else n=normalize(mix(n,flatN,urban.g));hollow=mix(hollow,1.,urban.g);
            if(d<30.&&urban.g*(1.-road)>.05){vec3 wn=vec3(0.,1.,0.);nearWalk(paving,wn,p,floor(p.xz/2.4)+40.,fp,.9);n=normalize(n+(wn-vec3(0.,1.,0.))*urban.g*(1.-road));}
          }
          if(ruin>0.){float patchy=noise(p.xz*.07+41.)*.65+noise(p.xz*.5+9.)*.35,grow=ruin*smoothstep(.46,.7,patchy);paving=mix(paving*(1.-.2*ruin),mix(vec3(.21,.26,.11),vec3(.33,.33,.17),noise(p.xz*2.3))*det,grow*.85);}
          c=mix(c,paving,urban.g*(1.-road));
          c=mix(c,vec3(.9,.87,.71),urban.b*road*smoothstep(90.,170.,d)); // nearer, the streets have their own paint, and a texel of this is wider than a line
          c*=1.-urban.r*.39*(1.-(nature>.5?shadowAt(delta,flatN).y:0.)); // the buildings' shade beyond the shadow map
          if(night>0.)glow+=c*vec3(1.,.8,.56)*textureGrad(cityLight,(p.xz-cityBox.xy)/side+.5,dx/side,dy/side).r*1.9*night*cityLighting;
        }
      }
    }else if(kind==4){
      if(data.z<1.5){
        c=vec3(.27,.21,.16);
        if(loaded>.5)c=mix(c,texture(photos,vec3(data.xy,7.)).rgb,.84);
        c*=.72+.43*weights.x;
      }else{
        if(data.z>2.5){
          vec4 card=texture(leaves,data.xy);
          if(card.a<.31)discard;
          c=mix(c,card.rgb,.60);
        }else{
          float cut=noise(p.xz*3.+p.y*5.);
          if(cut<.26)discard;
          c*=.62+.57*cut;
        }
        float vein=noise(p.xz*14.+p.y*18.);
        c*=(.58+.67*weights.x)*(.89+.20*vein);
        c+=vec3(.035,.055,.012)*max(0.,dot(n,-sun));
        light=.84+.34*abs(dot(n,sun));
      }
    }else if(kind==2){
      float fleck=(noise(p.xz*2.6+p.y*3.)-.5)*.46+(noise(p.xy*12.)-.5)*.27;
      c*=1.+fleck*(1.-smoothstep(28.,100.,d));
    }else if(kind==1){
      vec3 lit0=glow;bkWall=marks;c=facade(c,p,n,view,weights.w,data);glow=mix(glow,lit0,min(ruin*1.2,1.));hollow=bkAO;light=.52+.17*max(n.y,0.)+.58*max(0.,dot(n,sun))*bkSun; // hollow: nobody is home in a town let go
      if(ruin>0.){
        // RUIN (2.13): rain has run down the walls for years and green has taken hold of them; a street (its skin is asphalt: info.x is
        // metres in from its edge) is grown over from the kerb inward and up through its cracks, and whatever lies flat gathers moss.
        float along=dot(p.xz,vec2(.7,.71)),wallish=1.-abs(n.y),lum=dot(c,vec3(.3,.59,.11));
        vec3 moss=mix(vec3(.17,.24,.08),vec3(.33,.36,.15),noise(p.xz*1.9+p.y))*(.8+.4*noise(p.xz*9.+p.y*7.));
        if(weights.w>22.5&&weights.w<23.5){
          float creep=smoothstep(3.6,-.1,data.x),patchy=noise(p.xz*.055+19.)*.7+noise(p.xz*.33+5.)*.3,sn=noise(p.xz*.8+3.),seam=smoothstep(.4,.47,sn)*smoothstep(.54,.47,sn);
          c=mix(c*(1.-.2*ruin),moss,ruin*clamp(smoothstep(.66-.5*creep,.88-.5*creep,patchy)+.6*seam*(.35+creep),0.,1.));
        }else{
          float streak=noise(vec2(along*1.7,p.y*.09))*noise(p.xz*.31+p.y*.05),ivy=smoothstep(.6,.76,noise(vec2(along*.19,p.y*.13)+7.)+.25*noise(vec2(along*1.3,p.y*1.1)))*wallish;
          c=mix(c,vec3(lum),.4*ruin);c*=1.-ruin*(.14+.45*smoothstep(.2,.7,streak)*wallish);
          c=mix(c,moss*.8,ivy*ruin*.9);c=mix(c,mix(moss,vec3(lum)*.8,.3),ruin*.8*max(n.y,0.)*smoothstep(.5,.7,noise(p.xz*.45+2.)*.55+noise(p.xz*.07+8.)*.45));
        }
      }
      c=epiphyte(c,p,n,weights.w,data,d); // lichens and mosses (4.7)

    }else if(kind==10){
      vec3 w=pow(abs(n),vec3(4.));w/=max(.001,w.x+w.y+w.z);
      vec3 q=p*.7;
      vec3 stone=vec3(.49,.48,.45);
      if(loaded>.5)stone=texture(photos,vec3(q.yz,3.)).rgb*w.x
        +texture(photos,vec3(q.xz,3.)).rgb*w.y+texture(photos,vec3(q.xy,3.)).rgb*w.z;
      float crust=smoothstep(.51,.74,noise(p.xz*2.+p.y*2.5))*max(n.y,0.);
      float h=weights.y>.5?p.y:100.;
      float wet=1.-smoothstep(.04,.85,h+.15*mineral(p*3.));
      stone=stoneFinish(stone,p,h,wet);
      c*=mix(stone,vec3(.42,.45,.30),crust*.58*(1.-wet))*1.65*(1.-.49*wet);
      c+=wet*.34*pow(max(0.,dot(n,normalize(sun+view))),36.);
      light*=weights.x;hollow=weights.x;
    }else if(kind==9){
      float grain=noise(p.xz*24.+p.y*17.);
      if(data.x<.5)c*=.76+.37*grain;
      else c=c*(.91+.13*grain)+vec3(.23)*pow(max(0.,dot(n,normalize(sun+view))),36.);
    }else if(kind==7||kind==12){
      // Drive materials carry specular strength, exponent, reflectivity and emission.
      // Street paint, glass and rims use a single gloss channel.
      float g=weights.y;
      if(kind==12&&relief.x>29.5){c=pow(texture(uPeopleT,vec3(weights.zw,relief.y)).rgb,vec3(.86));
        // Near to, what they wear has a weave and their skin a grain (4.4): finer than their picture, and gone by twenty metres.
        float near=1.-smoothstep(5.,20.,length(p-eye));
        if(near>0.){vec2 w=weights.zw*vec2(textureSize(uPeopleT,0).xy);float weave=noise(w*vec2(.9,2.6))*.6+noise(w.yx*vec2(.9,2.6)+11.)*.4;c*=1.+.17*near*(weave-.5);g+=.05*near*(1.-weave);}
        if(relief.w<-1.5){float l=dot(c,vec3(.3,.59,.11)),gore=smoothstep(.66,.8,noise(weights.zw*46.+relief.y*7.3));c=mix(vec3(l),c,.38)*vec3(.82,.92,.78);c=mix(c,vec3(.22,.04,.03),gore*.7);}} // one of the dead (games/deadfall/): grey-green, and stained
      else if(kind==12&&relief.x>19.5){
        vec4 t=texture(uCarT,vec3(weights.zw,relief.y));float metal=smoothstep(.5,.85,min(t.r,min(t.g,t.b)))*(1.-t.a);
        if(relief.x>23.5&&relief.x<24.5){if(t.a<.45)discard;t.a=0.;metal=0.;} // lettering: only its letters
        c=mix(t.rgb,colour*t.r*1.12,t.a);g=relief.x<20.5?mix(mix(.12,.8,metal),.62,t.a):relief.x<21.5?mix(.06,.7,metal):g;
        // PATINA (4.6): no two cars are as old. Road film along the sills and up behind the wheels, rust come through the paint where water sits
        // and run down from it, and a roof the sun has taken the colour out of. A few are nearly new; one in eight has had a hard life.
        if(relief.w>=0.&&relief.x<24.5){
          float high=mod(relief.w,4.),age=fract(floor(relief.w/4.)*.375+relief.y*.61);age=.12+.88*age*age;vec2 w=weights.zw;
          float film=(1.-smoothstep(.12,.8,high))*(.3+.7*noise(w*38.+relief.y))*(.3+.7*age);
          float blot=noise(w*24.+relief.y*3.)*.6+noise(w*67.+5.)*.4,run=noise(vec2(w.x*90.,w.y*9.)+relief.y);
          float rust=smoothstep(.74-.2*age,.9-.16*age,blot+.22*(1.-smoothstep(.15,.7,high)))*smoothstep(.35,.8,age)*t.a;
          rust=max(rust,.55*smoothstep(.62,.8,blot+.1*(1.-smoothstep(.15,.7,high)))*smoothstep(.7,.9,run)*smoothstep(.5,.9,age)*t.a);
          float fade=.3*age*smoothstep(.95,1.4,high)*t.a,l=dot(c,vec3(.3,.59,.11));
          c=mix(c,vec3(l)*1.06+.02,fade);c=mix(c,vec3(.34,.31,.27)*(.75+.5*noise(w*110.)),film*.6);
          c=mix(c,vec3(.36,.17,.07)*(.6+.8*noise(w*150.+2.)),rust*.85);g*=1.-.8*max(max(film,rust),fade);metal*=1.-rust;
        }
        // DENTED (4.7): where it was pushed in the paint is dulled and scored, and at the worst of it scraped to the metal.
        if(harm.x>.002){
          vec2 w=weights.zw;float h=harm.x,rub=noise(vec2(w.x*240.,w.y*26.)+relief.y)*.6+noise(w*90.)*.4,scuff=smoothstep(.04,.5,h),bare=smoothstep(.5,.8,h*.78+rub*.5)*t.a;
          c=mix(c,c*.6+.03,scuff*.55*t.a);c=mix(c,vec3(.5,.51,.53)*(.65+.55*noise(w*210.)),bare*.85);c=mix(c,vec3(.12,.115,.11),smoothstep(.7,.88,rub)*scuff*.6);
          g=mix(g,.18+.5*bare,scuff*.8);
        }
        if(ruin>0.){float r=noise(p.xz*1.9+p.y*2.7)*.62+noise(p.xz*9.+p.y*6.)*.38,k=ruin*smoothstep(.3,.62,r);c=mix(c*(1.-.35*ruin),vec3(.31,.15,.07)*(.65+.7*noise(p.xz*23.+p.y*17.)),k*.9);g*=1.-ruin*.85;} // RUIN: rust, and no shine left
      }
      // BROKEN GLASS (4.7): crazed all over, as toughened glass goes; then out of its frame, a few teeth of it left.
      if(kind==12&&harm.y>.99&&relief.x<19.5){
        vec2 u=harm.zw*8.;float l1=1.-smoothstep(0.,.05,abs(noise(u)-.5)),l2=1.-smoothstep(0.,.07,abs(noise(u*2.9+7.)-.5)),l3=1.-smoothstep(0.,.1,abs(noise(u*8.+3.)-.5)),crazed=clamp(max(l1,max(l2*.8,l3*.55)),0.,1.);
        if(harm.y>1.99&&noise(u*.42+3.)<.66){c=vec3(.016,.017,.019);g=.03;}
        else{c=mix(c+.05,vec3(.74,.8,.8),crazed*.8);g*=1.-.65*crazed;}
      }
      vec4 finish=kind==7?weights:vec4(g,18.+110.*g,g*g*.82,0.);
      if(kind==7&&harm.x>.002){ // (4.7) the driven vehicle's dents: dulled, scored, and bare at the worst
        float h=harm.x,rub=noise(vec2(harm.z*60.,harm.w*9.))*.6+noise(harm.zw*33.)*.4,scuff=smoothstep(.04,.5,h),bare=smoothstep(.5,.8,h*.78+rub*.5);
        c=mix(c,c*.6+.03,scuff*.55);c=mix(c,vec3(.5,.51,.53)*(.65+.55*noise(harm.zw*80.)),bare*.85);c=mix(c,vec3(.12,.115,.11),smoothstep(.7,.88,rub)*scuff*.6);
        finish.x*=1.-.7*scuff;finish.z*=1.-.75*scuff;finish.y=mix(finish.y,24.,scuff);
      }
      float e=kind==12?weights.x:0.;if(ruin>0.&&kind==12)e=0.;
      if(finish.x+finish.z>0.){
        if(dot(n,view)<0.)n=-n;
        float nl=max(dot(n,sun),0.),nv=clamp(dot(n,view),0.,1.);
        vec3 r=reflect(-view,n);
        float gloss=smoothstep(8.,125.,finish.y);
        float blur=mix(.32,.035,gloss);
        // Sky already includes cloud cover and time of day. Keep it out of diffuse lighting.
        vec3 ground=sceneLight*mix(vec3(.115,.105,.095),vec3(.29,.30,.315),1.-abs(r.y));
        vec3 env=mix(ground,mix(horizon,sky(r),.45+.55*gloss),smoothstep(-blur,blur,r.y));
        float edge=pow(1.-nv,5.);
        float fresnel=mix(.31*finish.z,min(.94,finish.z+.38*gloss),edge);
        float spec=clamp(dot(r,sun),0.,1.);
        float peak=pow(spec,max(1.,finish.y*1.65));
        float sheen=pow(spec,max(1.,finish.y*.16));
        vec3 direct=mix(vec3(.46,.58,.82),vec3(1.,.946,.85),daylight)*sceneLight;
        // Under the nature kit the paint takes the same sun, shadow and tone as what stands round it.
        float shade=nature>.5?shadowAt(delta,n).x:1.;
        // Whoever is talked to has a light on them from the visitor's side, the less the more sun they are in already.
        float fill=kind==12&&relief.x>29.5?relief.z*(.25+.75*nv)*(1.-.75*nl*shade):0.;
        // And the sky finds their edges (4.4): a rim of its light on a shoulder or a cheek that is turned away from the eye.
        float rim=kind==12&&relief.x>29.5?pow(1.-nv,3.)*(.3+.7*max(n.y,0.))*(.45+.55*shade):0.;
        vec3 base=nature>.5?enc(pow(max(c,0.),vec3(2.2))*(lit(n,nl,shade,1.)+(.42*fill+.3*rim)*lit(sun,1.,1.,1.))):c*sceneLight*(.47+.15*n.y+.63*nl+.4*fill+.3*rim);
        env*=mix(.72,1.,shade);direct*=shade;
        // Sample the same pools that light the road. Project the reflected
        // ray to lamp height for a moving warm highlight across glossy panels.
        if(city&&night*cityLighting>0.){
          vec2 uv=(p.xz-cityBox.xy)/(2.*cityBox.z)+.5;
          vec3 warm=vec3(1.,.8,.56)*night*cityLighting;
          if(all(lessThan(abs(uv-.5),vec2(.5)))){
            float pool=textureLod(cityLight,uv,0.).r;
            base+=c*warm*pool*(.42+.55*max(n.y,0.));
            vec2 hit=uv+r.xz*(6./max(.18,r.y))/(2.*cityBox.z);
            if(r.y>.18&&all(lessThan(abs(hit-.5),vec2(.5)))){
              float lamp=textureLod(cityLight,hit,0.).r;
              env+=warm*gloss*pow(lamp,4.)*smoothstep(.18,.38,r.y)*4.;
            }
          }
        }
        finishLight=mix(base,env,fresnel)+direct*finish.x*(.54*peak+.115*sheen)*smoothstep(0.,.14,nl);
        finishLight=mix(finishLight,c*1.25,finish.w);
        c=vec3(0.);finished=true;
      }
      // Headlights, tail lights, the lamps and lit transit windows after dark; tail lights glow a little by day.
      if(e>.5&&kind==12&&relief.x>24.5){
        float q=relief.z,b=q<.5?0.:q<1.5?.7*night:q<3.5?step(.5,fract(clock*1.7+(q>2.5?.5:0.)))*step(.35,fract(clock*8.5)):smoothstep(.55,1.,sin(clock*5.));
        glow=(c*1.6+.06)*b*(q<1.5?1.:1.5+1.5*night);
      }else if(e>.5)glow=e<1.5?vec3(1.,.94,.82)*2.4*night:e<2.5?vec3(1.,.09,.05)*(.25+1.1*night):e<3.5?vec3(1.,.83,.56)*3.2*night*step(.01,cityLighting):vec3(1.,.9,.72)*.85*night;
      if(kind==12&&harm.y<-.5)glow=vec3(1.,.5,.08)*1.7*step(.5,fract(clock*1.35)); // (4.7) its alarm: all four lamps, amber
    }else if(kind==11){
      vec3 leaf=normalize(data);
      light=.58+.53*abs(dot(leaf,sun))+.28*pow(max(0.,dot(-view,sun)),3.);
    }else if(kind==5){
      float rib=1.-smoothstep(.03,.25,abs(weights.x));
      c*=.89+.18*rib+.1*weights.y;
      light=.64+.42*abs(dot(n,sun))+.29*pow(max(0.,dot(-view,sun)),3.);
    }
    if(kind==0 && uYardBox.z>0. && d<17.){
      vec2 uv=(p.xz-uYardBox.xy)*uYardBox.z+.5;
      vec4 marksY=textureLod(uYard,uv,0.)*(1.-smoothstep(11.,17.,d));
      if(dot(marksY,vec4(1.))>.002){
        float litter=noise(p.xz*6.1)*.65+noise(p.xz*23.)*.35;
        float soil=smoothstep(.06,.85,marksY.g*(.55+litter));
        vec3 dirt=vec3(.33,.253,.174)*(.65+.7*litter);
        c=mix(c,dirt,soil*.74);
        c=mix(c,vec3(.24,.275,.107),marksY.a*smoothstep(.43,.71,litter)*.8);
        c*=1.-marksY.b*(.34+.39*litter);
        float contact=1.-.59*marksY.r;
        c*=sqrt(contact);hollow*=contact;light*=contact;glow*=contact;
      }
    }
    if(carSize.w>0.&&(kind==0||kind==9||kind==13||kind==14)){
      vec3 offset=p-carPose.xyz;
      vec2 side=carSize.xy;
      float across=abs(dot(offset.xz,side)),along=dot(offset.xz,vec2(side.y,-side.x));
      float above=offset.y-along*carPose.w;
      // Soft footprint on the surface itself, including kerbs and gravel.
      vec2 body=vec2(across,abs(along))/carSize.zw;
      float contact=(1.-smoothstep(.64,1.24,length(max(body-.1,vec2(0.)))))*(1.-smoothstep(.38,1.1,abs(above)));
      light*=1.-.56*contact;hollow*=1.-.56*contact;glow*=1.-.56*contact;
      float reach=along-carSize.w;
      if(night>0.&&reach>0.&&reach<30.&&across<11.){
        float spread=.43+.31*reach;
        vec2 lamp=vec2(across-carSize.z*.72,across+carSize.z*.72)/spread;
        vec2 cones=exp(-lamp*lamp*1.8);
        float beam=dot(cones,vec2(.64))*smoothstep(.1,2.,reach)*(1.-smoothstep(12.,30.,reach));
        beam*=1.-smoothstep(.6,1.4+.07*reach,abs(above));
        glow+=vec3(1.,.94,.8)*c*beam*night*max(n.y,0.);
      }
    }
    if(uWx.x+uWx.z>0.&&!water&&(kind==0||kind==1||kind==6||kind==9||kind==13||kind==14)){
      // THE WEATHER (4.7). What faces the sky is darker when wet and takes the sky's picture; water stands in the hollows of what is flat, with
      // rings in it while it rains and the street lamps in it at night; snow lies on it, on the level first.
      float up=smoothstep(.5,.92,flatN.y),nearK=1.-smoothstep(120.,420.,d),hollow_=noise(p.xz*.19+3.)*.62+noise(p.xz*.83+11.)*.38,brim=mix(.92,.56,uWx.y);
      float pool=up*step(.985,flatN.y)*smoothstep(brim,brim+.05,hollow_)*step(.01,uWx.y);
      float white=uWx.z*up*smoothstep(.75-uWx.z*.9,1.05-uWx.z*.9,noise(p.xz*.6)*.5+noise(p.xz*3.1)*.2+.3*flatN.y);
      c*=1.-.36*uWx.x*(1.-white)*mix(.3,1.,up);c=mix(c,vec3(.05,.055,.06),pool*.6);
      if(pool>0.&&uWx.w>0.&&d<60.){vec2 cell=floor(p.xz*2.2),q=fract(p.xz*2.2)-.5;float t=fract(clock*1.6+hash(cell)),ring=smoothstep(.08,0.,abs(length(q)-t*.5))*(1.-t);n=normalize(n+vec3(q.x,0.,q.y)*ring*1.5*uWx.w);}
      if(pool>0.&&city&&night*cityLighting>0.){vec3 r=reflect(-view,vec3(0.,1.,0.));vec2 hit=(p.xz+r.xz*(6./max(.12,r.y))-cityBox.xy)/(2.*cityBox.z)+.5;if(all(lessThan(abs(hit-.5),vec2(.5))))glow+=vec3(1.,.8,.56)*pow(textureLod(cityLight,hit,0.).r,3.)*pool*night*cityLighting*2.2;}
      wetness=max(wetness,nearK*(1.-white)*max(pool*.85,uWx.x*up*.3));
      c=mix(c,vec3(.86,.89,.94),white);
    }
    float fogK=smoothstep(.05,1.,d/lens.z);
    vec3 seen;
    if(nature>.5){
      fogK=hazeAt(d,lens.z);
      float shade=shadowAt(delta,flatN).x*bkSun;
      if(finished)seen=mix(finishLight,enc(uFogC),fogK);
      else if(water)seen=mix(c*sceneLight*mix(.72,1.,shade),haze,fogK);
      else {
        vec3 base=pow(max(c,0.),vec3(2.2));
        vec3 radiance=base*lit(n,max(dot(n,sun),0.),shade,hollow);
        if(kind==1)radiance=bkFinish(radiance,base,n,view,sun,uSunCol*2.6,uAmbC,shade);
        seen=enc(mix(radiance,uFogC,fogK));
      }
      if(bkGlass>0.){
        vec3 reflection=min(bkRefl,vec3(1.5))+uSunCol*shade*paneSun*2.;
        seen=mix(seen,mix(reflection,enc(uFogC),fogK),bkGlass);
      }
    }else seen=mix(c*light*sceneLight+finishLight,haze,fogK);
    if(blast>0.)seen+=c*vec3(1.,.66,.34)*blast*(.25+.75*max(dot(flatN,view),0.))/(1.+.05*d*d);
    for(int i=0;i<3;i++)if(uFire[i].w>0.){ // a fire near by lights what faces it (4.7), and flickers
      vec3 L=uFire[i].xyz-p;float q=dot(L,L),fl=.6+.25*sin(clock*17.+float(i)*2.)*sin(clock*23.)+.15*sin(clock*41.);
      seen+=(finished?vec3(.45):c)*vec3(1.,.52,.2)*uFire[i].w*fl*(.3+.7*max(dot(flatN,L*inversesqrt(q+.01)),0.))/(1.+.35*q)*(.3+.7*night)*(1.-fogK);
    }
    if(wetness>0.){vec3 r=reflect(-view,n);r.y=abs(r.y);float fr=wetness*(.05+.8*pow(1.-max(dot(view,n),0.),3.5));seen=mix(seen,sky(normalize(r)),fr*(1.-fogK));cover=max(cover,fr);}
    frag=vec4(seen+glow*(1.-fogK*.8),cover);
  }`;
  function treeShape(sides=7,far=false){
    // A single instanced mesh interpolates between tiered conifers and rounded crowns.
    const v=[],e=[];
    function rings(profile,sides,foliage){
      const base=v.length/9;
      profile.forEach(([r,y,R,Y],j)=>{
        for(let i=0;i<sides;i++){
          const angle=2*Math.PI*i/sides,x=Math.cos(angle),z=Math.sin(angle);
          v.push(r*x,y,r*z,foliage,0,0,R*x,Y,R*z);
          if(j){
            const a=base+(j-1)*sides+i,b=base+(j-1)*sides+(i+1)%sides;
            e.push(a,b,a+sides,b,b+sides,a+sides);
          }
        }
      });
    }
    if(!far)rings([[.014,-.07,.015,-.07],[.008,.56,.008,.56]],5,0);
    if(far)rings([[.06,.21,.13,.34],[.19,.38,.24,.62],[.001,1,.001,1]],sides,1);
    else rings([[.015,.17,.012,.32],[.19,.24,.18,.43],[.085,.48,.235,.61],
      [.145,.43,.224,.76],[.055,.72,.15,.91],[.10,.66,.09,.96],[.001,1,.001,1]],sides,1);
    return {verts:new Float32Array(v),indices:new Uint16Array(e)};
  }
  function bridgeMeshes(surface){
    const decks=[],rails=[];
    for(const b of surface.bridges){
      const point=(along,side,raise)=>[
        b.x+b.ux*along-b.uz*side,surface.deckHeight(b,along,side)+raise,
        b.z+b.uz*along+b.ux*side
      ];
      function quad(dst,a,b,c,d,color,params){
        for(const v of [a,b,c,a,c,d])dst.push(...v,...color,...params,0,0,0,0);
      }
      const count=Math.ceil(b.margin*4);
      for(let i=0;i<count;i++){
        const a=-b.margin+i*2*b.margin/count,z=-b.margin+(i+1)*2*b.margin/count;
        for(const [left,right] of [[-b.width,-b.width+.65],[-b.width+.65,b.width-.65],[b.width-.65,b.width]]){
          const strip=[point(a,left,.015),point(a,right,.015),point(z,right,.015),point(z,left,.015)];
          for(const n of [0,1,2,0,2,3]){
            const side=n===0||n===3?left:right;
            decks.push(...strip[n],.29,.3,.3,-1,Math.abs(side)-b.width,+b.paved,0,0,0,0);
          }
        }
      }
      const metal=[.48,.53,.55],concrete=[.43,.42,.38];
      function beam(a,z,left,right,low,high,color,metallic){
        const p=[
          point(a,left,low),point(a,right,low),point(z,right,low),point(z,left,low),
          point(a,left,high),point(a,right,high),point(z,right,high),point(z,left,high)
        ];
        for(const [i,j,k,l] of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]]){
          quad(rails,p[l],p[k],p[j],p[i],color,[metallic,0,0]);
        }
      }
      const sections=Math.ceil(b.halfSpan);
      for(let i=0;i<sections;i++){
        const a=-b.halfSpan+2*b.halfSpan*i/sections,z=-b.halfSpan+2*b.halfSpan*(i+1)/sections;
        beam(a,z,-b.width,b.width,-.36,-.06,concrete,0);
        for(const side of [-b.width,b.width]){
          beam(a,z,side-.06,side+.06,.64,.78,metal,1);
          beam(a,a+.10,side-.06,side+.06,.03,.71,metal,1);
        }
      }
      for(const sign of [-1,1]){
        const end=sign*b.halfSpan;
        beam(end-.45,end+.45,-b.width,b.width,-.9,-.12,concrete,0);
      }
    }
    return {decks:new Float32Array(decks),rails:new Float32Array(rails)};
  }
  const materials=['ground_grass','ground_litter','ground_heath','ground_rock','ground_sand','ground_gravel','road_asphalt','bark_spruce'];
  // A shared, mipmapped ground overlay across every LOD. Red carries
  // building shade, green hardscape, blue lane paint and crossings.
  // The square the overlay covers: [centre x, centre z, half width]. Atlantic Harbour's is 1536 m about the origin.
  function cityBox(g){
    const b=g.city.bounds;if(!b)return [0,0,768];
    return [(b[0]+b[2])/2,(b[1]+b[3])/2,Math.max(b[2]-b[0],b[3]-b[1])/2];
  }
  function urbanOverlay(gl,g){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=2048;
    const ctx=canvas.getContext('2d'),[ox,oz,half]=cityBox(g);
    ctx.fillStyle='black';ctx.fillRect(0,0,2048,2048);
    ctx.translate(1024,1024);ctx.scale(1024/half,1024/half);ctx.translate(-ox,-oz);
    ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='#00db00';
    for(const b of g.city.blocks){
      if(b.district==='park'||b.district==='residential')continue;
      ctx.fillRect(b.west-5,b.north-5,b.east-b.west+10,b.south-b.north+10);
    }
    // City 2.0: hardscape over the centre, market, port, industrial and civic cells of its land-use grid.
    if(g.city.zones){
      const {G,gc,zones,districts}=g.city,hard=new Set(['centre','market','port','industrial','civic']);
      for(let c=0;c<G*G;c++)if(hard.has(districts[zones[c]]))ctx.fillRect((c%G)*gc-g.span/2,Math.floor(c/G)*gc-g.span/2,gc+.5,gc+.5);
      // Surface car parks (city.js activity2): paved squares; their stall lines go with the lane paint below.
      for(const l of g.city.activity?.lots||[])ctx.fillRect(l.x-l.side/2,l.z-l.side/2,l.side,l.side);
    }
    ctx.fillStyle='red';
    for(const b of g.buildings){
      const dx=b.height*.49,dz=-b.height*.32;
      if(b.angle!==undefined){
        // A turned footprint: the ring, the ring moved by the shadow, and the faces between them.
        const r=b.rings[0];
        for(const [ax,az] of [[0,0],[dx,dz]]){ctx.beginPath();r.forEach(([x,z],i)=>i?ctx.lineTo(x+ax,z+az):ctx.moveTo(x+ax,z+az));ctx.fill();}
        for(let i=1;i<r.length;i++){const [x0,z0]=r[i-1],[x1,z1]=r[i];ctx.beginPath();ctx.moveTo(x0,z0);ctx.lineTo(x1,z1);ctx.lineTo(x1+dx,z1+dz);ctx.lineTo(x0+dx,z0+dz);ctx.fill();}
        continue;
      }
      const x=b.x-b.w/2,z=b.z-b.depth/2,u=x+b.w,v=z+b.depth;
      ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(x+dx,z+dz);ctx.lineTo(u+dx,z+dz);
      ctx.lineTo(u+dx,v+dz);ctx.lineTo(u,v);ctx.lineTo(x,v);ctx.fill();
    }
    ctx.fillStyle='blue';ctx.strokeStyle='blue';ctx.lineWidth=.42;
    for(const l of g.city.activity?.lots||[]){
      const x0=l.x-l.side/2,z0=l.z-l.side/2;
      for(let z=z0+3;z<z0+l.side-2;z+=12)for(let x=x0+.15;x<x0+l.side-1;x+=2.7)ctx.fillRect(x,z-2.4,.12,4.8);
    }
    ctx.setLineDash([3,6]);
    for(const road of g.roads){
      if(road.bridge||road.half<4||road.track)continue; // a racing circuit has no crossings (games/pigeoncity/track.js)
      // A road is one line from its one end to its other, however many pieces it bends in (3.1).
      const L=road.line,cum=[0];for(let i=1;i<L.length;i++)cum.push(cum[i-1]+Math.hypot(L[i][0]-L[i-1][0],L[i][1]-L[i-1][1]));
      const len=cum[cum.length-1],at=q=>{let i=1;while(i<L.length-1&&cum[i]<q)i++;const [x,z]=L[i-1],[u,v]=L[i],l=cum[i]-cum[i-1]||1,t=(q-cum[i-1])/l;return [x+(u-x)*t,z+(v-z)*t,Math.atan2(v-z,u-x)];};
      if(len<26)continue;
      ctx.beginPath();ctx.moveTo(...at(11).slice(0,2));L.forEach((q,i)=>{if(cum[i]>11&&cum[i]<len-11)ctx.lineTo(q[0],q[1]);});ctx.lineTo(...at(len-11).slice(0,2));ctx.stroke();
      for(const a of [8.5,len-8.5]){const [x,z,turn]=at(a);ctx.save();ctx.translate(x,z);ctx.rotate(turn);for(let j=-4;j<=4;j+=1.6)ctx.fillRect(-1.5,j,3,.8);ctx.restore();}
    }
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
    return tex;
  }
  // The light the street lamps throw on the ground after dark, over the same square as the overlay: a soft pool under
  // each lamp, added up. Red only; read through the cityLight sampler on unit 3.
  function lampOverlay(gl,g){
    const A=g.city.activity,lamps=A?.lamps;if(!lamps||!lamps.length||!root.OzoneCityActivity)return null;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;
    const ctx=canvas.getContext('2d'),[ox,oz,half]=cityBox(g);
    const sprite=document.createElement('canvas');sprite.width=sprite.height=64;
    const sx=sprite.getContext('2d'),grad=sx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'rgba(255,0,0,.9)');grad.addColorStop(.35,'rgba(255,0,0,.45)');grad.addColorStop(1,'rgba(255,0,0,0)');
    sx.fillStyle=grad;sx.fillRect(0,0,64,64);
    ctx.fillStyle='black';ctx.fillRect(0,0,2048,2048);
    ctx.translate(1024,1024);ctx.scale(1024/half,1024/half);ctx.translate(-ox,-oz);
    ctx.globalCompositeOperation='lighter';
    const R=11;
    for(let i=0;i<lamps.length;i+=3){const [x,z]=root.OzoneCityActivity.poolOf(lamps[i],lamps[i+1],lamps[i+2]);ctx.drawImage(sprite,x-R,z-R,2*R,2*R);}
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0);
    return tex;
  }
  function textures(gl,prog,atlas,images){
    const target=gl.TEXTURE_2D_ARRAY;
    const array=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(target,array);
    gl.texStorage3D(target,10,gl.RGBA8,512,512,materials.length);
    gl.uniform1i(gl.getUniformLocation(prog,'photos'),0);
    const loaded=gl.getUniformLocation(prog,'loaded');
    const upload=images=>{
      if(gl.isContextLost()||!gl.isTexture(array))return;
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(target,array);
      images.forEach((image,i)=>gl.texSubImage3D(target,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,image));
      gl.generateMipmap(target);
      gl.useProgram(prog);gl.uniform1f(loaded,1);
    };
    if(images)upload(images);
    else if(typeof Image!=='undefined'){
      Promise.all(materials.map(name=>new Promise((resolve,reject)=>{
        const image=new Image();
        image.onload=()=>image.width===512&&image.height===512?resolve(image):reject(Error(name));
        image.onerror=()=>reject(Error(name));image.src='textures/'+name+'.jpg';
      }))).then(upload).catch(e=>console.warn('Using procedural island materials',e));
    }
    gl.activeTexture(gl.TEXTURE1);
    const leaves=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,leaves);
    gl.uniform1i(gl.getUniformLocation(prog,'leaves'),1);
    // Reuse the page's atlas at half resolution in this second GL context.
    const w=atlas?atlas.width/2:1,h=atlas?atlas.height/2:1;
    const px=new Uint32Array(w*h);
    if(atlas){
      const src=new Uint32Array(atlas.pixels.buffer,atlas.pixels.byteOffset);
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)px[j*w+i]=src[j*w*4+i*2];
    }
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(px.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    return {photos:array,leaves};
  }
  /** ?roadworks: a small panel to lay the street one is on again, to put it back, to paint all of them anew, and to see it fail. For working on the roads, not for play. */
  function roadPanel(d,roads,s,render,surface){
    const RW=root.OzoneRoadWorks,run=RW.worker(()=>new Worker('islandworker.js'),4000,true),el=(t,x)=>{const e=document.createElement(t);if(x)e.textContent=x;return e;},box=el('div'),say=el('p');let job=null;
    box.className='road-panel';box.style.cssText='position:absolute;left:50%;bottom:8px;transform:translateX(-50%);z-index:9;width:330px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;padding:8px;border-radius:8px;background:#10201fdd;color:#fff;font:12px/1.35 system-ui';say.style.cssText='margin:2px 0 0;grid-column:1/-1;overflow-wrap:anywhere';say.setAttribute('role','status');
    const here=()=>{const h=roads.linkAt(s.x,s.z);return h?h.link.roadId:null;},tell=(r,t0,what)=>{say.textContent=r.ok?what+': '+Math.round(performance.now()-t0)+' ms, revision '+roads.rev:'Left as it was: '+r.why+'.';return r;};
    async function lay(back,fail){const id=here();if(!id){say.textContent='No street here.';return null;}job?.cancel();const t0=performance.now(),J=job=roads.stage({roads:[id],back},fail?q=>run({...q,fail:true}):null); /* one street is worked out in less than it takes to ask a worker; a whole city: d.roads.run */say.textContent='Working…';await J.done;return J===job?tell(roads.apply(J),t0,(back?'Put back ':'Laid again ')+id):null;}
    const now=(f,what)=>()=>tell(f(),performance.now(),what),acts={again:['Lay this street again',()=>lay()],back:['As it was first',()=>lay(true)],undo:['Undo',now(()=>roads.undo(),'Taken back')],detail:['Paint and signs only',now(()=>roads.refresh(),'Painted')],full:['All from the start',now(()=>roads.full(),'All of it')],fail:['Let the worker fail',()=>lay(false,true)],
      shut:['Shut this street',now(()=>{const h=roads.linkAt(s.x,s.z);return h?roads.shut(h.link.id,{here:[s.x,s.z]}):{ok:false,why:'no street here'};},'Shut')],bridge:['Shut the nearest bridge',now(()=>{let b=null,d=1e9;for(const l of root.OzoneRoadNet.of(roads.g).links)if(l.level){const p=l.line[0],e=Math.hypot(p[0]-s.x,p[1]-s.z);if(e<d){d=e;b=l;}}return b?roads.shut(b.id,{here:[s.x,s.z]}):{ok:false,why:'there is none'};},'Shut the bridge')],works:['Works in two streets, or done',now(()=>roads.works(roads.zones.some(z=>z.id.startsWith('w:'))?0:2),'Works')],open:['Open what is shut',now(()=>roads.zones.length?roads.open(roads.zones[roads.zones.length-1].id):{ok:false,why:'nothing is shut'},'Opened')]};
    for(const k in acts){const b=el('button',acts[k][0]);b.type='button';b.dataset.do=k;b.style.cssText='display:block;width:100%;min-height:30px;margin:0;padding:2px;font:inherit';b.onclick=acts[k][1];box.append(b);}box.append(say);d.append(box);
    d.roads={roads,here,lay,run,say,render,surface};
  }
  function renderer(gl,g,surface,images){
    function link(vertex,fragment){
      const prog=gl.createProgram();
      for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const sh=gl.createShader(type);
        gl.shaderSource(sh,src);gl.compileShader(sh);
        if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
        gl.attachShader(prog,sh);gl.deleteShader(sh);
      }
      gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
      return prog;
    }
    const prog=link(vertex,fragment);
    let skyProgram,skyRenderer;
    if(root.AtmosphereStudio?.travelSky)try{
      skyRenderer=root.AtmosphereStudio.travelSky(gl);
      skyProgram=link(skyRenderer.vertex,skyRenderer.fragment);
    }catch(e){console.warn('Using the lightweight island sky',e);}
    gl.useProgram(prog);
    if(g.city){gl.uniform1i(gl.getUniformLocation(prog,'city'),1);gl.uniform3fv(gl.getUniformLocation(prog,'cityBox'),cityBox(g));}
    const NAMES=['eye','carPose','carSize','rot','lens','lensK','kind','clock','uSea','keyLight','skyTop','horizon','sceneLight','daylight','vehicleOrigin','vehicleAxes','night','cityLighting','commerce','tilt','moved','morph','nature','detailed','sunView',
      'uSunDir','uSunCol','uAmbC','uNightA','uFogC','uExpo','uShM','uShP','uTexOn','uBody','uTalk','uHold','uBend','uGait','ruin','blast'];
    NAMES.push('uYardBox','uWx','uFire'); // the weather on the ground, and the fires' light (4.7)
    NAMES.push('uDent','uDentP','uGlassH','uHarm'); // (4.7) a hit car's dents and glass (cardamage.js)
    const uniforms=prog=>{const U={};for(const name of NAMES)U[name]=gl.getUniformLocation(prog,name);return U;};
    let U=uniforms(prog); // the program being drawn with: the picture's, or while the shadows are made the casters'
    const main=U;
    for(const [name,unit] of [['uGT',4],['uShT',5],['uGN',6]])gl.uniform1i(gl.getUniformLocation(prog,name),unit);
    const pack=g.city&&root.OzoneCars?root.OzoneCars.load(gl,(verts,index)=>{
      const kept=gl.getParameter(gl.VERTEX_ARRAY_BINDING);gl.bindVertexArray(null); // an index buffer bound now would become the bound array's: a car read before the first frame took the buildings' place
      const ib=buffer(gl.ELEMENT_ARRAY_BUFFER,index),m=make(verts,ib),instances=buffer(gl.ARRAY_BUFFER,new Float32Array(0)),R=root.OzoneCityActivity.RIDE;
      attr(3,4,R,0);attr(4,2,R,4);attr(7,2,R,6);for(const i of [3,4,7])gl.vertexAttribDivisor(i,1);
      gl.bindVertexArray(kept);return {vao:m.vao,instances,count:index.length};
    }):null; // the streets' cars (carpack.js), their pictures on unit 9
    gl.uniform1i(gl.getUniformLocation(prog,'uYard'),11);
    gl.uniform1i(gl.getUniformLocation(prog,'uCarT'),9);
    // The people (citizens.js), their pictures on unit 10. Every one drawn in a frame is in one buffer, a run of it for each model
    // and level: a level's arrays are pointed at its run when it is drawn.
    const crowd=g.city&&CZ?CZ.load(gl,(verts,index)=>{
      const kept=gl.getParameter(gl.VERTEX_ARRAY_BINDING);gl.bindVertexArray(null);
      const ib=buffer(gl.ELEMENT_ARRAY_BUFFER,index),m=make(verts,ib);for(const i of [3,4]){gl.enableVertexAttribArray(i);gl.vertexAttribDivisor(i,1);}
      gl.bindVertexArray(kept);return {vao:m.vao,count:index.length};
    },!!root.OzoneQuality?.profile().lowPower):null;
    gl.uniform1i(gl.getUniformLocation(prog,'uPeopleT'),10);
    const walls=BK?BK.load(gl,null,g.city&&g.city.settings?(g.city.settings.arch||0)*31+g.roads.length+1:1):null; // the walls' and roofs' photographs (buildings.js), on units 7 and 8
    // The planet's plants, grass, ground and shadows, on this surface. Optional: whatever fails leaves the simple view.
    let kit=null,ground=null,caster=null;
    const lowPower=!!root.OzoneQuality?.profile().lowPower;
    if(NK&&surface.standBlock)try{
      kit=NK.flatWorld(gl,{kinds:T.PLANTS,wanted:surface.plants,coverKinds:T.COVER_KINDS,low:lowPower,heroes:root.OzoneHero?.flightBudget(root.OZONE_GAME,lowPower),trees:surface.standBlock,cover:surface.coverBlock,turf:surface.turf,bare:(x,z)=>surface.blocked(x,z,.12)});
      if(kit){
        ground=NK.ground(gl);
        const p=link(casting,`#version 300 es
          precision mediump float;void main(){}`);
        caster={p,U:uniforms(p)};
      }
    }catch(e){console.warn('Island Travel draws its simple plants',e);kit=null;}
    gl.useProgram(prog);
    function buffer(target,array){
      const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,array,gl.STATIC_DRAW);return b;
    }
    function attr(i,n,stride,offset){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,4*stride,4*offset);
    }
    const atlas=typeof treeAtlas!=='undefined'?treeAtlas:null;
    const {photos,leaves}=textures(gl,prog,atlas,images);
    // Non-city passes share the existing leaves binding for this unused sampler.
    gl.uniform1i(gl.getUniformLocation(prog,'cityPlan'),g.city?2:1);
    let overlay=g.city?urbanOverlay(gl,g):null;
    // Street life and night lighting (cityactivity.js) for a City Creator 2.0 city: none for Atlantic Harbour or an island.
    let lampLight=g.city?lampOverlay(gl,g):null;
    gl.uniform1i(gl.getUniformLocation(prog,'cityLight'),lampLight?3:1);
    // People and lamps stand on the sidewalk's kerb (islandtravel.js sample: footY), cars on the road (height).
    const life=g.city?.activity&&root.OzoneCityActivity?root.OzoneCityActivity.create(g,{height:surface.height,sampleY:(x,z)=>surface.sample(x,z).y,footY:(x,z)=>surface.sample(x,z).y}):null;
    gl.uniform1f(U.cityLighting,lampLight&&life?life.lighting:0);render.lamps=v=>{render.lampsAt=v;};gl.uniform1f(U.commerce,life?life.commerce:.5);
    // High dynamic range and the Studio's tone curve: the shared post kit (post.js) on this context. The scene is drawn
    // into a multisampled half-float target; what is above white (the sun's disc) is kept and bloomed, and the composite
    // applies the SAME exposure, tone curve, bloom and vignette as the Studio (its settings object is shared, so
    // Atmosphere > Rendering governs both). Without post.js, without float targets, or with Detail off, Travel draws
    // straight to the canvas as it always did.
    let post=null;
    if(root.OzonePost&&gl.canvas)try{
      const studio=typeof POST!=='undefined'&&POST.cfg?POST.cfg:null;
      post=root.OzonePost.create(gl,gl.canvas,{cfg:studio,share:!!studio,samples:lowPower?2:4,ao:!!kit, // the simple crowns are not drawn under ambient occlusion
        restore(){ // the composite used texture unit 1 and its own program: Travel's are put back
          gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,leaves);gl.activeTexture(gl.TEXTURE0);
          gl.enable(gl.DEPTH_TEST);gl.useProgram(prog);
        }});
      if(!post.ok){console.info('Island Travel: no HDR here ('+post.why+')');post=null;}
    }catch(e){console.warn('Island Travel draws without the post kit',e);post=null;gl.useProgram(prog);}
    gl.useProgram(prog);
    const detailed=!!(atlas&&root.VegTrees);
    // Reuse the Studio skeleton for both detailed levels. Only instance
    // buffers change as new 8 m cells enter the active view.
    const models=[],modelVerts=[];
    // A city adds red maple (model 5) and witherod shrubs (7) for its streets, parks and yards (islandtravel.js tree);
    // a model's odd number marks it broadleaf, as the crowns read it.
    if(detailed)for(const species of ['rspruce','smaple','hemlock','wbirch',...(g.city?[null,'rmaple',null,'witherod']:[])]){
      const V=root.VegTrees;
      if(!species){models.push(null,null);modelVerts.push(null,null);continue;}
      const skeleton=V.growTree(V.resolveTreeParams(species,{seed:4211}));
      for(const lod of [1,2]){
        const vertices=V.meshTree(skeleton,lod,.35).array();
        models.push(plantMesh(vertices));modelVerts.push(vertices);
      }
    }
    function plantMesh(vertices){
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      buffer(gl.ARRAY_BUFFER,vertices);attr(0,3,10,0);attr(1,3,10,3);attr(2,3,10,6);attr(5,1,10,9);
      const b=buffer(gl.ARRAY_BUFFER,new Float32Array(6));
      attr(3,4,6,0);attr(4,2,6,4);
      gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
      return {vao,b,vertices:vertices.length/10,instances:0};
    }
    const ferns=root.VegFerns?['nyfern','sensitive'].map(id=>
      plantMesh(root.VegFerns.generateFern(id,{seed:4211,quality:.35}).lods[1])):[];
    gl.bindVertexArray(null);
    const farShape=treeShape(4,true),farTrees=buffer(gl.ARRAY_BUFFER,farShape.verts);
    const farCrowns=buffer(gl.ELEMENT_ARRAY_BUFFER,farShape.indices);
    const shape=treeShape(),trees=buffer(gl.ARRAY_BUFFER,shape.verts);
    const crowns=buffer(gl.ELEMENT_ARRAY_BUFFER,shape.indices);
    const grid=buffer(gl.ELEMENT_ARRAY_BUFFER,T.indices);
    function make(verts,index,forest=false,far=false,terrain=false){
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const b=buffer(gl.ARRAY_BUFFER,verts);
      if(forest){
        attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
        gl.bindBuffer(gl.ARRAY_BUFFER,far?farTrees:trees);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
      const stride=forest?9:terrain?T.STRIDE:T.PROP_STRIDE;
      if(terrain){attr(6,1,stride,T.PROP_STRIDE);attr(3,4,stride,T.PROP_STRIDE+1);attr(7,3,stride,T.PROP_STRIDE+5);}
      attr(0,3,stride,0);attr(1,3,stride,3);attr(2,3,stride,6);
      if(!forest)attr(5,4,stride,9);
      return {vao,b,count:verts.length/6};
    }
    // Reuse the Studio rock generator. Each shape has one instance buffer,
    // rebuilt only when the travel tiles around the camera change.
    const rocks=root.OzoneRockGen?['cobble','block','boulder','slab','shelf'].map((kind,index)=>{
      const rock=root.OzoneRockGen.make(kind,425+index,{levels:[index>1?2:1]}).lods[0];
      const vertices=new Float32Array(rock.length/10*T.PROP_STRIDE);
      for(let i=0,j=0;i<rock.length;i+=10,j+=T.PROP_STRIDE){
        vertices.set([rock[i],rock[i+1],rock[i+2],.85,.83,.78,rock[i+3],rock[i+4],rock[i+5],rock[i+9]],j);
      }
      const mesh=make(vertices,grid);
      const instances=buffer(gl.ARRAY_BUFFER,new Float32Array(0));
      attr(3,4,6,0);attr(4,2,6,4);
      gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
      return {...mesh,instances,count:0,vertices:vertices.length/T.PROP_STRIDE};
    }):[];
    /* THE BOULDERS (2.5, islandrock.js): two models of each shape at three levels, their copies sorted by distance whenever the
     * camera has gone 16 m or a block has come in; the blocks round it are laid a few milliseconds a frame, the nearest first. */
    const RK=root.OzoneIslandRock,big=surface.rock&&root.OzoneRockGen&&RK?(()=>{
      const REACH=520,LEVELS=[[3,55],[2,190],[1,Infinity]],sets=[];
      RK.SHAPES.forEach((kind,shape)=>{for(let v=0;v<2;v++){
        const rock=root.OzoneRockGen.make(kind,611+shape*17+v*5,{levels:LEVELS.map(l=>l[0])});
        rock.lods.forEach((L,lod)=>{
          const vertices=new Float32Array(L.length/10*T.PROP_STRIDE);
          for(let i=0,j=0;i<L.length;i+=10,j+=T.PROP_STRIDE)vertices.set([L[i],L[i+1],L[i+2],.85,.83,.78,L[i+3],L[i+4],L[i+5],L[i+9]],j);
          const mesh=make(vertices,grid),instances=buffer(gl.ARRAY_BUFFER,new Float32Array(0));
          attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
          sets.push({...mesh,instances,shape,v,lod,count:0,vertices:L.length/10});
        });
      }});
      let blocks=[],todo=[],at='',cell='';
      const place=s=>{
        const groups=sets.map(()=>[]);let n=0;
        for(const [b,list] of blocks)for(const q of list){
          const d=Math.hypot(q.x-s.x,q.y-s.y,q.z-s.z);if(d>REACH)continue;
          const near=d/Math.max(1,q.dia/3),lod=near<LEVELS[0][1]?0:near<LEVELS[1][1]?1:2,v=q.yaw*97%1<.5?0:1;
          groups[q.shape*6+v*3+lod].push(q.x,q.y,q.z,q.dia,q.salt?1:0,1+q.yaw*.999);n++;
        }
        sets.forEach((m,k)=>{m.count=groups[k].length/6;if(m.count){gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(groups[k]),gl.DYNAMIC_DRAW);}});
        big.count=n;
      };
      return {count:0,
        update(s,full){
          if(!full||s.agl>420){if(blocks.length||big.count){blocks=[];todo=[];at='';sets.forEach(m=>m.count=0);big.count=0;}return;}
          const S=RK.BLOCK,ci=Math.floor(s.x/S),cj=Math.floor(s.z/S),k=ci+'/'+cj;let fresh=false;
          if(k!==at){
            at=k;const have=new Map(blocks);blocks=[];todo=[];const m=Math.ceil(REACH/S);
            for(let i=ci-m;i<=ci+m;i++)for(let j=cj-m;j<=cj+m;j++){const d=Math.hypot((i+.5)*S-s.x,(j+.5)*S-s.z);if(d>REACH+S*.7)continue;const id=i+'/'+j;if(have.has(id))blocks.push([id,have.get(id)]);else todo.push([d,i,j,id]);}
            todo.sort((a,b)=>a[0]-b[0]);fresh=true;
          }
          if(todo.length){const t=performance.now();while(todo.length&&performance.now()-t<3){const [,i,j,id]=todo.shift(),list=surface.rock.boulderBlock(i,j);if(list.length)blocks.push([id,list]);fresh=fresh||list.length>0;}}
          const c=Math.floor(s.x/16)+'/'+Math.floor(s.z/16)+'/'+Math.floor(s.agl/16);if(fresh||c!==cell){cell=c;place(s);}
        },
        draw(near){gl.uniform1i(U.kind,10);for(const m of sets)if(m.count&&!(near&&m.lod>1)){gl.bindVertexArray(m.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.count);}}
      };
    })():null;
    const {decks,rails}=bridgeMeshes(surface);
    const bridgeDeck=make(decks,grid),bridgeRails=make(rails,grid);
    // THINGS (4.3, explore.js): solid models set down in a region handed over (a wind farm's machines and pads): the fixed parts once,
    // the turning ones (a rotor) written again each picture. Drawn as the bridge rails are: their own colours, matte.
    const TH=g.things&&g.things.fixed?g.things:null,thingsFixed=TH&&TH.fixed.length?make(TH.fixed,grid):null; // { fixed, count, turn(seconds, out) }, in the prop layout: handed in ready
    const thingsTurn=TH&&TH.count?{data:new Float32Array(TH.count*T.PROP_STRIDE),mesh:null,at:-1}:null;
    if(thingsTurn){TH.turn(0,thingsTurn.data);thingsTurn.mesh=make(thingsTurn.data,grid);}
    function drawThings(time){
      if(!TH)return;gl.uniform1i(U.kind,9);
      if(thingsFixed){gl.bindVertexArray(thingsFixed.vao);gl.drawArrays(gl.TRIANGLES,0,TH.fixed.length/T.PROP_STRIDE);}
      if(thingsTurn){if(thingsTurn.at!==time){thingsTurn.at=time;TH.turn(time/1000,thingsTurn.data);gl.bindBuffer(gl.ARRAY_BUFFER,thingsTurn.mesh.b);gl.bufferSubData(gl.ARRAY_BUFFER,0,thingsTurn.data);}
        gl.bindVertexArray(thingsTurn.mesh.vao);gl.drawArrays(gl.TRIANGLES,0,thingsTurn.data.length/T.PROP_STRIDE);}
    }
    const floor=root.OzoneGroundcover&&surface.floorBlock?[
      ['grit',.51,.48,.43],['leaves',.45,.32,.16],['needles',.38,.28,.16],['twigs',.32,.23,.15]
    ].map(([name,r,g,b])=>{
      const patch=root.OzoneGroundcover.patch(name),verts=new Float32Array(patch.i.length*T.PROP_STRIDE);
      patch.i.forEach((index,j)=>{
        const k=index*8,v=patch.v,shade=v[k+6]*(.76+.46*v[k+7]);
        verts.set([v[k],v[k+1],v[k+2],r*shade,g*shade,b*shade,v[k+3],v[k+4],v[k+5]],j*T.PROP_STRIDE);
      });
      const mesh=make(verts,grid),instances=buffer(gl.ARRAY_BUFFER,new Float32Array(0));
      attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
      return {...mesh,instances,vertices:patch.i.length,count:0};
    }):[];
    // One instanced mesh per kind of street life, each with its own instance buffer (x, y, z, heading, variant, phase; and a
    // vehicle's slope and bank).
    const street=life?(()=>{
      const M=root.OzoneCityActivity.meshes(),one=(verts,source)=>{
        const mesh=make(verts,grid),instances=buffer(gl.ARRAY_BUFFER,new Float32Array(0));
        const ride=/car|parked|bus|tram/i.test(source),stride=ride?root.OzoneCityActivity.RIDE:root.OzoneCityActivity.STRIDE;
        attr(3,4,stride,0);attr(4,2,stride,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);
        if(ride){attr(7,2,stride,6);gl.vertexAttribDivisor(7,1);}
        gl.bindVertexArray(null);
        return {...mesh,instances,stride,count:0,vertices:verts.length/M.VERTEX,source};
      };
      return [one(M.car,'cars'),one(M.car,'parked'),one(M.person,'people'),
        one(M.farCar,'farCars'),one(M.farCar,'farParked'),one(M.farPerson,'farPeople'),one(M.bus,'bus'),one(M.tram,'tram'),one(M.lamp,'lamps'),
        one(M.balcony,'balcony'),one(M.awning,'awning'),one(M.unit,'unit'),one(M.planter,'planter')];
    })():null;
    const staging={};
    // THE PHOTOGRAPHED CARS: near ones whole, those down the street at their second level, the drawn car far off; drawn one
    // batch a model and level, moving and parked together.
    const lots=[];
    function packed_(data,ex,ez,none){const RD=root.OzoneCityActivity.RIDE;
      const far=[],put=(l,c,a,i)=>{const k=l*pack.cars.length+c,b=lots[k]=lots[k]||{n:0,a:new Float32Array(RD*32)};if((b.n+1)*RD>b.a.length){const w=new Float32Array(b.a.length*2);w.set(b.a);b.a=w;}for(let j=0;j<RD;j++)b.a[b.n*RD+j]=a[i+j];b.n++;};
      for(const b of lots)if(b)b.n=0;
      const bus=root.OzoneCityActivity.CITYBUS;for(let i=0;bus<pack.cars.length&&i<data.bus.length;i+=RD){const d=Math.hypot(data.bus[i]-ex,data.bus[i+2]-ez);if(d>400)continue;const k=(d<60?0:1)*pack.cars.length+bus;put(d<60?0:1,bus,data.bus,i);lots[k].a[(lots[k].n-1)*RD+4]=bus*8+data.bus[i+4]%8;data.bus[i+1]-=1e5;}
      for(const src of [data.cars,data.parked])for(let i=0;i<src.length;i+=RD){
        const d=Math.hypot(src[i]-ex,src[i+2]-ez);if(d>150){for(let j=0;j<RD;j++)far.push(src[i+j]);continue;}
        put(d<38?0:1,Math.min(pack.cars.length-1,Math.floor(src[i+4]/8)),src,i);
      }
      data.cars=data.parked=data.farParked=none;data.farCars=new Float32Array(far);
    }
    function drawPack(){
      if(U===main){gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D_ARRAY,pack.tex);gl.activeTexture(gl.TEXTURE0);}
      lots.forEach((b,k)=>{if(!b||!b.n)return;const n=pack.cars.length,m=pack.cars[k%n].lods[Math.floor(k/n)];
        gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,b.a.subarray(0,b.n*root.OzoneCityActivity.RIDE),gl.DYNAMIC_DRAW);
        gl.bindVertexArray(m.vao);gl.drawElementsInstanced(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0,b.n);});
    }
    let crowdBuffer=null,crowdRuns=[],crowdOne=null;
    function crowdLevel(p,l,buf,first,n){const m=p.lods[l],S=4*root.OzoneCityActivity.STRIDE;
      gl.uniform4fv(U.uBody,p.body);gl.bindVertexArray(m.vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.vertexAttribPointer(3,4,gl.FLOAT,false,S,first*S);gl.vertexAttribPointer(4,2,gl.FLOAT,false,S,first*S+16);
      gl.drawElementsInstanced(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0,n);}
    const crowdPictures=()=>{if(U===main){gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D_ARRAY,crowd.tex);gl.activeTexture(gl.TEXTURE0);}};
    /** The people on the street, sorted by model and by how far off they are: whole to 16 m, then two coarser levels. In the shadows'
     *  pass the coarser ones do, and none past 90 m. */
    function drawCrowd(a,ex,ey,ez){
      const S=root.OzoneCityActivity.STRIDE,N=crowd.people.length,runs=[],shade=U!==main;let chat=null;
      for(let i=0;i<a.length;i+=S){const d=Math.hypot(a[i]-ex,a[i+1]-ey,a[i+2]-ez),k=CZ.of(a[i+4]);if(d>(shade?90:480)||k<0||k>=N)continue;if(a[i+5]<-1.9&&render.acting){chat=[k,a.slice(i,i+S)];continue;} /* who is talked to: below */ const l=d<16?+shade:d<46?1:2;(runs[k*3+l]=runs[k*3+l]||[]).push(i);}
      if(chat){
        crowdOne=crowdOne||gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,crowdOne);gl.bufferData(gl.ARRAY_BUFFER,chat[1],gl.DYNAMIC_DRAW);gl.uniform4fv(U.uTalk,render.acting);
        if(!shade){const t=crowd.closeup(chat[0]);gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.activeTexture(gl.TEXTURE0);}
        crowdLevel(crowd.people[chat[0]],0,crowdOne,0,1);
      }
      let n=0;for(const q of runs)if(q)n+=q.length;if(!n)return;
      const all=new Float32Array(n*S);let at=0;crowdRuns.length=0;
      runs.forEach((q,r)=>{if(!q)return;crowdRuns.push([r,at/S,q.length]);for(const i of q){for(let j=0;j<S;j++)all[at+j]=a[i+j];at+=S;}});
      crowdBuffer=crowdBuffer||gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,crowdBuffer);gl.bufferData(gl.ARRAY_BUFFER,all,gl.DYNAMIC_DRAW);
      crowdPictures();for(const [r,first,q] of crowdRuns)crowdLevel(crowd.people[Math.floor(r/3)],r%3,crowdBuffer,first,q);
    }
    let lifeTime=0;
    function drawStreet(s,time,ex,ez){
      const dt=lifeTime?Math.min(.25,(time-lifeTime)/1000):0;lifeTime=time;
      const moved=life.update(dt,ex,ez,Number.isFinite(s.hour)?s.hour:12,obstacles),o=life.out;
      // Buses and trams share one array: split it by the tram flag in the variant.
      let bus=o.transit,tram=null;
      if(o.transit.length){const b=[],t=[];const n=root.OzoneCityActivity.RIDE;for(let i=0;i<o.transit.length;i+=n)(o.transit[i+4]>15.5?t:b).push(...o.transit.subarray(i,i+n));bus=new Float32Array(b);tram=new Float32Array(t);}
      const none=new Float32Array(0),data={cars:o.cars,people:o.people,bus,tram:tram||none,parked:o.parked,lamps:o.lamps,balcony:o.balcony||none,awning:o.awning||none,unit:o.unit||none,planter:o.planter||none};
      // LED (2.13): people a game moves itself (render.led: x, y, z, heading, look, state for each, as the street's own; 20π on the
      // heading makes one of them one of the dead, 40π a large one). They are drawn with the rest.
      const led=render.led;if(led&&led.length){const a=new Float32Array(data.people.length+led.length);a.set(data.people);a.set(led,data.people.length);data.people=a;}
      const packed=!!(pack&&pack.on),folkOn=!!(crowd&&crowd.on),walkers=data.people;
      if(folkOn)data.people=none;else if(CZ){data.people=walkers.slice();for(let i=4;i<walkers.length;i+=root.OzoneCityActivity.STRIDE)data.people[i]%=64;} // the drawn person knows a variant only
      if(packed)packed_(data,ex,ez,none);
      for(const [key,far,radius] of [['cars','farCars',105],['parked','farParked',105],['people','farPeople',64]]){
        if(packed&&key!=='people')continue;
        const split=root.OzoneCityActivity.splitDistance(data[key],staging[key],ex,ez,radius,key==='people'?root.OzoneCityActivity.STRIDE:root.OzoneCityActivity.RIDE);
        staging[key]=split.buffer;data[key]=split.near;data[far]=split.far;
      }
      gl.uniform1i(U.kind,12);if(render.acting)gl.uniform4fv(U.uTalk,render.acting);
      for(const m of street){
        const still=['lamps','balcony','awning','unit','planter'].includes(m.source);
        if(!still||moved){gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,data[m.source],gl.DYNAMIC_DRAW);m.count=data[m.source].length/m.stride;}
        if(!m.count)continue;
        gl.bindVertexArray(m.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.count);
      }
      if(packed)drawPack();
      if(folkOn)drawCrowd(walkers,ex,s.y,ez);
      stats.life=life.counts;
    }
    /* KNOCKS AND WRECKAGE (2.0, cityphysics.js). After each step of the controller, collide() finds what the driven
     * vehicle touched among the street life near it and the loose bodies, the knock goes back to the vehicle
     * (islandtravel.js impulse), what was hit leaves the street and becomes a loose body: a car shoved, spun or rolled, a
     * person thrown, a lamp falling. A tree the controller snapped (its events) falls too, and the forest blocks it stood
     * in are made again without it. Each body is drawn by its own rotation (the tilt uniform). */
    const PH=root.OzoneCityPhysics,I3=[1,0,0,0,1,0,0,0,1];
    gl.uniformMatrix3fv(U.tilt,false,I3);
    const FW=()=>surface.freeway,probe={}; // the freeway (3.1): what is on it stands on it, what is under it does not
    const floorAt=(x,z,from)=>{probe.from=FW()||surface.inside?from:undefined;return surface.sample(x,z,probe).y;},feet=s=>s.fall?s.fall.h:s.y-(s.mode==='drive'?s.vehicle.eye[1]:s.mode==='walk'?NAV.EYE:0);
    const air0={ground:(x,z,y)=>FW()?floorAt(x,z,y):surface.sample(x,z).y,wall:(x,z,r,y)=>{const F=FW();if(F&&y!==undefined){const h=F.rail(x,z,r,y);if(h)return h;if(F.deck(x,z,y))return null;}return surface.wallHit?.(x,z,r);}}; // .g: another gravity, while a game wants one
    const loose=PH?PH.world(air0):null;
    // TYRE TRACKS (2.2, tiretracks.js): where the driven vehicle's wheels go off the pavement they leave their print, laid once
    // a frame here and drawn over the ground in render().
    const TRK=root.OzoneTracks||null,treads=TRK?TRK.trail():null;
    let tracks=null,rutted='';
    if(treads)try{tracks=TRK.painter(gl);}catch(e){console.warn('Tyre tracks are not drawn',e);}
    if(kit)kit.trail=treads;
    function rut(s){
      const v=s.vehicle,on=s.mode==='drive'&&!v.walker&&v.TR,key=on?s.vehicleId:'';
      if(key!==rutted){TRK.lift(treads);rutted=key;}
      TRK.focus(treads,[s.x,0,s.z]);
      if(!on)return;
      const sn=Math.sin(s.yaw),cs=Math.cos(s.yaw),drop=p=>[p[0],surface.drawnY(p[0],p[2]),p[2]];
      TRK.lay(treads,{WB:v.WB,TR:v.TR,WW:v.WW,steer:s.steer,slip:s.slip,drop,at(right,ahead){
        const x=s.x+cs*right+sn*ahead,z=s.z+sn*right-cs*ahead,name=surface.imprint(x,z),[kind,k]=TRK.kindOf(name);
        return {p:[x,surface.drawnY(x,z),z],kind,k:name?k:0};
      }});
    }
    let obstacles=[];
    /* ON FOOT AMONG THE TRAFFIC (3.1, cityphysics.js standing, thrown). What drives, stands parked or lies wrecked near one on foot is solid; and what
     * comes at them faster than a shove throws them as it would anybody: they are one of the loose bodies till it lies still, the camera with it, and
     * then they get up. s.down { b (the body), t, up } while it lasts. render.throw(v, by) does the same for a game. A driver sees one on foot, as a
     * driver does, a moment late: step out in front of one and it may not stop in time. */
    let round=[],seenAt=[];const VEHICLE=new Set(['car','parked','bus','tram']),SEES=.85,RISE=.75;
    const soles=s=>s.y-NAV.EYE;
    let stoodOn=null,rode=null; // (4.7) what was last stood on, and where it was when they were last carried by it
    if(PH)surface.perch=(x,z,y)=>{const on=round.length||loose.bodies.length?PH.perch(x,z,y,round,loose.bodies):null;if(on&&on.key){on.vx=0;on.vz=0;}stoodOn=on;return on;}; // (4.6) what one on foot can stand on: the cars. (4.7) What moves carries them by where it has got to (onFoot), not by its speed
    if(PH)surface.solids=(x,z,r,y)=>{const c=round.length||loose.bodies.length?PH.standing(x,z,y??surface.sample(x,z).y,r,round,loose.bodies):null;return c&&{nx:c.nx,nz:c.nz,depth:c.depth};};
    const HOLD0=[.03,.16,0,.03,.03,.16,0,.03,0,0,0,0,.03,0,0,0,0,0,0,2,0,0,0,0,.01,0,0,0],HOLD1=[1.05,.25,.1,.1,1.05,.25,.1,.1,.35,0,0,0,.03,0,0,0,-.42,.03,-.95,2,.34,.02,0,-.95,.46,.05,0,0],rise=new Float32Array(28); // on one's feet; and on hands and one knee
    const clear=(x,z,y)=>FW()?.deck(x,z,y)?!FW().rail(x,z,.4,y)&&!surface.solids(x,z,.42,y):!surface.blocked(x,z,.45)&&!surface.trunk(x,z,.4)&&(surface.sample(x,z).wadeDepth||0)<.5&&!surface.solids(x,z,.42)&&!FW()?.rail(x,z,.4,surface.sample(x,z).y);
    /** They leave the ground: v [x, y, z] m/s; by: { kind, speed } what did it. */
    function throwWalker(s,v,by,body){
      if(!loose||s.mode!=='walk'||s.down)return false;
      const b=body||PH.rigid('person',s.x,soles(s),s.z,s.yaw-Math.PI/2,{variant:CZ&&s.citizen>=0?CZ.code(3,s.citizen):3,phase:-1.45});if(v){b.v=v;const k=Math.hypot(...v);b.w=[(Math.random()-.5)*k,(Math.random()-.5)*k*.6,(Math.random()-.5)*k-(k>4?4:1)];}
      loose.add([b]);s.down={b,t:0,rest:0,up:0,see:s.seeWalker};s.still=true;s.seeWalker=true;s.speed=0;s.fist=null;startle=Math.max(startle,14);root.OzoneAudio?.impact?.(true,.3,[{kind:'person',speed:8}]);render.onStruck?.(by||{kind:'blow',speed:Math.hypot(b.v[0],b.v[2])});return true;
    }
    /* DENTS, BROKEN GLASS AND STEAM (4.7, cardamage.js). A car that is struck keeps what it got: each loose car has its own damage (b.harm), and
     * so has each vehicle the visitor has driven (owned, by its id). harmed() reads what collide(), cascade() and burst() say was hit, where and
     * how hard; a wreck that comes down on its roof or goes into a wall says so itself (b.bumps), and two wrecks that meet (loose.o.clashed).
     * The shader is given a car's dents only while that car is drawn: a car that was never hit costs nothing. */
    const harmU=DMG?DMG.uniforms():null,owned=new Map(),harm={owned,dent,dentOwn,on:true},steam=[]; // on (4.10.1): whether what the visitor drives is harmed at all
    let shapesIn=false;
    const shapeFor=b=>pack&&pack.shapes?pack.shapes[Math.min(pack.shapes.length-1,Math.floor((b.variant||0)/8))]:null;
    function showHarm(D,seed,own){
      if(!D||!D.hits||!DMG.pack(D,harmU,seed))return false;
      if(own)gl.uniform4f(U.uGlassH,0,0,0,0);else gl.uniform4fv(U.uGlassH,harmU.glass);
      gl.uniform4fv(U.uDent,harmU.dent);gl.uniform4fv(U.uDentP,harmU.push);gl.uniform4fv(U.uHarm,harmU.state);return true;
    }
    const hideHarm=()=>gl.uniform4f(U.uHarm,0,0,0,0);
    /** What a knock let loose, in the world: glass in the air, and the noise of it. at: a place in the car's own axes → the world's. */
    function harmFx(ev,place){
      for(const e of ev){
        if(e.type!=='shatter')continue;const q=place(e.at);
        if(fx&&fx.glass)fx.glass(q[0],q[1],q[2],q[1]-groundY(q[0],q[2]));root.OzoneAudio?.impact?.(false,.16,[{kind:'prop',name:'shelter',speed:9}]);
      }
    }
    /** A loose car is struck at a place of the world ([x, y or null: at its bumpers' height, z]) the way n ([x, y, z]), which changed its speed by dv. */
    function dent(b,at,n,dv,o){
      if(!DMG||b.kind!=='car'||b.mode!=='rigid'||!(dv>DMG.FELT))return;
      const q=PH.pose(b),p=DMG.into(q.origin,b.R,[at[0],at[1]??q.origin[1],at[2]]);if(at[1]==null)p[1]=null;
      b.harm=b.harm||DMG.fresh();const ev=DMG.hit(b.harm,shapeFor(b),p,DMG.turned(b.R,n),dv,o);
      if(b.parked&&b.harm.hits===1)b.harm.alarm=16; // somebody's car: its alarm goes
      if(ev.length)harmFx(ev,a=>{const w=PH.apply(b.R,a);return [q.origin[0]+w[0],q.origin[1]+w[1],q.origin[2]+w[2]];});
    }
    /** The same for the vehicle that is driven: struck at (x, z) the way (nx, nz). Its shape is the box it drives as. */
    function dentOwn(s,x,z,nx,nz,dv){
      if(!DMG||!harm.on||s.vehicle.walker||!(dv>DMG.FELT))return;
      let D=owned.get(s.vehicleId);if(!D)owned.set(s.vehicleId,D=DMG.fresh());
      const fx_=Math.sin(s.yaw),fz_=-Math.cos(s.yaw),rx=Math.cos(s.yaw),rz=Math.sin(s.yaw),dx=x-s.x,dz=z-s.z,V=s.vehicle,S={len:V.half[1],wide:V.half[0],tall:Math.max(1.1,V.eye[1]+.2)};
      DMG.hit(D,S,[dx*fx_+dz*fz_,null,dx*rx+dz*rz],[nx*fx_+nz*fz_,0,nx*rx+nz*rz],dv);
    }
    /** What was hit, as cityphysics.js tells it: each thing struck and whatever struck it. s: the visitor, if it was their vehicle that did. */
    function harmed(hits,s){
      if(!DMG)return;
      for(const h of hits){
        if(!h.at)continue;
        if(h.body)dent(h.body,[h.at[0],null,h.at[1]],[h.n[0],0,h.n[1]],h.dv||h.speed);
        if(h.by)dent(h.by,[h.at[0],null,h.at[1]],[-h.n[0],0,-h.n[1]],h.back||0);
        else if(s&&s.mode==='drive')dentOwn(s,h.at[0],h.at[1],-h.n[0],-h.n[1],h.back||0);
      }
    }
    if(loose&&DMG)loose.o.clashed=(a,b,v)=>{ // two wrecks meet: each is dented where the other is
      const dx=b.c[0]-a.c[0],dy=b.c[1]-a.c[1],dz=b.c[2]-a.c[2],l=Math.hypot(dx,dy,dz)||1,n=[dx/l,dy/l,dz/l],at=[(a.c[0]+b.c[0])/2,(a.c[1]+b.c[1])/2,(a.c[2]+b.c[2])/2];
      dent(b,at,n,Math.max(v*1.2*a.m/(a.m+b.m),a.kind==='person'?v*.35:0));dent(a,at,[-n[0],-n[1],-n[2]],Math.max(v*1.2*b.m/(a.m+b.m),b.kind==='person'?v*.35:0));
    };
    /** Once a frame: the cars' shapes when they have come; what the wrecks ran into; the driven vehicle's walls and trees, and what its dents do
     *  to how it goes; and the steam of those whose radiators are open. */
    function harmStep(s,dt){
      if(!DMG||!PH)return;dt=Math.min(dt,.1);
      if(!shapesIn&&pack&&pack.shapes){shapesIn=true;PH.shapes(pack.shapes);}
      steam.length=0;
      for(const b of loose.bodies){
        if(b.kind!=='car'||b.mode!=='rigid')continue;
        if(!b.bumps)b.bumps=[];
        else if(b.bumps.length){
          const B=b.bumps,q=PH.pose(b),S=shapeFor(b)||DMG.BOX;
          for(let i=0;i<B.length;i+=4){
            if(B[i]===9){dent(b,[b.c[0]-B[i+1]*b.he[2],null,b.c[2]-B[i+2]*b.he[2]],[B[i+1],0,B[i+2]],B[i+3]*1.3);continue;} // a wall
            if(B[i+1]<0)continue; // it came down on its wheels
            const w=PH.apply(b.R,[B[i]*S.len*.7,S.tall,B[i+2]*S.wide*.8]),d=PH.apply(b.R,[-B[i]*.2,-1,-B[i+2]*.2]);
            dent(b,[q.origin[0]+w[0],q.origin[1]+w[1],q.origin[2]+w[2]],d,B[i+3]*.75,{roof:true});
          }
          B.length=0;
        }
        const D=b.harm;if(!D)continue;DMG.tick(D,dt);
        const k=DMG.steaming(D);if(k>0){const S=shapeFor(b)||DMG.BOX,q=PH.pose(b),w=PH.apply(b.R,[S.len*.72,Math.min(S.tall,1.05),0]);steam.push({kind:'wreck',x:q.origin[0]+w[0],y:q.origin[1]+w[1],z:q.origin[2]+w[2],k,oil:D.wear>.55});}
      }
      if(s.mode==='drive'&&!s.vehicle.walker){
        const fx_=Math.sin(s.yaw),fz_=-Math.cos(s.yaw),A=s.vehicle.half[1];
        for(const e of s.events||[]){
          if(e.type==='tree'&&e.tree){const a=Math.sign((e.vx||0)*fx_+(e.vz||0)*fz_)||1;dentOwn(s,s.x+fx_*A*a,s.z+fz_*A*a,-fx_*a,-fz_*a,e.speed*.55);continue;}
          if(!(e.speed>0)||e.type!=='wall'&&e.type!=='rock'&&e.type!=='tree'&&e.type!=='pier'&&e.type!=='median'&&e.type!=='guardrail'||e.x==null)continue;
          // Where along it (its front, its middle or its back, as islandtravel.js knock() tries them), and the side it was sliding or turning to.
          const along=(e.x-s.x)*fx_+(e.z-s.z)*fz_,side=Math.sign(s.slip||0)||Math.sign(s.yawRate||0)||1,end=Math.abs(along)>A*.3?Math.sign(along):0,b=end?side*.45:side;
          const x=s.x+fx_*A*end+Math.cos(s.yaw)*s.vehicle.half[0]*b,z=s.z+fz_*A*end+Math.sin(s.yaw)*s.vehicle.half[0]*b;
          dentOwn(s,x,z,-fx_*end-Math.cos(s.yaw)*b*(end?.3:1),-fz_*end-Math.sin(s.yaw)*b*(end?.3:1),e.speed*(e.type==='guardrail'?.7:1.2));
        }
        const D=harm.on&&owned.get(s.vehicleId);
        if(D&&D.hits){
          DMG.tick(D,dt);const E=DMG.drive(D),v=Math.abs(s.speed),cap=(s.felt?.top||60)*E.top;
          if(!s.fall&&v>1)s.yaw+=E.pull*s.speed*dt; // it pulls to the side that was hit
          if(v>cap)s.speed-=Math.sign(s.speed)*Math.min(v-cap,7*dt); // and has less to give
          const k=DMG.steaming(D);if(k>0)steam.push({kind:'wreck',x:s.x+fx_*A*.7,y:s.y-s.vehicle.eye[1]+Math.min(1.1,s.vehicle.eye[1]*.75),z:s.z+fz_*A*.7,k,oil:D.wear>.55});
        }
      }
      if(fx&&fx.also)fx.also(steam);
    }
    /** (4.7) Whoever stands on something that moves goes with it: by how far it has gone and how far it has turned since they were last looked at. */
    function carried(s){
      const on=s.perched&&!s.fall&&!s.down?stoodOn:null,q=on&&on.key?PH.where(on.key,round,loose.bodies):null;
      if(q&&rode&&rode.key===on.key){
        const dh=Math.atan2(Math.sin(q.h-rode.h),Math.cos(q.h-rode.h)),c=Math.cos(dh),n=Math.sin(dh),dx=s.x-rode.x,dz=s.z-rode.z,x=q.x+dx*c-dz*n,z=q.z+dx*n+dz*c;
        if(Math.hypot(x-s.x,z-s.z)<4&&!surface.blocked(x,z,.3)){s.x=x;s.z=z;s.yaw+=dh;}
      }
      rode=q?{key:on.key,x:q.x,z:q.z,h:q.h}:null;
    }
    function onFoot(s,dt,time){dt=Math.min(dt,.1);
      if(!PH)return;
      if(s.mode!=='walk'){round=[];seenAt=[];if(s.down){const i=loose.bodies.indexOf(s.down.b);if(i>=0)loose.bodies.splice(i,1);s.seeWalker=s.down.see;s.down=null;s.still=false;}return;}
      round=life?life.near(s.x,s.z,17).filter(q=>VEHICLE.has(q.kind)&&(!FW()||Math.abs(q.y-soles(s))<3.4)):[];if(render.solid)round.push(...render.solid(s.x,s.z,17));
      carried(s);
      const D=s.down;
      if(!D){
        const c=PH.standing(s.x,s.z,soles(s),.4,round,loose.bodies);
        if(c&&c.closing>PH.THROW&&!s.safe){const cs=Math.cos(s.yaw),sn=Math.sin(s.yaw),b=PH.thrown(s.x,soles(s),s.z,s.yaw-Math.PI/2,c,{vx:sn*s.speed,vz:-cs*s.speed,variant:CZ&&s.citizen>=0?CZ.code(3,s.citizen):3});
          const o=c.t&&c.t.ref&&c.t.ref.o;if(o&&Number.isFinite(o.v))o.v*=.45;throwWalker(s,null,{kind:c.kind,speed:c.closing,variant:c.t&&c.t.variant},b);}
        else if(c&&c.depth>0){const x=s.x+c.nx*Math.min(c.depth,.6),z=s.z+c.nz*Math.min(c.depth,.6);if(!surface.blocked(x,z,.35)){s.x=x;s.z=z;}} // a slow one pushes them along
      }else if(!D.up){
        const b=D.b;D.t+=dt;b.age=0;const v=Math.hypot(...b.v);D.rest=v<.7?D.rest+dt:0;
        s.x=b.c[0];s.z=b.c[2];const g0=floorAt(s.x,s.z,b.c[1]),h=Math.max(g0+.75,Math.min(b.c[1]+.5,g0+30));D.y=D.y==null?s.y:D.y+(h-D.y)*Math.min(1,dt*9);s.y=D.y;
        if(D.t>1.3&&(b.asleep||D.rest>.55)||D.t>7){
          let x=s.x,z=s.z;for(let r=0,ok=false;r<14&&!ok;r+=.5)for(let a=0;a<(r?12:1);a++){const X=b.c[0]+Math.cos(a*.5236)*r,Z=b.c[2]+Math.sin(a*.5236)*r;if(clear(X,Z,b.c[1])){x=X;z=Z;ok=true;break;}}
          const i=loose.bodies.indexOf(b);if(i>=0)loose.bodies.splice(i,1);s.x=x;s.z=z;D.up=1e-4;D.on=b.c[1];
        }
      }
      if(s.down&&s.down.up){ // onto a knee, and up
        const D=s.down;D.up+=dt/RISE;const k=Math.min(1,D.up),e=k*k*(3-2*k),y=floorAt(s.x,s.z,D.on)+NAV.EYE;D.y+=(y-D.y)*Math.min(1,dt*7);s.y=D.y+(y-D.y)*e;for(let i=0;i<28;i++)rise[i]=HOLD1[i]+(HOLD0[i]-HOLD1[i])*e;rise[19]=2;s.fist=rise;
        if(k>=1){s.seeWalker=D.see;s.down=null;s.still=false;s.fist=null;render.onStruck?.({kind:'up'});}
      }
      seenAt.push([time,s.x,s.z]);while(seenAt.length>2&&time-seenAt[1][0]>SEES)seenAt.shift();
    }
    const wreckMeshes={},looseGfx=new Map();
    function wreckMesh(kind){
      if(wreckMeshes[kind])return wreckMeshes[kind];
      const M=root.OzoneCityActivity.meshes(),verts=M[kind];
      const mesh=make(verts,grid),instances=buffer(gl.ARRAY_BUFFER,new Float32Array(6));
      attr(3,4,6,0);attr(4,2,6,4);gl.vertexAttribDivisor(3,1);gl.vertexAttribDivisor(4,1);gl.bindVertexArray(null);
      return wreckMeshes[kind]={...mesh,instances,vertices:verts.length/M.VERTEX};
    }
    function fellTree(e){
      const t=e.tree,fall=PH.hinge('tree',t.x,t.y,t.z,0,e.vx||1,e.vz||0,Math.max(.25,Math.min(1.6,e.speed/t.h*.45)),{L:t.h,tree:t});
      loose.add([fall]);
      // The blocks the stem stood in are made again without it.
      for(const k of ['f/'+Math.floor(t.i/16)+'/'+Math.floor(t.j/16),'d/'+Math.floor(t.i/32)+'/'+Math.floor(t.j/32)]){
        const m=cache.get(k);if(!m)continue;if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);}cache.delete(k);
      }
      last='';farKey='';
      kit?.changed(t.i*6+3,t.j*6+3);
    }
    // WATER, FIRE, SMOKE AND BIRDS (2.4, cityfx.js); and what of the street furniture has been knocked away (cityworks.js).
    const FX=root.OzoneCityFx||null;let fx=null,flock=null,airAt=-9,startle=0;
    if(FX&&g.city)try{fx=FX.create(gl);}catch(e){console.warn('Water, smoke and birds are not drawn',e);}
    const NOFIRE=new Float32Array(12);let wfx=null;if(root.OzoneWeatherFx&&g.city)try{wfx=root.OzoneWeatherFx.create(gl);}catch(e){console.warn('Rain and fire are not drawn',e);} // 4.7 (weatherfx.js)
    const groundY=(x,z)=>surface.sample(x,z).y;
    if(fx){
      const near=(L,x,z,r)=>L.filter(q=>Math.hypot(q.x-x,q.z-z)<r); // `works` is laid out below, before the first frame
      const SPOT=new Set(['bench','picnic','bin','litter','bags']);
      flock=FX.flock({
        ground:groundY,
        spots(x,z){const out=[],P=works;if(!P)return out;const c=WK.CHUNK;for(let i=Math.floor((x-110)/c);i<=Math.floor((x+110)/c);i++)for(let j=Math.floor((z-110)/c);j<=Math.floor((z+110)/c);j++)for(const q of P.byChunk.get(i+'/'+j)||[])if(SPOT.has(q.kind)&&!q.off){const o=q.kind==='litter'?0:1.6;out.push([q.x-Math.sin(q.yaw)*o,q.z+Math.cos(q.yaw)*o]);}return out;},
        poles(x,z){return works?works.polesNear(x,z,110).filter(q=>!q.off).map(q=>[q.x,surface.height(q.x,q.z)+9.28,q.z,q,-Math.sin(q.yaw),Math.cos(q.yaw)]):[];},
        water(x,z){
          const l=works&&near(works.sites,x,z,330).find(q=>q.kind==='lagoons');if(l)return [l.x,l.z];
          const tip=works&&works.infra&&works.infra.gulls;if(tip&&Math.hypot(tip[0]-x,tip[1]-z)<330)return tip;
          for(let r=60;r<=300;r+=60)for(let i=0;i<10;i++){const a=i*.628+r,X=x+Math.cos(a)*r,Z=z+Math.sin(a)*r;if(Math.abs(X)<g.span/2&&Math.abs(Z)<g.span/2&&surface.height(X,Z)<0)return [X,Z];}
          return null;
        },
      });
    }
    // WILD THINGS (4.7, wildlife.js): the small animals near the eye, and where the air is foulest, for the lichens.
    let wild=null,wildFx=null;
    if(WL)try{
      const A=WL.air(g);gl.useProgram(prog);gl.uniform4fv(gl.getUniformLocation(prog,'uEpi'),A.uniform);gl.uniform4fv(gl.getUniformLocation(prog,'uEpi2'),A.uniform2);kit?.air?.(A.uniform,A.uniform2);
      wildFx=WL.create(gl);wild=WL.life(WL.world(g,surface,{get byChunk(){return works?.byChunk;}},root.OzoneIsland?.names));
    }catch(e){console.warn('The wild animals are not drawn',e);wild=null;}
    function wildStep(s,dt){
      if(!wild||surface.inside)return;
      if(s.agl>160){if(wild.groups.length)for(const q of wild.groups.slice())wild.drop(q);return;}
      const wd=((s.sky?.windDir??240))*Math.PI/180;
      wild.update(dt,[s.x,s.y,s.z],{hour:Number.isFinite(s.hour)?s.hour:12,noise:Math.max(startle,s.mode==='walk'?3.4:s.mode==='drive'?6+Math.abs(s.speed)*.55:30),rain:render.weather?.raining||render.rain||0,wind:render.weather?Math.min(1,Math.hypot(render.weather.wind[0],render.weather.wind[1])/12):render.wind,gust:[-Math.sin(wd),Math.cos(wd)]});
    }
    /** What moves in the air near the eye: once a frame, the fires and plumes looked up twice a second. */
    function air(s,dt){
      wildStep(s,dt);
      if(!fx)return;
      fx.update(dt);startle=Math.max(0,startle-dt*14);
      if(s.agl<140)flock.update(dt,[s.x,s.y,s.z],Math.max(startle,s.mode==='walk'?3.4:s.mode==='drive'?6+Math.abs(s.speed)*.55:30));else if(flock.birds.length&&s.agl>300){flock.birds.length=0;flock.groups.length=0;}
      airAt+=dt;if(airAt<.5&&airAt>=0)return;airAt=0;
      const REACH={plume:5200,cloud:5200,steam:150,fire:170};
      fx.emitters(works?works.fx.filter(e=>!(e.prop&&e.prop.off)&&Math.hypot(e.x-s.x,e.z-s.z)<REACH[e.kind]).map(e=>({kind:e.kind,x:e.x,z:e.z,y:e.at??groundY(e.x,e.z)+e.y})).concat(render.emitters||[]):render.emitters||[]);
    }
    /** A piece of the furniture is gone from its square; what was in it comes out. */
    function broken(ref){
      const p=ref.prop,m=built.get(WK.remove(g,ref));if(m)m.stale=true;
      if(!fx)return;const y=groundY(p.x,p.z);
      if(p.kind==='hydrant')fx.jet(p.x,y+.08,p.z,groundY);
      else if(p.kind==='cabinet')fx.sparks(p.x,y+.3,p.z);
      else if(p.pole)fx.sparks(p.x,y+(p.can?7.6:6.4),p.z);
    }
    /** On foot: light things are kicked along, and what is already loose is nudged. */
    function kick(s){
      const v=Math.abs(s.speed)||0;if(!works||v<.6)return;
      const fx_=Math.sin(s.yaw),fz_=-Math.cos(s.yaw),push=(x,z,r)=>{const dx=x-s.x,dz=z-s.z,d=Math.hypot(dx,dz);return d<r+.32&&dx*fx_+dz*fz_>-.05;};
      for(const t of WK.near(g,s.x,s.z,1.4,groundY)){
        if(t.m>30||t.hold||t.hinge||!push(t.x,t.z,t.len))continue;
        const j=Math.min(1,9/t.m)*v,b=PH.rigid('prop',t.x,t.y,t.z,t.h,{he:t.he,m:t.m,round:t.round,soft:t.soft});b.prop=t.ref;b.v=[fx_*j,Math.min(1.4,j*.35),fz_*j];b.w=[fz_*j*1.2,(Math.random()-.5)*2,-fx_*j*1.2];
        broken(t.ref);loose.add([b]);render.onHits?.([{kind:'prop',name:t.name,ref:t.ref,m:t.m,speed:v}],'walk');
      }
      for(const b of loose.bodies)if(b.kind==='prop'&&b.mode==='rigid'&&b.m<45&&Math.abs(b.c[1]-groundY(s.x,s.z))<1.2&&push(b.c[0],b.c[2],Math.max(b.he[0],b.he[2]))){const j=Math.min(1,9/b.m)*v;b.asleep=false;b.age=0;b.v[0]=fx_*j;b.v[2]=fz_*j;b.v[1]=Math.max(b.v[1],j*.25);}
    }
    const BEASTS=root.OzoneCityBeasts;
    /** In a game, someone on foot at a run knocks over who is in the way. */
    function barge(s){
      if(!life||Math.abs(s.speed)<5||s.aloft)return;
      const things=life.near(s.x,s.z,3).filter(q=>q.kind==='person');if(works)things.push(...WK.near(g,s.x,s.z,3,groundY).filter(q=>BEASTS?.KINDS[q.name]));if(!things.length)return;
      const r=PH.collide({x:s.x,z:s.z,y:s.y,yaw:s.yaw,speed:s.speed,slip:0,half:[.36,.36],mass:170,zest:(g.city?.settings?.mayhem||0)/100},things,[]);if(!r.spawn.length)return;
      for(const ref of r.remove)if(ref.prop)broken(ref);else life.remove(ref);
      loose.add(r.spawn);startle=Math.max(startle,14);root.OzoneAudio?.impact?.(r.hits.some(h=>h.kind==='person'),.12,r.hits);render.onHits(r.hits,'walk');
    }
    /** A blow or a blast of a game's (cityphysics.js burst): q as there, and by (what onHits is told it was), quiet (it makes no noise). → what was struck. */
    function strike(q){
      if(!loose)return [];const y=q.y??groundY(q.x,q.z),things=life?life.near(q.x,q.z,q.r+7):[];if(works)things.push(...WK.near(g,q.x,q.z,q.r+3,groundY));
      const r=PH.burst({...q,y},things,loose.bodies);harmed(r.hits,null);for(const ref of r.remove)if(ref.prop)broken(ref);else life&&life.remove(ref);loose.add(r.spawn);
      if(r.hits.length){startle=Math.max(startle,q.quiet?8:18+q.r);if(!q.quiet)root.OzoneAudio?.impact?.(r.hits.some(h=>h.kind==='person'),Math.min(.35,.06+(q.v||0)*.012),r.hits);render.onHits?.(r.hits,q.by||'power');}
      return r.hits;
    }
    /** A guardrail torn open: what it was made of flies, and it is told. */
    function railBreaks(e){
      root.OzoneAudio?.impact?.(false,Math.min(.45,.2+e.speed*.015),[{kind:'rail',speed:e.speed}]);startle=Math.max(startle,40);render.onHits?.([{kind:'rail',speed:e.speed}],'drive');if(!fx||!fx.sparks)return;for(let k=0;k<3;k++)fx.sparks(e.x+(Math.random()-.5)*2,e.y+.4+k*.2,e.z+(Math.random()-.5)*2);
    }
    const HIT={car:'Hit a car',parked:'Hit a parked car',person:'Knocked down a pedestrian',lamp:'Snapped a lamp post',prop:'Knocked something over',bus:'Hit a bus',tram:'Hit a tram',wreck:'Shoved a wreck'};
    let walked=0,playerNow=null;
    function collide(ctl,dt){
      walked+=dt;
      if(treads)rut(ctl.s);
      air(ctl.s,dt);
      if(!loose&&!surface.inside)return;
      const s=playerNow=ctl.s;
      if(surface.inside){for(const e of s.events||[])if(e.type==='jump'||e.type==='landed')root.OzoneAudio?.footstep?.(null,1.4);return;} // (3.5) under a roof the street waits as it was left
      for(const e of s.events||[])if(e.type==='jump'||e.type==='landed'&&e.hop&&e.speed<6.5)root.OzoneAudio?.footstep?.(null,e.type==='jump'?1.2:1.8);else if(e.type==='landed'){root.OzoneAudio?.impact?.(false,Math.min(.45,.08+e.speed*.03),s.mode==='walk'?[]:[{kind:'landed',speed:e.speed}]);if(s.mode==='walk')root.OzoneAudio?.footstep?.(null,1.8);startle=Math.max(startle,16+e.speed);if(s.mode==='walk'&&e.speed>6.5)throwWalker(s,[Math.sin(s.yaw)*s.speed,1.4,-Math.cos(s.yaw)*s.speed],{kind:'fall',speed:e.speed});render.onHits?.([{kind:'landed',speed:e.speed,drop:e.drop}],s.mode);}
        else if(e.type==='rail')railBreaks(e);
      for(const e of s.events||[])if(e.type==='tree'&&e.tree){fellTree(e);render.onHits?.([{kind:'tree',ref:e.tree,speed:Math.abs(s.speed)}],s.mode);root.OzoneAudio?.impact?.(false,.3,[{kind:'tree',speed:Math.abs(s.speed)}]);}
      if(s.mode==='drive'&&!s.touring){
        let things=life?life.near(s.x,s.z,34):[];if(works)things.push(...WK.near(g,s.x,s.z,14,groundY));
        if(FW()){const y=feet(s);things=things.filter(q=>Math.abs(q.y-y)<3.4);} // not those on the street below, nor those overhead
        const r=PH.collide({x:s.x,z:s.z,y:s.y,yaw:s.yaw,speed:s.speed,slip:s.slip||0,half:s.vehicle.half,mass:s.vehicle.mass||2200,zest:(g.city?.settings?.mayhem||0)/100},things,FW()?loose.bodies.filter(b=>b.c[1]>feet(s)-1.5):loose.bodies);
        if(r.hits.length){
          render.onHits?.(r.hits,'drive');
          harmed(r.hits,s);
          root.OzoneAudio?.impact?.(r.hits.some(h=>h.kind==='person'),r.jolt,r.hits);
          ctl.impulse(r.dv[0],r.dv[1],r.along,r.jolt);
          for(const ref of r.remove)if(ref.prop)broken(ref);else life&&life.remove(ref);
          loose.add(r.spawn);{const n=r.spawn.filter(b=>b.kind==='car').length;if(n){pile.n+=n;pile.t=9;}}
          const top=r.hits.reduce((a,h)=>h.speed>a.speed?h:a);
          startle=Math.max(startle,10+top.speed*2.4);
          const odd=top.kind==='person'&&CZ&&CZ.of(top.variant)>=0&&CZ.CAST[CZ.of(top.variant)].odd;
          s.message=odd?'Launched '+(/^[aeiou]/.test(odd.called)?'an ':'a ')+odd.called+'. '+odd.called.charAt(0).toUpperCase()+odd.called.slice(1)+' seems flattered.':top.kind==='prop'&&BEASTS?.KINDS[top.name]?'Launched '+(/^[aeiou]/.test(top.name)?'an ':'a ')+top.name+'. The '+top.name+' is fine.':top.kind==='lamp'&&top.stood?'Hit a lamp post':top.kind==='prop'&&top.name?(top.stood?'Hit a ':top.name==='fire hydrant'?'Sheared off a ':top.name==='power pole'?'Brought down a ':'Knocked over a ')+top.name:HIT[top.kind]||'';
        }
      }
      if(s.mode==='walk'&&!s.down){kick(s);if(render.onHits)barge(s);}
      harmStep(s,dt);
      onFoot(s,dt,walked);
      const hard=loose.update(dt,s.x,s.z);if(hard>3)root.OzoneAudio?.impact?.(false,Math.min(.3,hard*.025),[{kind:'landed',speed:hard}]);
      pileUp(s,dt);
      obstacles=s.aloft?[]:s.mode==='drive'?[[s.x,s.z,3]]:s.mode==='walk'&&PH?s.down?[[s.x,s.z,1]]:seenAt.length?[[seenAt[0][1],seenAt[0][2],.35]]:[]:[];
      if(rode&&s.mode==='walk'&&s.perched&&!s.down)obstacles.length=0; // (4.7) what they are riding on does not wait for them
      if(render.keepOff)obstacles.push(...render.keepOff); // where a game has something going on in the road: [x, z, r]
      for(const b of loose.bodies)if(b.mode==='rigid'&&b.kind!=='person'&&!(b.kind==='prop'&&b.m<60)||b.mode==='hinge'&&b.th>1)if(!(FW()&&b.mode==='rigid'&&b.c[1]-groundY(b.c[0],b.c[2])>3))obstacles.push(b.mode==='rigid'?[b.c[0],b.c[2],2.4]:[b.c[0],b.c[2],b.L*.45]);
      if(life?.sent)for(const c of life.sent)if(!c.deck)obstacles.push([c.x,c.z,2.6]); /* traffic waits for those a game drives */
      // Graphics of bodies that are gone.
      for(const [id,gfx] of looseGfx)if(!loose.bodies.some(b=>b.id===id)){for(const m of gfx){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);if(m.ib)gl.deleteBuffer(m.ib);}looseGfx.delete(id);}
    }
    /* PILE-UPS (2.7). What has been struck strikes in its turn (cityphysics.js cascade): traffic, parked cars, people, lamps and
     * furniture; and traffic that cannot stop in time runs into a wreck. Only round what is loose, and near the visitor. */
    const pile={n:0,t:0,told:false};
    function pileUp(s,dt){
      pile.t-=dt;if(pile.t<=0){pile.n=0;pile.told=false;}else if(pile.told&&pile.t>4)s.message='Pile-up: '+pile.n+' vehicles.';
      const all=loose.bodies.filter(b=>b.mode==='rigid'&&!(b.kind==='prop'&&b.m<60)&&Math.hypot(b.c[0]-s.x,b.c[2]-s.z)<160);if(!all.length)return;
      const quick=all.filter(b=>!b.asleep&&Math.hypot(b.v[0],b.v[2])>.4),L=quick.length?quick:all.filter(b=>b.kind!=='person');if(!L.length)return;
      let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const b of L){x0=Math.min(x0,b.c[0]);x1=Math.max(x1,b.c[0]);z0=Math.min(z0,b.c[2]);z1=Math.max(z1,b.c[2]);}
      const x=(x0+x1)/2,z=(z0+z1)/2,r=Math.max(x1-x0,z1-z0)/2+16,things=life?life.near(x,z,r,!quick.length):[];if(works&&quick.length)things.push(...WK.near(g,x,z,Math.min(r,70),groundY));
      const k=PH.cascade(quick.length?all:L,things,{zest:(g.city?.settings?.mayhem||0)/100});if(!k.hits.length)return;
      render.onHits?.(k.hits,'chain');
      harmed(k.hits,null);
      for(const ref of k.remove)if(ref.prop)broken(ref);else life&&life.remove(ref);
      loose.add(k.spawn);
      const top=k.hits.reduce((a,h)=>h.speed>a.speed?h:a),cars=k.spawn.filter(b=>b.kind==='car').length;startle=Math.max(startle,8+top.speed*2);
      if(top.speed>2)root.OzoneAudio?.impact?.(k.hits.some(h=>h.kind==='person'),k.jolt*.8,k.hits);
      if(cars){pile.n+=cars;pile.t=9;}if(cars)pile.told=pile.n>1;
    }
    function drawLoose(full){
      if(!loose||!loose.bodies.length)return;
      for(const b of loose.bodies){
        const {origin,R}=PH.pose(b);
        gl.uniformMatrix3fv(U.tilt,false,[R[0],R[3],R[6],R[1],R[4],R[7],R[2],R[5],R[8]]);
        if(b.kind==='tree'){
          const t=b.tree;
          if(full&&kit&&kit.one(surface.look(t),t.h,[t.x,t.y-.12,t.z],[R[0],R[3],R[6],R[1],R[4],R[7],R[2],R[5],R[8]])){gl.useProgram(prog);continue;}
          const inst=new Float32Array([t.x,t.y,t.z,t.h,t.model,t.tone]);
          let gfx=looseGfx.get(b.id);
          if(!gfx){gfx=[make(inst,crowns,true)];if(detailed&&modelVerts[t.model*2]){const pm=plantMesh(modelVerts[t.model*2]);gl.bindBuffer(gl.ARRAY_BUFFER,pm.b);gl.bufferData(gl.ARRAY_BUFFER,inst,gl.STATIC_DRAW);gfx.push(pm);}gl.bindVertexArray(null);looseGfx.set(b.id,gfx);}
          gl.uniform1i(U.kind,2);gl.bindVertexArray(gfx[0].vao);gl.drawElementsInstanced(gl.TRIANGLES,shape.indices.length,gl.UNSIGNED_SHORT,0,1);
          if(gfx[1]&&full){gl.uniform1i(U.kind,4);gl.bindVertexArray(gfx[1].vao);gl.drawArraysInstanced(gl.TRIANGLES,0,gfx[1].vertices,1);}
          continue;
        }
        if(b.kind==='prop'){ // the piece itself, turned on the processor: it is drawn with the furniture, whose shader has no tilt
          const q=WK.pieces(b.prop.prop).list[b.prop.i];if(!q)continue;
          let gfx=looseGfx.get(b.id);const S=WK.STRIDE;
          if(!gfx){const vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,q.verts.byteLength,gl.DYNAMIC_DRAW);attr(0,3,S,0);attr(1,3,S,6);attr(2,3,S,10);attr(5,3,S,3);attr(6,1,S,9);const ib=buffer(gl.ELEMENT_ARRAY_BUFFER,q.indices);gl.bindVertexArray(null);gfx=[{vao,b:vb,ib,count:q.indices.length,out:q.verts.slice(),still:false}];looseGfx.set(b.id,gfx);}
          const m=gfx[0],moved=!b.asleep;
          if(moved||!m.still){
            const v=q.verts,o=m.out;for(let i=0;i<v.length;i+=S){const x=v[i],y=v[i+1],z=v[i+2],a=v[i+3],c=v[i+4],d=v[i+5];
              o[i]=origin[0]+R[0]*x+R[1]*y+R[2]*z;o[i+1]=origin[1]+R[3]*x+R[4]*y+R[5]*z;o[i+2]=origin[2]+R[6]*x+R[7]*y+R[8]*z;
              o[i+3]=R[0]*a+R[1]*c+R[2]*d;o[i+4]=R[3]*a+R[4]*c+R[5]*d;o[i+5]=R[6]*a+R[7]*c+R[8]*d;}
            gl.bindBuffer(gl.ARRAY_BUFFER,m.b);gl.bufferSubData(gl.ARRAY_BUFFER,0,o);m.still=!moved;
          }
          gl.uniform1i(U.kind,1);gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);continue;
        }
        if(!root.OzoneCityActivity)continue;
        if(b.kind==='car'&&pack&&pack.on){ // the car it was
          const m=pack.cars[Math.min(pack.cars.length-1,Math.floor(b.variant/8))].lods[0];gl.uniform1i(U.kind,12);
          if(U===main){gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D_ARRAY,pack.tex);gl.activeTexture(gl.TEXTURE0);}
          gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([origin[0],origin[1],origin[2],0,b.variant,b.phase,0,0]),gl.DYNAMIC_DRAW);
          const hurt=b.harm&&showHarm(b.harm,b.id%97); // (4.7) its dents and its glass, while it is drawn
          gl.bindVertexArray(m.vao);gl.drawElementsInstanced(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0,1);if(hurt)hideHarm();continue;
        }
        const who=b.kind==='person'&&CZ?CZ.of(b.variant):-1;
        if(who>=0&&crowd&&crowd.on&&crowd.people[who]){ // whoever it was
          gl.uniform1i(U.kind,12);crowdOne=crowdOne||gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,crowdOne);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([origin[0],origin[1],origin[2],b.dead||0,b.variant,b.phase]),gl.DYNAMIC_DRAW);
          crowdPictures();crowdLevel(crowd.people[who],0,crowdOne,0,1);continue;
        }
        const m=wreckMesh(b.kind==='bus'?'bus':b.kind);
        gl.uniform1i(U.kind,12);
        gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([origin[0],origin[1],origin[2],0,who>=0?b.variant%64:b.variant,b.phase]),gl.DYNAMIC_DRAW);
        gl.bindVertexArray(m.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,1);
      }
      gl.uniformMatrix3fv(U.tilt,false,I3);
    }
    /** What a game moves about the city (render.movers): { mesh: { verts, indices } in the furniture's vertices (cityworks.js maker),
     *  x, y, z, yaw (0 north), tip (forward), roll, scale, hidden }. A mesh is on the card once, however many go about in it. */
    const moverGfx=new Map();let moverFrame=0;
    function drawMovers(){
      const L=render.movers;if(!L||!L.length||!WK)return;const S=WK.STRIDE;gl.uniform1i(U.kind,1);moverFrame++;let worn=render.ruin||0; // clean: kept, not left out for years
      for(const q of L){
        if(!q.mesh||q.hidden)continue;let m=moverGfx.get(q.mesh);
        if(!m){const vao=gl.createVertexArray();gl.bindVertexArray(vao);const b=buffer(gl.ARRAY_BUFFER,q.mesh.verts);attr(0,3,S,0);attr(1,3,S,6);attr(2,3,S,10);attr(5,3,S,3);attr(6,1,S,9);const ib=buffer(gl.ELEMENT_ARRAY_BUFFER,q.mesh.indices);gl.bindVertexArray(null);moverGfx.set(q.mesh,m={vao,b,ib});}
        m.used=moverFrame;{const r=q.clean?0:render.ruin||0;if(r!==worn){gl.uniform1f(U.ruin,worn=r);}}
        const c=Math.cos(q.yaw||0),n=Math.sin(q.yaw||0),ct=Math.cos(q.tip||0),st=Math.sin(q.tip||0),cr=Math.cos(q.roll||0),sr=Math.sin(q.roll||0);
        // Rolled, tipped, then turned; a figure faces +z in its own frame. By columns: where its x, y and z go.
        gl.uniformMatrix3fv(U.tilt,false,q.axes||[-cr*c+sr*st*n,sr*ct,-cr*n-sr*st*c, sr*c+cr*st*n,cr*ct,sr*n-cr*st*c, ct*n,-st,-ct*c]); // `axes`: where its x, y and z go, given whole (what a posed hand holds)
        gl.uniform4f(U.moved,q.x,q.y,q.z,q.scale||1);gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,q.mesh.indices.length,gl.UNSIGNED_INT,0);
      }
      gl.uniform4f(U.moved,0,0,0,0);gl.uniformMatrix3fv(U.tilt,false,I3);if(worn!==(render.ruin||0))gl.uniform1f(U.ruin,render.ruin||0);
      if(moverGfx.size>90)for(const [k,m] of moverGfx)if(m.used<moverFrame-1200){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);gl.deleteBuffer(m.ib);moverGfx.delete(k);}
    }
    // The vehicles (planetdrive.js travelParts): a body and four wheels, each its own mesh so the wheels can steer and turn,
    // or a walker; and the riders (figure.js). A skinned model is re-skinned on the processor each frame it is seen and
    // its positions and normals sent again; its colours and gloss are set per material (the attributes left constant).
    const vehicles=new Map(),skinned=new Map();
    function vehicleMesh(id,parts){
      if(gl.isContextLost()||vehicles.has(id))return;
      const solid=data=>({...make(data,grid),vertices:data.length/T.PROP_STRIDE});
      vehicles.set(id,parts.walker?{walker:parts.walker,amp:0}:{body:solid(parts.body),wheels:parts.wheels.map(w=>({c:w.c,...solid(w.data)}))});
    }
    function skinnedMesh(M){
      let m=skinned.get(M);if(m)return m;
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,M.out.byteLength,gl.DYNAMIC_DRAW);
      attr(0,3,8,0);attr(2,3,8,3);
      buffer(gl.ELEMENT_ARRAY_BUFFER,M.index);
      gl.bindVertexArray(null);
      skinned.set(M,m={vao,b});return m;
    }
    const RIG=root.OzonePlanetDrive?.rig;
    function partAt(B,origin,place){ // the body's axes B at origin, then a part's own axes and place in car space
      gl.uniform3fv(U.vehicleOrigin,RIG.apply3(B,place.at).map((v,i)=>v+origin[i]));
      gl.uniformMatrix3fv(U.vehicleAxes,false,RIG.mul3(B,place.axes));
    }
    function drawSkinned(M,B,origin,place){
      const m=skinnedMesh(M);
      gl.bindBuffer(gl.ARRAY_BUFFER,m.b);gl.bufferSubData(gl.ARRAY_BUFFER,0,M.out);
      partAt(B,origin,place);gl.bindVertexArray(m.vao);
      for(const r of M.ranges){
        gl.vertexAttrib3f(1,r.color[0],r.color[1],r.color[2]);
        gl.vertexAttrib4fv(5,r.mat||[.1,10,.02,0]);
        gl.drawElements(gl.TRIANGLES,r.count,gl.UNSIGNED_INT,r.start*4);
      }
      gl.vertexAttrib3f(1,0,0,0);gl.vertexAttrib4f(5,0,0,0,1); // the defaults, for the meshes that leave them constant
    }
    const SOLID={axes:[1,0,0,0,1,0,0,0,1],at:[0,0,0]};
    let rigTime=0;
    /** The vehicle as rigged: the walker in its walk, or the body with its wheels steered and turning; the rider on it. */
    function drawVehicle(s,vehicle,time){
      const F=root.OzoneFigure,spec=s.vehicle,dt=rigTime?Math.min(.1,(time-rigTime)/1000):0;rigTime=time;
      const B=RIG.islandAxes(s.yaw,s.bodyPitch||0,s.bodyRoll||0),origin=[s.x,s.y-spec.eye[1],s.z];
      gl.uniform1i(U.kind,7);
      if(vehicle.walker){
        const W=vehicle.walker,C=W.clips,G=RIG.walkerGait(spec,s.spin||0,vehicle.amp,s.speed,dt);vehicle.amp=G.amp;
        F.skin(W,[[C.idle,0,1-G.amp],[C.walk,G.phase*C.walk.dur,G.amp]]);
        drawSkinned(W,B,origin,RIG.walkerPlace(W));
      }else{
        const hurt=showHarm(harm.on?owned.get(s.vehicleId):null,7,true); // (4.7) what it has run into shows on it
        partAt(B,origin,SOLID);gl.bindVertexArray(vehicle.body.vao);gl.drawArrays(gl.TRIANGLES,0,vehicle.body.vertices);if(hurt)hideHarm();
        vehicle.wheels.forEach((w,i)=>{
          if(!w.vertices)return;
          partAt(B,origin,{axes:RIG.wheelAxes(i<2?s.steer||0:0,s.spin||0),at:w.c});
          gl.bindVertexArray(w.vao);gl.drawArrays(gl.TRIANGLES,0,w.vertices);
        });
      }
      // The rider (the ATV's): the figure chosen, else the Trail rider, seated as on the globe (figure.js ride).
      const seat=RIG.riderSeat(spec);
      if(seat&&s.citizen>=0){const at=RIG.apply3(B,[0,seat.feet[0][1]-.06,seat.hip[2]]);drawCitizen(s.citizen,B,[origin[0]+at[0],origin[1]+at[1],origin[2]+at[2]],-1.6);return;}
      const M=seat&&F&&s.riderModel?.();
      if(M){const P=F.ride(M,time/1000,seat);if(P)drawSkinned(M,B,origin,RIG.riderPlace(P));}
    }
    /* THE WALKER SEEN (2.0). On foot with the third-person view on, the figure chosen (figure.js: the Trail rider, the
     * trooper…) walks where the eye is: idle standing, its walk and its run blended by the speed and paced by the ground
     * covered, so its feet keep to the ground; facing the direction of travel, its soles on the ground (the kerb included). */
    const gait={};
    function walkerBack(s,yaw=s.yaw,far=4.2){
      const fx=Math.sin(yaw),fz=-Math.cos(yaw);
      for(let d=.6;d<=far;d+=.3)if(surface.blocked(s.x-fx*d,s.z-fz*d,.25))return Math.max(.6,d-.4);
      return far;
    }
    /** The same for the view behind a vehicle, which is drawn in at once and let out again slowly, so that a street of gaps does not make it pump. */
    const car={d:null,t:0};
    function carBack(s,yaw,far,time){
      const fx=Math.sin(yaw),fz=-Math.cos(yaw),least=Math.min(far,s.vehicle.half[1]+1.6);let d=far;
      for(let q=least;q<=far;q+=.45)if(surface.wallHit?surface.wallHit(s.x-fx*q,s.z-fz*q,.3):surface.blocked(s.x-fx*q,s.z-fz*q,.3)){d=Math.max(least,q-.5);break;}
      const dt=Math.min(.1,Math.max(0,(time-car.t)/1000));car.t=time;
      car.d=car.d==null||car.far!==far?d:d<car.d?car.d+(d-car.d)*(1-Math.exp(-14*dt)):car.d+(d-car.d)*(1-Math.exp(-2.2*dt));car.far=far;return car.d;
    }
    /** One of the city's people as the player: B the way they face, foot where their soles are, state as citizens.js pose(). */
    function drawCitizen(k,B,foot,state,stance=0,fist=null,going=null){
      const who=crowd&&crowd.on&&crowd.people[k];
      const f=RIG.apply3(B,[0,0,1]),u=RIG.apply3(B,[0,1,0]),r=RIG.apply3(B,[1,0,0]);
      gl.uniformMatrix3fv(U.tilt,false,[...f,...u,...r]);gl.uniform1i(U.kind,12);if(fist){gl.uniform4fv(U.uTalk,fist.subarray(0,16));gl.uniform4fv(U.uHold,fist.subarray(16,28));if(fist.length>=44)gl.uniform4fv(U.uBend,fist.subarray(28,44));if(!who)state=-2;} // how a game holds them (citizens.js: the arms as act() has them, then uHold)
      if(going)gl.uniform4fv(U.uGait,going); // and how they are going (uGait)
      if(!who){ // this device cannot read them: the drawn person stands in. While they are still being read nobody is drawn (4.6): one is not first seen as somebody else
        if(root.OzoneCityActivity&&(!crowd||crowd.failed)){const m=wreckMesh('person');gl.bindBuffer(gl.ARRAY_BUFFER,m.instances);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([foot[0],foot[1],foot[2],0,Math.abs(k*7)%64,state]),gl.DYNAMIC_DRAW);gl.bindVertexArray(m.vao);gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,1);}
        gl.uniformMatrix3fv(U.tilt,false,I3);if(fist){gl.uniform4fv(U.uHold,NOHOLD);if(fist.length>=44)gl.uniform4fv(U.uBend,NOBEND);}if(going)gl.uniform4fv(U.uGait,NOGAIT);return;
      }
      crowdOne=crowdOne||gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,crowdOne);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([foot[0],foot[1],foot[2],stance*251.3274123,CZ.code(3,k),state]),gl.DYNAMIC_DRAW);
      if(U===main){gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D_ARRAY,crowd.closeup(k)||crowd.tex);gl.activeTexture(gl.TEXTURE0);}
      crowdLevel(who,0,crowdOne,0,1);gl.uniformMatrix3fv(U.tilt,false,I3);if(fist){gl.uniform4fv(U.uHold,NOHOLD);if(fist.length>=44)gl.uniform4fv(U.uBend,NOBEND);}if(going)gl.uniform4fv(U.uGait,NOGAIT);
    }
    /* How the one who is played goes (4.4; citizens.js uGait). Their pace is read off the ground they cover: a walk, a run from 1.6 m/s
     * and a sprint from 4, each with a longer stride, so that the foot on the ground stays where it was put. They lean into a turn and
     * into a start, bring a knee up when they jump, reach for the ground as they fall and go down on their knees where they land. */
    const stride={},NOHOLD=new Float32Array(12),NOBEND=new Float32Array(16),NOGAIT=new Float32Array(4),ease=(dt,rate)=>1-Math.exp(-rate*dt),unit=x=>Math.min(1,Math.max(0,x));
    /** One frame of somebody's going, kept in S: where they are now, the way they face if it is theirs to say (else the way they go),
     *  what they fall with (s.fall) and whether something else has their limbs. → S: h, p (the step), g (uGait), bank, lean. */
    function pace(S,x,z,yaw,faces,time,fall,held){
      if(S.t===time)return S;
      const dt=S.t==null?0:(time-S.t)/1000,ok=dt>0&&dt<.25,dx=x-S.x,dz=z-S.z,moved=ok?Math.hypot(dx,dz):0,was=S.h;
      if(!ok||S.h==null){S.h=yaw;S.v=S.p=S.air=S.up=S.land=S.bank=S.lean=S.aloft=0;S.g=S.g||new Float32Array(4);}
      else if(faces){const a=yaw-S.h;S.h+=Math.atan2(Math.sin(a),Math.cos(a))*ease(dt,16);} // one who is armed faces where they aim
      else if(moved>.0001){const a=Math.atan2(dx,-dz)-S.h;S.h+=Math.atan2(Math.sin(a),Math.cos(a))*ease(dt,12);}
      const v=ok?moved/dt:0,before=S.v;S.v+=(v-S.v)*Math.min(1,dt*10);
      const go=unit((S.v-.1)/1.3),run=unit((S.v-1.6)/2.4),dash=unit((S.v-4)/6);
      if(S.v<=.25)S.p=0;else if(!fall)S.p=(S.p+moved*6.2831853/((1.46+1.24*run+1.6*dash)*Math.max(.5,go)))%6.2831853;
      // In the air: at once on a jump, after a moment on a drop (a kerb is not a fall).
      S.aloft=fall?S.aloft+dt:0;const air=fall&&(fall.hop||S.aloft>.12)?1:0;
      if(ok){
        if(!fall&&S.fell!=null&&S.air>.3)S.land=Math.max(S.land,unit(.3+Math.abs(S.fell)*.085));
        S.air+=(air-S.air)*ease(dt,air?18:11);S.up+=(unit(((fall?fall.v:0)+3.5)/7)*2-1-S.up)*ease(dt,9);S.land*=Math.exp(-5.5*dt);
        const turn=Math.atan2(Math.sin(S.h-was),Math.cos(S.h-was))/dt,push=(S.v-before)/dt;
        S.bank+=((held?0:Math.max(-.26,Math.min(.26,-turn*S.v*.022)))-S.bank)*ease(dt,7);
        S.lean+=((held||fall?0:Math.max(-.14,Math.min(.1,-push*.011)))-S.lean)*ease(dt,6);
      }
      S.fell=fall?fall.v:null;
      const g=S.g;g[0]=1+go+run+dash;g[1]=S.air;g[2]=S.up;g[3]=S.land<.004?0:S.land;
      S.x=x;S.z=z;S.t=time;return S;
    }
    function walkCitizen(s,time){
      pace(stride,s.x,s.z,s.yaw,!!(s.stance||s.fist),time,s.fall,!!(s.fist||s.still));
      s.figureYaw=stride.h;drawCitizen(s.citizen,s.figureAxes||RIG.islandAxes(stride.h,stride.lean,stride.bank),[s.x,s.y-NAV.EYE,s.z],stride.v>.25?stride.p:-1,s.fist?0:s.stance||0,s.fist,stride.g); // s.figureAxes (4.7): a game's own word on which way they are turned and tipped (skate.js)
    }
    /** One of those a game poses (render.fighters), going as the one who is played does (4.5): a run when they come at a run, leant into it. */
    const paces=new WeakMap();
    function drawFighter(f,time){
      let S=paces.get(f);if(!S)paces.set(f,S={});
      const step=f.phase>=0;pace(S,f.x,f.z,f.yaw,true,time,null,!step||!!f.hold&&f.hold[19]>.5);
      drawCitizen(f.k,RIG.islandAxes(f.yaw,step?S.lean:0,step?S.bank:0),[f.x,f.y,f.z],step&&S.v>.25?S.p:f.phase??-1,0,f.hold||null,step?S.g:null);
    }
    // A game's own figure (play.figure: a figure.js entry, with `over`, the clips it lays on the gait, and `slots`, the joints
    // whose places it wants): posed before the game's frame, so what it puts in a hand is drawn where the hand is this frame.
    // s.slots: { joint: { at, axes } } in the world, axes by columns.
    function poseWalker(s,time){
      const F=root.OzoneFigure,own=s.figure&&s.playModel?.(),M=own||(s.citizen>=0?null:F&&s.riderModel?.());if(!M||!RIG)return null;
      // Drawn once for the shadow map and again for the picture: step and pose it once a frame.
      if(gait.t!==time||gait.model!==M){
        const dt=gait.t==null?0:(time-gait.t)/1000;
        const dx=s.x-gait.x,dz=s.z-gait.z,moved=dt>0?Math.hypot(dx,dz):0;
        if(!dt||dt>.25)gait.heading=s.yaw;
        else if(own&&s.stance){ // armed: it faces where it looks, and steps backwards when it must
          const turn=s.yaw-gait.heading;gait.heading+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-16*dt));
        }
        else if(moved>.0001){
          const turn=Math.atan2(dx,-dz)-gait.heading;
          gait.heading+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-12*dt));
        }
        gait.back=!!(own&&s.stance&&moved>.0001&&dx*Math.sin(gait.heading)-dz*Math.cos(gait.heading)<-moved*.3);
        gait.x=s.x;gait.z=s.z;gait.t=time;gait.model=M;
        NAV.advanceGait(gait,moved,dt,M);
        gait.sole=F.poseGait(M,gait,own?s.figure.over?.(M,gait,Math.min(dt,.1)):null);
        if(own){
          s.figureYaw=gait.heading;const B=RIG.islandAxes(gait.heading+(s.figureTurn||0),0,0),k=M.scale,W=M.world,out=s.slots||(s.slots={});
          for(const name of s.figure.slots||[]){
            const i=M.names.indexOf(name);if(i<0)continue;const o=i*16,at=RIG.apply3(B,[-k*W[o+12],k*(W[o+13]-gait.sole),k*W[o+14]]),ax=[];
            for(let c=0;c<3;c++){const l=Math.hypot(W[o+c*4],W[o+c*4+1],W[o+c*4+2])||1;ax.push(-W[o+c*4]/l,W[o+c*4+1]/l,W[o+c*4+2]/l);}
            out[name]={at:[at[0]+s.x,at[1]+s.y-NAV.EYE,at[2]+s.z],axes:RIG.mul3(B,ax)};
          }
        }
      }
      return M;
    }
    function drawWalker(s,time){
      const M=poseWalker(s,time);
      if(s.down&&!s.down.up)return; // they are among the loose bodies
      if(!M){if(s.citizen>=0)walkCitizen(s,time);return;}
      const k=M.scale,foot=s.y-NAV.EYE; // the walker's floor: the ground, a kerb, a bridge deck, the top of a jump
      gl.uniform1i(U.kind,7);
      drawSkinned(M,RIG.islandAxes(gait.heading+(s.figureTurn||0),0,0),[s.x,foot,s.z],{axes:[-k,0,0,0,k,0,0,0,k],at:[0,-gait.sole*k,0]});
    }
    const distantMesh=make(new Float32Array(0),farCrowns,true,true);
    if(g.city&&root.OzoneCityWorks)root.OzoneCityWorks.plan(g); // which houses have a door that opens (places.js) is known before their walls are made
    const meta=life?[]:null,country=root.OzoneRuralKit?g.buildings.filter(b=>b.rural):[],town=country.length?g.buildings.filter(b=>!b.rural):g.buildings,osm=HRDEMOsm.buildMesh(town,surface.height,{...(meta?{meta}:{}),...HRDEMOsm.detailFor(town.length)}); // (4.9) roof anatomy and walls laid out, as the count allows
    if(life)life.setDetails(root.OzoneCityActivity.facadeDetails(meta,g.city.settings?.style));
    const houses=gl.createVertexArray();gl.bindVertexArray(houses);
    buffer(gl.ARRAY_BUFFER,osm.verts);buffer(gl.ELEMENT_ARRAY_BUFFER,osm.indices);
    attr(0,3,osm.stride,0);attr(1,3,osm.stride,6);attr(2,3,osm.stride,10);
    attr(5,3,osm.stride,3);attr(6,1,osm.stride,9);
    if(osm.walls){buffer(gl.ARRAY_BUFFER,osm.walls);attr(3,3,3,0);}
    /* (4.15) THE COUNTRY'S HOUSES (ruralkit.js) are modelled to the glazing bar, a few thousand triangles each, and an island has some
     * hundreds of them: by squares of 48 m, each made at the level its distance asks for, one a frame, the nearest first. */
    const RUR=(()=>{
      const S=48,at=new Map(),LEVELS=[130,340,7000];let n=0;
      for(const b of country){const i=Math.floor(b.x/S),j=Math.floor(b.z/S),k=i+'/'+j;if(!at.has(k))at.set(k,{x:(i+.5)*S,z:(j+.5)*S,y:surface.height(b.x,b.z),list:[],made:[null,null,null]});at.get(k).list.push(b);}
      const chunks=[...at.values()];
      function make(c,l){
        const q=HRDEMOsm.buildMesh(c.list,surface.height,{roofDetail:2-l}),m={count:q.indices.length,used:n,vao:gl.createVertexArray()};
        gl.bindVertexArray(m.vao);m.b=buffer(gl.ARRAY_BUFFER,q.verts);m.ib=buffer(gl.ELEMENT_ARRAY_BUFFER,q.indices);attr(0,3,q.stride,0);attr(1,3,q.stride,6);attr(2,3,q.stride,10);attr(5,3,q.stride,3);attr(6,1,q.stride,9);
        return c.made[l]=m;
      }
      const away=(c,s)=>Math.hypot(Math.max(0,Math.abs(c.x-s.x)-S/2),Math.max(0,Math.abs(c.z-s.z)-S/2),(s.y||0)-c.y);
      return {chunks,draw(s,sun){
        let tris=0,want=null,wl=0,wd=Infinity;n++;
        for(const c of chunks){
          const d=away(c,s);if(d>(sun?300:LEVELS[2]))continue;
          const l=d<LEVELS[0]?0:d<LEVELS[1]?1:2,m=c.made[l]||c.made[2]||c.made[1]||c.made[0];
          if(!c.made[l]&&d<wd){wd=d;want=c;wl=l;}
          if(!m)continue;m.used=n;gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);tris+=m.count/3;
        }
        if(want&&!sun)make(want,wl);
        // What is fine is dropped some while after it was last near; the far level is kept.
        if(n%300===0)for(const c of chunks)for(const l of [0,1]){const m=c.made[l];if(m&&m.used<n-900){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);gl.deleteBuffer(m.ib);c.made[l]=null;}}
        return tris;
      }};
    })();
    /* (4.10) THE NEAR BAND. A city has the depth of its roofs in the one mesh above; what is smaller — gutters, rafter tails, caps, brackets, the steps
     * and hoods of its doors, copings (roofkit.js) — is made for the squares of 64 m round the eye, one a frame, the nearest first, and dropped when
     * they are far behind. A small place has all of it in its one mesh, a metropolis none. */
    const CLOSE=root.OzoneRoofKit&&osm.roofDetail===1?{S:64,far:105,at:new Map(),made:new Map(),n:0}:null;
    if(CLOSE)for(const b of town){const k=Math.floor(b.x/CLOSE.S)+'/'+Math.floor(b.z/CLOSE.S);if(!CLOSE.at.has(k))CLOSE.at.set(k,[]);CLOSE.at.get(k).push(b);}
    function closeBy(s){
      if(!CLOSE||s.agl>90)return 0;const {S,far,at,made}=CLOSE,c=Math.ceil(far/S),i0=Math.floor(s.x/S),j0=Math.floor(s.z/S),now=++CLOSE.n;let want=null,wd=1e9,tris=0;
      for(let i=i0-c;i<=i0+c;i++)for(let j=j0-c;j<=j0+c;j++){
        const k=i+'/'+j;if(!at.has(k))continue;const d=Math.hypot(Math.max(0,Math.abs((i+.5)*S-s.x)-S/2),Math.max(0,Math.abs((j+.5)*S-s.z)-S/2));if(d>far)continue;
        const m=made.get(k);if(!m){if(d<wd){wd=d;want=k;}continue;}m.used=now;if(!m.count)continue;gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);tris+=m.count/3;
      }
      if(want){
        const q=HRDEMOsm.buildMesh(at.get(want),surface.height,{near:true,all:g.buildings,walls:true}),m={count:q.indices.length,used:now};made.set(want,m);
        if(m.count){m.vao=gl.createVertexArray();gl.bindVertexArray(m.vao);m.b=buffer(gl.ARRAY_BUFFER,q.verts);m.ib=buffer(gl.ELEMENT_ARRAY_BUFFER,q.indices);attr(0,3,q.stride,0);attr(1,3,q.stride,6);attr(2,3,q.stride,10);attr(5,3,q.stride,3);attr(6,1,q.stride,9);m.b2=buffer(gl.ARRAY_BUFFER,q.walls);attr(3,3,3,0);}
        if(made.size>70)for(const [k,o] of made)if(o.used<now-600){if(o.vao){gl.deleteVertexArray(o.vao);gl.deleteBuffer(o.b);gl.deleteBuffer(o.ib);gl.deleteBuffer(o.b2);}made.delete(k);}
      }
      return tris;
    }
    /* STREET FURNITURE AND WORKS (2.3, cityworks.js): drawn as the buildings are, in the same vertices. The furniture by
     * CHUNK squares near the eye, the poles and their wires by larger ones, the works and the pylons from as far as they are
     * seen; one new piece a frame at most, nearest first. */
    const WK=root.OzoneCityWorks,works=g.city&&WK?WK.plan(g):null,built=new Map();
    if(works&&root.OzoneCityFurnish){const FU=root.OzoneCityFurnish,p0=surface.perch,s0=surface.solids,up=(x,z)=>surface.sample(x,z).y; // (4.7) a heap is climbed (cityfurnish.js over): the floor of one on foot rises with it, and its steepest face turns them
      surface.perch=(x,z,y)=>{const a=p0?p0(x,z,y):null,h=FU.over(works,x,z);if(h<=0)return a;const gy=up(x,z)+h;return y<gy-FU.STEP||a&&a.y>=gy?a:{y:gy,vx:0,vz:0};};
      surface.solids=(x,z,r,y)=>s0&&s0(x,z,r,y)||FU.face(works,x,z,y===undefined?0:y-up(x,z));}
    // Update only when the 4 m grid cell or nearby prop meshes change.
    const yard=works&&WK.yardMask?{tex:gl.createTexture(),data:new Uint8Array(WK.PATCH**2*4),dirty:true}:null;
    function bindYard(s){
      if(!yard||s.agl>35){gl.uniform3f(U.uYardBox,0,0,0);return;}
      const x=Math.round(s.x/4)*4,z=Math.round(s.z/4)*4;
      gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,yard.tex);
      if(yard.dirty||x!==yard.x||z!==yard.z){
        WK.yardMask(works,x,z,(g.city.settings.wear??35)/100,yard.data,k=>built.get('p'+k)?.count);
        if(yard.x===undefined){
          gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,WK.PATCH,WK.PATCH);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        }
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,WK.PATCH,WK.PATCH,gl.RGBA,gl.UNSIGNED_BYTE,yard.data);
        yard.x=x;yard.z=z;yard.dirty=false;
      }
      gl.uniform3f(U.uYardBox,x,z,1/WK.SPAN);
      gl.activeTexture(gl.TEXTURE0);
    }
    let worksNow=[];
    function worksNear(s){
      worksNow=[];if(!works)return;
      const want=[],at={y:surface.height,foot:(x,z)=>surface.sample(x,z).y,apart:true,plots:true};
      const squares=(map,S,reach,key,make_)=>{const c=Math.ceil(reach/S),i0=Math.floor(s.x/S),j0=Math.floor(s.z/S);for(let i=i0-c;i<=i0+c;i++)for(let j=j0-c;j<=j0+c;j++){const d=Math.hypot(Math.max(0,Math.abs((i+.5)*S-s.x)-S/2),Math.max(0,Math.abs((j+.5)*S-s.z)-S/2));if(d<reach&&map.has(i+'/'+j))want.push([d,key+i+'/'+j,()=>make_(g,i,j,at),reach]);}};
      if(s.agl<260)squares(works.byChunk,WK.CHUNK,s.agl<60?210:150,'p',WK.chunk);if(s.agl<90&&WK.plots)squares(works.byChunk,WK.CHUNK,85,'v',WK.plots); // (4.10) gardens: small things, and many: from near by
      if(s.agl<600){squares(works.byLine,WK.LINES,620,'l',WK.lines);squares(works.byTall,WK.LINES,900,'t',WK.tall);}
      works.sites.forEach((q,k)=>{const d=Math.hypot(q.x-s.x,q.z-s.z);if(d<5200)want.push([d*.2,'s'+k,()=>WK.site(g,k,at),5200]);});
      if(works.towers.length)want.push([40,'grid',()=>WK.grid(g,at),9e9]);
      (g.city.sights||[]).forEach((q,k)=>{const d=Math.hypot(q.x-s.x,q.z-s.z);if(d>q.far)return;const id='q'+k;if(q.changed){q.changed=false;const m=built.get(id);if(m)m.stale=true;}want.push([d*(q.soon||.3),id,()=>q.build(at),q.far]);}); /* a game's own (games/pigeoncity/) */
      want.sort((a,b)=>a[0]-b[0]);
      let made=0;
      for(const [,id,f] of want){
        let m=built.get(id);
        if(!m||m.stale){ // stale: something in it has been knocked away; the old one stands in until the new is made
          if(made++&&!(m&&made<4)){if(m&&m.count){m.frame=frame;worksNow.push(m);}continue;}
          if(m&&m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);gl.deleteBuffer(m.ib);}
          const q=f();m={count:0};
          if(q&&q.indices.length){
            m.vao=gl.createVertexArray();gl.bindVertexArray(m.vao);m.b=buffer(gl.ARRAY_BUFFER,q.verts);m.ib=buffer(gl.ELEMENT_ARRAY_BUFFER,q.indices);m.count=q.indices.length;
            attr(0,3,WK.STRIDE,0);attr(1,3,WK.STRIDE,6);attr(2,3,WK.STRIDE,10);attr(5,3,WK.STRIDE,3);attr(6,1,WK.STRIDE,9);gl.bindVertexArray(null);
          }
          if(yard&&id[0]==='p')yard.dirty=true;
          built.set(id,m);
        }
        m.frame=frame;if(m.count)worksNow.push(m);
      }
      if(built.size>140)for(const [id,m] of built)if(m.frame<frame-600){if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);gl.deleteBuffer(m.ib);}built.delete(id);}
    }
    const cache=new Map();
    let frame=0,land=[],forest=[],grass=[],last='',farKey='';
    let farCount=0,previousSplit=new Set();
    function get(id,create){
      if(!cache.has(id))cache.set(id,create());
      const m=cache.get(id);m.frame=frame;return m;
    }
    function forestBlock(i,j){
      surface.clearTrees?.(i*96,j*96,96);
      const data=[];
      for(let x=i*16;x<i*16+16;x++)for(let z=j*16;z<j*16+16;z++){
        const t=surface.tree(x,z);
        if(t)data.push(t.x,t.y,t.z,t.h,t.model,t.tone);
      }
      if(!data.length)return {count:0};
      const points=new Float32Array(data);
      return {...make(points,crowns,true),points};
    }
    // Predictive streaming (stream.js). The ground and the forest are otherwise made in the frame that first needs them,
    // which is a hitch each time the camera crosses into new country. While it moves, what it is heading for (its place
    // a couple of seconds on) is made ahead, nearest the line of travel first, a few milliseconds a frame. At rest
    // nothing is made ahead and the tiles are chosen exactly as before.
    const track=root.OzoneStream?root.OzoneStream.tracker():null,aheadAt=[0,0,0],aheadState={x:0,y:0,z:0,agl:0,mode:'walk',lod:1};
    const stats={tiles:0,chunks:0,queued:0,prefetched:0};
    let wanted=[],aheadKey='',lastTime=0,frameMs=0;
    function prefetch(s,time){
      const ST=root.OzoneStream,dt=lastTime?(time-lastTime)/1000:0;lastTime=time;
      if(!ST||!track||gl.isContextLost())return;
      if(dt>0&&dt<.5)frameMs=frameMs?frameMs+(dt*1000-frameMs)*.1:dt*1000;
      track.update(s.x,s.y,s.z,dt,600);
      if(track.speed<2){wanted.length=0;aheadKey='';stats.queued=0;return;}
      ST.ahead(aheadAt,s.x,s.y,s.z,track,2.2,900);
      const key=Math.floor(aheadAt[0]/32)+'/'+Math.floor(aheadAt[2]/32)+'/'+Math.floor(s.agl/16)+'/'+s.mode;
      if(key!==aheadKey){
        aheadKey=key;wanted.length=0;
        aheadState.x=aheadAt[0];aheadState.z=aheadAt[2];aheadState.y=s.y;aheadState.agl=s.agl;aheadState.mode=s.mode;aheadState.lod=s.lod;
        for(const t of T.tiles(aheadState,surface.limit,previousSplit,null)){
          if(!cache.has(t.id))wanted.push({id:t.id,tile:t,p:ST.score(t.x+t.w/2-s.x,0,t.z+t.w/2-s.z,track)});
        }
        if(s.agl<355&&!grown()){
          const cx=Math.floor(aheadAt[0]/96),cz=Math.floor(aheadAt[2]/96);
          for(let i=cx-4;i<=cx+4;i++)for(let j=cz-4;j<=cz+4;j++){
            if(Math.hypot(i*96+48-aheadAt[0],j*96+48-aheadAt[2])>425||cache.has('f/'+i+'/'+j))continue;
            wanted.push({id:'f/'+i+'/'+j,i,j,p:ST.score(i*96+48-s.x,0,j*96+48-s.z,track)});
          }
        }
        wanted.sort((a,b)=>b.p-a.p); // the soonest needed last: taken with pop()
      }
      const now=root.performance,t0=now.now(),ms=ST.budget(frameMs,{base:4,min:1.5});
      while(wanted.length&&now.now()-t0<ms){
        const q=wanted.pop();
        if(cache.has(q.id))continue;
        const m=q.tile?make(T.mesh(q.tile,surface),grid,false,false,true):forestBlock(q.i,q.j);
        m.frame=frame;cache.set(q.id,m);stats.prefetched++;
      }
      stats.queued=wanted.length;
    }
    const grown=()=>!!kit&&kit.ready&&natural; // the kit's forest stands; until then, and with Detail off, the simple crowns do
    let natural=false;
    /** What was drawn of the roads is to be drawn again (roadworks.js), within box [x0, z0, x1, z1]; only their paint and signs, everywhere, without. */
    function relay(box){
      const drop=(key,m)=>{if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);}if(m.parts)for(const q of m.parts){gl.deleteVertexArray(q.vao);gl.deleteBuffer(q.b);}cache.delete(key);};
      const wide=g.city?.v===2?50:0,hit=(x,z,w,near)=>{const pad=near+wide;return x-pad<box[2]&&x+w+pad>box[0]&&z-pad<box[3]&&z+w+pad>box[1];},SIDE={k:64,g:8,floor:8,rock:16,f:96,d:192};
      for(const [key,m] of cache){const [kind,i,j]=key.split('/');if(!box){if(kind==='k')drop(key,m);continue;}
        if(SIDE[kind]?hit(i*SIDE[kind],j*SIDE[kind],SIDE[kind],8):hit(...key.split(',').map(Number),8))drop(key,m);}
      last='';if(!box)return;farKey='';previousSplit=null;kit?.renew?.(box);
      for(const [id,m] of built){const [i,j]=id.slice(1).split('/').map(Number);if(id[0]==='p'&&hit(i*WK.CHUNK,j*WK.CHUNK,WK.CHUNK,12)||(id[0]==='l'||id[0]==='t')&&hit(i*WK.LINES,j*WK.LINES,WK.LINES,60))m.stale=true;}
      if(overlay){gl.deleteTexture(overlay);overlay=urbanOverlay(gl,g);}if(lampLight){gl.deleteTexture(lampLight);lampLight=lampOverlay(gl,g);}bindTextures();
    }
    function update(s,full){
      natural=full;
      const id=[full,grown(),s.mode,Math.floor(s.x/8),Math.floor(s.z/8),Math.floor(s.agl/16)].join('/');
      if(id===last)return;
      last=id;frame++;
      const split=new Set();
      land=T.tiles(s,surface.limit,previousSplit,split).map(t=>{const m=get(t.id,()=>make(T.mesh(t,surface),grid,false,false,true));m.w=t.w;return m;});
      previousSplit=split;
      forest=[];
      if(s.agl<355&&!grown()){
        const cx=Math.floor(s.x/96),cz=Math.floor(s.z/96);
        for(let i=cx-4;i<=cx+4;i++)for(let j=cz-4;j<=cz+4;j++){
          if(Math.hypot(i*96+48-s.x,j*96+48-s.z)>425)continue;
          const block=get('f/'+i+'/'+j,()=>forestBlock(i,j));
          if(block.count)forest.push(block);
        }
      }
      const cx=Math.floor(s.x/192),cz=Math.floor(s.z/192);
      const farVisible=full&&s.agl<1500&&!grown();
      const nextFarKey=farVisible?cx+'/'+cz:'';
      if(nextFarKey!==farKey){
        farKey=nextFarKey;
        farCount=0;
        if(farVisible){
          const blocks=[];
          for(let i=cx-8;i<=cx+8;i++)for(let j=cz-8;j<=cz+8;j++){
            if(Math.hypot(i-cx,j-cz)*192>1730)continue;
            const points=get('d/'+i+'/'+j,()=>{
              const data=[];
              for(let x=i*32;x<i*32+32;x+=2)for(let z=j*32;z<j*32+32;z+=2){
                const tree=surface.tree(x,z);
                if(tree)data.push(tree.x,tree.y,tree.z,tree.h,tree.model,tree.tone);
              }
              return {points:new Float32Array(data)};
            }).points;
            if(points.length){blocks.push(points);farCount+=points.length/6;}
          }
          const instances=new Float32Array(farCount*6);
          let offset=0;
          for(const block of blocks){instances.set(block,offset);offset+=block.length;}
          gl.bindBuffer(gl.ARRAY_BUFFER,distantMesh.b);
          gl.bufferData(gl.ARRAY_BUFFER,instances,gl.DYNAMIC_DRAW);
        }
      }
      grass=[];
      const fronds=ferns.map(()=>[]);
      if(full&&s.agl<32&&!kit){
        const cx=Math.floor(s.x/8),cz=Math.floor(s.z/8);
        for(let i=cx-3;i<=cx+3;i++)for(let j=cz-3;j<=cz+3;j++){
          const m=get('g/'+i+'/'+j,()=>{
            const points=surface.grassBlock(i,j);
            return points.length?{...make(points,crowns,true),ferns:ferns.length?surface.fernSites(points):null}:{count:0};
          });
          if(m.count)grass.push(m);
          // Allow for the whole 8 m camera cell between buffer updates.
          if(Math.hypot(i-cx,j-cz)<4)m.ferns?.forEach((sites,k)=>fronds[k].push(...sites));
        }
      }
      ferns.forEach((m,i)=>{
        m.instances=fronds[i].length/6;
        if(!m.instances)return;
        gl.bindBuffer(gl.ARRAY_BUFFER,m.b);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(fronds[i]),gl.DYNAMIC_DRAW);
      });
      if(floor.length){
        const blocks=[];
        if(full&&s.agl<16){
          const x=Math.floor(s.x/8),z=Math.floor(s.z/8);
          for(let i=x-2;i<=x+2;i++)for(let j=z-2;j<=z+2;j++)
            blocks.push(get('floor/'+i+'/'+j,()=>({points:surface.floorBlock(i,j)})).points);
        }
        floor.forEach((mesh,k)=>{
          const data=new Float32Array(blocks.reduce((n,b)=>n+b[k].length,0));
          let at=0;
          for(const block of blocks){data.set(block[k],at);at+=block[k].length;}
          mesh.count=at/6;
          if(mesh.count){gl.bindBuffer(gl.ARRAY_BUFFER,mesh.instances);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);}
        });
      }
      if(rocks.length){
        const groups=rocks.map(()=>[]);
        if(full&&s.agl<80){
          const x=Math.floor(s.x/16),z=Math.floor(s.z/16);
          for(let i=x-4;i<=x+4;i++)for(let j=z-4;j<=z+4;j++){
            const block=get('rock/'+i+'/'+j,()=>({points:surface.rockBlock(i,j)})).points;
            block.forEach((points,k)=>{if(points.length)groups[k].push(points);});
          }
        }
        rocks.forEach((rock,k)=>{
          const data=new Float32Array(groups[k].reduce((n,p)=>n+p.length,0));
          let offset=0;
          for(const points of groups[k]){data.set(points,offset);offset+=points.length;}
          rock.count=data.length/6;
          if(!rock.count)return;
          gl.bindBuffer(gl.ARRAY_BUFFER,rock.instances);
          gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
        });
      }
      if(full&&detailed){
        const groups=models.map(()=>[]);
        if(s.agl<135&&!grown())for(const {points} of forest)for(let i=0;i<points.length;i+=6){
          const x=points[i],y=points[i+1],z=points[i+2],r=Math.hypot(x-s.x,y-s.y,z-s.z);
          if(r>117)continue;
          const group=groups[points[i+4]*2+(r<32?0:1)];
          if(group)group.push(x,y,z,points[i+3],points[i+4],points[i+5]);
        }
        models.forEach((m,i)=>{
          if(!m)return;
          m.instances=groups[i].length/6;
          if(m.instances){
            gl.bindBuffer(gl.ARRAY_BUFFER,m.b);
            gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(groups[i]),gl.DYNAMIC_DRAW);
          }
        });
      }
      for(const [key,m] of cache)if(m.frame!==frame&&(frame-m.frame>6||cache.size>390)){
        if(m.vao){gl.deleteVertexArray(m.vao);gl.deleteBuffer(m.b);}
        if(m.parts)for(const q of m.parts){gl.deleteVertexArray(q.vao);gl.deleteBuffer(q.b);}
        cache.delete(key);
      }
    }
    /* STREETS UP CLOSE (2.0, islandtravel.js streetChunk): the sidewalk slabs with their kerbs, and the road paint, in
     * 64 m chunks within 140 m of the eye, near the ground only; at most two are made a frame, nearest first, so walking
     * or driving into a new block never stalls. */
    let streets=[];
    function streetsNear(s,full){
      streets=[];
      if(!g.city||!surface.streetChunk||!full||s.agl>70)return;
      const S=64,cx=Math.floor(s.x/S),cz=Math.floor(s.z/S),want=[];
      for(let i=cx-3;i<=cx+3;i++)for(let j=cz-3;j<=cz+3;j++){const d=Math.hypot(i*S+S/2-s.x,j*S+S/2-s.z);if(d<140+S*.71)want.push([d,i,j]);}
      want.sort((a,b)=>a[0]-b[0]);
      let made=0;
      for(const [,i,j] of want){
        const id='k/'+i+'/'+j;let m=cache.get(id);
        if(!m){if(made>=2)continue;made++;const r=surface.streetChunk(i,j,S),parts=[];if(r.pits&&r.pits.length){const all=new Float32Array(r.paint.length+r.pits.length);all.set(r.paint);all.set(r.pits,r.paint.length);r.paint=all;} // (4.7.2) the beds of the trees that stand in paving
          const slab=r.slab.length?make(r.slab,grid,false,false,true):null,paint=r.paint.length?make(r.paint,grid):null,marks=r.marks&&r.marks.length?make(r.marks,grid):null;
          if(slab)parts.push(slab);if(paint)parts.push(paint);if(marks)parts.push(marks);gl.bindVertexArray(null);
          m={parts,slab,paint,marks,nm:marks?r.marks.length/T.PROP_STRIDE:0,ns:r.slab.length/T.STRIDE,np:r.paint.length/T.PROP_STRIDE};cache.set(id,m);}
        m.frame=frame;streets.push(m);
      }
    }
    // The textures of the main program: the kit's own drawing uses the same units.
    function bindTextures(){
      const on=(unit,target,t)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(target,t);};
      on(0,gl.TEXTURE_2D_ARRAY,photos);on(1,gl.TEXTURE_2D,leaves);
      if(overlay)on(2,gl.TEXTURE_2D,overlay);
      if(lampLight)on(3,gl.TEXTURE_2D,lampLight);
      if(ground){on(4,gl.TEXTURE_2D_ARRAY,ground.color);on(6,gl.TEXTURE_2D_ARRAY,ground.normal);}
      gl.activeTexture(gl.TEXTURE0);
    }
    /* UNDER A ROOF (3.5): the place one has gone into (indoors.js), and nothing of the street. The view from behind is drawn in to what the
     * room has space for, and kept under its ceiling; whoever is in there is lit by its lamps. */
    let rooms=null;
    function renderInside(s,time,full){
      const P=surface.inside;if(!rooms)rooms=root.OzoneIndoors.painter(gl);const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,asp=w/h,feet_=s.y-NAV.EYE,show=!!s.seeWalker&&!!RIG;P.feet=s.fall?feet_-.3:feet_;s.agl=NAV.EYE;
      const boom=show?Math.min(s.boom||3.4,3.4):0,aim=s.yaw+(show?s.orbit||0:0),pitch=Math.max(-1.5,Math.min(1.5,s.pitch)),fx=Math.sin(aim),fz=-Math.cos(aim),rx=Math.cos(aim),rz=Math.sin(aim);
      let back=0,at=P.feet,roof=P.roof(s.x,s.z,P.feet),side=0;if(show){const want=boom*Math.cos(pitch);for(let q=.25;q<=want+.01;q+=.25){const x=s.x-fx*q,z=s.z-fz*q;if(!P.sees(x,z,at)||!P.sees(x+rx*.3,z+rz*.3,at)||!P.sees(x-rx*.3,z-rz*.3,at)||!P.sees(x-fx*.3,z-fz*.3,at))break;P.sees(x,z,at);at=P.floor;back=q;roof=Math.min(roof,P.roof(x,z,at));}side=back>.8?Math.min(.3,back*.12):0;}
      s.back=s.back==null||Math.abs(s.back-back)>6||back<s.back?back:s.back+(back-s.back)*.08;back=s.back;const near_=back<.75;
      const ex=s.x-fx*back+rx*side,ez=s.z-fz*back+rz*side;let ey=(s.eyeY??s.y)-(show?.06:0)-back*Math.tan(Math.max(-1.2,Math.min(1.2,pitch)))*.92;ey=Math.max(at+.3,Math.min(roof-.16,ey));
      const sky=s.sky||root.AtmosphereStudio?.current?.(),day=sky?.day??1,cy=Math.cos(aim),sy=Math.sin(aim),cp=Math.cos(pitch),sp=Math.sin(pitch),LK=1.45*Math.max(1,Math.min(12,s.zoom||1)),nearZ=.07,farZ=700;
      render.view={x:ex,y:ey,z:ez,cy,sy,cp,sp,asp,k:LK,yaw:aim};stats.tiles=stats.chunks=0;
      const kx=LK/asp,zz=(farZ+nearZ)/(farZ-nearZ),VP=new Float32Array([cy*kx,-sp*sy*LK,cp*sy*zz,cp*sy,0,cp*LK,sp*zz,sp,sy*kx,sp*cy*LK,-cp*cy*zz,-cp*cy,0,0,-2*farZ*nearZ/(farZ-nearZ),0]);
      gl.viewport(0,0,w,h);const hdr=!!(post&&full&&post.begin());gl.ozHdr=false;stats.hdr=hdr;gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog);bindTextures();const who=(render.insiders||[]).filter(q=>Math.hypot(q.x-ex,q.z-ez)<46&&Math.abs(q.y-ey)<9);
      stats.rooms=rooms.draw(P,{VP,eye:[ex,ey,ez],feet:[s.x,P.feet,s.z],look:[cp*sy,sp,-cp*cy],walls,ground:!!(ground&&ground.on),time:time*.001,day,sky:sky?.fog||[.77,.845,.87],others:who.map(q=>[q.x,q.y,q.z])});
      gl.useProgram(prog);bindTextures();gl.uniform3f(U.eye,ex,ey,ez);gl.uniform4f(U.rot,cy,sy,cp,sp);gl.uniform3f(U.lens,asp,nearZ,farZ);gl.uniform1f(U.lensK,LK);gl.uniform1f(U.clock,time*.001);gl.uniform4f(U.carSize,0,0,0,0);gl.uniform1f(U.nature,0);gl.uniform1f(U.detailed,1);gl.uniform1f(U.daylight,1);gl.uniform1f(U.night,0);gl.uniform1f(U.blast,0);if(walls)BK.bind(gl,prog,walls,7,time*.001);gl.uniform3fv(U.horizon,P.fog.map(v=>Math.sqrt(v)));
      gl.uniform4f(U.uWx,0,0,0,0);gl.uniform4fv(U.uFire,NOFIRE); // nor weather under a roof (4.7)
      const lit=(x,y,z)=>{const q=rooms.lightAt(P,x,y+1.2,z,day,time*.001);gl.uniform3fv(U.sceneLight,q.c);gl.uniform3fv(U.keyLight,q.dir);};
      if(show&&!near_){lit(s.x,feet_,s.z);drawWalker(s,time);}
      if(RIG&&CZ)for(const q of who){lit(q.x,q.y,q.z);drawCitizen(q.k,RIG.islandAxes(q.yaw,0,0),[q.x,q.y,q.z],q.phase??-1,0,null);}
      if(hdr){PROJ[0]=LK*h/w;PROJ[5]=LK;PROJ[10]=-(farZ+nearZ)/(farZ-nearZ);PROJ[14]=-2*farZ*nearZ/(farZ-nearZ);post.end(PROJ);}
    }
    function render(s,time,full=true,chase=false){
      if(surface.inside)return renderInside(s,time,full);
      s.agl=Math.max(0,s.y-floorAt(s.x,s.z,s.y));
      gl.useProgram(prog);gl.uniform1f(U.detailed,+(full&&detailed));
      update(s,full);
      prefetch(s,time);
      stats.tiles=land.length;stats.chunks=forest.length+grass.length;
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      const vehicle=vehicles.get(s.vehicleId);
      const showVehicle=chase&&s.mode==='drive',showWalker=s.mode==='walk'&&!!s.seeWalker&&!!RIG;
      const boom=showWalker?s.boom||0:0;let aim=s.yaw+(showVehicle||showWalker?s.orbit||0:0); // a game's camera: a boom to the player it turns about, whichever way they go
      const [raise,far]=s.vehicle.cam,trail=showVehicle?carBack(s,aim,far,time):far; // the chase view, drawn in where a wall is nearer
      let pitch=Math.max(-1.54,Math.min(1.54,s.pitch+(s.bodyPitch||0)-(showVehicle?.15:0)));
      // A knock shakes the view (islandtravel.js impulse: s.shake), more in the chase view than from the cab.
      const shake=s.mode==='drive'?(s.shake||0)*(showVehicle?.45:.16):0,jx=shake*Math.sin(time*.071)*Math.sin(time*.013),jy=shake*.6*Math.sin(time*.093);
      // On foot seen from behind (2.0): the eye some 4 m back and a little above the head, drawn in where a wall is nearer.
      const back=showWalker?walkerBack(s,aim,boom||4.2):0,level=boom?back*Math.cos(pitch):back,side=boom?s.shoulder??Math.min(.34,back*.14):0;
      let ex=s.x-(showVehicle?trail:level)*Math.sin(aim)+side*Math.cos(aim)+jx,ez=s.z+(showVehicle?trail:level)*Math.cos(aim)+side*Math.sin(aim);
      let ey=(showVehicle?Math.max(s.y-s.vehicle.eye[1]+raise+2,floorAt(ex,ez,feet(s)+.6)+1.8):boom?Math.max((s.eyeY??s.y)-.06-back*Math.sin(pitch)+back*.05,floorAt(ex,ez,feet(s)+.6)+.34):showWalker?Math.max((s.eyeY??s.y)+.55+back*.12,floorAt(ex,ez,feet(s)+.6)+1.2):(s.eyeY??s.y))+jy;
      if(s.cam&&s.cam.k>0){ // a game's own camera, k of the way there: the player is still drawn where they are
        const C=s.cam,k=Math.min(1,C.k),e=k*k*(3-2*k);ex+=(C.x-ex)*e;ey+=(C.y-ey)*e;ez+=(C.z-ez)*e;aim+=Math.atan2(Math.sin(C.yaw-aim),Math.cos(C.yaw-aim))*e;pitch+=(C.pitch-pitch)*e;
      }
      const nearZ=Math.max(.12,s.agl*.012),farZ=Math.min(g.span+12000,3500+Math.max(0,s.y)*5);
      const sky=s.sky || root.AtmosphereStudio?.current?.(),sea=root.OzoneMarine.state(time*.001,sky?.cloudSpeed,sky?.windDir);
      const cy=Math.cos(aim),sy=Math.sin(aim),cp=Math.cos(pitch),sp=Math.sin(pitch),asp=w/h,nature=!!kit&&full;
      const LK=1.45*Math.max(1,Math.min(12,s.zoom||1)); // a game's glass (s.zoom): the same picture, nearer
      render.view={x:ex,y:ey,z:ez,cy,sy,cp,sp,asp,k:LK,yaw:aim};
      const view=()=>{
        gl.uniform3f(U.eye,ex,ey,ez);gl.uniform4f(U.rot,cy,sy,cp,sp);gl.uniform3f(U.lens,asp,nearZ,farZ);gl.uniform1f(U.lensK,LK);
        gl.uniform1f(U.clock,time*.001);gl.uniform4fv(U.uSea,sea);
      };
      streetsNear(s,full);
      worksNear(s);if(big)big.update(s,full);
      // What stands on the ground and is solid, for the picture and for the sun's shadows. near: in the shadow map's reach.
      const tiles=near=>{
        gl.uniform1i(U.kind,0);
        for(const m of land){
          if(near&&m.w>64)continue; // the tiles about the eye reach past the map
          const e=m.w*(s.lod||1);
          gl.uniform2f(U.morph,1.45*e,full?2*e:0);
          gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,T.indices.length,gl.UNSIGNED_SHORT,0);
        }
        gl.uniform2f(U.morph,0,0);
        for(const m of streets)if(m.slab){gl.bindVertexArray(m.slab.vao);gl.drawArrays(gl.TRIANGLES,0,m.ns);}
      };
      const solids=sun=>{
        gl.uniform1i(U.kind,1);gl.bindVertexArray(houses);
        gl.drawElements(gl.TRIANGLES,osm.indices.length,gl.UNSIGNED_INT,0);stats.closeBy=closeBy(s);if(RUR.chunks.length)stats.country=RUR.draw(s,sun);
        for(const m of worksNow){gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_INT,0);}
        gl.uniform1i(U.kind,6);gl.bindVertexArray(bridgeDeck.vao);
        gl.drawArrays(gl.TRIANGLES,0,decks.length/T.PROP_STRIDE);
        gl.uniform1i(U.kind,9);gl.bindVertexArray(bridgeRails.vao);
        gl.drawArrays(gl.TRIANGLES,0,rails.length/T.PROP_STRIDE);
        drawThings(time);
        if(showVehicle&&vehicle&&RIG)drawVehicle(s,vehicle,time);
        if(showWalker)drawWalker(s,time);
        if(render.fighters&&RIG&&CZ)for(const f of render.fighters)if(!f.hidden)drawFighter(f,time); // people a game poses, one by one (as s.fist does the player)
        if(street)drawStreet(s,time,ex,ez);
        gl.uniform1i(U.kind,10);
        for(const rock of rocks)if(rock.count){
          gl.bindVertexArray(rock.vao);
          gl.drawArraysInstanced(gl.TRIANGLES,0,rock.vertices,rock.count);
        }
        if(big&&big.count)big.draw(false);
      };
      // The lens of the vertex shader as a matrix.
      const VP=(()=>{const n=nearZ,f=farZ,k=LK,kx=k/asp,zz=(f+n)/(f-n);
        return new Float32Array([cy*kx,-sp*sy*k,cp*sy*zz,cp*sy, 0,cp*k,sp*zz,sp, sy*kx,sp*cy*k,-cp*cy*zz,-cp*cy, 0,0,-2*n*f/(f-n),0]);})();
      if(nature){
        const light=NK.light(sky),k=LK,kx=k/asp;
        const mx=Math.hypot(1,1/kx),my=Math.hypot(1,1/k);
        const see=(x,y,z,r)=>{
          const forward=x*sy-z*cy,depth=sp*y+cp*forward;
          return depth>-r&&Math.abs(x*cy+z*sy)<depth/kx+r*mx&&Math.abs(cp*y-sp*forward)<depth/k+r*my;
        };
        kit.frame({eye:[ex,ey,ez],fwd:[cp*sy,sp,-cp*cy],agl:Math.max(0,ey-floorAt(ex,ez,ey)),VP,see,far:farZ,light,time:time*.001,px:h*k/2});
        kit.shadows(M=>{
          gl.useProgram(caster.p);U=caster.U;view();gl.uniformMatrix4fv(U.sunView,false,M);gl.uniformMatrix3fv(U.tilt,false,I3);
          tiles(true);solids(true);drawLoose(false);drawMovers();if(big&&big.count)big.draw(true);
          U=main;
        });
        stats.nature=kit.stats;
      }
      gl.useProgram(prog);
      gl.viewport(0,0,w,h);
      const hdr=!!(post&&full&&post.begin()); // post.js: into the HDR target; false = straight to the canvas
      gl.ozHdr=hdr&&post.bright(); // the sky keeps the sun above white only when the tone curve will bring it back
      stats.hdr=hdr;
      bindTextures();
      view();
      if(s.mode==='drive'&&!s.vehicle.walker){
        gl.uniform4f(U.carPose,s.x,s.y-s.vehicle.eye[1],s.z,s.bodyPitch||0);
        gl.uniform4f(U.carSize,Math.cos(s.yaw),Math.sin(s.yaw),s.vehicle.half[0],s.vehicle.half[1]);
      }else gl.uniform4f(U.carSize,0,0,0,0);
      gl.uniform1f(U.nature,+nature);
      if(nature){
        const L=NK.light(sky),SH=kit.shadow;kit.exposure(hdr);
        gl.uniform3fv(U.uSunDir,L.dir);gl.uniform3fv(U.uSunCol,L.sun);gl.uniform3fv(U.uAmbC,L.amb);gl.uniform3fv(U.uNightA,L.night);gl.uniform3fv(U.uFogC,L.fog);
        gl.uniform1f(U.uExpo,hdr?L.expo:-L.expo);gl.uniform4fv(U.uShP,SH.P);gl.uniformMatrix4fv(U.uShM,false,SH.M);
        gl.uniform1f(U.uTexOn,ground.on);
        if(ground.on&&!ground.told){ground.told=true;gl.uniform3fv(gl.getUniformLocation(prog,'uGAvg'),ground.avg);gl.uniform4fv(gl.getUniformLocation(prog,'uGM'),ground.gm);}
      }
      gl.uniform3fv(U.keyLight,sky?.keyDir||[-.5,.8,.33]);
      gl.uniform3fv(U.skyTop,sky?.zen||[.19,.43,.69]);
      gl.uniform3fv(U.horizon,sky?.fog||[.77,.845,.87]);
      gl.uniform1f(U.daylight,sky?.day??1);
      bindYard(s);
      if(render.ruin!==render.ruinSet){render.ruinSet=render.ruin;gl.uniform1f(U.ruin,render.ruin||0);} /* a game's town let go (games/deadfall/) */
      gl.uniform1f(U.blast,render.blast||0);
      {const W=render.weather;gl.uniform4f(U.uWx,W?W.wet:0,W?W.puddle:0,W?W.snow:0,W?W.raining:0);gl.uniform4fv(U.uFire,W&&W.lights||NOFIRE);} /* the weather on the ground, the fires' light (4.7) */
      if(render.lampsAt!=null){gl.uniform1f(U.cityLighting,lampLight&&life?life.lighting*render.lampsAt:0);if(render.lampsAt===1)render.lampsAt=null;} /* a game may dim the town's lamps */
      {const day=sky?.day??1,t=Math.min(1,Math.max(0,(day-.45)/.35));gl.uniform1f(U.night,1-t*t*(3-2*t));}
      // Travel writes directly to an sRGB canvas. Lift the shadows with
      // the same night light that illuminates the Studio's forest.
      gl.uniform3fv(U.sceneLight,sky?sky.amb.map((v,i)=>Math.min(1.2,Math.sqrt(
        Math.max(.001,v*.66+sky.sunTint[i]*sky.power*.48)))):[1,1,1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
      if(sky&&skyProgram){
        skyRenderer.draw(skyProgram,sky,[ex,ey,ez],aim,pitch,w/h,time*.001);
        gl.useProgram(prog);
      }else{gl.uniform1i(U.kind,3);gl.drawArrays(gl.TRIANGLES,0,3);}
      gl.enable(gl.DEPTH_TEST);
      if(walls)BK.bind(gl,prog,walls,7,time*.001);
      tiles();
      if(streets.length){
        gl.uniform1i(U.kind,9);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(-1,-2);
        for(const m of streets)if(m.paint){gl.bindVertexArray(m.paint.vao);gl.drawArrays(gl.TRIANGLES,0,m.np);}
        // What lies on the road, into it: puddles, patches, holes, iron (streetmarks.js).
        gl.uniform1i(U.kind,14);gl.polygonOffset(-2,-4);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);gl.depthMask(false);
        for(const m of streets)if(m.marks){gl.bindVertexArray(m.marks.vao);gl.drawArrays(gl.TRIANGLES,0,m.nm);}
        gl.depthMask(true);gl.disable(gl.BLEND);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      if(tracks){
        const sun=sky?.keyDir||[-.5,.8,.33],up=(sky?.day??1)*Math.min(1,Math.max(0,sun[1]*4));
        if(tracks.draw(treads,VP,[ex,ey,ez],sun.map(v=>v*up)))gl.useProgram(prog);
      }
      solids();
      drawLoose(full);drawMovers();
      gl.uniform1i(U.kind,8);
      if(farCount){
        gl.bindVertexArray(distantMesh.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,farShape.indices.length,gl.UNSIGNED_SHORT,0,farCount);
      }
      gl.uniform1i(U.kind,13);
      for(const m of floor)if(m.count){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.count);
      }
      gl.uniform1i(U.kind,5);
      for(const m of grass){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,72,m.count);
      }
      gl.uniform1i(U.kind,11);
      for(const m of ferns)if(m.instances){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.instances);
      }
      gl.uniform1i(U.kind,4);
      for(const m of models)if(full&&m&&m.instances){
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES,0,m.vertices,m.instances);
      }
      gl.uniform1i(U.kind,2);
      for(const m of forest){
        gl.bindVertexArray(m.vao);
        gl.drawElementsInstanced(gl.TRIANGLES,shape.indices.length,gl.UNSIGNED_SHORT,0,m.count);
      }
      if(nature){kit.draw();gl.useProgram(prog);}
      if(fx&&full){
        const day=sky?.day??1,wd=(sky?.windDir??240)*Math.PI/180,ws=render.weather?.blow??1.1; // blown from windDir, as the clouds are
        if(fx.draw({VP,eye:[ex,ey,ez],time:time*.001,aspect:asp,light:sky?sky.amb.map((v,i)=>Math.min(1.2,Math.sqrt(Math.max(.001,v*.66+sky.sunTint[i]*sky.power*.48)))):[1,1,1],sun:sky?.keyDir||[-.5,.8,.33],haze:sky?.fog||[.77,.845,.87],night:1-day,wind:[-Math.sin(wd)*ws,Math.cos(wd)*ws],birds:s.agl<300?flock.birds:[]}))gl.useProgram(prog);
      }
      if(wfx&&full&&render.weather){render.wfx=wfx;if(wfx.draw({VP,eye:[ex,ey,ez],time:time*.001,aspect:asp,px:1/h,sky,W:render.weather}))gl.useProgram(prog);} // rain, snow and fire (4.7, weatherfx.js)
      if(wild&&wildFx&&full&&s.agl<300&&!surface.inside&&wildFx.draw({VP,eye:[ex,ey,ez],time:time*.001,aspect:asp,sky,life:wild}))gl.useProgram(prog); // the wild animals (4.7)
      if(render.hands?.length&&s.mode==='walk'&&!s.seeWalker&&nature&&root.OzoneHands){ // what a game holds up before the eye (hands.js)
        hands||=root.OzoneHands.create(gl);const L=NK.light(sky);
        hands.draw(render.hands,{cy,sy,cp,sp,asp,light:L,sky,expo:hdr?L.expo:-L.expo,shadow:kit.shadow,blast:render.blast});gl.useProgram(prog);
      }
      if(hdr){ // resolve, ambient occlusion, bloom, exposure, tone curve: the picture, on the canvas
        PROJ[0]=LK*h/w;PROJ[5]=LK;PROJ[10]=-(farZ+nearZ)/(farZ-nearZ);PROJ[14]=-2*farZ*nearZ/(farZ-nearZ);
        post.end(PROJ);
      }
    }
    let hands=null;
    const PROJ=new Float32Array(16);PROJ[11]=-1; // the vertex shader's lens as a projection matrix, for the post kit's depth
    render.wild=wild;
    render.pack=pack;render.harm=harm;render.vehicleMesh=vehicleMesh;render.poseWalker=poseWalker;render.stats=stats;render.collide=collide;render.loose=loose;render.strike=strike;render.throw=(v,by)=>throwWalker(playerNow,v,by);render.hitBy=(x,z,y)=>PH?PH.standing(x,z,y,.36,round,loose.bodies):null;render.take=broken;render.air=air0;render.life=life;render.crowd=crowd;render.kit=kit;render.trail=treads;render.track=rut;render.fx=fx;render.flock=flock;render.works=works;render.relay=relay;
    return render;
  }
  let activeDialog=null;
  const FOV_Y=2*Math.atan(1/1.45); // the lens of the vertex shader (1.45)
  /* play: a game played in the city (games/pigeoncity/, games/deadfall/): { cast: which citizen the player is (citizens.js CAST), vehicle, sky, at:
   *  (surface) → { x, z, yaw, mode }, on(type, detail), tick(state), menu(), paused }. Only Walk, Drive and Fly are left to choose; nothing is kept.
   *  Also, if it has them: frame(dt, s, render) before each picture; chart(ctx, s) draws the small map and map() is a press on it; key(event)
   *  → taken; near(x, z, r) → others to talk to. Someone with `who` and `script` (→ a talk as citypeople.js makes) says that.
   *  Deadfall's (2.13): ruin (0–1: the town let go, islandtravel.js wild and the shader's `ruin`), aim (the view is the way one faces: no
   *  going round the player), modes (those offered), can(mode, s) → false refuses a change. The renderer takes render.led (people the game
   *  moves, the dead among them), render.emitters (its fires and smoke), render.hands (what is held before the eye: hands.js) and
   *  render.blast (the light of a shot, 0 to 1); s.shoulder sets the eye to one side of the player.
   *  Pigeon City's (3.0): render.strike (a blow or a blast), render.take(ref) (a piece of the furniture is gone), render.air.g (another
   *  gravity), s.fist (28 numbers: how the player's arms, trunk and feet are held; citizens.js uTalk, uHold; or 44, with uBend), adopt(o) → whether that animal can be asked along.
   *  And (3.1): s.down (thrown by a vehicle, until up again; on('struck', { kind, speed }) says so, and kind 'up'), render.throw(v, by), render.fighters
   *  (people a game poses: { k, x, y, z, yaw, phase, hold }), render.solid(x, z, r) (more that one cannot walk into, as cityactivity.js near), render.keepOff
   *  (where the traffic waits), s.cam { x, y, z, yaw, pitch, k } (its own camera), s.ask (what the hands ask for), s.still. */
  function open(g,map,p,onSelect,start,play){
    if(activeDialog?.open)return false;
    const again=start?.again||null;if(again)start=again.start; // the same visit, in a city made again (the City panel)
    const d=document.createElement('dialog');
    d.className='is-trip';
    d.innerHTML=`<style>
      .is-trip{border:0;padding:0;margin:auto;width:100vw;max-width:none;height:100dvh;max-height:none;overflow:hidden;background:#162b31;color:#eaf2ec;font:14px system-ui;user-select:none;-webkit-user-select:none;touch-action:none}
      .is-trip::backdrop{background:#162b31}
      .is-trip .put-away{display:none!important}
      .is-trip canvas{display:block;touch-action:none}
      .is-trip .scene{width:100%;height:100%}
      .is-trip nav,.is-trip aside,.is-trip output,.is-trip .pad,.is-trip .chart,.is-trip .lift{position:absolute;display:flex;gap:5px;align-items:center}
      .is-trip nav,.is-trip output,.is-trip aside{padding:6px;background:#10241fea;border:1px solid #d2e3cb55;border-radius:10px}
      .is-trip .route-panel{position:absolute;left:12px;top:64px;max-width:min(310px,calc(100% - 40px));padding:9px;background:#10241ff2;border:1px solid #d2e3cb55;border-radius:10px;color:white;font:13px system-ui;z-index:2}
      .is-trip .route-panel select{max-width:100%;margin:4px 8px 4px 0;padding:6px;background:#132e2b;color:white;border:1px solid #c1d6ce;border-radius:4px}
      .is-trip .route-panel p{margin:7px 0}
      .is-trip .sky-select{height:42px;min-width:70px;max-width:110px;background:#132e2bdd;color:white;border:1px solid #c1d6ce4d;border-radius:6px;font:600 12px system-ui}
      .is-trip nav{left:12px;top:max(12px,env(safe-area-inset-top));flex-wrap:wrap;max-width:calc(100% - 460px)}
      .is-trip button{height:42px;border:1px solid #c1d6ce4d;border-radius:6px;background:#132e2bdd;color:#fff;padding:0 13px;font:600 13px system-ui;touch-action:none}
      .is-trip button[aria-pressed=true],.is-trip button:active{background:#d0f2a0;color:#132920}
      .is-trip button:disabled{opacity:.47}
      .is-trip aside{right:12px;top:max(12px,env(safe-area-inset-top))}
      .is-trip output{left:50%;transform:translateX(-50%);bottom:max(16px,env(safe-area-inset-bottom));font:12px/1.65 monospace;white-space:pre;text-align:center;padding:7px 13px;pointer-events:none}
      .is-trip .pad{width:122px;height:122px;left:max(20px,env(safe-area-inset-left));bottom:30px;justify-content:center;border-radius:50%;background:#10241f77;border:1px solid #ffffff99;touch-action:none}
      .is-trip .pad i{height:46px;width:46px;border-radius:50%;background:#e0f0d8aa;pointer-events:none}
      .is-trip .chart{top:86px;right:14px;width:clamp(114px,18vw,194px);height:auto;border:1px solid #e5f4ecaa;border-radius:8px;cursor:crosshair}
      .is-trip .lift{right:18px;bottom:30px;flex-direction:column}
      .is-trip .lift button{min-width:56px;font-size:15px}
      .is-trip .keyboard-tips{position:absolute;bottom:76px;left:50%;transform:translateX(-50%);width:max-content;max-width:65%;padding:5px 9px;border-radius:6px;background:#10241fe8;font:11px/1.4 system-ui;text-align:center;pointer-events:none}
      .is-trip .brake{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:30px;width:104px;height:104px;border-radius:24px;border:2px solid #ffb9a5;background:#7a2218e0;font:700 17px system-ui;-webkit-touch-callout:none}
      .is-trip .pedals{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(26px,env(safe-area-inset-bottom));width:104px;height:clamp(150px,38vh,196px);box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:12px 0;border:2px solid #ffffff99;border-radius:52px;background:linear-gradient(#1d5a37cc 46%,#10241fcc 50%,#7a2218cc 54%);color:#fff;font:700 15px system-ui;touch-action:none;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}
      .is-trip .pedals[hidden]{display:none}.is-trip .pedals i{position:absolute;left:50%;top:50%;width:64px;height:40px;margin:-20px 0 0 -32px;border-radius:20px;background:#e0f0d8aa;pointer-events:none}.is-trip .pedals span{position:relative;z-index:1;pointer-events:none}
      .is-trip .drive-read{position:absolute;left:50%;top:max(70px,env(safe-area-inset-top));transform:translateX(-50%);margin:0;padding:8px 12px;border-radius:8px;background:#06110fd9;color:#dff5e6;font:12px/1.5 ui-monospace,monospace;white-space:pre;pointer-events:none;z-index:6}.is-trip .drive-read[hidden]{display:none}
      .is-trip .brake small{display:block;font:500 11px system-ui;opacity:.8}
      .is-trip .brake.held{background:#ff7f63;color:#2a0b06}
      .is-trip.driving .vehicle-picker{bottom:146px}
      .is-trip .sprint{display:none;position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(30px,env(safe-area-inset-bottom));width:96px;height:96px;padding:0;border-radius:50%;font:700 17px system-ui;-webkit-touch-callout:none}
      .is-trip .jump{display:none;position:absolute;right:calc(max(18px,env(safe-area-inset-right)) + 112px);bottom:calc(max(30px,env(safe-area-inset-bottom)) + 92px);width:66px;height:66px;padding:0;border-radius:50%;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
      @media(pointer:coarse){.is-trip .jump:not([hidden]){display:block}.is-trip.talking .jump{display:none}}
      .is-trip .sprint small{display:block;font:500 11px system-ui;opacity:.8}
      @media(pointer:coarse){.is-trip .sprint:not([hidden]){display:block}.is-trip.talking .sprint{display:none}}
      .is-trip .vehicle-picker{position:absolute;right:14px;bottom:68px;display:flex;gap:8px;align-items:center;padding:6px;background:#10241fe8;border-radius:6px;font:13px system-ui}
      .is-trip .vehicle-picker[hidden],.is-trip .rider-picker[hidden],.is-trip .vehicle-picker label[hidden]{display:none}
      .is-trip .vehicle-picker select{padding:6px;background:#132e2b;color:white}
            .is-trip .keys-toggle{display:none}
      @media(pointer:coarse),(max-width:600px){
        .is-trip .keys-toggle{display:inline-block}
        .is-trip:not(.show-keys) .keyboard-tips{display:none}
      }
      .is-trip .flight-settings{position:absolute;right:14px;bottom:151px;display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:6px;background:#10241fe8;border-radius:8px}
      .is-trip .flight-settings[hidden]{display:none}
      .is-trip .flight-settings button{height:36px;padding:0 7px}
      .is-trip .hover{grid-column:1/-1}
      .is-trip .flight-settings input{width:6ch;padding:6px;background:#132e2b;color:white;border:1px solid #c1d6ce;border-radius:4px;font:inherit}
      .is-trip .altitude-target{display:flex;align-items:center;justify-content:center;gap:3px;font:12px system-ui}
      @media(max-height:510px){.is-trip .flight-settings{bottom:111px}}
      @media(max-width:460px){.is-trip .flight-settings{right:12px;grid-template-columns:auto auto}}
      .is-trip .zoom{position:absolute;top:calc(92px + clamp(114px,18vw,194px));right:14px;height:32px;font-size:12px}
      .is-trip .hint{position:absolute;left:15px;top:86px;background:#10241fcc;padding:9px 12px;max-width:45%;line-height:1.55;border-radius:7px;pointer-events:none}
      @media(max-width:760px){.is-trip button{padding:0 8px;font-size:12px}.is-trip aside{top:78px;left:12px;right:auto;max-width:calc(100% - 150px);overflow-x:auto}.is-trip aside button{white-space:nowrap;flex-shrink:0}.is-trip .chart{top:79px}.is-trip .hint{top:143px;font-size:12px}.is-trip nav button{padding:0 5px;font-size:11px}.is-trip nav{max-width:none;right:12px;flex-wrap:nowrap;overflow-x:auto}.is-trip nav button{white-space:nowrap;flex-shrink:0}.is-trip output{bottom:175px;font-size:10px}.is-trip nav{gap:3px}}
      .is-trip .talk-open{position:absolute;left:50%;bottom:112px;transform:translateX(-50%);height:44px;padding:0 20px;font-size:15px;background:#10241fe6;border-radius:22px;z-index:5}
      .is-trip .talk{position:absolute;left:50%;bottom:76px;transform:translateX(-50%);width:min(780px,calc(100% - 28px));box-sizing:border-box;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='330' height='130' fill='none' stroke='%23c9ef7e' stroke-opacity='.17'%3E%3Cpath d='M251 20L257 23L261 26L261 28L258 30L252 31L242 32L232 34L221 37L211 39L204 41L200 42L198 42L198 40L199 38L199 34L198 31L195 28L190 25L184 22L177 20L171 17L167 14L167 11L170 7L176 4L186 1L196 0L207 0L217 1L224 3L228 4L230 5L230 6L229 7L229 7L230 8L233 10L238 13L244 16L251 20zM296 20L300 26L298 31L292 35L282 38L269 40L254 44L239 48L227 53L216 57L209 61L203 62L199 61L195 58L189 52L182 46L172 40L161 34L150 29L140 25L132 20L128 15L130 9L136 2L146 -5L159 -11L174 -15L189 -16L201 -16L212 -14L219 -11L225 -9L229 -7L233 -7L239 -6L246 -5L256 -3L267 1L278 7L288 13L296 20zM336 20L335 29L328 35L317 41L302 45L286 50L269 56L254 62L240 70L229 76L218 81L208 82L197 80L185 74L170 66L154 56L137 48L121 40L107 33L97 27L92 20L93 12L100 3L111 -7L126 -17L142 -25L159 -30L174 -32L188 -31L199 -28L210 -25L220 -22L231 -21L243 -20L258 -20L274 -18L291 -14L307 -8L321 0L331 10L336 20zM369 20L365 31L355 40L342 46L326 53L309 60L291 68L274 78L258 88L241 97L224 102L206 102L186 98L165 89L142 78L120 66L100 55L82 46L69 37L61 29L59 20L63 9L73 -3L86 -17L102 -29L119 -39L137 -44L154 -46L170 -44L187 -41L204 -37L222 -35L242 -34L263 -35L286 -35L308 -32L328 -27L346 -18L359 -6L367 7L369 20zM400 20L396 33L386 43L373 52L356 61L336 70L315 82L293 95L270 108L246 118L221 123L194 122L167 115L140 103L114 89L89 75L67 62L49 51L36 42L29 32L28 20L32 6L42 -10L55 -26L72 -41L92 -52L113 -58L135 -59L158 -56L182 -53L207 -50L234 -49L261 -49L288 -51L314 -51L339 -47L361 -39L379 -27L392 -12L399 5L400 20zM436 20L432 35L422 47L406 58L385 69L360 82L333 97L303 114L273 129L242 139L211 144L180 141L150 131L120 116L91 99L64 83L40 69L20 58L4 46L-5 34L-8 20L-4 3L6 -17L22 -36L43 -52L68 -64L95 -70L125 -70L155 -68L186 -64L217 -63L248 -63L278 -66L308 -68L337 -68L364 -63L388 -52L408 -36L424 -17L433 2L436 20z'/%3E%3C/svg%3E") no-repeat right 0 top 0,#11241ff5;border:1px solid #c9ef7ecc;border-radius:16px;padding:14px 16px 16px;z-index:6;font:18px/1.42 "DM Sans",Lato,system-ui,sans-serif;color:#f1f6f2;box-shadow:0 10px 34px #0007}
      .is-trip .talk.brief{width:min(560px,calc(100% - 28px))}
      .is-trip .talk-face{width:50px;height:50px;flex:0 0 auto;border-radius:50%;border:2px solid #c9ef7e;box-sizing:border-box;background:#1d3a33}
      .is-trip .talk header{display:flex;align-items:center;gap:15px}.is-trip .talk-name{flex:1;min-width:0;display:flex;flex-direction:column}
      .is-trip .talk-who{font-size:20px;line-height:1.2;font-weight:700;letter-spacing:.1px;color:#fff}.is-trip .talk-trade{font-size:15px;line-height:1.25;color:#c9ef7e}
      .is-trip .talk .talk-end{width:36px;height:36px;min-width:36px;padding:0;border:1px solid #ffffff2e;border-radius:50%;background:#0b1a16b3;align-self:flex-start;display:grid;place-items:center}.is-trip .talk-end svg{width:15px;height:15px;stroke:#fff;stroke-width:2.2;stroke-linecap:round;fill:none}
      .is-trip .talk-line{margin:7px 5px 10px;min-height:1.42em}.is-trip .talk.brief .talk-line{min-height:1.42em;margin-bottom:3px}.is-trip .talk-line b{color:#c9ef7e;font-weight:700}
      .is-trip .talk-read{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0}
      .is-trip .talk-choices{display:grid;grid-template-columns:repeat(4,auto);gap:8px}.is-trip .talk-choices:empty{display:none}
      .is-trip .talk-choices button{display:flex;align-items:center;gap:8px;height:auto;min-height:42px;min-width:0;padding:4px 12px;border:1px solid #7fa79770;border-radius:9px;background:#0d1d19c9;color:#f1f6f2;font:600 15px/1.2 "DM Sans",Lato,system-ui,sans-serif;text-align:left}
      .is-trip .talk-choices button span{flex:1;text-align:center}@media(min-width:761px){.is-trip .talk-choices button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}.is-trip .talk-choices svg{width:25px;height:25px;flex:0 0 auto;fill:none;stroke:#c9ef7e;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
      @media(hover:hover){.is-trip .talk-choices button:hover{border-color:#c9ef7e;background:#1a352d}}
      .is-trip .talk-choices button.on{background:#c9ef7e;border-color:#c9ef7e;color:#10201b}.is-trip .talk-choices button.on svg{stroke:#10201b}
      @media(max-width:760px){.is-trip .talk{font-size:16px;padding:12px}.is-trip .talk-choices{grid-template-columns:repeat(2,1fr);gap:7px}.is-trip .talk-choices button{font-size:14px;min-height:44px;padding:6px 9px}.is-trip .talk-face{width:54px;height:54px}.is-trip .talk-who{font-size:19px}.is-trip .talk-trade{font-size:15px}}
      .is-trip .city-panel header{display:flex;align-items:baseline;gap:9px}
      .is-trip .city-panel .city-shut{height:32px;min-width:32px;padding:0;border:0;background:none;align-self:center}
      @media(pointer:coarse){.is-trip .talk .talk-end{width:42px;height:42px;min-width:42px}.is-trip .city-panel .city-shut{height:42px;min-width:42px}}
      .is-trip .city-open{position:absolute;right:14px;top:calc(130px + clamp(114px,18vw,194px));height:32px;font-size:12px;z-index:3}
      .is-trip .city-panel{position:absolute;right:14px;top:78px;bottom:78px;width:min(330px,calc(100% - 28px));box-sizing:border-box;display:flex;flex-direction:column;background:#0f211df2;border:1px solid #86b9a35c;border-radius:12px;padding:12px 14px;z-index:7;color:#eef5f0;font:13px system-ui}
      .is-trip .city-panel[hidden],.is-trip .talk[hidden]{display:none}.is-trip .city-panel header b{flex:1;font-size:15px}
      .is-trip .city-rows{flex:1;overflow:auto;overscroll-behavior:contain;padding-right:4px}.is-trip .city-rows summary{padding:9px 0;font-weight:600;cursor:pointer}
      .is-trip .city-rows output,.is-trip.ozn-hud-on .city-rows output{display:inline;position:static;transform:none;width:auto;min-width:0;padding:0;margin:0;background:none;border:0;box-shadow:none;font:inherit;color:#eef5f0;text-align:right}
      .is-trip .city-rows .cc-row{font-size:13px;color:#cfe0d7;margin:8px 0}.is-trip .city-rows .cc-row select,.is-trip .city-rows .cc-row input[type=number]{height:32px;font-size:13px;max-width:170px;box-sizing:border-box}
      .is-trip .city-note{margin:8px 0;min-height:2.6em;color:#a9c4b8;line-height:1.35}.is-trip .city-panel footer{display:flex;gap:8px}.is-trip .city-panel footer button{flex:1;height:40px;font-size:13px}
      .is-trip button:disabled{opacity:.5;cursor:default}
      .is-trip.talking .pad,.is-trip.talking .talk-open,.is-trip.talking .keyboard-tips,.is-trip.talking .rider-picker,.is-trip.talking .lift,.is-trip.talking .hint,.is-trip.talking .city-panel{display:none}
      .is-trip nav,.is-trip .chart,.is-trip .zoom,.is-trip .city-open{transition:opacity .3s}.is-trip.talking nav,.is-trip.talking .chart,.is-trip.talking .zoom,.is-trip.talking .city-open{opacity:0;pointer-events:none}
      @media(pointer:coarse){.is-trip .city-open{height:40px;padding:0 14px}}
      @media(max-height:510px){.is-trip .talk{bottom:52px;padding:8px 12px;font-size:15px}.is-trip .talk-line{min-height:0;margin:4px 2px 7px}.is-trip .talk-face{width:42px;height:42px}.is-trip .talk-who{font-size:17px}.is-trip .talk-trade{font-size:13px}.is-trip .talk-choices{grid-template-columns:repeat(4,1fr);gap:6px}.is-trip .talk-choices button{min-height:38px;font-size:13px;padding:4px 8px}.is-trip .city-open{top:78px;right:120px}.is-trip .city-panel{top:12px;bottom:12px}.is-trip .chart{width:96px}.is-trip .zoom{top:186px;right:116px}.is-trip .pad{height:96px;width:96px;bottom:14px}.is-trip .lift{bottom:14px}.is-trip .hint{display:none}.is-trip output{bottom:8px}}
    </style>
    <canvas class="scene" tabindex="0" aria-label="First person island view"></canvas>
    <nav><button data-mode="walk">Walk</button><button data-mode="drive">Drive</button><button data-mode="fly">Fly</button>
    <button class="fast">Boost</button><button class="village">Village</button><button class="tour">Road tour</button><button class="routes" aria-expanded="false" aria-controls="island-route-panel">Route</button><button class="chase" aria-pressed="false" hidden>Chase</button><button class="keys-toggle" aria-pressed="false">Keys</button><button class="detail" aria-pressed="true">Detail</button>
    <select class="sky-select" aria-label="Island sky and lighting" hidden></select></nav>
    <section id="island-route-panel" class="route-panel" hidden>
      <label>Destination <select class="destination"></select></label>
      <p class="route-status" role="status"></p>
      <button class="route-start" disabled>Drive from route start</button>
    </section>
    <aside><button class="home" title="Back to OZONE Landscape Home: Studio, Island, Planet">⌂ Home</button><button class="studio" title="Open the ground around you as a Studio project, to edit it in detail" hidden>Open in Studio</button><button class="edit">Set Studio square</button><button class="close">Close</button></aside>
    <canvas class="chart" width="384" height="384" aria-label="Tap to fly to a location"></canvas>
    <button class="zoom">Local map</button>
    <div class="keyboard-tips" aria-label="Keyboard controls"></div>
    <div class="vehicle-picker" hidden><label>Vehicle <select class="vehicle"></select></label><label class="rider-picker" hidden><span class="rider-word">Rider</span> <select class="rider"></select></label></div>
    <div class="hint">WASD or left stick to move. Drag to look. In Fly, use Q/E or the right buttons for altitude and Space to brake.</div>
    <div class="pad"><i></i></div><button class="brake" type="button" title="Hold to brake (B or Space)" hidden>Brake<small>hold</small></button><div class="pedals" role="group" aria-label="Pedals: up to go, down to brake, and down again from a standstill to reverse" hidden><span>Go</span><i></i><span>Brake</span></div><pre class="drive-read" aria-hidden="true" hidden></pre><button class="sprint" type="button" title="Hold to run (Shift)" hidden>Sprint<small>hold</small></button><button class="jump" type="button" title="Jump (Space)" hidden>Jump</button><div class="lift"><button aria-label="Climb">↑</button><button aria-label="Descend">↓</button></div>
    <div class="flight-settings" role="group" aria-label="Flight controls" hidden>
      <button class="speed-profile" title="Cycle flight speed">Travel</button>
      <button class="cruise" aria-pressed="false" title="Maintain forward flight">Cruise</button>
      <button class="alt-mode" title="Switch between sea-level and terrain-relative altitude">Hold ASL</button>
      <label class="altitude-target"><input class="alt-value" type="number" inputmode="decimal" min="0" max="12000" step="1" aria-label="Target altitude in metres"> m</label>
      <button class="hover" title="Stop forward flight and capture current altitude">Hover</button>
    </div>
    <output></output>
    <button class="talk-open" type="button" hidden></button>
    <section class="talk" role="dialog" aria-label="Conversation" hidden><header><canvas class="talk-face" width="144" height="144" aria-hidden="true"></canvas><div class="talk-name"><b class="talk-who"></b><span class="talk-trade"></span></div><button class="talk-end" type="button" aria-label="End the conversation" title="End the conversation (Esc)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13"/></svg></button></header><p class="talk-line" aria-hidden="true"></p><p class="talk-read" aria-live="polite"></p><div class="talk-choices"></div></section>
    <button class="city-open" type="button" aria-expanded="false" title="Change this city: its style, its people, its streets" hidden>City</button>
    <section class="city-panel" aria-label="City settings" hidden><header><b>This city</b><button class="city-shut" type="button" aria-label="Close city settings">✕</button></header><div class="city-rows"></div><p class="city-note" role="status"></p><footer><button class="city-undo" type="button" disabled>Undo</button><button class="city-apply" type="button" disabled>Rebuild the city</button></footer></section>`;
    document.body.append(d);d.showModal();
    activeDialog=d;root.dispatchEvent?.(new Event('ozone-env'));
    const $=sel=>d.querySelector(sel),canvas=$('.scene'),chart=$('.chart'),ctx=chart.getContext('2d');
    const gl=canvas.getContext('webgl2',{antialias:false,alpha:false});
    const keys=new Set(),surface=T.surface(g,p,{boulders:root.OzoneBoulders?root.OzoneBoulders.amount():0,ruin:play?.ruin||0}),ctl=T.controller(surface,...OzoneIsland.origin(g,p)),s=ctl.s;
    /** A road under one's feet, or wheels, has been laid again (roadworks.js): one goes with it. The ground first, then what is drawn, then who drives there. */
    function relay(change){
      if(change.kind==='detail'){surface.relay();render.relay(null);return;}
      if(change.kind==='shut'){surface.relay();render.relay(change.bounds);render.life?.relay();return;}
      const deck=s.mode==='drive'&&!!s.felt?.deck,to=s.mode==='fly'?null:change.carry([s.x,s.z],{level:deck?1:0}),up=s.y-surface.sample(s.x,s.z).y;if(s.aloft||s.fall){surface.relay();render.relay(change.bounds);render.life?.relay();ctl.rest();return;} // on the freeway: it is not of these
      surface.relay();render.relay(change.bounds);render.life?.relay();if(s.touring)ctl.tour([]);if(s.mode==='fly')return;
      if(to){s.x=to.x;s.z=to.z;s.yaw+=to.turn;}
      if(surface.blocked(s.x,s.z,.9)){const h=change.now.project([s.x,s.z],{use:'traffic',level:deck?1:0});if(h){let at=h.p;for(let k=0;k<30&&surface.blocked(...at,1);k++)at=change.now.at(h.link,(h.s+k*3)%h.link.len).p;[s.x,s.z]=at;}}
      if(to||surface.sample(s.x,s.z).y+up>s.y+.01)s.y=surface.sample(s.x,s.z).y+up;ctl.rest();
    }
    d.travel={s,ctl,sync,surface,relay}; // for the console and the browser checks
    if(start){
      ctl.place(start.x,start.z,start.agl);
      s.yaw=start.yaw;s.pitch=start.pitch;
      if(start.go&&start.go!==s.mode){ctl.mode(start.go);setTimeout(()=>sync(),0);} // how to arrive (explore.js): on foot, at the wheel
      $('.close').textContent=start.back||'Back to Studio';
    }else{
      s.yaw=Math.atan2(-s.x,s.z);s.pitch=-.67;
    }
    // Places kept for this island (bookmarks.js): its bookmarks, and where it was left, by the island itself and not by the
    // square placed on it. A pose is { mode, x, y, z, yaw, pitch }. All of it is optional: without the module nothing is kept.
    const BM=root.OzoneBookmarks,worldKey=BM&&!play?BM.worldKey('island',root.OzoneShell?.islandKey?.(p)||{seed:p?.seed,island:p?.island}):'';
    let remaking=null;const pose=()=>({mode:s.mode,x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch});
    function setPose(q){ // in the air over (x, z) at the height y, looking the way kept
      if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.z))return false;
      const x=Math.max(-surface.limit,Math.min(surface.limit,q.x)),z=Math.max(-surface.limit,Math.min(surface.limit,q.z));
      ctl.place(x,z,Number.isFinite(q.y)?Math.max(0,q.y-surface.sample(x,z).y):150);
      if(Number.isFinite(q.yaw))s.yaw=q.yaw;
      if(Number.isFinite(q.pitch))s.pitch=Math.max(-1.53,Math.min(1.42,q.pitch));
      return true;
    }
    function arrive(q){ // …and then on foot or in the vehicle, if that is how it was kept (the mode buttons do what a press does)
      if(!setPose(q))return;
      if(q.mode==='walk'||q.mode==='drive'){d.querySelector('nav [data-mode="'+q.mode+'"]')?.click();if(Number.isFinite(q.yaw))s.yaw=q.yaw;if(s.mode===q.mode&&Number.isFinite(q.pitch))s.pitch=Math.max(-1.53,Math.min(1.42,q.pitch));}
    }
    const resume=!start&&!again&&!play&&BM&&worldKey?BM.last(worldKey):null;
    let glide=null,ready=false,lockEnd=0;
    $('.edit').hidden=!onSelect;
    let frame=0,prev=0,read=0,village=0,fast=false,drag=null,stick=null,side=0,forward=0;
    const lifts=new Map(),altitude=$('.alt-value'), profiles=['Survey','Travel','Transit'];
    let braking=false,sprinting=false,leap=0,padLeap=false,releaseHeld=()=>{},talkKey=()=>false,talkTick=()=>{};
    function clear(){keys.clear();lifts.clear();releaseHeld();drag=stick=null;side=forward=0;$('.pad i').style.transform='';footOff();}
    /* HOW A THUMB DRIVES: 'stick' (one thumb: over for the wheel, up to go, back to brake and then to reverse), 'split' (the left thumb the
     * wheel and nothing else, the right one the pedals) or 'classic' (the stick as it was up to 2.20). Kept by the game, or by this device. */
    const LAYOUTS=['stick','split','classic'];
    let foot=null,push=0;
    const layout=()=>{const q=play?play.driveLayout:store.get('ozone.driveLayout');return LAYOUTS.includes(q)?q:'stick';};
    function footOff(){foot=null;push=0;$('.pedals i').style.transform='';}
    const events=new AbortController();
    const listen=(obj,name,fn)=>obj.addEventListener(name,fn,{signal:events.signal});
    d.onclose=()=>{
      if(ready&&BM&&worldKey){try{BM.setLast(worldKey,glide?glide.to:pose());}catch(e){/* nothing kept */}}
      if(root.document?.pointerLockElement===canvas)root.document.exitPointerLock?.();
      try{hud?.destroy();}catch(e){/* no bar */}
      cancelAnimationFrame(frame);events.abort();
      if(activeDialog===d)activeDialog=null;
      render?.kit?.stop();gl?.getExtension('WEBGL_lose_context')?.loseContext();d.remove();
      root.dispatchEvent?.(new Event('ozone-env'));
    };
    // Close: back to where the trip began. Opened from Studio (start), that is the Studio square; opened from Home or the
    // island and city creators, there is no Studio work under it, so Home rather than the demonstration terrain behind.
    $('.close').onclick=()=>{d.close();if(!start&&root.OzoneShell?.home)root.OzoneShell.home();};
    if(!start&&root.OzoneShell?.home)$('.close').title='Close, back to Home';
    let render;
    try{if(!gl)throw Error('WebGL2 is unavailable');render=renderer(gl,g,surface);d.travel.loose=render.loose;d.travel.life=render.life;d.travel.crowd=render.crowd;d.travel.nature=render.kit;d.travel.stats=render.stats;d.travel.fx=render.fx;d.travel.flock=render.flock;d.travel.trail=render.trail;d.travel.track=()=>render.trail&&render.track(s);}
    catch(e){
      d.close();
      if(start||play)throw e;
      console.error(e);
      document.getElementById('pwStatus').textContent='Could not open Island Travel. '+e.message;
      return false;
    }
    d.travel.wild=render.wild;
    // Choose a look for the trip without changing the saved editing square.
    const AM=root.OzoneAtmosphere,skySelect=$('.sky-select');
    if(AM){
      skySelect.hidden=false;
      skySelect.add(new Option('Studio sky',''));
      for(const look of AM.SKIES)if(!look.engine&&look.id!=='underwater')skySelect.add(new Option(look.name,look.id));
      /** The same sky at another hour, for as long as a game says so; null: its own again. */
      s.skyAt=h=>{const look=skySelect.value&&AM.byId(skySelect.value);if(!look)return;const moon=root.nightMoon?.(look.params?.moon??.5);s.sky=AM.compute(look.id,{moon:moon?.phase??look.params.moon},h??look.hour,{glow:moon?.glow??.55,moonOff:!!moon?.off,moonGain:moon?.gain??1});};
      skySelect.onchange=()=>{
        const id=skySelect.value,look=id&&AM.byId(id);
        const moon=root.nightMoon?.(look?.params?.moon??.5);
        s.sky=look?AM.compute(id,{moon:moon?.phase??look.params.moon},look.hour,
          {glow:moon?.glow??.55,moonOff:!!moon?.off,moonGain:moon?.gain??1}):null;
        canvas.focus();
      };
    }
    const fleet=root.OzonePlanetDrive,vehicleSelect=$('.vehicle');
    let vehicleError='';
    if(fleet)for(const [id,spec] of Object.entries(fleet.SPECS))vehicleSelect.add(new Option(spec.name,id));
    // The vehicle and its rider are kept between trips (and the rider is the globe's Figure until one is chosen here).
    const store=play?{get(k){return {'ozone.islandVehicle':play.vehicle,'ozone.islandSeeWalker':'1'}[k]||null;},set(){}}:{get(k){try{return root.localStorage?.getItem(k);}catch(e){return null;}},set(k,v){try{root.localStorage?.setItem(k,v);}catch(e){/* not kept */}}};
    function selectVehicle(id){
      const made=fleet?.SPECS[id];
      if(!made)return;const spec=play?.fitted?play.fitted(id,made):made; // as its owner has had it changed (3.5)
      const was=s.vehicle;s.vehicle=spec;s.vehicleId=id;vehicleSelect.value=id;store.set('ozone.islandVehicle',id);
      if(s.mode==='drive'){s.y=surface.sample(s.x,s.z,{from:surface.freeway&&was?s.y-was.eye[1]:undefined}).y+spec.eye[1];s.eyeY=null;s.speed=0;s.steer=0;}
      $('.rider-picker').hidden=!spec.rider||!riderSelect.options.length;
      vehicleError='Loading '+spec.name+'…';
      fleet.travelParts(id).then(parts=>{
        if(!d.open)return;
        render.vehicleMesh(id,play?.built&&!parts.walker?play.built(id,parts,made):parts);
        if(s.vehicleId===id)vehicleError='';
      }).catch(e=>{if(s.vehicleId!==id)return;vehicleError='Could not load '+spec.name;});
      if(spec.rider)s.riderModel();
    }
    // The rider (figure.js): any model figure, read the first time it is wanted; the Trail rider until it has been read.
    const FIG=root.OzoneFigure,riderSelect=$('.rider'),riders={models:{},loading:{},failed:{}};
    if(FIG)for(const [id,f] of Object.entries(FIG.FIGURES))if(f.glb&&!f.hidden)riderSelect.add(new Option(f.name,id));
    function riderLoad(id){
      if(riders.models[id]||riders.loading[id]||riders.failed[id]||!FIG?.FIGURES[id])return riders.models[id]||null;
      const spec=FIG.FIGURES[id];
      riders.loading[id]=fetch(spec.glb).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(buf=>FIG.parse(spec,buf))
        .then(M=>{riders.models[id]=M;}).catch(e=>{riders.failed[id]=true;console.warn('[island] '+spec.name+' not loaded: '+e.message);})
        .finally(()=>{delete riders.loading[id];});
      return null;
    }
    s.riderId=fleet?fleet.rig.riderId(FIG?.FIGURES,store.get('ozone.islandFigure')||store.get('ozone.planetFigure')):'rider';
    riderSelect.value=s.riderId;
    if(play)s.citizen=play.cast;
    s.riderModel=()=>play?null:riderLoad(riders.failed[s.riderId]?'rider':s.riderId);
    if(play?.figure&&FIG){s.figure=play.figure; // a game's own figure: read once, the citizen standing in until it is
      let own=null;fetch(play.figure.glb).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();}).then(buf=>FIG.parse(play.figure,buf)).then(M=>{own=M;}).catch(e=>console.warn('[island] '+play.figure.name+' not loaded: '+e.message));
      s.playModel=()=>own;
    }
    riderSelect.onchange=()=>{s.riderId=RIG?RIG.riderId(FIG?.FIGURES,riderSelect.value):riderSelect.value;store.set('ozone.islandFigure',s.riderId);s.riderModel();canvas.focus({preventScroll:true});};
    if(fleet){const id=Object.hasOwn(fleet.SPECS,store.get('ozone.islandVehicle')||'')?store.get('ozone.islandVehicle'):'raptor';s.vehicle=fleet.SPECS[id];s.vehicleId=id;vehicleSelect.value=id;}
    vehicleSelect.onchange=()=>{selectVehicle(vehicleSelect.value);canvas.focus({preventScroll:true});};
    function sync(){
      for(const b of d.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===s.mode));
      $('.chase').hidden=s.mode!=='drive'&&s.mode!=='walk';
      if(s.mode==='walk'){$('.chase').textContent=s.seeWalker?'3rd person':'1st person';$('.chase').setAttribute('aria-pressed',String(!!s.seeWalker));$('.chase').title='Show or hide your walking figure (V)';}
      else{$('.chase').textContent=chase?'Chase':'Cab';$('.chase').setAttribute('aria-pressed',String(chase));$('.chase').title='The view from behind the vehicle or from the cab (V)';}
      // On foot with the figure shown, the figure is chosen where the rider is (the same choice).
      const walker=s.mode==='walk'&&s.seeWalker&&!!FIG&&riderSelect.options.length>0;
      $('.vehicle-picker').hidden=!(s.mode==='drive'&&fleet||walker);
      $('.vehicle-picker > label:first-child').hidden=s.mode!=='drive';
      if(s.mode==='walk')$('.rider-picker').hidden=!walker;
      else if(fleet&&s.vehicle)$('.rider-picker').hidden=!s.vehicle.rider||!riderSelect.options.length;
      $('.rider-word').textContent=s.mode==='walk'?'Figure':'Rider';
      $('.keyboard-tips').textContent=play?.tips?.(s.mode)||NAV.tips('island',s.mode);
      $('.lift').style.display=s.mode==='fly'?'flex':'none';
      $('.flight-settings').hidden=s.mode!=='fly';
      syncFlight();
      $('.fast').hidden=s.mode==='drive'; // Boost has no part in driving; the brake is a pedal of its own
      $('.brake').hidden=s.mode!=='drive'||layout()==='split'&&!!root.matchMedia?.('(pointer:coarse)').matches;$('.pedals').hidden=s.mode!=='drive'||!$('.brake').hidden;
      $('.jump').hidden=!!(play&&!play.jump)||s.mode!=='walk'; // outside a game too (4.3): one way of getting about, everywhere
      $('.sprint').hidden=!!(play&&!play.sprint)||s.mode!=='walk'; // Shift for a thumb, in a game that asks for it (play.sprint)
      d.classList.toggle('driving',s.mode==='drive');
      $('.fast').setAttribute('aria-pressed',String(fast));
      read=0;
    }
    function syncFlight(){
      if(s.mode!=='fly')return;
      const agl=s.altitudeMode==='agl';
      $('.alt-mode').textContent=agl?'Follow AGL':'Hold ASL';
      $('.cruise').setAttribute('aria-pressed',String(!!s.cruise));
      $('.speed-profile').textContent=profiles[s.speedIndex];
      altitude.min=agl?'3':'0';
      if(document.activeElement!==altitude)altitude.value=String(Math.round(s.altitudeTarget));
    }
    $('.alt-mode').onclick=()=>{ctl.toggleAltitudeMode();syncFlight();};
    $('.speed-profile').onclick=()=>{ctl.cycleSpeed();syncFlight();};
    $('.cruise').onclick=()=>{s.cruise=!s.cruise;syncFlight();};
    $('.hover').onclick=()=>{clear();ctl.stopFlight();syncFlight();};
    altitude.onchange=()=>{ctl.setAltitude(altitude.valueAsNumber);altitude.blur();syncFlight();};
    altitude.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();altitude.onchange();}};
    let wheelDistance=0,wheelTime=0;
    canvas.addEventListener('wheel',e=>{
      if(s.mode!=='fly'||!e.deltaY||e.ctrlKey||e.metaKey)return;
      e.preventDefault();
      if(e.timeStamp-wheelTime>150)wheelDistance=0;
      wheelTime=e.timeStamp;
      wheelDistance+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?100:1);
      const steps=Math.trunc(wheelDistance/48);
      if(steps){
        wheelDistance-=steps*48;
        ctl.nudgeAltitude(-Math.max(-3,Math.min(3,steps))*(e.shiftKey?50:10));
        syncFlight();
      }
    },{passive:false,signal:events.signal});
    for(const b of d.querySelectorAll('[data-mode]'))b.onclick=()=>{if(play?.can&&b.dataset.mode!==s.mode&&!play.can(b.dataset.mode,s))return;if(play?.lane&&b.dataset.mode==='drive'&&s.mode!=='drive'){const q=play.lane(surface,s,render.life);if(q){s.x=q.x;s.z=q.z;s.yaw=q.yaw;}}ctl.mode(b.dataset.mode);s.orbit=0;fast=false;clear();if(s.mode==='drive'&&fleet)selectVehicle(s.vehicleId);sync();};
    let full=true,chase=true;
    s.seeWalker=store.get('ozone.islandSeeWalker')==='1';if(play){s.boom=2.7;s.orbit=0;}
    function toggleChase(){
      if(s.mode==='walk'){s.seeWalker=!s.seeWalker;store.set('ozone.islandSeeWalker',s.seeWalker?'1':'0');if(s.seeWalker)s.riderModel();sync();return;}
      chase=!chase;$('.chase').setAttribute('aria-pressed',String(chase));$('.chase').textContent=chase?'Chase':'Cab';
    }
    $('.chase').setAttribute('aria-pressed','true');
    $('.chase').onclick=toggleChase;
    $('.keys-toggle').onclick=()=>{
      const on=d.classList.toggle('show-keys');
      $('.keys-toggle').setAttribute('aria-pressed',String(on));
    };
    $('.detail').onclick=()=>{full=!full;$('.detail').setAttribute('aria-pressed',String(full));};
    $('.fast').onclick=()=>{fast=!fast;sync();};
    $('.tour').hidden=!root.OzoneRoadNet||!g.roads.some(r=>root.OzoneRoadNet.ACCESS[root.OzoneRoadNet.kindOf(r)].tour);
    $('.tour').onclick=()=>{fast=false;clear();ctl.tour(g.roads,g.city?(g.city.tour||[0,4,1,3,2,0]).map(i=>g.centres[i]):null);if(s.mode==='drive'&&fleet)selectVehicle(s.vehicleId);sync();};
    const panel=$('.route-panel'),destination=$('.destination'),routeStart=$('.route-start');
    let planned=null,obstruction=null;
    $('.routes').hidden=$('.tour').hidden;
    if(g.city)$('.village').textContent='District';
    g.centres.forEach((v,i)=>destination.add(new Option(v.name||'Village '+(i+1),String(i))));
    if(g.centres.length>1)destination.value='1';
    function plan(){
      planned=T.roadRoute(g.roads,s.x,s.z,g.centres[Number(destination.value)]);
      obstruction=planned?ctl.inspectRoute(planned.line):null;
      const distance=planned&&(planned.length/1000).toFixed(2)+' km';
      $('.route-status').textContent=!planned?'No road connection to this destination':
        obstruction?distance+' · blocked by '+obstruction.reason.toLowerCase():
        planned.line.length<2?'Already at destination':
        distance+' by road · start is '+Math.round(planned.gap)+' m away';
      routeStart.disabled=!planned||!!obstruction||planned.line.length<2;
      read=0;
    }
    $('.routes').onclick=()=>{
      panel.hidden=!panel.hidden;
      $('.routes').setAttribute('aria-expanded',String(!panel.hidden));
      if(!panel.hidden)plan();
    };
    destination.onchange=plan;
    routeStart.onclick=()=>{
      plan();
      if(routeStart.disabled)return;
      fast=false;clear();
      if(ctl.startRoute(planned.line)){
        if(fleet)selectVehicle(s.vehicleId);
        panel.hidden=true;
        $('.routes').setAttribute('aria-expanded','false');
      }
      sync();
    };
    $('.village').disabled=!g.centres.length;
    $('.village').onclick=()=>{const c=g.centres[village++%g.centres.length];ctl.place(c.x,c.z,60);s.pitch=-1;fast=false;sync();};
    if(onSelect)$('.edit').onclick=()=>{onSelect({auto:false,x:s.x,z:s.z});d.close();};
    // The shell's two ways out: Home, and the ground underfoot opened as a Studio project (the square is centred here first).
    $('.home').hidden=!root.OzoneShell?.home;$('.home').onclick=()=>{d.close();root.OzoneShell?.home?.();};
    $('.studio').hidden=!onSelect||!root.document?.getElementById('pwGo');
    $('.studio').onclick=()=>{
      // The extraction dialog (extract.js) asks what to bring; without it, the square is built at once as before.
      const direct=()=>{onSelect({auto:false,x:s.x,z:s.z});d.close();const m=root.document.getElementById('mapPicker');if(m)m.dataset.env='studio';root.document.getElementById('pwGo').click();};
      if(root.OzoneExtract?.fromIsland){keys.clear();root.OzoneExtract.fromIsland({g,map,p,s,sky:$('.sky-select')?.value||'',centre:onSelect,close:()=>d.close(),direct});}
      else direct();
    };
    // The exploration bar every environment shares (hud.js): the ways of travelling, compass, elevation, speed, where you
    // are, bookmarks, Home and Open in Studio. It presses this view's own buttons, so each still does what it did; the
    // buttons and the read-out it stands in for are put away by hud.css (.ozn-hud-on). Without hud.js nothing changes.
    function toggleLook(){const D=root.document;if(!D||!canvas.requestPointerLock)return;if(D.pointerLockElement===canvas)D.exitPointerLock?.();else canvas.requestPointerLock();}
    let hud=null, soundAt=-Infinity, soundPos=null;
    /* What is within earshot, for audio.js: every 120 ms what drives past, twice a second what changes slowly. */
    const heard={stream:0,lake:0,surf:0,people:0,urban:0,park:0,freeway:null,site:0,works:0,beasts:[]},keyOf=new WeakMap();let keys_=0;
    const nameOf=o=>{let k=keyOf.get(o);if(!k)keyOf.set(o,k=++keys_);return k;}, HEARD_CAR=q=>{const m=Math.floor((q.variant||0)/8);return {big:q.kind==='car'&&m>=14,siren:q.kind==='car'&&(m===11||m===13||m===17)};};
    function ears(s,time,a){
      if(surface.inside){const P=surface.inside,under=P.kind==='under',by=(render.insiders||[]).reduce((n,q)=>n+Math.max(0,1-Math.hypot(q.x-s.x,q.z-s.z)/12),0);return {me:{x:s.x,z:s.z,yaw:s.yaw,vx:0,vz:0},cars:[],flocks:[],beasts:[],people:0,urban:0,park:0,freeway:null,surf:0,lake:0,stream:P.wet||0,site:P.odd||(under?.3:0),works:P.noise||0,under,wind:under?.12:0,indoors:{under,people:by},inRoad:false};}
      const L=render.life,F=surface.freeway,y=s.y-(s.mode==='fly'?0:1.6),grass=!a.paved&&!(a.road<0);
      if(time-soundAt>550){
        soundAt=time;const P=g.city?.works;let near_=null;heard.people=0;heard.beasts=[];heard.site=heard.works=0;heard.urban=g.city&&root.OzoneCity?.urbanAt?root.OzoneCity.urbanAt(g,s.x,s.z):0;
        if(L&&s.agl<55)for(const q of L.near(s.x,s.z,28))if(q.kind==='person')heard.people+=Math.max(0,1-Math.hypot(q.x-s.x,q.z-s.z)/28);
        if(P&&s.agl<40)for(const q of root.OzoneCityWorks.near(g,s.x,s.z,26,()=>0))if(root.OzoneCityBeasts?.KINDS?.[q.name])heard.beasts.push({kind:q.name,x:q.x,z:q.z});
        for(const q of P?.sites||[])if(!q.hero&&q.kind!=='lagoons'||q.kind==='foundry')heard.works=Math.max(heard.works,1-Math.hypot(q.x-s.x,q.z-s.z)/140);
        for(const q of g.city?.sights||[])if(q.site&&q.site.r)heard.site=Math.max(heard.site,1-Math.hypot(q.x-s.x,q.z-s.z)/(q.site.r+26));
        { // running water, and the nearest lake and sea on rings round one (surface.sample() looks no further than 6 m)
          const {n,cell,span}=g,h=span/2;let run=Infinity,lake=Infinity,sea=Infinity;for(const k of g.streams||[])run=Math.min(run,Math.hypot(k%n*cell-h-s.x,Math.floor(k/n)*cell-h-s.z));
          for(const r of [0,7,15,27,43,64])for(let i=r?0:7;i<8;i++){const X=s.x+Math.cos(i*.785+r)*r,Z=s.z+Math.sin(i*.785+r)*r,u=Math.round((X+h)/cell),v=Math.round((Z+h)/cell),k=v*n+u;if(u<0||v<0||u>=n||v>=n)sea=Math.min(sea,r);else if(g.lake[k]>0)lake=Math.min(lake,r);else if(surface.height(X,Z)<0)sea=Math.min(sea,r);}
          const by=(d,far)=>Math.max(0,1-d/far)**1.5,town=heard.urban>.4;heard.stream=by(Math.max(0,run-cell/2),46);heard.surf=town?0:by(sea,80);heard.lake=Math.max(by(lake,60),town?by(sea,70):0); // a harbour laps
        }
        if(F){near_=Infinity;for(let i=0;i<F.n;i+=5)near_=Math.min(near_,Math.hypot(F.line[i][0]-s.x,F.line[i][1]-s.z));}heard.freeway=near_;
      }
      heard.park+=((grass?1:.2)-heard.park)*.12;
      const cars=L&&s.agl<70?L.near(s.x,s.z,75,true).map(q=>({key:nameOf(q.ref?.o||q.who||q),kind:q.kind,x:q.x,z:q.z,vx:q.vx,vz:q.vz,...HEARD_CAR(q)})):[],v=s.mode==='walk'?0:s.speed;
      return {me:{x:s.x,z:s.z,yaw:s.yaw,vx:Math.sin(s.yaw)*v,vz:-Math.cos(s.yaw)*v},cars,flocks:s.agl<140?(render.flock?.groups||[]).map(q=>({key:'f'+nameOf(q),kind:q.kind,x:q.at[0],z:q.at[1],up:q.up})).concat(render.wild?.heard(nameOf)||[]):[],...heard,
        onFreeway:!!s.aloft,under:!!F&&s.mode!=='fly'&&F.over(s.x,s.z,y)<y+12,inRoad:s.mode==='walk'&&!s.aloft&&a.road<0&&!!a.paved&&!(a.kerb>0)};
    }
    if(root.OzoneHud?.mount){
      try{
        hud=root.OzoneHud.mount(d,{env:'island',modes:ISLAND_MODES,
          onMode:m=>d.querySelector('nav [data-mode="'+m+'"]')?.click(),
          onHome:$('.home').hidden?null:()=>$('.home').click(),
          onStudio:$('.studio').hidden?null:()=>$('.studio').click(),
          onLook:toggleLook,refocus:()=>canvas.focus({preventScroll:true}),
          bookmarks:BM&&worldKey?{key:()=>worldKey,pose,go:q=>{fast=false;clear();glide=BM.glide({...pose(),mode:'fly'},q);}}:null});
        if(hud)d.classList?.add('ozn-hud-on');
      }catch(e){console.warn('[island] exploration bar',e);hud=null;}
    }
    /* TALKING TO PEOPLE (2.3). On foot, whoever is close and ahead can be spoken to: E, or the button. They stop and turn to
     * the visitor; what they say and what can be answered come from citypeople.js. 1–9 choose, Esc or walking off ends it. */
    const folk=root.OzoneCityPeople,life=render.life;let near=null,chat=null;
    if(folk&&life&&g.city){
      const box=$('.talk'),call=$('.talk-open'),COLOURS=['red','blue','cream','black','green','yellow','purple','grey'];
      const BE=root.OzoneCityBeasts,who=o=>o.who||(o.who=o.beast?BE.meet(o.beast,o.u,{adopt:!!play?.adopt?.(o)}):CZ&&o.cast>=0?CZ.persona(folk.meet(g.city,o.u||0,o.role,CZ.CAST[o.cast].sex),o.cast):folk.meet(g.city,o.u||0,o.role)),named=o=>{const P=who(o);if(o.trade&&P.trade!==o.trade)P.trade=o.trade;return P;};
      const face=root.OzoneCityPortrait;let figure=null;
      const TALK_ICONS={"how":"<circle cx=\"12\" cy=\"7.6\" r=\"4\"/><path d=\"M4.4 20.5c0-4.4 3.2-6.6 7.6-6.6s7.6 2.2 7.6 6.6\"/>","work":"<rect x=\"3\" y=\"7.2\" width=\"18\" height=\"12.6\" rx=\"2\"/><path d=\"M8.6 7V5.4c0-.9.6-1.5 1.5-1.5h3.8c.9 0 1.5.6 1.5 1.5V7M3 12.6h18M12 11.4v2.6\"/>","town":"<path d=\"M2.6 19.5 9 9.2l3.6 5.6 2.6-3.6 6.2 8.3zM15.6 7.4l1.8-1.8 1.8 1.8M19 4.4l1.4-1.3 1.4 1.3\"/>","way":"<path d=\"M21 3.2 2.8 10.6l7.2 3 3 7.2zM10 13.6 21 3.2\"/>","tale":"<path d=\"M3 5h14.6v14H5.2A2.2 2.2 0 0 1 3 16.8zM17.6 9H21v7.9a2.1 2.1 0 0 1-3.4 1.6M6 8.3h4v3.8H6zM12.6 8.5h2.3M12.6 11.8h2.3M6 15.4h8.9\"/>","kind":"<path d=\"M8.4 3.6 2.5 6.8l2 4.3 2.7-1v10.3h9.6V10.1l2.7 1 2-4.3-5.9-3.2c-.6 1.5-1.9 2.3-3.6 2.3S9 5.1 8.4 3.6z\"/>","rude":"<path d=\"M7.2 13.4V6.3a1.4 1.4 0 0 1 2.8 0v4.7M10 10.6V4.4a1.4 1.4 0 0 1 2.8 0v6.2M12.8 10.8V5.4a1.4 1.4 0 0 1 2.8 0v6.2M15.6 11.8V8a1.4 1.4 0 0 1 2.8 0v6.4c0 3.9-2.4 6.4-6 6.4-2.7 0-4.3-1.2-5.5-3.3l-2.7-4.6a1.4 1.4 0 0 1 2.3-1.5l.7 1\"/>","bye":"<path d=\"m2.5 7.5 3.2-1.7 4 1.4L12 6.4l2.9.4 3.6-1 3 1.7M2.5 15.2l2.3.3 5 4.2c.9.7 1.8.6 2.4-.1M21.5 15.2l-2.7.2M12 6.4 8.3 10.3c-.5 1.7 1.6 2.5 3.1 1.1l1.5-1.3 5.9 5.3c1 1.2-.5 2.7-1.7 1.7M12.9 14.9l2.7 2.5c1 1-.4 2.5-1.5 1.7M11 17l1.7 1.5\"/>","story":"<path d=\"M12 6.200C10 4.700 7 4.200 3 4.500v14c4-.3 7 .2 9 1.700 2-1.500 5-2 9-1.700v-14c-4-.3-7 .2-9 1.700zM12 6.200v14\"/>","day":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 3v2.200M12 18.800V21M3 12h2.200M18.800 12H21M5.600 5.600l1.600 1.600M16.800 16.800l1.600 1.600M5.600 18.400l1.600-1.600M16.800 7.200l1.600-1.600\"/>","help":"<path d=\"M3.500 11.200 12 4l8.500 7.200M5.800 9.500V20h12.400V9.500\"/><path d=\"M12 17.300c-2-1.300-2.900-2.300-2.900-3.500 0-1.700 2.200-2.100 2.900-.6.7-1.500 2.900-1.100 2.900.6 0 1.200-.9 2.200-2.900 3.500z\"/>","give":"<rect x=\"3.500\" y=\"9\" width=\"17\" height=\"4\"/><path d=\"M5 13v7.500h14V13M12 9v11.500M12 9C9 9 6.800 8 6.800 6.200c0-2.600 4.200-2.600 5.200 2.800 1-5.400 5.200-5.400 5.200-2.800C17.200 8 15 9 12 9z\"/>","sight":"<path d=\"M12 21c-4.400-4.600-6.600-8-6.600-11a6.600 6.600 0 0 1 13.200 0c0 3-2.200 6.400-6.600 11z\"/><circle cx=\"12\" cy=\"10\" r=\"2.400\"/>","on":"<path d=\"M4 5h16v11h-8.500L7 20v-4H4zM8 9h8M8 12h5\"/>","back":"<path d=\"M9.500 5.500 4 11l5.500 5.500M4 11h10a6 6 0 0 1 6 6v1.500\"/>"};
      TALK_ICONS.pet=TALK_ICONS.rude;TALK_ICONS.adopt='<path d="M12 20.4C5.6 16 3.4 12.6 3.4 9.4a4.4 4.4 0 0 1 8.6-1.4 4.4 4.4 0 0 1 8.6 1.4c0 3.2-2.2 6.6-8.6 11z"/>';
      let sights=null;
      const place=(o,x,z)=>{
        if(!sights){
          sights=(root.OzoneCityWorks?root.OzoneCityWorks.plan(g).sites:[]).map(q=>({name:{plant:'power plant',lagoons:'sewage lagoons'}[q.kind]||(q.name?q.name.replace(/^the /i,''):q.kind),x:q.x,z:q.z}));
          for(const c of g.centres.slice(0,3))sights.unshift({name:/^the /i.test(c.name)?c.name.slice(4):c.name,x:c.x,z:c.z});
        }
        const C=g.city.settings||{},v=o.variant,tags=[C.style];if(sights.some(q=>q.name==='power plant'))tags.push('plant');if(sights.some(q=>q.name==='sewage lagoons'))tags.push('lagoons');
        if(C.founded===0)tags.push('old');if(C.pop>60000)tags.push('big');else if(C.pop&&C.pop<6000)tags.push('small');
        return {town:/custom/i.test(g.city.name||'custom')?'this town':g.city.name,street:life.roads[o.i]?.name,hour:s.hour,heading:s.yaw,tags,colour:CZ&&o.cast>=0?CZ.CAST[o.cast].colour:v%9===5?'brown':COLOURS[v%8],
          sights:sights.map(q=>({name:q.name,dx:q.x-x,dz:q.z-z})).sort((a,b)=>Math.hypot(a.dx,a.dz)-Math.hypot(b.dx,b.dz))};
      };
      const find=r=>{let best=null,far=r;const fx=Math.sin(s.yaw),fz=-Math.cos(s.yaw);
        if(!surface.inside)for(const q of life.near(s.x,s.z,r)){if(q.kind!=='person')continue;const dx=q.x-s.x,dz=q.z-s.z,l=Math.hypot(dx,dz);if(l<far&&(l<.8||(dx*fx+dz*fz)/l>.6)){far=l;best=q;}}
        if(BE&&root.OzoneCityWorks&&!surface.inside)for(const q of root.OzoneCityWorks.near(g,s.x,s.z,r,(x,z)=>surface.sample(x,z).y)){if(!BE.KINDS[q.name])continue;const dx=q.x-s.x,dz=q.z-s.z,l=Math.hypot(dx,dz);if(l<far&&(l<.8||(dx*fx+dz*fz)/l>.6)){far=l;const p=q.ref.prop;best={...q,ref:{o:p.o||(p.o={u:p.h,beast:q.name,prop:p})}};}}
        for(const q of play?.near?.(s.x,s.z,r)||[]){const dx=q.x-s.x,dz=q.z-s.z,l=Math.hypot(dx,dz);if(l<far&&(l<.8||(dx*fx+dz*fz)/l>.6)){far=l;best=q;}}
        return best;};
      // The line as far as it has been said, the distances in it set out (citypeople.js keys).
      const tell=()=>{const line=chat.talk.line,n=Math.ceil(chat.said),out=[];let at=0;for(const [a,b] of chat.keys){if(a>=n)break;out.push(line.slice(at,a));const k=document.createElement('b');k.textContent=line.slice(a,Math.min(b,n));out.push(k);at=Math.min(b,n);}if(at<n)out.push(line.slice(at,n));$('.talk-line').replaceChildren(...out);};
      const say=()=>{
        const c=chat.talk;chat.said=0;chat.keys=folk.keys(c.line);chat.rest=0;$('.talk-line').replaceChildren();$('.talk-read').textContent=c.line;box.classList.toggle('brief',!!c.brief);
        $('.talk-choices').replaceChildren(...(c.brief?[]:c.over?[{id:'bye',label:'Walk on'}]:c.choices).map((q,i)=>{
          const b=document.createElement('button'),t=document.createElement('span');b.type='button';b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+(TALK_ICONS[q.id]||'')+'</svg>';t.textContent=q.label;b.append(t);b.title=q.label+' ('+(i+1)+')';b.setAttribute('aria-keyshortcuts',i+1);if(!c.over&&q.id===c.chosen)b.className='on';b.onclick=()=>pickLine(i);return b;}));
      };
      const pickLine=i=>{if(!chat)return;if(chat.talk.over){endTalk();return;}if(!chat.talk.choices[i])return;if(chat.actor)CZ.cue(chat.actor,chat.talk.choices[i].id);const picked=chat.talk.choices[i];chat.talk.choose(i);play?.on?.('ask',{key:chat.o,id:picked.id,label:picked.label,left:!!chat.talk.left,line:chat.talk.line});say();canvas.focus({preventScroll:true});};
      const endTalk=()=>{if(!chat)return;const o=chat.o;render.acting=null;o.talk=null;o.pause=.4;chat=null;box.hidden=true;d.classList.remove('talking');canvas.focus({preventScroll:true});play?.on?.('parted',{key:o});};
      const startTalk=q=>{
        if(!q||chat)return;const o=q.ref.o,P=named(o);clear();o.talk={h:q.h,t:0};
        chat={o,sit:!!q.sit,talk:o.script?o.script(place(o,q.x,q.z)):folk.talk(P,place(o,q.x,q.z)),said:0,x:q.x,y:q.y,z:q.z,turn:.5,sx:s.x,sz:s.z,seen:-1,band:null,d:0,actor:CZ&&!o.beast&&o.cast>=0?CZ.actor(P.tone,P.seed):null};
        $('.talk-who').textContent=P.name;$('.talk-trade').textContent=P.trade.charAt(0).toUpperCase()+P.trade.slice(1);
        try{figure=figure||root.OzoneCityActivity.person();$('.talk-face').ozFace=-1;$('.talk-face').hidden=!face?.paint($('.talk-face'),o.beast?Math.floor(o.u*64):o.variant,o.beast?BE.bust(o.beast,o.u,root.OzoneCityWorks.maker):figure);if(!o.beast&&render.crowd?.on&&o.cast>=0)CZ.face($('.talk-face'),o.cast);if(o.paint){o.paint($('.talk-face'));$('.talk-face').hidden=false;}}catch(e){$('.talk-face').hidden=true;}
        box.hidden=false;call.hidden=true;d.classList.add('talking');say();d.travel.talk=chat;play?.on?.('meet',{key:o,name:P.name,trade:P.trade,tone:P.tone,odd:P.odd||null,beast:o.beast||null,brief:!!chat.talk.brief,line:chat.talk.line});
      };
      call.onclick=()=>startTalk(near||find(4.5));$('.talk-end').onclick=endTalk;
      talkKey=e=>{
        if(chat){
          if(e.code==='Escape'){lockEnd=Date.now();if(!e.repeat)endTalk();return true;}
          const n=/^(?:Digit|Numpad)([1-9])$/.exec(e.code);if(n){if(!e.repeat)pickLine(+n[1]-1);return true;}
          return false;
        }
        if(s.mode==='walk'&&e.code==='KeyE'&&near){if(!e.repeat)startTalk(near);return true;}
        return false;
      };
      /* THE CONVERSATION'S OWN VIEW (2.7). The eye leaves the visitor's head and goes to a metre or so from whoever is talked to, a
       * little to one side, so that they fill the picture above the card (citizens.js shot); looking about goes round them. The
       * visitor stays where they are: draw() lends this view to the picture (through) and gives it back when the talk is over. */
      function frameThem(dt,time){
        const c=chat,o=c.o;
        if(!c.band||time-c.seen>160){c.seen=time;const r=canvas.getBoundingClientRect(),q=box.getBoundingClientRect(),H=Math.max(1,r.height);c.band={a:r.width<=760&&r.height>r.width?.2:.055,b:Math.max(.3,(q.top-r.top)/H-.012)};}
        const v=o.variant||0,m=!o.beast&&render.crowd?.on&&render.crowd.people[o.cast],tall=m?m.height*(.96+.08*(v*.37%1)):o.tall||1.76,K=o.beast&&BE.KINDS[o.beast];
        const who=K?{top:K.head[1]+(o.beast==='goat'?.5:.25),bottom:0,eye:K.head[1]+.35,near:K.he[0]+.6+K.head[1]*.85}:c.sit?{top:.57*tall,bottom:.02,eye:.62*tall}:{top:tall+.05,bottom:.45*tall,eye:.9*tall};
        const F=(CZ||{shot:()=>({d:1.5,pitch:0})}).shot(who,c.band),e=c.d?1-Math.exp(-dt*6):1;c.d=(c.d||0)+(F.d-(c.d||0))*e;c.p=(c.p||0)+(F.pitch-(c.p||0))*e;
        const to=Math.atan2(c.x-s.x,-(c.z-s.z)),round=c.turn>0?0:Math.max(-.75,Math.min(.75,Math.atan2(Math.sin(s.yaw-to),Math.cos(s.yaw-to))));
        const at=(a,d)=>[c.x+Math.cos(a)*d,c.z+Math.sin(a)*d],h=Math.atan2(s.z-c.z,s.x-c.x);let a=h+.17+round,p=at(a,c.d);
        if(surface.inside){ // in a room there is less of it to step back into: whichever side sees them
          const I=surface.inside,ok=q=>{if(surface.wallHit(q[0],q[1],.2))return false;const l=Math.hypot(c.x-q[0],c.z-q[1]),n=Math.ceil(l/.2);for(let i=0;i<n&&l*(1-i/n)>.45;i++)if(!I.sees(q[0]+(c.x-q[0])*i/n,q[1]+(c.z-q[1])*i/n,c.y,who.eye))return false;return true;};
          for(const [e,k] of [[c.side||0,c.near||1],[.17,1],[-.3,1],[.7,1],[-.8,1],[.17,.75],[-.5,.75],[1.2,1],[-1.3,1],[1.2,.7],[-1.2,.7],[1.9,.8],[-1.9,.8],[.17,.5]]){const b=h+e+round,q=at(b,c.d*k);if(ok(q)){a=b;p=q;c.side=e;c.near=k;break;}}
        }else if(surface.wallHit(p[0],p[1],.2)){a=h;p=at(a,Math.min(c.d,Math.max(.8,Math.hypot(s.x-c.x,s.z-c.z))));}
        const V=s.through||(s.through={k:0});V.on=true;V.x=p[0];V.z=p[1];V.y=c.y+who.eye;V.yaw=Math.atan2(-Math.cos(a),Math.sin(a));V.pitch=c.p;
      }
      let looked=0;
      talkTick=(dt,time)=>{
        if(s.through&&!chat)s.through.on=false;
        if(chat&&chat.o.struck)endTalk();
        if(chat){
          const o=chat.o,dx=s.x-chat.x,dz=s.z-chat.z;
          if(s.mode!=='walk'||Math.hypot(s.x-chat.sx,s.z-chat.sz)>1.3||Math.hypot(dx,dz)>6.5||(o.here?!o.here():o.beast?o.prop.off?.size:!life.agents.people.includes(o)&&!life.agents.stay.includes(o))){endTalk();return;}
          const h=Math.atan2(dz,dx),t=o.talk;t.h+=Math.atan2(Math.sin(h-t.h),Math.cos(h-t.h))*Math.min(1,dt*6);
          const line=chat.talk.line;if(chat.said<line.length){chat.said=Math.min(line.length,chat.said+dt*55);tell();t.t=(t.t+dt)%62.8;}
          else if(chat.talk.brief&&(chat.rest+=dt)>2.6+line.length*.045){endTalk();return;} // they have said it, and go on
          if(chat.actor)render.acting=CZ.act(chat.actor,dt,{speaking:chat.said<line.length,sit:chat.sit});
          frameThem(dt,time);
          if(chat.turn>0){ // the visitor turns to them, once
            chat.turn-=dt;const y=Math.atan2(-dx,dz),k=Math.min(1,dt*7),p=Math.atan2(chat.y+(o.beast?BE.KINDS[o.beast].head[1]-.8:chat.sit?.85:1.55)-s.y,Math.hypot(dx,dz));s.yaw+=Math.atan2(Math.sin(y-s.yaw),Math.cos(y-s.yaw))*k;s.pitch+=(p-s.pitch)*k;
          }
          return;
        }
        if(time-looked<140)return;looked=time;
        near=s.mode==='walk'?find(4.5):null;call.hidden=!near;
        if(near){const t='Talk to '+who(near.ref.o).first+(root.matchMedia?.('(pointer:coarse)').matches?'':' (E)');if(call.textContent!==t)call.textContent=t;}
      };
    }
    // THE CITY'S SETTINGS (2.3), changed from inside it: islandview.js makes the rows and the new city; the visit goes on from here.
    const UIx=root.IslandUI;
    if(UIx?.scenePanel&&g.city?.v===2&&p?.island?.city){
      const openB=$('.city-open'),panelC=$('.city-panel'),note=$('.city-note'),apply=$('.city-apply'),undo=$('.city-undo');let rows=null;openB.hidden=false;
      const NEW_STREETS=['pattern','pop','downtown','resid','industry','founded','setting'];
      const tell=patch=>{const k=Object.keys(patch);apply.disabled=undo.disabled=!k.length;note.textContent=!k.length?'Change anything, then rebuild. You stay where you are.':k.some(q=>NEW_STREETS.includes(q))?'The streets will be laid out anew.':'Same streets.';};
      const show=on=>{if(on)$('.talk-end').click();panelC.hidden=!on;openB.setAttribute('aria-expanded',String(on));if(on&&!rows){rows=UIx.scenePanel($('.city-rows'),OzoneCity.normalize2(p.island.city),tell);tell({});}if(!on)canvas.focus({preventScroll:true});};
      openB.onclick=()=>show(panelC.hidden);$('.city-shut').onclick=()=>show(false);undo.onclick=()=>rows.reset();
      apply.onclick=async()=>{
        if(remaking)return;remaking=true;apply.disabled=undo.disabled=true;apply.textContent='Rebuilding…';note.textContent='Laying out the city again…';
        try{
          const next=await UIx.remake(p,{...rows.patch},{start:start||null,pose:pose(),sky:skySelect.value,seeWalker:!!s.seeWalker,panel:true},onSelect);
          if(!d.open)return;
          d.close();next();
        }catch(e){console.warn('[island] city settings',e);remaking=null;apply.textContent='Rebuild the city';apply.disabled=undo.disabled=false;note.textContent='That city could not be built: '+e.message;}
      };
      if(again?.panel)show(true);
    }
    let local=!!play;
    function mapWindow(){
      const side=local?Math.min(1400,g.span):g.span;
      const bound=(g.span-side)/2,clip=x=>Math.max(-bound,Math.min(bound,x));
      return {x:clip(s.x)-side/2,z:clip(s.z)-side/2,side};
    }
    $('.zoom').onclick=()=>{local=!local;$('.zoom').textContent=local?'Whole island':'Local map';read=0;};
    chart.onpointerdown=e=>{
      if(play){play.map?.();return;}
      const r=chart.getBoundingClientRect();
      const m=mapWindow();
      ctl.place(m.x+(e.clientX-r.left)/r.width*m.side,m.z+(e.clientY-r.top)/r.height*m.side,local?65:200);
      s.pitch=-1.15;fast=false;sync();
      if(!panel.hidden)plan();
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    // Looking about. In a game's third person the camera goes round the player instead: under way, they keep to their course while it
    // does and it comes back behind them when let go; standing still, the next step is away from the camera. Two fingers or the wheel: nearer, farther.
    const round=()=>!!play&&!play.aim&&(s.mode==='walk'&&s.seeWalker||s.mode==='drive'&&chase)&&!s.through,going=()=>!!(forward||side||keys.size||s.mode==='drive'||Math.abs(s.speed)>.3);
    let orbitAt=0,second=null;
    function lookBy(dx,dy){
      const slow=play?.steady?.()??1;dx*=slow;dy*=slow; // a game may slow the look where it is to be placed to a hair
      if(round()&&going()){s.orbit=Math.atan2(Math.sin((s.orbit||0)+dx),Math.cos((s.orbit||0)+dx));orbitAt=performance.now();}else s.yaw+=dx;
      s.pitch=Math.max(-1.53,Math.min(1.42,s.pitch-dy));
    }
    function orbitTick(dt){
      if(!play)return;if(!round()){s.orbit=0;return;}
      if(s.mode==='walk'){
        if(!going()){s.yaw+=s.orbit;s.orbit=0;return;}
        const turn=side+down('KeyD')-down('KeyA');if(!drag&&turn)s.yaw+=turn*1.15*dt; // the stick steers, and the camera follows round
      }
      if(!drag&&s.orbit&&performance.now()-orbitAt>(s.mode==='walk'?4000:900)&&(s.mode==='walk'||s.speed>1))s.orbit*=Math.exp(-(s.mode==='walk'?1.2:2.4)*dt);
    }
    if(play)canvas.addEventListener('wheel',e=>{if(!round()||s.mode!=='walk')return;e.preventDefault();s.boom=Math.max(1.5,Math.min(7,s.boom*Math.exp(e.deltaY*.0012)));},{passive:false,signal:events.signal});
    canvas.onpointerdown=e=>{if(e.button===1)return;if(drag){if(play&&!second&&e.pointerId!==drag.pointerId){canvas.setPointerCapture(e.pointerId);second=e;}return;}canvas.setPointerCapture(e.pointerId);drag=e;};
    canvas.onpointermove=e=>{
      if(second&&drag&&(e.pointerId===second.pointerId||e.pointerId===drag.pointerId)){
        const was=Math.hypot(drag.clientX-second.clientX,drag.clientY-second.clientY);if(e.pointerId===second.pointerId)second=e;else drag=e;
        const now=Math.hypot(drag.clientX-second.clientX,drag.clientY-second.clientY);if(round()&&was>8&&now>8)s.boom=Math.max(1.5,Math.min(7,s.boom*was/now));return;
      }
      if(drag?.pointerId!==e.pointerId)return;
      lookBy((e.clientX-drag.clientX)*NAV.LOOK_DRAG,(e.clientY-drag.clientY)*NAV.LOOK_DRAG);drag=e;
    };
    canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(second?.pointerId===e.pointerId){second=null;return;}if(drag?.pointerId===e.pointerId){drag=second;second=null;}};
    // Mouse look with the pointer taken (L, or the bar's button), at Studio's sensitivity (controls.js LOOK_LOCK). Esc gives
    // the pointer back; that Esc is not also taken as closing the trip.
    listen(document,'mousemove',e=>{
      if(document.pointerLockElement!==canvas)return;
      lookBy((e.movementX||0)*NAV.LOOK_LOCK,(e.movementY||0)*NAV.LOOK_LOCK);
    });
    listen(document,'pointerlockchange',()=>{if(document.pointerLockElement!==canvas)lockEnd=Date.now();read=0;});
    d.oncancel=e=>{if(document.pointerLockElement===canvas||Date.now()-lockEnd<400)e.preventDefault();};
    const pad=$('.pad');
    function move(e){
      if(e.pointerId!==stick)return;
      const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
      const radius=Math.min(r.width,r.height)*.32,distance=Math.hypot(x,y),how=s.mode==='drive'?layout():'classic';
      if(how!=='classic'){ // a wheel and, on one thumb, the pedals too (controls.js driveStick); the knob goes where the thumb is
        const k=distance?Math.min(1,distance/radius)/distance:0,q=NAV.driveStick(x*k,how==='split'?0:y*k);
        side=q.steer;forward=q.push;$('.pad i').style.transform='translate('+x*k*radius+'px,'+(how==='split'?0:y*k*radius)+'px)';return;
      }
      let magnitude=Math.max(0,Math.min(1,(distance/radius-.12)/.88));if((play?play.fine:true)&&s.mode==='walk')magnitude*=.35+.65*magnitude; // on foot, a gentle push is a small step
      side=distance?x/distance*magnitude:0;
      forward=distance?-y/distance*magnitude:0;
      $('.pad i').style.transform='translate('+side*radius+'px,'+(-forward*radius)+'px)';
    }
    pad.onpointerdown=e=>{if(stick!==null)return;stick=e.pointerId;pad.setPointerCapture(stick);move(e);};
    pad.onpointermove=move;
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
      if(e.pointerId!==stick)return;
      stick=null;side=forward=0;$('.pad i').style.transform='';
    };
    // The pedals: how far up or down from the middle the thumb is, held by a finger of its own.
    const pedals=$('.pedals');
    function press(e){
      if(e.pointerId!==foot)return;
      const r=pedals.getBoundingClientRect(),half=r.height*.36,y=Math.max(-1,Math.min(1,(r.top+r.height/2-e.clientY)/half)),k=Math.max(0,(Math.abs(y)-.14)/.86);
      push=Math.sign(y)*k;$('.pedals i').style.transform='translateY('+(-y*half)+'px)';
    }
    pedals.onpointerdown=e=>{e.preventDefault();if(foot!==null)return;foot=e.pointerId;pedals.setPointerCapture(foot);press(e);};
    pedals.onpointermove=press;
    pedals.onpointerup=pedals.onpointercancel=pedals.onlostpointercapture=e=>{if(e.pointerId===foot)footOff();};
    pedals.oncontextmenu=e=>e.preventDefault();
    // No finger left on the screen: nothing on it is held (a release the browser did not report leaves nothing driving on).
    const lifted=e=>{if(e.touches&&e.touches.length)return;lifts.clear();releaseHeld();footOff();if(stick!==null||side||forward){stick=null;side=forward=0;$('.pad i').style.transform='';}};
    listen(window,'touchend',lifted);listen(window,'touchcancel',lifted);
    d.querySelectorAll('.lift button').forEach((button,i)=>{
      const direction=i?-1:1;
      button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);lifts.set(e.pointerId,direction);};
      button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>lifts.delete(e.pointerId);
      // Keyboard and accessibility activation step the setpoint.
      button.onclick=e=>{if(e.detail===0){ctl.nudgeAltitude(direction*10);syncFlight();}};
    });
    // The brake pedal and the sprint button: held, by any finger, while another steers.
    const holdable=(b,set)=>{const press=on=>{set(on);b.classList.toggle('held',on);};
      b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);press(true);};
      b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>press(false);
      b.oncontextmenu=e=>e.preventDefault();
      return()=>press(false);};
    {const brake=holdable($('.brake'),on=>{braking=on;}),sprint=holdable($('.sprint'),on=>{sprinting=on;});
      releaseHeld=()=>{brake();sprint();};}
    // Jumping: asked for once a press, and still good a moment later, for one who asks just before landing.
    const canJump=()=>s.mode==='walk'&&(!play||!!play.jump);
    {const b=$('.jump');b.onpointerdown=e=>{e.preventDefault();if(canJump())leap=.18;};b.onclick=e=>{if(!e.detail&&canJump())leap=.18;};b.oncontextmenu=e=>e.preventDefault();}
    const motionKeys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyE','KeyQ','ShiftLeft','ShiftRight',
      'ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyB']);
    const flightKeys=new Set(['KeyC','KeyH','KeyV','PageUp','PageDown']);
    function key(e){
      if(e.type==='keyup'){keys.delete(e.code);return;}
      if(e.target?.matches?.('input, select, textarea, [contenteditable]'))return;
      if(e.code==='Space'&&e.target?.matches?.('button'))return;
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      if(talkKey(e)||play?.key?.(e)){e.preventDefault();e.stopPropagation();return;}
      // 1 Walk · 2 Fly · 4 Drive, as in Studio and on a planet (controls.js); an island has no orbit.
      {const next=NAV.modeForKey(e.code,play?.modes||ISLAND_MODES);if(next){e.preventDefault();e.stopPropagation();if(!e.repeat&&next!==s.mode)d.querySelector('[data-mode="'+next+'"]')?.click();return;}}
      if(play){if(['KeyN','KeyV','KeyC','KeyH'].includes(e.code))return;if(e.code==='Escape'){e.preventDefault();e.stopPropagation();if(!e.repeat)play.menu?.();return;}}
      if(e.code==='KeyL'){e.preventDefault();e.stopPropagation();if(!e.repeat)toggleLook();return;}
      if(s.mode==='walk'&&e.code==='KeyV'){e.preventDefault();e.stopPropagation();if(!e.repeat)toggleChase();return;}
      if(s.mode==='drive'&&(e.code==='KeyV'||e.code==='KeyN')){
        e.preventDefault();e.stopPropagation();
        if(!e.repeat){
          if(e.code==='KeyV')toggleChase();
          else if(fleet){
            const ids=Object.keys(fleet.SPECS);
            selectVehicle(ids[(ids.indexOf(s.vehicleId)+(e.shiftKey?-1:1)+ids.length)%ids.length]);
          }
        }
        return;
      }
      if(s.mode==='fly'&&flightKeys.has(e.code)){
        e.preventDefault();e.stopPropagation();
        if(e.code==='PageUp'||e.code==='PageDown')ctl.nudgeAltitude((e.code==='PageUp'?1:-1)*(e.shiftKey?50:10));
        else if(!e.repeat){
          if(e.code==='KeyC')s.cruise=!s.cruise;
          if(e.code==='KeyH')ctl.toggleAltitudeMode();
          if(e.code==='KeyV')ctl.cycleSpeed();
        }
        syncFlight();
        return;
      }
      if(!motionKeys.has(e.code))return;
      e.preventDefault();e.stopPropagation();if(e.code==='Space'&&canJump()){if(!e.repeat)leap=.18;return;}keys.add(e.code);
    }
    function pauseFlight(){
      clear();ctl.stopFlight();ctl.rest();prev=0;syncFlight();
    }
    listen(window,'blur',pauseFlight);
    listen(document,'visibilitychange',()=>{if(document.hidden)pauseFlight();});
    listen(window,'pagehide',()=>{if(ready&&BM&&worldKey){try{BM.setLast(worldKey,glide?glide.to:pose());}catch(e){/* nothing kept */}}});
    for(const name of ['keydown','keyup'])window.addEventListener(name,key,{capture:true,signal:events.signal});
    const down=k=>+keys.has(k);
    // What the wheel, the tyres and the help are doing, for tuning: ?telemetry in the address, or ozone.driveRead = 1 on this device.
    const reads=/[?&]telemetry\b/.test(root.location?.search||'')||(()=>{try{return root.localStorage?.getItem('ozone.driveRead')==='1';}catch(e){return false;}})();
    // The roads of this city, for whoever would lay one again (roadworks.js): the game's own, or, asked for in the address (?roadworks), one made here.
    const roadsAsked=/[?&]roadworks\b/.test(root.location?.search||''),roads=play?.roads||(roadsAsked&&g.city&&root.OzoneRoadWorks?root.OzoneRoadWorks.open(g,{seed:p?.seed}):null);
    if(roads){const off=roads.on({name:'picture',swap:relay});d.addEventListener('close',off,{once:true});if(roadsAsked)roadPanel(d,roads,s,()=>render,surface);}
    const benchInfo={scale:1,width:0,height:0,tiles:0,chunks:0,queued:0};
    function draw(time){
      if(!d.open)return;
      root.OzoneAudio?.pause?.(!!play?.paused);if(play?.paused){if(prev&&s.mode==='drive'){clear();ctl.rest();}prev=0;frame=requestAnimationFrame(draw);return;} /* the last picture stays; at the wheel, what was held is let go of */
      const dt=prev?(time-prev)/1000:0;prev=time;
      let lift=0;
      for(const direction of lifts.values())lift+=direction;
      // The arrow keys mean what controls.js says they mean in this way of travelling; a gamepad (gamepad.js) adds its
      // sticks, triggers and buttons to the same axes, and its bumpers step through Walk, Fly and Drive.
      const AR=NAV.arrows(s.mode,down('ArrowRight')-down('ArrowLeft'),down('ArrowUp')-down('ArrowDown'));
      const gp=root.OzoneGamepad?root.OzoneGamepad.read(s.mode,time):null;
      if(gp&&gp.step&&!play?.pad){const next=NAV.cycleMode(play?.modes||ISLAND_MODES,s.mode,gp.step);if(next!==s.mode)d.querySelector('nav [data-mode="'+next+'"]')?.click();}
      if(gp&&(gp.turn||gp.pitch)){
        if(s.mode!=='drive')s.yaw+=gp.turn*NAV.PAD_LOOK*dt;
        s.pitch=Math.max(-1.53,Math.min(1.42,s.pitch+gp.pitch*NAV.PAD_LOOK*NAV.PAD_PITCH*dt));
      }
      if(gp&&gp.jump&&!padLeap&&canJump())leap=.18;padLeap=!!(gp&&gp.jump);if(s.fall||s.mode!=='walk')leap=s.fall&&s.fall.v<0?leap:0;
      const jump=leap>0;leap=Math.max(0,leap-dt);
      const moving=forward||side||push||lift||jump||keys.size||(gp&&(gp.forward||gp.side||gp.lift||gp.brake));
      if(glide&&moving)glide=null; // a hand on the controls takes over from a bookmark being gone to
      if(glide){
        const q=glide.step(dt),end=glide.done;
        if(end){glide=null;arrive(q);sync();}else setPose(q);
        ctl.tick({},0);
      }else ctl.tick(s.ask={forward:forward+push+down('KeyW')-down('KeyS')+AR.forward+(gp?gp.forward:0),side:side+down('KeyD')-down('KeyA')+(gp?gp.side:0),
        lift:lift+down('KeyE')-down('KeyQ')+(gp?gp.lift:0),turn:AR.turn+AR.steer,
        pitch:AR.pitch,fast:fast||down('ShiftLeft')||down('ShiftRight')||s.mode==='walk'&&sprinting||!!(gp&&gp.fast),
        jump,brake:down('Space')||s.mode==='drive'&&(down('KeyB')||braking)||!!(gp&&gp.brake)},dt);
      // The ceiling is Travel's own (the Detail switch and a width cap); under it the shared governor (quality.js) holds the
      // frame rate by lowering the resolution, as perf.js does in the Studio.
      // A game may ask for a sharper or a faster picture (play.quality: { width, target, min }): its width is the cap, and the
      // governor holds its rate down to its floor.
      const PQ=play?.quality,gov=PQ&&root.OzoneQuality?.governors.island;if(gov){gov.target=PQ.target||gov.target;if(PQ.min&&gov.min!==PQ.min){gov.min=PQ.min;if(gov.scale<PQ.min)gov.force(PQ.min);}}
      const governed=root.OzoneQuality?root.OzoneQuality.scaleFor('island',dt*1000,time):1;
      const scale=Math.min(devicePixelRatio||1,PQ?.width?2:full?1.4:1,(PQ?.width||(full?1550:1100))/Math.max(1,canvas.clientWidth))*governed;
      const w=Math.max(2,Math.round(canvas.clientWidth*scale)),h=Math.max(2,Math.round(canvas.clientHeight*scale));
      // Tile detail by its size in pixels (stream.js): the split distances were tuned on a view 1000 px high.
      s.lod=root.OzoneStream?Math.max(.75,Math.min(1.25,root.OzoneStream.scaleDistance(1,FOV_Y,canvas.clientHeight||1000,FOV_Y,1000))):1;
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      // The hour, for the street life's daily rhythm: the chosen look's, else the Studio's (app.js S.hour).
      {const look=skySelect.value&&AM?AM.byId(skySelect.value):null;s.hour=s.sky&&Number.isFinite(s.sky.hour)?s.sky.hour:look&&Number.isFinite(look.hour)?look.hour:typeof S!=='undefined'&&Number.isFinite(S.hour)?S.hour:12;}
      orbitTick(Math.min(dt,.1));
      if(render.collide)render.collide(ctl,dt);
      if(play?.figure&&s.mode==='walk')render.poseWalker?.(s,time);
      play?.frame?.(Math.min(dt,.1),s,render);
      talkTick(Math.min(dt,.1),time);
      const V=s.through;if(V)V.k=Math.max(0,Math.min(1,V.k+Math.min(dt,.1)*(V.on?1.9:-2.6)));
      if(V&&V.k>0&&s.mode==='walk'){ // seen from the conversation's place, or on the way there or back
        const was={x:s.x,y:s.y,z:s.z,yaw:s.yaw,pitch:s.pitch,eyeY:s.eyeY,seeWalker:s.seeWalker},k=V.k*V.k*(3-2*V.k),mix=(a,b)=>a+(b-a)*k;
        s.x=mix(was.x,V.x);s.z=mix(was.z,V.z);s.y=mix(was.y,V.y);s.eyeY=mix(was.eyeY??was.y,V.y);s.yaw=was.yaw+Math.atan2(Math.sin(V.yaw-was.yaw),Math.cos(V.yaw-was.yaw))*k;s.pitch=mix(was.pitch,V.pitch);s.seeWalker=false;
        try{render(s,time,full,chase);}finally{Object.assign(s,was);}
      }else{if(V&&!V.on)s.through=null;ctl.present(()=>render(s,time,full,chase));}
      if(root.OzoneBench){
        const R=render.stats;benchInfo.scale=scale;benchInfo.width=w;benchInfo.height=h;
        if(R){benchInfo.tiles=R.tiles;benchInfo.chunks=R.chunks;benchInfo.queued=R.queued;}
        root.OzoneBench.frame('island',dt*1000,benchInfo);
      }
      if(!read||time-read>120){
        read=time;
        const a=surface.sample(s.x,s.z);
        $('.tour').textContent=s.touring?'End tour':'Road tour';
        $('.tour').setAttribute('aria-pressed',String(!!s.touring));
        $('.edit').disabled=!a.biome||a.depth>0;
        const hdg=(Math.round(s.yaw*180/Math.PI)%360+360)%360;
        play?.tick?.({mode:s.mode,speed:s.speed,agl:s.agl,talking:!!chat,wait:s.mode==='drive'?vehicleError:''});
        syncFlight();
        if(reads&&s.felt&&s.mode==='drive'){const F=s.felt,n=(v,k=2)=>(v<0?'':' ')+v.toFixed(k);$('.drive-read').textContent='ask  wheel'+n(F.cmd.steer)+'  go'+n(F.cmd.throttle)+'  brake'+n(F.cmd.brake)+(F.cmd.reverse?'  reverse':'')+'\nhave wheel'+n(F.wheel)+'  angle'+n(F.angle*57.3,1)+'°  turn'+n(F.yawRate*57.3,0)+'°/s\ngrip'+n(F.grip)+'  used'+n(F.used)+'  help'+n(F.help,1)+' m/s²\n'+n(s.speed*3.6,0)+' of '+Math.round(F.top*(s.vehicle.top/1.08)*(s.boost||1)*3.6)+' km/h  '+F.tune+'  '+layout();}
        $('.drive-read').hidden=!(reads&&s.felt&&s.mode==='drive');
        const vertical=Math.abs(s.verticalSpeed)<.15?0:s.verticalSpeed;
        $('output').textContent=s.mode==='fly'?
          hdg+'°   '+Math.round(s.speed*3.6)+' km/h   '+(vertical>0?'+':'')+vertical.toFixed(1)+' m/s\n'+
          Math.round(s.y)+' m ASL   '+Math.round(s.agl)+' m AGL'+(s.message?'\n'+s.message:''):
          hdg+'°   '+Math.round(Math.abs(s.speed)*3.6)+' km/h   '+Math.round(s.agl)+' m AGL\n'+
          (s.message||(s.mode==='drive'&&vehicleError)|| (s.touring?(s.remaining/1000).toFixed(2)+' km left':a.road<0?'Road':a.depth>0?'Water':OzoneProcWorld.LABELS[OzoneIsland.names[a.biome]]||'Shore'));
        if(root.OzoneAudio?.travel){
          const sound=root.OzoneAudio, walk=s.mode==='walk', v=walk&&soundPos?
            Math.hypot(s.x-soundPos.x,s.z-soundPos.z)*1000/Math.max(1,time-soundPos.time):Math.abs(s.speed);
          soundPos={x:s.x,z:s.z,time};
          const sky=skySelect.value&&AM?AM.byId(skySelect.value):null,F=s.felt?.cmd,on=sound.state.started&&sound.state.on&&!sound.state.muted;
          sound.travel({env:'island',mode:s.mode,speed:glide?0:v,alt:s.agl,hour:Number.isFinite(s.hour)?s.hour:sky?.hour,sky:sky?.id,cover:sky?.params?.cover,wind:Math.min(1,.15+(sky?.params?.cloudSpeed??6)/26),
            biome:OzoneIsland.names[a.biome]||'shore',vehicle:s.vehicleId,top:26*(s.vehicle?.top||1),
            hard:!!s.aloft||a.kerb>.12||(a.road<0&&a.paved),gravel:!s.aloft&&a.road<0&&!a.paved,water:a.wadeDepth>.03,
            slip:s.slip,throttle:s.mode==='drive'&&F&&!s.touring?Math.max(0,F.throttle||0,F.reverse?.4:0):undefined,brake:s.mode==='drive'&&F?F.brake:0,air:s.mode!=='fly'&&!!(s.fall||s.board),
            talking:!!chat,run:v>NAV.WALK+.5,...(on?ears(s,time,a):{}),...(render.weather?.sound||{})});
        }
        if(hud){
          const look=skySelect.value&&AM?AM.byId(skySelect.value):null;
          hud.update({mode:s.mode,running:s.mode==='walk'&&Math.abs(s.speed)>NAV.WALK+.5,heading:hdg,elevation:s.mode==='fly'?s.y:a.y,agl:s.agl,speed:s.speed,x:s.x,z:s.z,
            biome:a.road<0?'Road':a.depth>0?'Water':OzoneProcWorld.LABELS[OzoneIsland.names[a.biome]]||'Shore',
            status:s.message||(s.mode==='drive'&&vehicleError)||(s.touring?(s.remaining/1000).toFixed(2)+' km left':glide?'Going to the bookmark':''),
            hour:look&&Number.isFinite(look.hour)?look.hour:undefined,studio:!$('.edit').disabled,studioWhy:'Open water or the shore cannot be opened in Studio: go over land',
            looking:root.document?.pointerLockElement===canvas});
        }
        if(play?.chart)play.chart(ctx,s);else{
        const m=mapWindow(),f=map.width/g.span;
        ctx.drawImage(map,(m.x+g.span/2)*f,(m.z+g.span/2)*f,m.side*f,m.side*f,0,0,384,384);
        if(local){
          ctx.strokeStyle='#ffe5ab';ctx.lineWidth=2;ctx.beginPath();
          for(const r of g.roads){
            let active=false;
            for(const [x,z] of r.line){
              const u=(x-m.x)*384/m.side,v=(z-m.z)*384/m.side;
              if(u< -25||u>409||v< -25||v>409){active=false;continue;}
              if(active)ctx.lineTo(u,v);else ctx.moveTo(u,v);
              active=true;
            }
          }
          ctx.stroke();
        }
        const chartX=x=>(x-m.x)*384/m.side,chartZ=z=>(z-m.z)*384/m.side;
        if(local){
          ctx.fillStyle='#d4eaff';
          for(const b of surface.bridges)ctx.fillRect(chartX(b.x)-2,chartZ(b.z)-2,4,4);
        }
        if(planned){
          ctx.beginPath();
          for(const [i,[x,z]] of planned.line.entries()){
            if(i===0)ctx.moveTo(chartX(x),chartZ(z));else ctx.lineTo(chartX(x),chartZ(z));
          }
          ctx.lineWidth=5;ctx.strokeStyle=obstruction?'#ffb069':'#84edff';ctx.stroke();
          if(obstruction){
            ctx.fillStyle='#fa7249';
            ctx.beginPath();ctx.arc(chartX(obstruction.x),chartZ(obstruction.z),7,0,Math.PI*2);ctx.fill();
          }
        }
        if(!local||planned){
          ctx.font='bold 14px system-ui';
          ctx.textAlign='center';ctx.textBaseline='middle';
          g.centres.forEach((v,i)=>{
            const x=chartX(v.x),z=chartZ(v.z);
            ctx.beginPath();ctx.arc(x,z,10,0,Math.PI*2);
            ctx.fillStyle=planned&&i===Number(destination.value)?'#84edff':'#fff4cf';ctx.fill();
            ctx.fillStyle='#10241f';ctx.fillText(String(i+1),x,z);
          });
        }
        ctx.save();ctx.translate((s.x-m.x)*384/m.side,(s.z-m.z)*384/m.side);ctx.rotate(s.yaw);
        ctx.beginPath();ctx.moveTo(0,-18);ctx.lineTo(12,12);ctx.lineTo(0,7);ctx.lineTo(-12,12);ctx.closePath();
        ctx.lineWidth=4;ctx.strokeStyle='#12231e';ctx.stroke();ctx.fillStyle='#fff4a2';ctx.fill();ctx.restore();
        }
      }
      frame=requestAnimationFrame(draw);
    }
    listen(canvas,'webglcontextlost',()=>{cancelAnimationFrame(frame);$('.hint').hidden=false;$('.hint').textContent='Graphics context lost. Close travel and reopen it.';});
    setTimeout(()=>{if(d.open)$('.hint').hidden=true;},8500);
    canvas.focus({preventScroll:true});
    if(again){ // the same place in the city made again; out on the nearest street if a building now stands there
      const q={...again.pose};
      if(q.mode!=='fly'&&surface.blocked?.(q.x,q.z,.6)){let far=Infinity,at=null;for(const r of g.roads)for(const [x,z] of r.line){const l=Math.hypot(x-again.pose.x,z-again.pose.z);if(l<far){far=l;at=[x,z];}}if(at)[q.x,q.z]=at;}
      if(q.mode!=='fly')q.y=surface.sample(q.x,q.z).y+2;
      if(again.sky){skySelect.value=again.sky;skySelect.onchange?.();}
      s.seeWalker=again.seeWalker;if(s.seeWalker)s.riderModel();arrive(q);
    }
    if(play){ // on foot in the street, with nothing to choose but how to get about
      d.classList.add('is-game');
      for(const q of ['.fast','.village','.tour','.routes','.chase','.keys-toggle','.detail','.sky-select','aside','.zoom','.vehicle-picker','.flight-settings','.city-open','.hint','output'])$(q).classList.add('put-away');
      if(play.sky&&AM?.byId(play.sky)){skySelect.value=play.sky;skySelect.onchange?.();}
      render.onHits=(hits,by)=>play.on?.('hits',{hits,by});render.onStruck=e=>play.on?.('struck',e);render.ruin=play.ruin||0;
      if(play.modes)for(const b of d.querySelectorAll('[data-mode]'))if(!play.modes.includes(b.dataset.mode))b.classList.add('put-away');
      const at=play.at(surface);chart.setAttribute('aria-label','Open the map');arrive({mode:at.mode||'walk',x:at.x,z:at.z,yaw:at.yaw,pitch:-.12,...(at.y!=null?{y:at.y}:{})});if(fleet)selectVehicle(s.vehicleId);
    }
    if(resume)arrive(resume); // where this island was left (Resume, from Home or the creator)
    ready=true;
    sync();frame=requestAnimationFrame(draw);
    return true;
  }
  root.IslandFlight={open,renderer,materials,get active(){return !!activeDialog?.open;}};
})(typeof self==='object'?self:this,IslandTravel);
