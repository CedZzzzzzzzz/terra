import * as T from 'three'
import { channel } from './landform'
import light from './light.glsl?raw'

export function river(uniforms: Record<string, T.IUniform>) {
  const group = new T.Group()
  const geometry = new T.PlaneGeometry(1, 1, 36, 420)
  const { position, uv } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const z = 91 - 245 * uv.getY(i)
    const { x, half, height } = channel(z)
    const side = 2 * uv.getX(i) - 1
    const fall = T.MathUtils.smoothstep(z, -39, -32) * (1 - T.MathUtils.smoothstep(z, -29, -23))
    position.setXYZ(i, x + side * (half + 3 - fall * 2.8), height + 0.08, z + fall * 2.3)
  }
  geometry.deleteAttribute('normal')
  const stream = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 p; varying vec2 v;
      void main(){
        p = position; v = uv;
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        light +
        `
      varying vec3 p;
      varying vec2 v;
      void main(){
        float speed = smoothstep(-40.,-34.,p.z)*(1.-smoothstep(-26.,-21.,p.z));
        // Squared distance grows with fall time. Sampling by travel time
        // stretches each jet gradually between the lip and the pool.
        float drop=max(.0,51.88-p.y);
        float along = mix(p.z+drop, p.z+7.*sqrt(drop+.03),speed);
        vec2 q = vec2(v.x*2.1, along*.018 -time*.21);
        float streak = texture2D(detail,q).r;
        float jet = texture2D(detail,q*vec2(2.,.6)+vec2(.01,.2)).r;
        vec3 f = texture2D(detail,.058*p.xz-vec2(0.,.048*time)).rgb;
        vec3 m = texture2D(detail,.21*p.xz+vec2(.014,-.097)*time).rgb;
        vec3 normal = normalize(vec3((f.g+m.r-1.)*.26,1.,(m.b+f.b-1.)*.34));
        if(walking && time-wake.z<1.25)normal.xz+=.08*footRipple(p.xz);
        vec3 dir = normalize(cameraPosition-p);
        float reflection = .09 + .73*pow(1.-clamp(dot(dir,normal),0.,1.),4.);
        float pool = length((p.xz-vec2(53.,-23.))*vec2(.73,1.));
        float churn = texture2D(detail,vec2(.19*p.x, .23*p.z-.27*time)).r;
        float froth = 1.-smoothstep(2.,13.,pool+7.*(f.r-.5)+4.*(m.r-.5)+5.*(churn-.5));
        froth *= .68+.32*smoothstep(.2,.63,churn);
        froth += .37*smoothstep(.49,.82,m.r)*smoothstep(.25,.55,abs(v.x-.5));
        vec3 water = mix(vec3(.028,.235,.214),vec3(.12,.59,.54),.74*f.r+.26*m.r);
        water = mix(water,sky(reflect(-dir,normal)),reflection);
        float lit = mix(1.,shadow(p+vec3(0.,.6,0.)),direct);
        water *= .57+.43*lit;
        water = mix(water,vec3(.86,.925,.92)*(.81+.38*m.r),clamp(froth,0.,1.));
        vec3 white = mix(vec3(.38,.55,.57),vec3(1.,1.,.97),smoothstep(.18,.76,.52*streak+.42*jet+.28*(m.r-.37)));
        white *= .84+.16*lit;
        float turbulence = smoothstep(8.,43.,drop);
        float threads = texture2D(detail,vec2(v.x*5.+.024*streak+turbulence*(jet-.5)*.31,along*.008-time*.14)).r;
        threads = mix(threads,f.g,.46*turbulence);
        threads += .36*(churn-.5)*smoothstep(26.,45.,drop);
        float seams=smoothstep(.17,.55,threads*.64+jet*.36);
        white *= (.69+.43*seams)*(.98+.43*turbulence*(m.b-.5));
        white=mix(white,vec3(.84,.91,.93),smoothstep(39.,47.,drop)*.34);
        white += vec3(.18,.2,.21)*smoothstep(.53,.82,threads)*smoothstep(28.,46.,drop);
        float falling = speed*smoothstep(.05,.24,jet+streak-abs(v.x-.5)*.96);
        falling *= 1.-smoothstep(42.,48.,drop+4.*(churn-.5));
        float alpha = mix(.84+.14*froth,.18+.72*jet+.45*streak+.18*rain,speed);
        alpha *= mix(1.,.54+.46*seams,speed);
        alpha *= 1.-smoothstep(.37,.5,abs(v.x-.5)) * speed;
        alpha *= 1.-smoothstep(75.,91.,p.z);
        gl_FragColor=vec4(haze(mix(water,white,falling),p),clamp(alpha,0.,1.));
      }`,
    }),
  )
  stream.renderOrder = 2
  group.add(stream)

  const spray = new T.BufferGeometry()
  // Positions are animation seeds. Bound the entire plume in world space.
  spray.boundingSphere = new T.Sphere(new T.Vector3(53, 12.5, -18.5), 23)
  const seeds = Float32Array.from({ length: 240 * 3 }, () => T.MathUtils.seededRandom())
  spray.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const mist = new T.Points(
    spray,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time, rain; uniform vec2 wind; varying float fade;
      void main(){
        float age = fract(position.x + time*(.21+.24*position.z));
        vec3 p = vec3(53.+(position.y-.5)*(16.+age*13.),6.+age*(3.+position.z*10.),-22.+age*position.z*7.);
        p.xz += age*age*wind*6.;
        vec4 eye = viewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*eye;
        gl_PointSize = clamp(3400./max(1.,-eye.z),1.,120.);
        fade = sin(age*3.14159)*(.104+.048*rain);
      }`,
      fragmentShader: `uniform vec3 tint; varying float fade;
      void main() {
        float v = 1.-smoothstep(0.,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vec3(.86,.95,.97)*tint,v*fade);
      }`,
    }),
  )
  mist.renderOrder = 3
  group.add(mist)
  return group
}
