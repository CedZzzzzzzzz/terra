import * as T from 'three'
import type { Terrain } from './terrain'
import light from './light.glsl?raw'

// A tern faces local +Z. Each wing has a rounded leading edge, a wrist
// and separate primary feathers. The shader folds the outer wing on upstrokes.
function tern() {
  const points: number[] = [],
    colors: number[] = [],
    wings: number[] = []
  type Point = [number, number, number]
  const white: Point = [0.93, 0.95, 0.94],
    grey: Point = [0.58, 0.66, 0.73],
    ink: Point = [0.043, 0.064, 0.09],
    gold: Point = [0.97, 0.41, 0.06]
  function put(p: Point, color: Point, wing = 0) {
    points.push(...p)
    colors.push(...color)
    wings.push(wing)
  }
  function oval(center: Point, size: Point, color: Point) {
    // Spend the existing triangle budget on the profile, not on tiny feet and eyes.
    const shape = (size[2] > 0.05 ? new T.SphereGeometry(1, 16, 9) : new T.SphereGeometry(1, 7, 4)).toNonIndexed()
    const p = shape.attributes.position
    for (let i = 0; i < p.count; i++)
      put(
        [center[0] + size[0] * p.getX(i), center[1] + size[1] * p.getY(i), center[2] + size[2] * p.getZ(i)],
        color,
      )
    shape.dispose()
  }
  oval([0, 0, 0], [0.069, 0.067, 0.172], white)
  oval([0, 0.047, 0.127], [0.05, 0.05, 0.067], white)
  oval([0, 0.073, 0.122], [0.049, 0.031, 0.066], ink)
  for (const s of [-1, 1]) {
    oval([s * 0.043, 0.059, 0.15], [0.009, 0.009, 0.009], ink)
    oval([s * 0.026, -0.073, 0.008], [0.005, 0.045, 0.005], gold)
    oval([s * 0.026, -0.115, 0.019], [0.013, 0.004, 0.024], gold)
    const bill: Point = [0, 0.035, 0.272]
    put([s * 0.02, 0.046, 0.169], gold)
    put([0, 0.066, 0.164], gold)
    put(bill, gold)
    put([s * 0.02, 0.046, 0.169], gold)
    put([0, 0.03, 0.16], gold)
    put(bill, gold)
    put([0.056 * s, 0, -0.072], white)
    put([0, 0.01, -0.214], white)
    put([0.088 * s, 0.025, -0.315], grey)
    const edge = (t: number, back: number): Point => [
      s * (0.04 + 0.51 * t),
      0.019 + 0.053 * Math.sin(t * 3.2) + 0.018 * (1 - back),
      0.079 + 0.052 * Math.sin(t * 4) - 0.16 * t * t - (0.186 - 0.15 * t * t) * back,
    ]
    for (let i = 0; i < 14; i++) {
      const a = i / 14,
        b = (i + 1) / 14
      const color = i < 10 ? grey : ink
      put(edge(a, 0), white, 1)
      put(edge(b, 0), white, 1)
      put(edge(a, 0.65), color, 1)
      put(edge(b, 0), white, 1)
      put(edge(b, 0.65), color, 1)
      put(edge(a, 0.65), color, 1)
      put(edge(a, 0.65), color, 1)
      put(edge(b, 0.65), color, 1)
      put(edge(b, 1.16), color, 1)
      put(edge(a, 0.65), color, 1)
      put(edge(b, 1.16), color, 1)
      put(edge(a, 0.94), color, 1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('plumage', new T.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('wing', new T.Float32BufferAttribute(wings, 1))
  geometry.computeVertexNormals()
  return geometry
}

export function birds(land: Terrain, uniforms: Record<string, T.IUniform>) {
  const count = 16
  const pose = new T.InstancedBufferAttribute(new Float32Array(count * 2), 2)
  const shape = tern()
  shape.setAttribute('pose', pose)
  const mesh = new T.InstancedMesh(
    shape,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      vertexShader:
        light +
        `
      attribute vec3 plumage;
      attribute float wing;
      attribute vec2 pose;
      varying vec3 color;
      void main() {
        vec3 p = position;
        if(wing>.5) {
          float s = sign(p.x);
          float span = abs(p.x)-.04;
          float outboard = max(0., span-.207)*smoothstep(.15,.29,span);
          float phase = pose.x;
          float stroke = .75*sin(phase);
          float bend = stroke-.5*max(0.,cos(phase))-.22;
          vec3 folded = vec3(s*(.05+.019*sin(span*7.)),.033-.057*span+.42*p.z,.071-span*.66);
          p.x = s*(.04+(span-outboard)*cos(stroke)+outboard*cos(bend));
          p.y += (span-outboard)*sin(stroke)+outboard*sin(bend);
          p = mix(folded,p,pose.y);
        }else if(p.y<-.068) p.y+=.05*pose.y;
        vec3 world=(instanceMatrix*vec4(p,1.)).xyz;
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        float sky = .64+.26*abs(dot(n,sun))+.15*direct;
        color=haze(plumage*sky,world);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: 'varying vec3 color; void main(){gl_FragColor=vec4(color,1.);}',
    }),
    count,
  )
  mesh.frustumCulled = false
  const transform = new T.Object3D()
  const roost = new T.Vector3(14.4, land.height(14.4, 89) + 0.118, 89)
  const nearest = new T.Vector3()
  const a = new T.Vector3(),
    b = new T.Vector3()
  let startled = -100,
    previous = 0
  // Loose groups cross the bay at different heights. A longer second
  // oscillation shifts their feeding grounds on successive passes.
  function path(out: T.Vector3, i: number, t: number) {
    if (i >= 13) {
      const f = t * 0.19 + (i - 13) * 0.16
      out.set(
        7 + 42 * Math.sin(f),
        3.9 + 0.53 * (i - 13) + 1.3 * Math.sin(f * 2.5),
        118 + 11 * Math.sin(f * 2) + i - 13,
      )
      return
    }
    const group = Math.floor((i - 1) / 4)
    const f = t * (0.106 + group * 0.019) + group * 2.1 + i * 0.092
    out.set(
      18 + Math.sin(f) * (80 + group * 24) + Math.cos(t * 0.041 + i) * 8,
      5 + group * 19 + Math.cos(f * 2 + i) * 2 + (i % 4),
      175 + group * 32 + 49 * Math.cos(f) + 12 * Math.sin(0.066 * t + i),
    )
    out.y = Math.max(out.y, land.height(out.x, out.z) + 7)
  }
  function update(camera: T.Camera, time: number, rain: number, walking: boolean, limit = count) {
    if (time < previous) startled = -100
    previous = time
    const eye = camera.position
    const distance = eye.distanceTo(roost)
    if (walking && distance < 4 && time - startled > 25) startled = time
    uniforms.ternShade.value = rain < 0.7 && time - startled > 25 ? uniforms.daylight.value : 0
    const activity = uniforms.daylight.value * (1 - T.MathUtils.smoothstep(rain, 0.28, 0.95))
    let near = Infinity,
      visible = 0
    for (let i = 0; i < limit; i++) {
      let size = T.MathUtils.smoothstep(activity, i / (count + 2), (i + 1) / (count + 2))
      if (!size) continue
      let spread = 1
      if (i === 0) {
        if (distance > 65) continue
        const t = Math.max(0, time - startled)
        const flying = t < 25
        const travel = flying ? Math.min(1, t / 14) : 0
        a.copy(roost)
        if (flying) {
          const arc = travel * Math.PI
          a.x -= Math.sin(arc) * 23
          a.z += Math.sin(arc) * 22
          a.y += Math.sin(arc) * 13
          if (t > 6) size *= 1 - T.MathUtils.smoothstep(t, 6, 7)
        } else size *= T.MathUtils.smoothstep(t, 25, 27)
        spread = flying ? T.MathUtils.smoothstep(t, 0, 0.25) : 0
        transform.rotation.set(
          -0.22 * spread,
          -0.86 + 0.16 * Math.sin(time * 1.8) * (1 - spread),
          0.07 * spread,
          'YXZ',
        )
      } else {
        const t = time + i * 0.46
        path(a, i, t)
        if (eye.distanceToSquared(a) > 410 ** 2) continue
        path(b, i, t + 0.25)
        b.sub(a).normalize()
        transform.rotation.set(-Math.asin(b.y), Math.atan2(b.x, b.z), 0.28 * Math.sin(0.23 * time + i), 'YXZ')
        size *= 1.1 + 0.24 * Math.sin(i)
      }
      if (size <= 0) continue
      const d = eye.distanceToSquared(a)
      if (d < near) {
        near = d
        nearest.copy(a)
      }
      const flap = i === 0 ? 1 : T.MathUtils.smoothstep(Math.sin(time * 1.45 + i * 3.4), -0.55, 0.24)
      pose.setXY(visible, time * (20 + 0.31 * i) + i, spread)
      // The inner wing holds a slight dihedral during glides.
      if (flap < 1) pose.setX(visible, Math.asin(T.MathUtils.lerp(0.16, Math.sin(pose.getX(visible)), flap)))
      transform.position.copy(a)
      transform.scale.setScalar(size)
      transform.updateMatrix()
      mesh.setMatrixAt(visible++, transform.matrix)
    }
    mesh.count = visible
    mesh.visible = visible > 0
    mesh.instanceMatrix.needsUpdate = pose.needsUpdate = true
    return near < 85 ** 2 ? nearest : undefined
  }
  return { mesh, update }
}
