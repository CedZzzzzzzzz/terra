import * as T from 'three'
import { instances } from './instances'
import type { Terrain } from './terrain'
import { channel, smooth, radius, spacing, width } from './landform'
import light from './light.glsl?raw'
import grove from './grove.glsl?raw'

const rand = T.MathUtils.seededRandom
const tau = Math.PI * 2

// A curved trunk and arched, folded fronds. The frond shader cuts the gaps
// between leaflets so each crown can share one indexed mesh.
function palmShape() {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = []
  const bend = (t: number) => 2.6 * t - 1.1 * t * t
  for (let i = 0; i <= 12; i++) {
    const t = i / 12,
      radius = 0.13 + 0.1 * (1 - t) + 0.21 * Math.exp(-t * 17)
    for (let j = 0; j <= 8; j++) {
      const a = (tau * j) / 8,
        k = positions.length / 3
      positions.push(bend(t) + radius * Math.cos(a), t * 11 - 0.45, radius * Math.sin(a))
      uvs.push(j / 8, -0.01 - 6 * t)
      if (i && j) indices.push(k - 10, k - 1, k, k - 10, k, k - 9)
    }
  }
  for (let f = 0; f < 17; f++) {
    const a = 2.4 * f + 0.24 * rand(),
      x = Math.cos(a),
      z = Math.sin(a)
    const t = f / 16
    const length = 1.2 + 3.9 * Math.sin(t * 2.38) + rand() * 0.6
    const rise = 5 - 6.2 * t + rand() * 0.7
    for (let i = 0; i <= 8; i++) {
      const u = i / 8,
        span = 0.56 * Math.sin(Math.PI * u) ** 0.59 + 0.015
      const reach = length * u * (1.32 - 0.32 * u)
      for (let j = -1; j <= 1; j++) {
        const k = positions.length / 3
        positions.push(
          1.5 + x * reach - z * j * span,
          10.55 + rise * u + u * (1 - u) * 5.4 - span * Math.abs(j) * 0.57,
          z * reach + x * j * span,
        )
        uvs.push(j, u + 0.001)
        if (i && j > -1) indices.push(k - 4, k - 3, k, k - 4, k, k - 1)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

const palmVertex =
  light +
  `
  varying vec3 pos, shade;
  varying vec2 leaf;
  void main() {
    leaf = uv;
    pos = (instanceMatrix * vec4(position,1.)).xyz;
    #ifdef DRIFTWOOD
      if(walking){
        vec3 wood=position;
        wood.xz*=.93+.13*sin(position.y*23.+position.x*17.);
        wood.x+=.075*sin(position.y*6.);
        wood.y+=.018*sin(23.*position.x+14.*position.z);
        pos = (instanceMatrix * vec4(wood,1.)).xyz;
      }
    #endif
    vec3 base = instanceMatrix[3].xyz;
    vec2 gust = sway(base);
    float bend = max(0.,position.y*.089);
    pos.xz += gust*bend*bend*.57;
    if(uv.y>0.) {
      float ripple = sin(time*2.3 + pos.z*.7 + pos.x*.31);
      pos.xz += gust * uv.y*uv.y*(.8+.48*ripple);
      pos.y += uv.y*uv.y*length(wind)*.55*ripple;
    }
    shade = instanceColor * mix(1.,.68+.32*shadow(pos+sun*1.8),direct);
    vec3 n = normalize(mat3(instanceMatrix)*normal);
    float diffuse = dot(n,sun);
    if(uv.y<0.) shade *= mix(.92,.58+.74*max(0.,diffuse),direct) * (.63+.37*smoothstep(-6.,-1.,uv.y));
    else shade *= mix(.97,.73 + .51*abs(diffuse),direct);
    gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
  }`
const palmFragment =
  light +
  `
  varying vec3 pos, shade;
  varying vec2 leaf;
  uniform sampler2D bark;
  void main(){
    vec3 base;
    if(leaf.y<0.){
      base = texture2D(bark,leaf).rgb * vec3(1.04,.97,.78);
      base *= .9+.1*sin(leaf.y*59.);
      if(walking){
        vec3 grain=texture2D(bark,leaf*vec2(3.,1.6)).rgb;
        base *= .62+grain*.92;
        base *= .77+.42*texture2D(detail,leaf*vec2(.5,1.79)).r;
        base *= .78+.31*shadow(pos+sun*.44);
        #ifdef DRIFTWOOD
          float streak=texture2D(detail,leaf*vec2(.76,.025)).r;
          base=mix(base,vec3(.63,.51,.37),.34)*(.52+.96*streak);
        #endif
      }
    } else {
      float s = abs(leaf.x);
      float t = leaf.y*43. + s*(1.3+2.*leaf.y);
      float fine = fract(t);
      float gap = fract(sin(floor(t)*73.27)*7412.);
      float fade = 1.-smoothstep(40.,170.,length(cameraPosition-pos));
      if(s>.05 && (fine < s*(.11+.42*gap)*fade || s>1.-.51*gap)) discard;
      float rib = .88+.12*sin(fine*6.28)*fade;
      base = mix(vec3(.13,.23,.068),vec3(.46,.59,.175),smoothstep(0.,1.,leaf.y)) * rib;
      base *= 1.-.28*s;
      if(s<.026) base+=vec3(.12,.092,.022);
    }
    gl_FragColor=vec4(haze(finish(base*shade),pos),1.);
  }`

export function plants(land: Terrain, uniforms: Record<string, T.IUniform>) {
  const group = new T.Group()
  const roots: number[] = [],
    colors: number[] = []
  const palmMatrices: T.Matrix4[] = [],
    palmColors: T.Color[] = []
  const transform = new T.Object3D()

  function grow(x: number, z: number, undergrowth: boolean) {
    const h = land.height(x, z)
    if (h < (undergrowth ? 2.65 : 1.7) || h > 245) return
    const river = channel(z)
    if (z > -165 && z < 94 && Math.abs(x - river.x) < river.half + 1) return
    const dx = (land.height(x + 2, z) - land.height(x - 2, z)) / 4
    const dz = (land.height(x, z + 2) - land.height(x, z - 2)) / 4
    const slope = Math.hypot(dx, dz)
    const grove = 0.5 + 0.22 * Math.sin(0.056 * x - 0.073 * z) + 0.23 * Math.sin(0.101 * z + 0.017 * x)
    const bank = h < 7 && slope < 0.52
    if (slope > 1.7 || (slope > 0.7 && rand() < 0.28 * slope)) return
    if (undergrowth && (slope > 0.9 || h < 2.9)) return
    if (!bank && x > 265 && h > 12 && grove < 0.48) return

    const ix = Math.round((x + radius) / spacing),
      iz = Math.round((z + radius) / spacing)
    const ambient = Number(land.relief.image.data![(iz * width + ix) * 4 + 3]) / 255
    const intensity = 0.72 + 0.68 * ambient
    const tint = rand()
    if (!undergrowth && bank && rand() < 0.28 + 0.32 * grove) {
      const k = 0.65 + 0.68 * rand()
      transform.position.set(x, h - 0.15, z)
      transform.rotation.set(0.07 * rand(), rand() * tau, 0.35 * rand() - 0.27)
      transform.scale.set(k, k * (0.78 + 0.54 * rand()), k)
      transform.updateMatrix()
      palmMatrices.push(transform.matrix.clone())
      palmColors.push(
        new T.Color(0.66 + 0.36 * tint, 0.7 + 0.2 * tint, 0.8 + 0.22 * rand()).multiplyScalar(intensity),
      )
      return
    }
    if (!undergrowth && bank && h < 3.5) return
    const variety = Math.floor(rand() * 4)
    const size = undergrowth
      ? 1.4 + rand() * 3.4
      : (8 + rand() * 10 + grove * 6) *
        (0.98 - 0.53 * smooth(0.45, 1.6, slope)) *
        (0.48 + 0.52 * smooth(3, 12, h))
    const offset = undergrowth ? (variety > 1 ? 0.175 : 0.42) : variety === 1 || variety === 2 ? 0.24 : 0.39
    roots.push(x, h + size * offset - 0.24, z, size)
    colors.push(
      intensity * (0.54 + 0.48 * tint),
      intensity * (0.72 + 0.23 * tint),
      intensity * (0.58 + rand() * 0.36),
      variety + (undergrowth ? 4 : 0),
    )
  }
  for (let i = 0; i < 26500; i++) grow(rand() * 1160 - 580, rand() * 940 - 545, false)
  for (let i = 0; i < 19000; i++) grow(rand() * 630 - 315, rand() * 305 - 100, true)
  const geometry = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.attributes.position)
  geometry.setAttribute('uv', quad.attributes.uv)
  // Opaque leaf cutouts write depth. Start at the southern waterfront, near
  // the flight path, so closer crowns hide leaves on the far slopes.
  const order = Array.from({ length: roots.length / 4 }, (_, i) => i * 4)
  order.sort((a, b) => roots[b + 2] - roots[a + 2])
  function ordered(values: number[]) {
    const sorted = new Float32Array(values.length)
    order.forEach((from, i) => {
      for (let j = 0; j < 4; j++) sorted[4 * i + j] = values[from + j]
    })
    return new T.InstancedBufferAttribute(sorted, 4)
  }
  geometry.setAttribute('root', ordered(roots))
  geometry.setAttribute('variation', ordered(colors))
  geometry.instanceCount = roots.length / 4
  const canopy = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      fragmentShader: light + grove,
      vertexShader:
        light +
        `
      attribute vec4 root, variation;
      varying vec2 leaf;
      varying vec3 shade, pos;
      varying float layer;
      void main(){
        vec3 v = cameraPosition-root.xyz;
        float d = length(v);
        float elevation = max(0.,v.y/d);
        bool small = variation.w>=4.;
        layer = small ? 3. : 2.*smoothstep(.145,.95,elevation);
        float size = root.w*(small ? 1.-smoothstep(125.,240.,d) : 1.);
        if(walking){
          float range=length(v.xz);
          size *= small ? smoothstep(12.,21.,range) : smoothstep(19.,35.,range);
        }
        leaf = vec2(mod(variation.w,4.) + .005+.99*uv.x,uv.y);
        float lit = shadow(root.xyz+sun*root.w*.46);
        shade = variation.rgb*cloud(root.xz)*mix(.92,.47+.55*lit,direct);
        shade *= 1.-wetness*.08;
        vec3 right = normalize(vec3(v.z,0.,-v.x));
        vec3 up = normalize(cross(v,right));
        pos = root.xyz + (right*position.x+up*position.y)*size;
        vec2 gust = sway(root.xyz);
        pos.xz += gust * size * (small ? .21 : .061) * uv.y * uv.y;
        pos.y += size*.013*uv.y*length(wind)*sin(time*1.7+root.x*.76+position.x*2.8);
        gl_Position = projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    }),
  )
  canopy.frustumCulled = false
  group.add(canopy)
  const palms = instances(
    palmShape(),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: palmVertex,
      fragmentShader: palmFragment,
      side: T.DoubleSide,
    }),
    palmMatrices,
    palmColors,
    3.2, // Reserve space for swaying frond tips.
  )
  group.add(palms.mesh)
  const logs = strand(group, land, uniforms)
  return { group, palms, logs, canopy }
}

export function driftwood(close = false) {
  const wood = new T.CylinderGeometry(0.095, 0.22, 1, close ? 12 : 9, close ? 10 : 1)
  const uv = wood.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, -uv.getY(i) * 4 - 0.01)
  return wood
}

function strand(group: T.Group, land: Terrain, uniforms: Record<string, T.IUniform>) {
  // Low, wind-bent clumps follow the band of sand above the high-water mark.
  const blades: number[] = []
  for (let i = 0; i < 14; i++) {
    const a = rand() * tau,
      x = 0.18 * Math.cos(a),
      z = 0.18 * Math.sin(a)
    blades.push(
      x - z * 0.19,
      -0.08,
      z + x * 0.19,
      x + z * 0.19,
      -0.08,
      z - x * 0.19,
      2.2 * x,
      0.27 + rand() * 0.52,
      2.2 * z,
    )
  }
  const grass = new T.BufferGeometry()
  grass.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  const grassMaterial = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      light +
      `varying vec3 p; varying float tip;
      void main() {
        tip = position.y;
        p = (instanceMatrix*vec4(position,1.)).xyz;
        if(walking){
          vec2 away=p.xz-cameraPosition.xz;
          float lean=sin(dot(instanceMatrix[3].xz,vec2(5.7,3.1))+position.x*27.);
          p.xz+=vec2(lean,.5*lean)*tip*.19*(1.-smoothstep(3.,10.,length(away)));
          float bend=1.-smoothstep(.1,.85,length(away));
          p.y-=tip*(.39+.31*bend);
          p.xz+=away*bend*tip;
        }
        p.xz += sway(p)*tip*(.51+.19*sin(p.z*3.4+time*3.));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:
      light +
      `varying vec3 p; varying float tip;
      void main(){
        vec3 blade=mix(vec3(.08,.12,.049),vec3(.54,.62,.23),smoothstep(.0,.76,tip));
        gl_FragColor=vec4(haze(blade*mix(.93,.6+.4*shadow(p+vec3(0.,.45,0.)),direct),p),1.);
      }`,
  })
  const clumps = new T.InstancedMesh(grass, grassMaterial, 3800)
  const transform = new T.Object3D()
  let count = 0
  for (let i = 0; i < 1600 && count < 3750; i++) {
    const cx = rand() * 425 - 190,
      cz = rand() * 145
    const y = land.height(cx, cz)
    if (y < 2.5 || y > 5) continue
    for (let j = 0; j < 29; j++) {
      const x = cx + (rand() - 0.5) * 6,
        z = cz + (rand() - 0.5) * 3
      transform.position.set(x, land.height(x, z), z)
      transform.scale.setScalar(0.5 + rand() * 1.16)
      transform.rotation.set(0, rand() * tau, 0)
      transform.updateMatrix()
      clumps.setMatrixAt(count++, transform.matrix)
    }
  }
  clumps.count = count
  group.add(clumps)

  // Driftwood lies along the local slope. Sink the ends slightly into the sand.
  const trunks = new T.InstancedMesh(
    driftwood(),
    new T.ShaderMaterial({
      defines: { DRIFTWOOD: 1 },
      uniforms,
      vertexShader: palmVertex,
      fragmentShader: palmFragment,
    }),
    20,
  )
  const up = new T.Vector3(0, 1, 0)
  let logs = 0
  for (let i = 0; i < 300 && logs < 20; i++) {
    const x = rand() * 455 - 198,
      z = rand() * 115 + 32
    const y = land.height(x, z)
    if (y < 0.74 || y > 2.32) continue
    const dx = 1.2 + rand() * 2.4,
      dz = rand() * 2.6 - 1.3
    const start = new T.Vector3(x - dx, land.height(x - dx, z - dz), z - dz)
    const end = new T.Vector3(x + dx, land.height(x + dx, z + dz), z + dz)
    transform.position.lerpVectors(start, end, 0.5)
    transform.position.y += 0.065
    transform.scale.set(1, start.distanceTo(end), 1)
    transform.quaternion.setFromUnitVectors(up, end.sub(start).normalize())
    transform.updateMatrix()
    trunks.setMatrixAt(logs, transform.matrix)
    trunks.setColorAt(logs++, new T.Color(1.3, 1.19, 1.2))
  }
  trunks.count = logs
  group.add(trunks)
  return trunks
}
