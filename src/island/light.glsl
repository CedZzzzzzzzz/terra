uniform sampler2D relief, skyMap, detail;
uniform float time, daylight, sunset, direct, cover, wetness, rain;
uniform vec2 wind, drift;
#ifdef AERIAL
const bool walking = false;
#else
uniform bool walking;
#endif
uniform vec3 wake;
float footRipple(vec2 p) {
  float t = time-wake.z;
  float r = length(p-wake.xy)-t*.85;
  float inner = length(p-wake.xy)-t*.56;
  return (sin(r*37.)*exp(-abs(r)*8.)+.5*sin(inner*53.)*exp(-abs(inner)*9.))*(1.-smoothstep(.0,1.25,t));
}
uniform vec3 sun, solar, tint, beam;
uniform mat4 sunMatrix;
uniform highp sampler2DShadow treetops;
float shadow(vec3 point) {
  vec3 uv = (sunMatrix * vec4(point,1.)).xyz*.5+.5;
  return texture(treetops,uv-vec3(0.,0.,.00022));
}
vec2 sway(vec3 p) {
  float phase = p.x*.095+p.z*.12;
  float gust = .64+.31*sin(phase*.29-time*1.21)+.18*sin(phase*1.42-time*1.9);
  return wind*gust + vec2(wind.y,-wind.x)*.32*sin(phase*3.+time*2.25);
}
vec4 field(vec2 xz) {
  return texture2D(relief, xz / 1538.0 + .5);
}
float altitude(vec4 s) {
  return dot(s.rg, vec2(256.,1.)) * (255./160.) - 64.;
}
float cloud(vec2 p) {
  float cloudLight = smoothstep(.22,.61, texture2D(detail,p*.00105 + vec2(.17,.52)-drift).r);
  return 1.-min(.62,cover*1.88)*(1.-cloudLight)*direct;
}
vec3 horizon() {
  return mix(vec3(.84,.885,.898),vec3(.68,.755,.795),cover*cover);
}
// Share the low horizon between the sky and the far ocean.
vec3 horizonLight(vec3 direction) {
  vec3 edge = mix(vec3(.128,.197,.31),horizon()*tint,daylight);
  float glow = pow(max(0.,dot(direction,solar)),10.);
  return mix(edge,vec3(.965,.495,.245)+glow*vec3(.57,.39,.23),.82*sunset);
}
// The sea uses the same drifting panorama without the secondary cloud layer.
vec3 sky(vec3 dir) {
  float u = atan(dir.x,-dir.z) * .159155 + .924;
  float v = asin(clamp(dir.y,-1.,1.)) * .31831;
  vec2 uv = vec2(u-drift.x,.5 + max(v,.006));
  #ifdef SKY_DOME
    // Keep the longitude wrap from selecting the blurriest mip level.
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=round(dx.x);
    dy.x-=round(dy.x);
    vec3 c = textureGrad(skyMap,uv,dx,dy).rgb;
  #else
    vec3 c = texture2D(skyMap,uv).rgb;
  #endif
  c = c * vec3(.87,1.,1.07) + .12 * smoothstep(.34,.76,c.r);
  vec3 blue = mix(vec3(.78,.888,.98),vec3(.12,.31,.57),smoothstep(.0,.36,v));
  c = mix(blue,c,smoothstep(.02,.28,cover));
  c = mix(c,vec3(.55,.63,.68)+.25*c.r,smoothstep(.38,.93,cover));
  return mix(horizon(),c,smoothstep(-.014,.054,v));
}
vec3 skyDome(vec3 dir) {
  vec3 c = sky(dir);
  float height = max(0.,dir.y);
  vec2 q = dir.xz/(.16+height)*.18;
  if(cover>.32){
    float billow = texture2D(detail,q-drift*2.).r*.76+texture2D(detail,q*3.-drift*3.).r*.24;
    float veil = smoothstep(.32,.94,cover)*smoothstep(.01,.21,height);
    c = mix(c, vec3(.405,.464,.52)+.60*billow-.075*rain,veil);
  }
  float warmth = max(0.,dot(dir,solar));
  float glow = pow(warmth,10.);
  vec3 dusk = mix(vec3(1.,.48,.21),vec3(.49,.35,.5),smoothstep(.01,.44,height));
  c = mix(c*tint, dusk*(.58+.65*c.r+.34*glow),sunset*(.72-.45*height));
  c += vec3(1.,.69,.38)*glow*sunset*.46;
  float shine = smoothstep(.99993,.999971,warmth)+.42*pow(warmth,475.)+.16*pow(warmth,50.);
  c += vec3(1.,.88,.66)*shine*2.1*(1.-cover)*daylight*smoothstep(-.06,.025,solar.y);
  if(daylight<1.){
    vec3 night = mix(vec3(.102,.165,.265),vec3(.009,.026,.077),smoothstep(0.,.6,height));
    c = mix(night+.22*c,c,daylight);
    float moon = max(0.,dot(dir,-solar));
    vec2 uv = dir.xz/(1.+height)*670.;
    float hash = fract(sin(dot(floor(uv),vec2(41.18,79.71)))*4375.55);
    float stars = smoothstep(.993,1.,hash)*(1.-smoothstep(.04,.39,length(fract(uv)-.5)));
    float silver = .18*pow(moon,60.) + smoothstep(.99988,.99995,moon) + stars*.65;
    c += vec3(.76,.87,1.)*silver*(1.-daylight)*(1.-cover)*smoothstep(.0,.19,height);
  }
  return mix(horizonLight(dir),c,smoothstep(-.002,.052,height));
}
vec3 haze(vec3 c, vec3 p) {
  vec3 delta = p - cameraPosition;
  float d = length(delta);
  float facing = max(0., dot(delta / max(d,.01), solar));
  vec3 air = mix(vec3(.54,.696,.81),vec3(1.,.9,.70),pow(facing,3.)*direct);
  air = mix(air,vec3(.67,.748,.79),cover*cover);
  air = mix(air*tint,vec3(1.,.52,.24),sunset*(.43+.46*facing));
  float low = exp(-max(0.,p.y+cameraPosition.y)*.005);
  float fog = 1. - exp(-max(0.,d-48.+rain*40.) * (.00028 + low * .00039 + .00038*cover*cover + rain*.00132));
  // A thin, broken bank of humid air catches light in the forest valleys.
  if (cameraPosition.y < 390.) {
    float mist = texture2D(detail,p.xz*.0027 + vec2(time*.0017,0.)).r;
    fog += (.19 - rain*.056)*smoothstep(.34,.78,mist)*smoothstep(25.,295.,d)
      *exp(-abs(p.y-37.)*(.032-rain*.02))*(1.-smoothstep(100.,390.,cameraPosition.y));
  }
  vec3 surface = c*tint;
  if(walking){
    float mist=1.-smoothstep(8.,46.,length(cameraPosition-vec3(53.,6.,-22.)));
    fog+=mist*.21*smoothstep(0.,32.,d);
    // Subtle dark adaptation keeps the nearby path readable under the canopy.
    if(daylight < 1.){
      float adaptation=(1.-daylight)*(1.-smoothstep(6.,36.,d));
      surface+=adaptation*vec3(.10,.15,.22)*sqrt(max(surface,vec3(0.)));
    }
  }
  return mix(surface,air,min(1.,fog));
}
vec3 finish(vec3 c) {
  // Soft rolloff in the highlights and a cool toe in the deep shadows.
  vec3 top = max(c - .79, vec3(0.));
  c = max(vec3(0.),c * 1.11 - .041);
  return min(c,vec3(.79)) + top/(1.+top*4.5) + vec3(.002,.012,.023)*max(0.,1.-c.g*2.);
}

