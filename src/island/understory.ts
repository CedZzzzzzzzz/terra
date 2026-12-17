import * as T from 'three'
import type { landscape } from './landscape'
import light from './light.glsl?raw'
import { treeScale } from './landform'

// Two shared meshes fill the space under the aerial canopy. The crown atlas
// wraps intersecting branch fans while the low plants have folded leaf blades.
function plant(small: boolean) {
  const vertices: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  function strip(left: T.Vector3, right: T.Vector3, v: number, start: boolean) {
    const i = vertices.length / 3
    vertices.push(...left.toArray(), ...right.toArray())
    uv.push(0, v, 1, v)
    if (!start) indices.push(i - 2, i - 1, i, i - 1, i + 1, i)
  }
  function branch(start: T.Vector3, end: T.Vector3, r: number, tip: number) {
    const direction = end.clone().sub(start).normalize()
    const side = new T.Vector3(0, 0, 1).cross(direction).normalize()
    const up = new T.Vector3().crossVectors(direction, side)
    for (let j = 0; j <= 8; j++) {
      const a = (j * Math.PI) / 4
      const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
      strip(start.clone().addScaledVector(d, r), end.clone().addScaledVector(d, tip), -1 - j / 8, j === 0)
    }
  }
  if (!small) {
    // Subdivide the trunk to carry a root flare and a gentle lean.
    for (let j = 0; j <= 14; j++) {
      const a = (j * Math.PI) / 7
      for (let k = 0; k <= 9; k++) {
        const t = k / 9
        const r = (0.024 - t * 0.011 + 0.022 * Math.exp(-t * 12)) * (1 + 0.11 * Math.cos(5 * a))
        const i = vertices.length / 3
        vertices.push(r * Math.cos(a), -0.09 + t * 0.62, r * Math.sin(a))
        uv.push(t, -1 - j / 14)
        if (k && j) indices.push(i - 11, i - 10, i, i - 11, i, i - 1)
      }
    }
    for (let j = 0; j < 10; j++) {
      const a = j * 2.4
      const tip = new T.Vector3(0.26 * Math.cos(a), 0.45 + 0.028 * j, 0.26 * Math.sin(a))
      branch(new T.Vector3(0, 0.22 + 0.026 * j, 0), tip, 0.013, 0.004)
      if (j < 5)
        branch(
          new T.Vector3(0, 0.07, 0),
          new T.Vector3(0.081 * Math.cos(a), -0.19, 0.081 * Math.sin(a)),
          0.019,
          0.005,
        )
      for (let k = 0; k < 3; k++) {
        const m = a + k * 2.09
        const side = new T.Vector3(Math.cos(m), 0, Math.sin(m))
        const up = new T.Vector3(-Math.sin(m), k === 0 ? 0.26 : 1.2, Math.cos(m)).normalize()
        for (let l = 0; l <= 2; l++) {
          const c = tip.clone().addScaledVector(up, (l - 1) * 0.22)
          if (l === 1) c.y += 0.065
          strip(
            c.clone().addScaledVector(side, -0.24),
            c.clone().addScaledVector(side, 0.24),
            l * 0.5,
            l === 0,
          )
        }
      }
    }
  } else {
    for (let j = 0; j < 12; j++) {
      const a = j * 2.4
      const dir = new T.Vector3(Math.cos(a), 0, Math.sin(a))
      const side = new T.Vector3(-dir.z, 0, dir.x)
      for (let k = 0; k <= 6; k++) {
        const t = k / 6
        const mid = dir.clone().multiplyScalar((0.36 - 0.018 * j) * t)
        mid.y = -0.035 + (0.46 + j * 0.012) * t - 0.34 * t * t
        const w = 0.048 * Math.sin(Math.PI * t) ** 0.71
        strip(mid.clone().addScaledVector(side, -w), mid.clone().addScaledVector(side, w), t, k === 0)
      }
    }
  }
  const geometry = new T.InstancedBufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function understory(world: Awaited<ReturnType<typeof landscape>>) {
  const group = new T.Group()
  const { root, variation } = world.canopy.geometry.attributes
  const last = new T.Vector3(Infinity, 0, 0)
  // A small patch of contact shade follows the player. Snap its origin to
  // texels so the shadows stay still when the patch is refreshed.
  const pixels = new Uint8Array(512 * 512)
  const contacts = new T.DataTexture(pixels, 512, 512, T.RedFormat)
  contacts.minFilter = contacts.magFilter = T.LinearFilter
  world.uniforms.contacts.value = contacts
  const center = world.uniforms.contactCenter.value
  function shade(x: number, z: number, radius: number) {
    const u = (x - center.x) * 8 + 255.5
    const v = (z - center.y) * 8 + 255.5
    const r = radius * 8
    if (u < -r || v < -r || u > 511 + r || v > 511 + r) return
    for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(511, v + r); j++) {
      for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(511, u + r); i++) {
        const a = 1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r)
        const k = j * 512 + i
        if (a > 0) pixels[k] = Math.max(pixels[k], 255 * a * a)
      }
    }
  }
  function batch(small: boolean) {
    const geometry = plant(small)
    const bases = new T.InstancedBufferAttribute(new Float32Array(root.count * 4), 4)
    geometry.setAttribute('base', bases)
    const material = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: world.uniforms,
      defines: small ? { SHRUB: 1 } : {},
      vertexShader:
        light +
        `
      attribute vec4 base;
      varying vec3 p;
      varying vec2 tex;
      varying float lit,seed;
      void main(){
        seed=fract(base.x*.782+base.z*.486);
        float angle=seed*6.283;
        mat2 rotate=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        vec3 offset=position;
        offset.xz=rotate*offset.xz;
        float d=distance(cameraPosition.xz,base.xz);
        float size=base.w;
        #ifdef SHRUB
          size*=1.-smoothstep(12.,21.,d);
          offset.xz += .24*sway(base.xyz)*max(0.,offset.y);
          vec2 away=base.xz-cameraPosition.xz;
          offset.xz += away*.48*max(0.,offset.y)*(1.-smoothstep(.32,1.42,d));
        #else
          size*=1.-smoothstep(28.,43.,d);
          float rootFlare=(1.-smoothstep(0.,.21,offset.y))*(1.-smoothstep(8.,20.,d));
          offset.xz *= 1.+rootFlare*.18*sin(angle*3.+position.x*71.);
          offset.xz += vec2(sin(11.*offset.y+angle)-sin(angle),cos(15.*offset.y)-1.)*.017*smoothstep(.035,.22,length(position.xz));
          offset.xz += vec2(cos(angle),sin(angle))*.023*sin(7.*offset.y)*smoothstep(.04,.29,offset.y);
          offset.y *= .86+seed*.28;
          offset.xz += sway(base.xyz)*.047*pow(max(0.,offset.y),2.);
        #endif
        p=base.xyz+offset*size;
        vec3 n=normal;
        n.xz=rotate*n.xz;
        lit=.58+.26*abs(dot(n,sun))+.29*shadow(p+sun*.5)*direct;
        tex=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        light +
        `
      uniform sampler2D grove, bark;
      varying vec3 p;
      varying vec2 tex;
      varying float lit,seed;
      void main(){
        vec3 c;
        #ifdef SHRUB
          float rib=abs(tex.x-.5);
          float vein=sin(100.*(tex.y-rib*.34));
          c=mix(vec3(.046,.154,.073),vec3(.32,.465,.13),seed)*(.46+tex.y*.66);
          c*=1.-rib*.48+.065*vein;
          c+=vec3(.14,.13,.05)*(1.-smoothstep(.002,.028,rib));
        #else
          if(tex.y<0.){
            vec2 coord=vec2(tex.y+seed,tex.x*(3.5+seed)+seed);
            float ridges=texture2D(detail,coord*vec2(.86,.026)).r;
            c=texture2D(bark,coord+.042*ridges).rgb*vec3(.74,.70,.57);
            float grooves=texture2D(detail,coord*vec2(2.8,.08)).r;
            c*= (.44+1.04*ridges)*(.68+.48*seed)*(.6+.79*grooves);
            c+=vec3(.03,.06,.012)*smoothstep(.24,.65,texture2D(detail,p.xz*.085).r);
          }else{
            vec4 leaves=texture2D(grove,(vec2(floor(seed*4.),1.)+.007+.986*tex)*.25);
            if(leaves.a<.38)discard;
            c=leaves.rgb*mix(vec3(.67,.88,.78),vec3(.91,1.,.64),seed);
          }
        #endif
        gl_FragColor=vec4(haze(finish(c*lit*(1.-.1*wetness)),p),1.);
      }`,
    })
    const mesh = new T.Mesh(geometry, material)
    // Write near foliage depth before shading the distant forest and ground.
    mesh.renderOrder = -0.5
    mesh.frustumCulled = false
    group.add(mesh)
    return { bases, geometry }
  }
  const trees = batch(false),
    plants = batch(true)
  const nearby: number[] = []
  const distances = new Float32Array(root.count)
  const log = new T.Matrix4()
  world.scene.add(group)
  function update(eye: T.Vector3) {
    group.visible = true
    if (last.distanceToSquared(eye) < 16) return
    last.copy(eye)
    center.set(Math.round(eye.x), Math.round(eye.z))
    pixels.fill(0)
    for (const { elements: e } of world.palms.transforms) shade(e[12], e[14], 0.83)
    for (const { elements: e } of world.stones.transforms) {
      if (Math.abs(e[12] - eye.x) > 36 || Math.abs(e[14] - eye.z) > 36) continue
      shade(e[12], e[14], Math.hypot(e[0], e[1], e[2]) * 1.42)
    }
    for (let i = 0; i < world.logs.count; i++) {
      world.logs.getMatrixAt(i, log)
      const e = log.elements
      for (let t = -0.5; t <= 0.5; t += 0.05) shade(e[12] + t * e[4], e[14] + t * e[6], 0.46 - 0.22 * t)
    }
    trees.geometry.instanceCount = plants.geometry.instanceCount = 0
    nearby.length = 0
    for (let i = 0; i < root.count; i++) {
      const d = (root.getX(i) - eye.x) ** 2 + (root.getZ(i) - eye.z) ** 2
      if (d > (variation.getW(i) >= 4 ? 26 ** 2 : 48 ** 2)) continue
      distances[i] = d
      nearby.push(i)
    }
    nearby.sort((a, b) => distances[a] - distances[b])
    for (const i of nearby) {
      const x = root.getX(i),
        z = root.getZ(i)
      const small = variation.getW(i) >= 4
      const scale = small ? 1 : treeScale(x, z)
      const { geometry, bases } = small || scale < 0.25 ? plants : trees
      shade(x, z, root.getW(i) * scale * (small ? 0.34 : 0.085))
      bases.setXYZW(geometry.instanceCount++, x, world.land.height(x, z), z, root.getW(i) * scale)
    }
    contacts.needsUpdate = true
    for (const { bases, geometry } of [trees, plants]) {
      bases.clearUpdateRanges()
      bases.addUpdateRange(0, geometry.instanceCount * 4)
      bases.needsUpdate = true
    }
  }
  function shelter(eye: T.Vector3) {
    const { bases, geometry } = trees
    let cover = 0
    for (let i = 0; i < geometry.instanceCount; i++) {
      const w = bases.getW(i)
      if (bases.getY(i) + w * 0.57 < eye.y) continue
      const d = (bases.getX(i) - eye.x) ** 2 + (bases.getZ(i) - eye.z) ** 2
      cover += Math.max(0, 1 - d / (w * w * 0.135))
    }
    return Math.min(1, cover)
  }
  return { group, update, shelter }
}
