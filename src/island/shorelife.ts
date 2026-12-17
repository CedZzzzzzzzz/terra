import * as T from 'three'
import type { Terrain } from './terrain'

// Ground-only details. Fish stay in the sandy pocket west of the river mouth.
// The shallowest point of the school path is checked against the terrain.
export function shoreLife(land: Terrain, uniforms: Record<string, T.IUniform>) {
  const group = new T.Group()
  const fish = new T.InstancedMesh(
    new T.SphereGeometry(1, 14, 9),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        uniform float time;
        varying vec3 local;
        void main() {
          local=position;
          vec3 p=position*vec3(.038,.074,.152);
          float tail=1.-smoothstep(-.96,-.46,local.z);
          p.y*=1.-.73*tail;
          p.x*=1.-.6*tail;
          if(local.z<-.85) {
            p.y=sign(local.y)*abs(local.y)*.133;
            p.z-=.077*abs(local.y);
          }
          p.x+=sin(time*12.+local.z*4.+instanceMatrix[3].x)*(.006+.045*tail);
          gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(p,1.);
        }`,
      fragmentShader: `
        varying vec3 local;
        uniform vec3 tint;
        void main() {
          float bars=smoothstep(.38,.6,sin(16.*local.z-abs(local.y)*.62));
          vec3 c=mix(vec3(.67,.88,.72),vec3(.047,.185,.24),bars);
          if(local.z<-.67||local.y>.66)c=vec3(.965,.736,.11);
          if(distance(local.yz,vec2(.15,.69))<.106)c=vec3(.015);
          gl_FragColor=vec4(c*tint*(.64+.34*local.y),1.);
        }`,
    }),
    12,
  )
  const wings = new T.BufferGeometry()
  const positions: number[] = []
  for (const s of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      positions.push(0, 0, 0)
      for (const j of [i, i + 1]) {
        const angle = (j * Math.PI) / 14
        positions.push(
          s * Math.sin(angle) * (0.046 + 0.009 * Math.cos(angle * 3)),
          0,
          Math.cos(angle) * 0.036,
        )
      }
    }
  }
  wings.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const flutter = new T.InstancedMesh(
    wings,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      vertexShader: `
      uniform float time,daylight;
      varying vec2 uvWing;
      varying float phase;
      void main(){
        phase=instanceMatrix[3].x*3.;
        vec3 p=position;
        uvWing=position.xz;
        float angle=.42+sin(time*29.+phase)*.87;
        p.y+=abs(p.x)*sin(angle);p.x*=cos(angle);
        vec4 world=instanceMatrix*vec4(p,1.);
        vec4 view=viewMatrix*world;
        if(daylight<.38){
          view=viewMatrix*instanceMatrix[3];
          view.xy+=position.xz*.43;
        }
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      varying vec2 uvWing;
      varying float phase;
      uniform float daylight,time;
      uniform vec3 tint;
      void main(){
        float r=length(uvWing);
        vec3 c=mix(vec3(.965,.48,.073),vec3(.27,.78,.97),step(.3,sin(phase)));
        if(r>.035||abs(uvWing.x)<.004)c=vec3(.062,.058,.047);
        if(r>.036 && sin(600.*uvWing.y)>.38)c=vec3(.91,.86,.61);
        c*=.82*tint;
        if(daylight<.38)c=vec3(.96,1.,.35)*(.65+.55*sin(time*2.+phase))*(1.-smoothstep(.006,.047,r));
        gl_FragColor=vec4(c,1.);
      }`,
    }),
    72,
  )
  fish.frustumCulled = flutter.frustumCulled = false
  group.add(fish, flutter)
  const model = new T.Object3D()
  const { smoothstep } = T.MathUtils
  function update(eye: T.Vector3, time: number, rain: number) {
    const day = uniforms.daylight.value
    const near = Math.hypot(eye.x - 10, eye.z - 100)
    fish.visible = near < 27 && day > 0.18
    if (fish.visible) {
      fish.count = 0
      for (let i = 0; i < 12; i++) {
        const t = 0.5 * time + 0.27 * i
        const x = 10.85 + 2.75 * Math.sin(t) + 0.41 * Math.cos(i * 11)
        const z = 99 + 1.5 * Math.cos(t) + 0.43 * Math.sin(i * 9)
        const d = Math.hypot(eye.x - x, eye.z - z)
        const avoid = 1 - smoothstep(d, 0.8, 3.5)
        const y = -0.34 - 0.09 * Math.sin(0.44 * i + time) - 0.16 * avoid
        if (land.height(x, z + avoid) < y - 0.19) {
          model.position.set(x, y, z + avoid)
          model.rotation.set(
            0,
            Math.atan2(2.75 * Math.cos(t), -1.5 * Math.sin(t) + avoid),
            0.14 * Math.sin(t),
          )
          model.scale.setScalar((0.66 + 0.18 * Math.sin(i)) * (1 - smoothstep(near, 18, 27)))
          model.updateMatrix()
          fish.setMatrixAt(fish.count++, model.matrix)
        }
      }
      fish.instanceMatrix.needsUpdate = true
    }
    flutter.count = 0
    for (let i = 0; i < 72 && rain < 0.65; i++) {
      const x = 15 + i * 0.41 + Math.sin(i * 79) * 5 + 2 * Math.sin(time * 0.65 + i)
      const z = 79 - i * 1.08 + Math.cos(time * 0.76 + i) * 1.4
      const d = Math.hypot(x - eye.x, z - eye.z)
      if (d > 18 || (day > 0.38 && i % 3)) continue
      const y = land.height(x, z)
      if (y < 1.5) continue
      model.position.set(x, y + 1.08 + 0.46 * Math.sin(1.32 * time + i * 6) + 1 - smoothstep(d, 0.6, 2), z)
      model.rotation.set(0.25, time * 0.46 + i, 0.43 * Math.sin(time * 3 + i))
      model.scale.setScalar((1 - smoothstep(d, 9, 18)) * (1 - smoothstep(rain, 0.12, 0.65)))
      model.updateMatrix()
      flutter.setMatrixAt(flutter.count++, model.matrix)
    }
    flutter.visible = flutter.count > 0
    flutter.instanceMatrix.needsUpdate = true
  }
  return { group, update }
}
