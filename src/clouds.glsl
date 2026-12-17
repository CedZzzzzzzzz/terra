precision highp sampler3D;
uniform sampler3D vapor;
uniform float aspect, progress, drift;
varying vec2 coord;

float density(vec3 p) {
  float a = texture(vapor,p).r;
  a += .51*texture(vapor,p*2.18).r;
  a += .25*texture(vapor,p*4.63).r;
  a += .13*texture(vapor,p*9.61).r;
  a += .078*texture(vapor,p*21.).r;
  return smoothstep(.88,1.335,a);
}

void main() {
  vec2 uv = (coord-.5)*vec2(aspect,1.);
  float depth = (progress-.44)*6.;
  vec3 eye = vec3(.21+.0012*drift,.21-depth*.11,.58-depth*.16);
  vec3 ray = normalize(vec3(uv.x,uv.y-.75,-1.));
  vec3 sun = normalize(vec3(-.8,.62,-.35));
  float light = pow(max(0.,dot(sun,ray)),4.);
  vec3 air = mix(vec3(.62,.755,.855),vec3(.94,.964,.975),.55+uv.y*.5);
  vec4 sum = vec4(0.);
  float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  for(int i=0;i<18;i++) {
    vec3 p = eye + ray*(float(i)+jitter)*.009;
    float bank = 1.-smoothstep(.044,.155,abs(p.y-.174));
    float d = bank * density(p);
    float lit = clamp(.5+(d-density(p+sun*.009))*1.7,0.,1.);
    vec3 color = mix(vec3(.35,.48,.63),vec3(1.,.985,.955),lit);
    color = mix(color,air,.25+.02*float(i))+.11*light;
    float weight = (1.-sum.a)*d*.48;
    sum += vec4(color,1.)*weight;
    if(sum.a>.985) break;
  }
  float cover = 1.-smoothstep(.036,.174,abs(progress-.44));
  float envelope = smoothstep(.12,.34,progress)*(1.-smoothstep(.53,.78,progress));
  float fog = mix(.11,1.,cover);
  vec3 color = sum.rgb+(1.-sum.a)*fog*air;
  float alpha = sum.a+(1.-sum.a)*fog;
  gl_FragColor=vec4(color/max(alpha,.001),alpha*envelope);
}
