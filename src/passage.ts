import * as T from 'three'

const { smoothstep, lerp } = T.MathUtils

// The planet and island use different units. Only change scenes inside the
// opaque centre of the cloud layer. Both directions use the same air column.
export const crossing = 0.44

export function passage(volume: string) {
  const camera = new T.PerspectiveCamera()
  const island = new T.PerspectiveCamera(48, 1, 0.65, 7000)
  const aim = new T.Vector3()
  const east = new T.Vector3()
  const high = new T.Vector3(790, 910, 1740)
  const offshore = new T.Vector3(515, 215, 1100)
  const shore = new T.Vector3(220, 117, 454)

  function approach(orbit: T.PerspectiveCamera, progress: number) {
    camera.copy(orbit)
    const t = smoothstep(progress, 0, crossing)
    camera.position.setLength(1 + lerp(orbit.position.length() - 1, 0.085, t))
    if (camera.view) camera.view.offsetX *= 1 - t
    camera.fov = lerp(orbit.fov, 49, t)
    // Move round the sphere as we pitch up. The central ray still meets
    // the chosen location even when the horizon enters the frame.
    const distance = camera.position.length()
    const tilt = (Math.asin(1 / distance) - 0.23) * Math.sin(Math.PI * t) + 0.1 * t
    const arc = Math.asin(distance * Math.sin(tilt)) - tilt
    east.set(1, 0, 0).applyQuaternion(camera.quaternion)
    camera.position.applyAxisAngle(east, arc)
    camera.rotateX(arc + tilt)
    camera.rotateZ(-0.055 * Math.sin(Math.PI * t))
    camera.updateProjectionMatrix()
    return camera
  }

  function coast(progress: number, departure?: T.PerspectiveCamera) {
    const t = smoothstep(progress, crossing, 1)
    const aspect = innerWidth / innerHeight
    const end = departure?.position ?? shore
    island.aspect = aspect
    island.fov = lerp(61, departure?.fov ?? Math.min(85, 48 / Math.min(1, Math.sqrt(aspect))), t)
    // Rise vertically first on departure, even from inside the forest.
    island.position.lerpVectors(high, departure ? end : offshore, t)
    if (departure) {
      island.position.y = end.y + (high.y - end.y) * (1 - t ** 1.65)
      island.position.x = lerp(high.x, end.x, smoothstep(t, 0, 0.84))
      island.position.z = lerp(high.z, end.z, smoothstep(t, 0, 0.84))
    } else {
      aim.lerpVectors(offshore, shore, t)
      island.position.lerp(aim, t)
    }
    aim.set(-103 * t, lerp(5, 49, t), lerp(180, 5, t))
    island.lookAt(aim)
    island.rotateZ(0.042 * Math.sin(Math.PI * t))
    if (departure) island.quaternion.slerp(departure.quaternion, smoothstep(t, 0.6, 1))
    island.updateProjectionMatrix()
    return island
  }

  // Only the ray-marched cloud buffer is downsampled. The two worlds render
  // at the user's normal drawing-buffer resolution throughout the flight.
  const field = new T.Data3DTexture(
    Uint8Array.from({ length: 64 ** 3 }, () => Math.random() * 255),
    64,
    64,
    64,
  )
  field.format = T.RedFormat
  field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping
  field.minFilter = field.magFilter = T.LinearFilter
  field.needsUpdate = true
  const buffer = new T.WebGLRenderTarget(512, 288, { depthBuffer: false })
  const uniforms = {
    vapor: { value: field },
    aspect: { value: 1 },
    progress: { value: 0 },
    drift: { value: 0 },
  }
  const screen = new T.PlaneGeometry(2, 2)
  const vertexShader = 'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}'
  const clouds = new T.Mesh(screen, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: volume }))
  const composite = new T.Mesh(
    screen,
    new T.ShaderMaterial({
      vertexShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { layer: { value: buffer.texture } },
      fragmentShader:
        'varying vec2 coord;uniform sampler2D layer;void main(){gl_FragColor=texture2D(layer,coord);}',
    }),
  )
  clouds.frustumCulled = composite.frustumCulled = false
  function draw(renderer: T.WebGLRenderer, progress: number, dt: number) {
    if (progress <= 0.12 || progress >= 0.78) return
    const aspect = innerWidth / innerHeight
    buffer.setSize(aspect >= 1 ? 512 : 288, aspect >= 1 ? 288 : 512)
    uniforms.aspect.value = aspect
    uniforms.progress.value = progress
    uniforms.drift.value += dt
    renderer.setRenderTarget(buffer)
    renderer.render(clouds, camera)
    renderer.setRenderTarget(null)
    renderer.autoClear = false
    renderer.render(composite, camera)
    renderer.autoClear = true
  }
  return { approach, coast, draw }
}
