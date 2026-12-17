import * as T from 'three'
import { solarDirection, type Environment } from './environment'
import { loadTerrain } from './terrain'
import { plants } from './plants'
import { rocks } from './rocks'
import { river } from './river'
import { graphics } from './quality'
import { birds } from './birds'
import { rainfall } from './rain'
import light from './light.glsl?raw'
import ground from './ground.glsl?raw'
import water from './sea.glsl?raw'

const surface = `
  varying vec3 point, worldNormal;
  void main(){
    point = position;
    worldNormal = normal;
    #ifdef USE_INSTANCING
      point = (instanceMatrix * vec4(position,1.)).xyz;
      mat3 basis = mat3(instanceMatrix);
      worldNormal = basis * (normal / vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2])));
    #endif
    gl_Position = projectionMatrix * viewMatrix * vec4(point,1.);
  }`

const nextFrame = () => new Promise(requestAnimationFrame)

// Tileable multi-scale noise. The two derivatives are the ripple normal.
async function detailTexture() {
  const n = 512
  const pixels = new Uint8Array(n * n * 4)
  const values = new Float32Array(n * n)
  const field = new Float32Array(n * n)
  const at = (x: number, y: number) => (x & 511) + n * (y & 511)
  for (let scale = 128; scale >= 2; scale /= 2) {
    if (scale === 32 || scale === 4) await nextFrame()
    for (let i = 0; i < field.length; i++) field[i] = T.MathUtils.seededRandom() - 0.5
    const weight = (scale / 128) ** 0.54 * 0.56
    for (let i = 0; i < values.length; i++) {
      const x = i % n,
        y = Math.floor(i / n)
      const a = x - (x % scale),
        b = y - (y % scale)
      const u = T.MathUtils.smoothstep(x - a, 0, scale)
      const v = T.MathUtils.smoothstep(y - b, 0, scale)
      const top = T.MathUtils.lerp(field[at(a, b)], field[at(a + scale, b)], u)
      const bottom = T.MathUtils.lerp(field[at(a, b + scale)], field[at(a + scale, b + scale)], u)
      values[i] += T.MathUtils.lerp(top, bottom, v) * weight
    }
  }
  for (let i = 0; i < values.length; i++) {
    const x = i % n,
      y = Math.floor(i / n)
    pixels[4 * i] = T.MathUtils.clamp(128 + 255 * values[i], 0, 255)
    pixels[4 * i + 1] = T.MathUtils.clamp(128 + 1420 * (values[at(x + 2, y)] - values[at(x - 2, y)]), 0, 255)
    pixels[4 * i + 2] = T.MathUtils.clamp(128 + 1420 * (values[at(x, y + 2)] - values[at(x, y - 2)]), 0, 255)
    pixels[4 * i + 3] = 255
  }
  const texture = new T.DataTexture(pixels, n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

export async function landscape() {
  const loader = new T.ImageBitmapLoader()
  loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })
  async function texture(name: string) {
    const map = new T.Texture(await loader.loadAsync('island/' + name + '.webp'))
    map.needsUpdate = true
    map.wrapS = map.wrapT = T.RepeatWrapping
    // Projected terrain already blends multiple samples. Reserve extra filtering
    // for the canopy cutouts, bark and panorama.
    if (name === 'grove' || name === 'bark' || name === 'sky') map.anisotropy = 2
    return { value: map }
  }
  const [land, rockMap, rockNR, sandMap, sandNR, floorMap, floorNR, skyMap, grove, bark, strata, strataN] =
    await Promise.all([
      loadTerrain(),
      ...[
        'rock',
        'rock-nr',
        'sand',
        'sand-nr',
        'floor',
        'floor-nr',
        'sky',
        'grove',
        'bark',
        'strata',
        'strata-normal',
      ].map(texture),
    ])
  T.MathUtils.seededRandom(421)
  const scene = new T.Scene()
  const clock = { value: 0 }
  const lightDirection = new T.Vector3()
  const sun = new T.OrthographicCamera(-720, 720, 720, -720, 2, 2600)
  const sunMatrix = new T.Matrix4()
  const uniforms = {
    sun: { value: lightDirection },
    solar: { value: new T.Vector3() },
    sunMatrix: { value: sunMatrix },
    treetops: { value: null as T.DepthTexture | null },
    daylight: { value: 1 },
    sunset: { value: 0 },
    direct: { value: 1 },
    tint: { value: new T.Vector3() },
    beam: { value: new T.Vector3() },
    cover: { value: 0 },
    walking: { value: false },
    ternShade: { value: 0 },
    prints: { value: Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, -30)) },
    contacts: { value: null as T.DataTexture | null },
    contactCenter: { value: new T.Vector2() },
    shelter: { value: 0 },
    wake: { value: new T.Vector3(0, 0, -10) },
    wetness: { value: 0 },
    rain: { value: 0 },
    wind: { value: new T.Vector2() },
    drift: { value: new T.Vector2() },
    time: clock,
    rockMap,
    rockNR,
    sandMap,
    sandNR,
    floorMap,
    floorNR,
    skyMap,
    grove,
    bark,
    strata,
    strataN,
    detail: { value: await detailTexture() },
    relief: { value: land.relief },
  }
  await nextFrame()
  const { group: forest, palms, logs, canopy } = plants(land, uniforms)
  scene.add(forest)
  // The ground samples only depth. Keep the unused color attachment single-channel.
  const shadows = new T.WebGLRenderTarget(3072, 3072, { format: T.RedFormat })
  const depth = new T.DepthTexture(3072, 3072)
  depth.compareFunction = T.LessEqualCompare
  depth.minFilter = depth.magFilter = T.LinearFilter
  shadows.depthTexture = depth
  const shadowDirection = new T.Vector3()
  let sinceShadow = 0
  const groundMaterial = new T.ShaderMaterial({
    uniforms,
    vertexShader: surface,
    fragmentShader: light + ground,
  })
  await nextFrame()
  const island = new T.Mesh(await land.grid(1), groundMaterial)
  await nextFrame()
  const distant = new T.Mesh(await land.grid(2), groundMaterial)
  await nextFrame()
  // Fill depth first so hidden slopes and leaves skip the expensive fragment shaders.
  const ridgeDepth = new T.Mesh(
    island.geometry,
    new T.ShaderMaterial({
      vertexShader: surface,
      fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
      colorWrite: false,
    }),
  )
  ridgeDepth.renderOrder = -1
  const mountain = new T.Mesh(island.geometry, ridgeDepth.material)
  mountain.renderOrder = -1
  forest.add(mountain)
  const stones = rocks(land, groundMaterial)
  scene.add(ridgeDepth, island, distant, stones.mesh, river(uniforms))

  const dome = new T.Mesh(
    new T.SphereGeometry(5200, 64, 32),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      defines: { SKY_DOME: 1 },
      depthWrite: false,
      vertexShader: `varying vec3 dir;
      void main(){
        dir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
      }`,
      fragmentShader:
        light +
        `varying vec3 dir;
      void main(){
        vec3 ray = normalize(dir);
        // Rays hitting sea level before 5.5 km are covered by water or land.
        // Keep the sky beyond that point, including the entire horizon.
        if (ray.y * 5500. < -cameraPosition.y - 2.) {
          vec2 hit = cameraPosition.xz - ray.xz * (cameraPosition.y / ray.y);
          if (altitude(field(hit)) < -18.) discard;
        }
        gl_FragColor = vec4(skyDome(ray),1.);
      }`,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 5
  scene.add(dome)

  // Only a decimated copy of the coastline is needed for the rippled reflection.
  const reflected = new T.Scene()
  reflected.add(
    new T.Mesh(
      await land.grid(4),
      new T.ShaderMaterial({
        uniforms,
        vertexShader: surface,
        side: T.DoubleSide,
        fragmentShader:
          light +
          `varying vec3 point,worldNormal;
    void main(){
      if(point.y<0.)discard;
      float lightness = .48 + .65*max(0.,dot(sun,normalize(worldNormal)))*field(point.xz).b;
      vec3 c = mix(vec3(.38,.37,.35),vec3(.1,.23,.125),smoothstep(.38,.68,worldNormal.y));
      gl_FragColor=vec4(c*lightness,1.);
    }`,
      }),
    ),
  )
  const mirror = new T.WebGLRenderTarget(512, 320)
  const virtual = new T.PerspectiveCamera()
  const view = new T.Frustum()
  const viewMatrix = new T.Matrix4()
  const vp = new T.Matrix4()
  const target = new T.Vector3()
  // Concentrate vertices in the lagoon. Swells flatten into the distant ocean.
  const ocean = new T.PlaneGeometry(2, 2, 180, 160).rotateX(-Math.PI / 2)
  ocean.deleteAttribute('normal')
  ocean.deleteAttribute('uv')
  const grid = ocean.attributes.position
  const spread = (t: number) => 204 * t + 12000 * t ** 15
  for (let i = 0; i < grid.count; i++) grid.setXYZ(i, spread(grid.getX(i)), 0, 142 + spread(grid.getZ(i)))
  const sea = new T.Mesh(
    ocean,
    new T.ShaderMaterial({
      uniforms: { ...uniforms, mirror: { value: mirror.texture }, mirrorMatrix: { value: vp } },
      transparent: true,
      depthWrite: false,
      fragmentShader: light + water,
      vertexShader:
        light +
        `
      varying vec3 point;
      varying float waterLight;
      void main(){
        point=position;
        float wave=sin(position.z*.67-position.x*.23+time*1.72)+.52*sin(position.x*.56+position.z*.42+time*1.19);
        float strength=length(wind);
        float swell=sin(dot(point.xz,normalize(wind))*.19-time*1.73)+.5*sin(point.x*.17+point.z*.29-time*2.);
        float shoal=smoothstep(.2,4.,-altitude(field(point.xz)));
        point.y=(.069*wave*(.61+strength*1.3)+.52*swell*strength*strength*shoal)
          *(1.-smoothstep(150.,370.,length(position.xz-vec2(0.,142.))));
        waterLight=mix(1.,.66+.34*shadow(point+vec3(0.,.7,0.)),direct);
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    }),
  )
  sea.renderOrder = 1
  const shower = rainfall(uniforms)
  const quality = graphics()
  const flock = birds(land, uniforms)
  let caller: T.Vector3 | undefined
  scene.add(sea, shower, flock.mesh)
  // Keep the screen-filling tour shaders free of ground-level texture work.
  // Three caches both programs after the first trip down to the beach.
  const surfaces = [groundMaterial, stones.mesh.material, sea.material]
  function setAerial(aerial: boolean) {
    for (const material of surfaces) {
      material.defines.AERIAL = aerial
      material.needsUpdate = true
    }
  }

  async function prepare(renderer: T.WebGLRenderer, camera: T.Camera) {
    // Offscreen passes use a different output colour space. Restore the canvas
    // before yielding so an orbit frame never goes into a shadow map.
    renderer.setRenderTarget(shadows)
    const shadowPrograms = renderer.compileAsync(forest, sun)
    renderer.setRenderTarget(mirror)
    const reflectionPrograms = renderer.compileAsync(reflected, virtual)
    renderer.setRenderTarget(null)
    setAerial(false)
    const groundPrograms = renderer.compileAsync(scene, camera)
    for (const map of [skyMap, grove, rockMap, rockNR, sandMap, sandNR, floorMap, floorNR, bark, strata, strataN,
      uniforms.detail, uniforms.relief]) {
      await nextFrame()
      renderer.initTexture(map.value)
    }
    await Promise.all([shadowPrograms, reflectionPrograms, groundPrograms])
    setAerial(true)
    await renderer.compileAsync(scene, camera)
  }

  function render(
    renderer: T.WebGLRenderer,
    camera: T.PerspectiveCamera,
    time: number,
    env: Environment,
    dt: number,
    walking = false,
  ) {
    const settings = quality()
    if (shadows.width !== settings.shadow) {
      shadows.setSize(settings.shadow, settings.shadow)
      mirror.setSize(settings.mirror, (settings.mirror * 5) / 8)
      shower.geometry.instanceCount = settings.drops
      uniforms.treetops.value = null
    }
    const { cloud, hour, rain, wind, wet } = env
    const { smoothstep } = T.MathUtils
    solarDirection(hour, lightDirection)
    uniforms.solar.value.copy(lightDirection)
    const elevation = lightDirection.y
    const day = smoothstep(elevation, -0.2, 0.14)
    const gold =
      smoothstep(elevation, -0.17, 0.04) * (1 - smoothstep(elevation, 0.08, 0.53)) * (1 - cloud * cloud)
    // The moon takes over as the directional source in the dark.
    if (elevation < 0) lightDirection.negate()
    const diffuse = 1 - 0.29 * cloud * cloud - rain * 0.1
    uniforms.daylight.value = day
    uniforms.sunset.value = gold
    uniforms.direct.value = smoothstep(Math.abs(elevation), 0.015, 0.18) * (1 - 0.92 * cloud * cloud)
    uniforms.tint.value
      .set(
        0.185 + 0.815 * day + 0.14 * gold,
        0.291 + 0.709 * day - 0.105 * gold,
        0.48 + 0.52 * day - 0.27 * gold,
      )
      .multiplyScalar(diffuse)
    uniforms.beam.value.set(1.17 + 0.42 * gold, 1.045 - gold * 0.14, 0.86 - gold * 0.4)
    uniforms.cover.value = cloud
    uniforms.rain.value = rain
    shower.visible = rain > 0.008
    uniforms.wetness.value = wet
    const angle = -0.38 + 0.23 * Math.sin(time * 0.087) + wind * 0.95
    uniforms.wind.value.set(Math.cos(angle) * wind, Math.sin(angle) * wind)
    if (time === 0) uniforms.drift.value.set(0, 0)
    uniforms.drift.value.addScaledVector(uniforms.wind.value, Math.max(0, time - clock.value) * 0.003)
    clock.value = time

    if (uniforms.walking.value !== walking) setAerial(!walking)
    // Reuse the full-resolution map between changes of about half a degree.
    // Limit redraws while the clock is scrubbed, then settle on the final angle.
    sinceShadow += dt
    const moved = shadowDirection.distanceToSquared(lightDirection)
    if (!uniforms.treetops.value || (moved > 0.00008 && sinceShadow >= 0.12)) {
      shadowDirection.copy(lightDirection)
      sun.position.copy(lightDirection).multiplyScalar(1500)
      sun.lookAt(0, 0, 0)
      sun.updateMatrixWorld()
      sunMatrix.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
      palms.show()
      mountain.visible = true
      uniforms.treetops.value = null
      uniforms.walking.value = false
      renderer.setRenderTarget(shadows)
      renderer.render(forest, sun)
      mountain.visible = false
      uniforms.treetops.value = depth
      sinceShadow = 0
    }
    uniforms.walking.value = walking
    distant.visible = camera.position.y > 400
    island.visible = !distant.visible
    ridgeDepth.visible = camera.position.y < 40 && land.height(camera.position.x, camera.position.z) > 0
    virtual.position.copy(camera.position)
    virtual.position.y *= -1
    camera.getWorldDirection(target).add(camera.position)
    view.setFromProjectionMatrix(
      viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    palms.show(view)
    stones.show(view)
    target.y *= -1
    virtual.lookAt(target)
    virtual.projectionMatrix.copy(camera.projectionMatrix)
    renderer.setRenderTarget(mirror)
    renderer.setClearColor(0, 0)
    renderer.render(reflected, virtual)
    vp.multiplyMatrices(virtual.projectionMatrix, virtual.matrixWorldInverse)
    renderer.setRenderTarget(null)
    renderer.setClearColor(0x030509, 1)
    caller = flock.update(camera, time, rain, walking, settings.birds)
    renderer.render(scene, camera)
  }
  return {
    land,
    palms,
    logs,
    canopy,
    stones,
    scene,
    uniforms,
    prepare,
    render,
    daylight: uniforms.daylight,
    get caller() {
      return caller
    },
    resetShadows: () => {
      uniforms.treetops.value = null
    },
  }
}
