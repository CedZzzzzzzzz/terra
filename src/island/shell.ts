import * as T from 'three'
import light from './light.glsl?raw'
import type { landscape } from './landscape'
import type { obstacles } from './collision'

// Radial folds widen from the hinge to the scalloped lip.
function shellGeometry() {
  const shape = new T.PlaneGeometry(1, 1, 160, 40)
  const { position, uv } = shape.attributes
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i)
    const angle = (u - 0.5) * 2.12
    const rib = Math.cos(u * Math.PI * 34)
    const length = 0.013 + v * (0.224 + 0.004 * rib - 0.044 * angle * angle + 0.002 * Math.sin(27 * u))
    const arch = Math.sin(u * Math.PI)
    position.setXYZ(
      i,
      Math.sin(angle) * length,
      0.005 + arch * (0.015 + 0.05 * Math.sin(Math.PI * v) + 0.005 * v * rib),
      0.12 - length * Math.cos(angle),
    )
  }
  shape.computeVertexNormals()
  return shape
}

export function seashell(world: Awaited<ReturnType<typeof landscape>>, grid: ReturnType<typeof obstacles>) {
  const shell = new T.Mesh(
    shellGeometry(),
    new T.ShaderMaterial({
      uniforms: world.uniforms,
      side: T.DoubleSide,
      vertexShader: `varying vec2 tex; varying vec3 p,n;
      void main(){
        tex=uv;
        p=(modelMatrix*vec4(position,1.)).xyz;
        n=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        light +
        `
      varying vec2 tex; varying vec3 p,n;
      void main(){
        vec3 normal=normalize(n);
        vec3 eye=normalize(cameraPosition-p);
        if(dot(eye,normal)<0.)normal=-normal;
        float grain=texture2D(detail,tex*vec2(.22,.07)).r;
        float band=tex.y+.011*cos(tex.x*106.81)+.03*grain;
        float rust=.5+.5*sin(24.*band+sin(7.*tex.x)+.38*sin(64.*tex.x));
        vec3 c=mix(vec3(.71,.225,.107),vec3(1.,.867,.687),.18+.68*rust+.13*cos(tex.x*106.81));
        c=mix(c,vec3(.99,.9,.78),smoothstep(.90,.96,tex.y));
        c*=.86+.2*grain+.045*sin(band*550.);
        float gloss=pow(max(0.,dot(normal,normalize(eye+sun))),34.);
        c=c*(.69+.4*abs(dot(sun,normal)))+gloss*.32;
        gl_FragColor=vec4(haze(c,p),1.);
      }`,
    }),
  )
  world.scene.add(shell)
  const h = world.land.height
  const x = 14.63,
    z = 91.6
  const sand = new T.Vector3(x, h(x, z) + 0.015, z)
  const slope = new T.Vector3(h(x - 0.5, z) - h(x + 0.5, z), 1, h(x, z - 0.5) - h(x, z + 0.5)).normalize()
  const rest = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), slope)
  const direction = new T.Vector3(),
    point = new T.Vector3()
  const turn = new T.Quaternion(),
    angles = new T.Euler()
  const prompt = document.getElementById('examine')!
  let held = false,
    reachable = false,
    lift = 0,
    spin = 0,
    tilt = 0

  function visible(camera: T.PerspectiveCamera) {
    const eye = camera.position
    if (eye.distanceToSquared(sand) > 3.35 ** 2) return false
    camera.getWorldDirection(direction)
    if (direction.dot(point.subVectors(sand, eye).normalize()) < 0.855) return false
    point.copy(sand).project(camera)
    if (Math.abs(point.x) > 0.95 || Math.abs(point.y) > 0.95) return false
    for (let i = 1; i < 26; i++) {
      point.lerpVectors(eye, sand, i / 26)
      if (h(point.x, point.z) > point.y || grid.blocked(point.x, point.y - 0.32, point.z)) return false
    }
    return true
  }
  function update(camera: T.PerspectiveCamera, dt: number, reduced: boolean) {
    shell.visible = true
    reachable = visible(camera)
    prompt.hidden = !reachable && !held
    lift = reduced ? Number(held) : T.MathUtils.damp(lift, Number(held), 10, dt)
    const reach = 0.51 * Math.max(1, 0.62 / camera.aspect)
    shell.position
      .copy(sand)
      .lerp(point.set(0, 0, -reach).applyQuaternion(camera.quaternion).add(camera.position), lift)
    angles.set(1.29 + tilt, spin, -0.12, 'YXZ')
    turn.setFromEuler(angles).premultiply(camera.quaternion)
    shell.quaternion.copy(rest).slerp(turn, lift)
  }
  function toggle() {
    if (!held && !reachable) return
    held = !held
    spin = tilt = 0
    prompt.textContent = held ? 'Return fluted shell' : 'Examine seashell'
  }
  return {
    update,
    toggle,
    get held() {
      return held
    },
    rotate(x: number, y: number) {
      spin += x
      tilt = T.MathUtils.clamp(tilt + y, -1.1, 1.1)
    },
    reset() {
      if (held) toggle()
      lift = 0
      reachable = false
      shell.visible = false
      prompt.hidden = true
    },
  }
}
