uniform sampler2D grove;
varying vec2 leaf;
varying vec3 shade, pos;
varying float layer;

vec4 crown(float row) {
  vec4 tree = texture2D(grove,(vec2(0.,3.-row)+leaf)*.25);
  tree.rgb *= tree.a;
  return tree;
}
void main(){
  float row = floor(layer);
  vec4 color = crown(row);
  // Each instance has a single layer weight. Level views and the understory
  // never need to sample a second crown.
  if (layer > row) color = mix(color,crown(row+1.),layer-row);
  if (color.a < .24) discard;
  vec3 leafColor = color.rgb / max(color.a,.33);
  float value = dot(leafColor,vec3(.33,.54,.13));
  vec3 c = mix(leafColor,value*vec3(.9,1.,.82),.39);
  c *= shade * smoothstep(-.38,.57,leaf.y);
  gl_FragColor = vec4(haze(finish(c),pos),1.);
}

