/* THE ATMOSPHERE'S SHARED GLSL (atmosphere-studio.js draws the sky with it; every lit surface reads it through commonFrag).
 * All of it is inert at its defaults (uniforms left at zero), so a program the atmosphere never touches draws as it always did.
 *  uClouds  x cover 0..1 (0 = none), y the cloud base (world y, m), zw the wind's drift (m)
 *  uCloudB  x cloud feature size (m), y how much of the sun a full cloud stops, z 1 = caustics instead of clouds, w time (s)
 * The same cloud field is drawn in the sky and cast on the ground along the sun's direction, so a shadow lies under its cloud. */
const ATMOS_GLSL=`
uniform vec4 uClouds;uniform vec4 uCloudB;
float atHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float atNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(atHash(i),atHash(i+vec2(1,0)),f.x),mix(atHash(i+vec2(0,1)),atHash(i+vec2(1)),f.x),f.y);}
float atFbm(vec2 p,int oct){float s=0.,a=.5,t=0.;for(int i=0;i<6;i++){if(i>=oct)break;s+=a*atNoise(p);t+=a;p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,1.7);a*=.5;}return s/t;}
// The same bent, clustered field drives both the visible bases and moving shadows.
float atMass(vec2 q,int oct){
 q=mat2(.932,.362,-.362,.932)*q+vec2(7.14,19.97);
 vec2 bend=vec2(atNoise(q*.74),atNoise(q*.74+11.))-.5;
 vec2 p=q+bend*.87;
 return atFbm(p,oct)+.24*(atNoise(p*.29+15.)-.5);}
float atCloud(vec2 xz,int oct){float n=atMass((xz+uClouds.zw)/uCloudB.x,oct),t=mix(.75,.17,uClouds.x);
 return mix(smoothstep(t,t+.14,n),1.,smoothstep(.88,.98,uClouds.x));}
float atRidge(vec2 p){return pow(1.-abs(atNoise(p)*2.-1.),6.);}
float atCaustic(vec2 p,float t){p+=vec2(atNoise(p*.6+t*.19),atNoise(p*.6-t*.15+5.2))*1.7;return atRidge(p+vec2(t*.31,0.))*.7+atRidge(p*1.41+vec2(-1.3,t*.23))*.6;}
// Sunlight reaching a world point through the clouds (1 = clear); under water, the caustic light instead.
float atSky(vec3 wp,vec3 L){if(uClouds.x<=0.)return 1.;
 if(uCloudB.z>.5)return .42+1.15*atCaustic(wp.xz/2.6,uCloudB.w);
 if(uClouds.x>.97)return 1.-uCloudB.y;
 // a broken sky's shade drifts over the ground lightly: City and Planet have none or little, and it was most of why Studio looked darker
 return 1.-uCloudB.y*mix(.38,1.,smoothstep(.6,.97,uClouds.x))*atCloud(wp.xz+L.xz/max(L.y,.1)*max(uClouds.y-wp.y,0.),3);}
// The haze colour along a direction: its base, brightened toward the sun and along the horizon on the sun's side. The sky uses
// the same term at the horizon, so the ground's haze and the sky meet without a seam.
vec3 atHaze(vec3 dir,vec3 base,vec3 glow,vec3 sun){if(dot(glow,glow)<=0.)return base;vec3 s=normalize(sun);vec2 a=normalize(dir.xz+1e-5),b=normalize(s.xz+1e-5);
 return base+glow*(pow(max(dot(dir,s),0.),6.)+.6*pow(max(dot(a,b),0.),3.)*(1.-smoothstep(0.,.35,max(dir.y,0.))));}
`;
