varying vec3 point, worldNormal;
uniform sampler2D rockMap, rockNR, sandMap, sandNR, floorMap, floorNR;
uniform sampler2D strata, strataN;
uniform sampler2D contacts;
uniform vec2 contactCenter;
uniform float ternShade;
uniform vec4 prints[6];
void main() {
  vec3 p = point;
  vec4 site = field(p.xz);
  float shade = shadow(p+normalize(worldNormal)*.42);
  site.b *= mix(.08+.92*shade,1.,1.-direct);
  site.a *= 1.-.14*(1.-shade)*direct;
  #ifdef STONE
    site.b = max(.48,site.b);
    site.a = max(.8,site.a);
  #endif
  vec3 n = normalize(worldNormal);
  vec2 q = p.xz + p.y * vec2(.27,.38);
  vec3 fleck = texture2D(detail,q*.010).rgb;
  float large = texture2D(detail,q*.0018).r;
  float green = smoothstep(.37,.84,n.y + (fleck.r-.5)*.58 + (large-.5)*.24);
  float beach = (1. - smoothstep(1.9,4.3,p.y + fleck.r*1.2 - large)) * smoothstep(.70,.97,n.y);
  #ifdef STONE
    green = .26 * green * smoothstep(.3,.7,fleck.r);
    beach = 0.;
  #endif
  vec3 w = pow(abs(n),vec3(5.));
  w /= max(.001,w.x+w.y+w.z);
  vec3 uv = p*.074 + (fleck.r-.5)*.07;
  vec3 rock = texture2D(rockMap,uv.zy).rgb*w.x + texture2D(rockMap,uv.xz).rgb*w.y + texture2D(rockMap,uv.xy).rgb*w.z;
  vec3 rx = texture2D(rockNR,uv.zy).rgb;
  vec3 ry = texture2D(rockNR,uv.xz).rgb;
  vec3 rz = texture2D(rockNR,uv.xy).rgb;
  vec3 bump = (rx.bgr-.5)*w.x + (ry.rbg-.5)*w.y + (rz.rgb-.5)*w.z;
  vec2 strataUV = vec2(p.x+p.z*.71,p.y-.11*p.x+.3*p.z)*.019+fleck.rg*.046;
  vec3 cracks = texture2D(strata,strataUV).rgb;
  vec2 reliefN = texture2D(strataN,strataUV).rg-.5;
  bump += vec3(reliefN.x,reliefN.y,reliefN.x) * (1.-w.y)*.94;
  float rough = dot(vec3(rx.b,ry.b,rz.b),w);
  float luma = dot(rock,vec3(.36,.46,.18));
  float flutes = texture2D(detail,vec2(p.x + p.z*.68, p.y*.12)*.046).r;
  float stoneGrain = texture2D(rockMap,vec2(p.x*1.31 + p.z, p.y+.19*p.z)*.031).g;
  vec3 limestone = vec3(1.04,1.06,1.03) * (.015 + luma*1.41) * (.23+1.57*cracks.g) *
    (.22 + .74*fleck.r + .58*flutes)*(.58+1.48*stoneGrain) * mix(.70,1.3,large);
  vec2 duv = p.xz * .21 + .1 * fleck.rg;
  vec3 organic = texture2D(floorMap,duv).rgb;
  vec3 forest = mix(vec3(.085,.157,.10),vec3(.405,.467,.226),.75*large+.25*fleck.r) *
    (.39 + organic.g*1.14) * (.82+.32*fleck.g);
  vec3 sand = texture2D(sandMap,duv*.41).rgb * vec3(1.38,1.30,1.17);
  vec3 diffuse = mix(mix(limestone,forest,green),sand,beach);
  if (walking && distance(p,cameraPosition) < 26.) {
    float nearView = 1.-smoothstep(5.,26.,distance(p,cameraPosition));
    vec2 closeUV = vec2(p.x-.38*p.y,p.z+.65*p.y)*.75;
    float grit = texture2D(detail,closeUV*.36).r;
    float grain = texture2D(detail,closeUV*.58).g;
    vec3 detailColor = mix(texture2D(rockMap,closeUV).rgb,texture2D(floorMap,closeUV).rgb,green);
    detailColor = mix(detailColor,texture2D(sandMap,closeUV).rgb,beach);
    diffuse *= mix(vec3(1.),(.76+detailColor*.48)*(.82+.31*grit+.19*(grain-.5)),nearView);
    if(p.y<-.06) {
      vec2 bed=p.xz*.19;
      float lines=texture2D(detail,bed+time*.036).g + texture2D(detail,bed.yx-time*.029).b;
      float caustic=pow(max(.0,1.-abs(lines-1.)),9.);
      diffuse*=1.+vec3(.26,.56,.6)*caustic*nearView*direct*smoothstep(.04,.67,-p.y);
    }
    float dampSand = 1.-smoothstep(.08,.9,p.y+.15*(grit-.5));
    diffuse *= 1.-.18*dampSand*beach;
    #ifndef STONE
      if (beach>.6 && p.y>-.04 && distance(p,cameraPosition)<9.) {
        float printDepth = 0.;
        for(int i=0;i<6;i++){
          vec4 foot = prints[i];
          vec2 delta=p.xz-foot.xy;
          if(dot(delta,delta)>.027) continue;
          float age=time-foot.w;
          vec2 dir=vec2(sin(foot.z),cos(foot.z));
          float along=dot(delta,dir);
          float across=dot(delta,vec2(dir.y,-dir.x));
          vec2 sole=vec2(across*(18.+3.*sin(along*36.)),along*7.6);
          float wear = mix(1.5,9.,smoothstep(.04,.63,p.y))*(1.-rain*.7);
          printDepth+= (1.-smoothstep(.55,1.,dot(sole,sole)))*(1.-smoothstep(0.,wear,age));
        }
        diffuse*=1.-.32*printDepth;
      }
      vec2 perch = (p.xz-vec2(14.4,89.))*vec2(6.,7.);
      diffuse *= 1.-.57*ternShade*exp(-dot(perch,perch));
      diffuse *= 1.-.58*nearView*texture2D(contacts,(p.xz-contactCenter)/64.+.5).r;
    #endif
  }
  vec3 soil = mix(texture2D(floorNR,duv).rgb, texture2D(sandNR,duv*.41).rgb, beach);
  rough = mix(rough,soil.b,max(green,beach));
  bump = mix(bump,vec3(soil.r-.5,0.,soil.g-.5), max(green,beach));
  n = normalize(n + bump * (1.56 - .9*beach));
  vec3 view = normalize(cameraPosition - p);
  float wet = 1.-smoothstep(.18,.97,p.y + (fleck.r-.5)*.35);
  #ifdef STONE
    wet = max(wet,1.-smoothstep(15.,37.,length(p.xz-vec2(53.,-22.))));
  #endif
  wet = max(wet, wetness*.82);
  vec3 radiance = beam * site.b * cloud(p.xz)*direct;
  vec3 ambient = mix(vec3(.22,.23,.25), vec3(.40,.48,.57), n.y*.5+.5) * site.a;
  ambient += (1.-direct)*vec3(.24,.245,.25)*site.a;
  float nl = max(0.,dot(n,sun));
  float gloss = mix(14.,120.,clamp(1.-rough+wet*.7,0.,1.));
  float spec = pow(max(.0,dot(n,normalize(sun+view))),gloss);
  vec3 color = diffuse * (1.-wet*.22) * (ambient + radiance * sqrt(nl));
  color += spec * (.025+.29*wet) * radiance * nl;
  if(p.y<0.) color *= mix(vec3(1.),vec3(.21,.88,.87),smoothstep(0.,5.,-p.y));
  color += wetness * (.055+.06*rain) * max(0.,reflect(-view,n).y);
  gl_FragColor = vec4(haze(finish(color),p),1.);
}

