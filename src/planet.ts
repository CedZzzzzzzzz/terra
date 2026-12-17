import * as THREE from 'three'
import surfaceShader from './planet.glsl?raw'
import atmosphereShader from './atmosphere.glsl?raw'

const vertexShader = `
  varying vec2 mapUV;
  varying vec3 point;
  varying vec3 localNormal;
  void main() {
    mapUV = uv;
    localNormal = normal;
    point = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`

const loader = new THREE.ImageBitmapLoader()
loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })

async function loadMap(name: string) {
  const image = await loader.loadAsync('maps/' + name)
  const map = new THREE.Texture(image)
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  if (name.startsWith('day')) map.colorSpace = THREE.SRGBColorSpace
  if (name.startsWith('lights') || name.startsWith('clouds')) map.format = THREE.RedFormat
  map.needsUpdate = true
  return map
}

export async function createPlanet(renderer: THREE.WebGLRenderer) {
  const [ground, relief, clouds, lights, sky] = await Promise.all([
    loadMap('day.webp'), loadMap('relief.webp'), loadMap('clouds.jpg'),
    loadMap('lights.jpg'), loadMap('sky.jpg'),
  ])

  const scene = new THREE.Scene()
  const uniforms = {
    ground: { value: ground },
    relief: { value: relief },
    clouds: { value: clouds },
    lights: { value: lights },
    sun: { value: new THREE.Vector3(-0.93, 0.47, 0.035).normalize() },
    time: { value: 0 },
    showAir: { value: true },
    showClouds: { value: true },
    showLights: { value: true },
  }
  const sphere = new THREE.SphereGeometry(1, 256, 128)
  const earth = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader: surfaceShader,
  }))
  earth.rotation.order = 'ZXY'
  earth.rotation.x = THREE.MathUtils.degToRad(32)
  earth.rotation.z = THREE.MathUtils.degToRad(-20)
  const atmosphere = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
    uniforms: { sun: uniforms.sun },
    vertexShader, fragmentShader: atmosphereShader,
    side: THREE.BackSide,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  atmosphere.scale.setScalar(1.48)
  const background = new THREE.Mesh(new THREE.SphereGeometry(65, 96, 48), new THREE.ShaderMaterial({
    uniforms: { sky: { value: sky } },
    vertexShader,
    fragmentShader: `
      varying vec2 mapUV;
      uniform sampler2D sky;
      void main() {
        vec3 stars = texture2D(sky, mapUV, 1.6).rgb;
        gl_FragColor = vec4(min(stars, 0.052) * vec3(0.39, 0.53, 0.70), 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
  }))
  background.rotation.order = 'ZXY'
  background.rotation.set(0.04, -1.33, 0.47)
  const stars = createStars()
  scene.add(earth, atmosphere, background, stars)

  // Give the atlas and immediate trips priority. Resume at the interrupted
  // map on return, without downloading completed upgrades again.
  const upgrades = [
    [uniforms.ground, 'day-8k.jpg'],
    [uniforms.lights, 'lights-6k.jpg'],
    [uniforms.clouds, 'clouds-6k.jpg'],
  ] as const
  let next = 0
  let timer = 0
  function refine(enabled: boolean, invalidate: () => void) {
    if (!enabled) {
      clearTimeout(timer)
      timer = 0
      loader.abort()
      return
    }
    if (renderer.capabilities.maxTextureSize < 8192 || Math.min(innerWidth, innerHeight) < 540 || innerWidth <= 700) return
    const attempt = timer = window.setTimeout(async () => {
      while (next < upgrades.length) {
        const [slot, file] = upgrades[next]
        try {
          const map = await loadMap(file)
          if (timer !== attempt) return map.image.close()
          renderer.initTexture(map)
          slot.value.image.close()
          slot.value.dispose()
          slot.value = map
          invalidate()
        } catch {
          if (timer !== attempt) return
          console.warn('Using preview texture for', file)
        }
        next++
      }
    }, 2000)
  }

  const sunlight = uniforms.sun.value.clone()
  const daylight = new THREE.Vector3()
  function update(time: number, camera: THREE.Camera, approach = 0) {
    uniforms.sun.value.copy(sunlight)
    if (approach > 0) {
      // Accelerate the light toward local afternoon as the scale changes.
      daylight.set(-.65, .46, .72).applyQuaternion(camera.quaternion).normalize()
      uniforms.sun.value.lerp(daylight, THREE.MathUtils.smoothstep(approach, 0, .31)).normalize()
    }
    uniforms.time.value = time
    earth.rotation.y = THREE.MathUtils.degToRad(-95) + time * 0.0028
    // Distant stars should not move relative to each other when zooming.
    background.position.copy(camera.position)
    stars.position.copy(camera.position)
  }

  function setLayer(id: string, enabled: boolean) {
    if (id === 'air') atmosphere.visible = uniforms.showAir.value = enabled
    if (id === 'clouds') uniforms.showClouds.value = enabled
    if (id === 'lights') uniforms.showLights.value = enabled
    if (id === 'stars') background.visible = stars.visible = enabled
  }

  return { scene, earth, update, setLayer, refine }
}

// Small, sharp points sit over the softer Milky Way map.
function createStars() {
  const positions = []
  const intensities = []
  for (let i = 0; i < 36000; i++) {
    const point = new THREE.Vector3().randomDirection().multiplyScalar(56)
    positions.push(point.x, point.y, point.z)
    intensities.push(Math.pow(Math.random(), 4))
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('intensity', new THREE.Float32BufferAttribute(intensities, 1))
  return new THREE.Points(geometry, new THREE.ShaderMaterial({
    vertexShader: `
      attribute float intensity;
      varying float brightness;
      void main() {
        brightness = intensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = 1.7 + 2.9 * brightness;
      }
    `,
    fragmentShader: `
      varying float brightness;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float light = exp(-dot(d, d) * 25.0);
        vec3 tint = mix(vec3(0.67, 0.78, 1.0), vec3(1.0, 0.95, 0.89), brightness);
        gl_FragColor = vec4(tint * light * (0.26 + 0.61 * brightness), 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
}
