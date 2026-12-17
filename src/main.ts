import { WebGLRenderer } from 'three'
import { explore } from './explore'
import { createPlanet } from './planet'
import { showcase } from './showcase'
import { journey } from './journey'
import { orbit } from './orbit'

const canvas = document.querySelector('canvas')!
const status = document.querySelector<HTMLElement>('#status')!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const about = document.querySelector('dialog')!
const message = status.querySelector('span')!
const retry = button('retry')
const panel = document.querySelector<HTMLElement>('#panel')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let playing = !reduced.matches

function updateMotion() {
  const motion = button('motion')
  motion.querySelector('span')!.textContent = playing ? 'Pause rotation' : 'Play rotation'
  motion.querySelector('path')!.setAttribute('d', playing ? 'M5 4h3.3v12H5zm6.7 0H15v12h-3.3z' : 'M5 3l12 7-12 7z')
}

function togglePanel(open: boolean) {
  button('layers').setAttribute('aria-expanded', String(open))
  panel.hidden = !open
}

button('layers').onclick = () => togglePanel(Boolean(panel.hidden))
document.addEventListener('pointerdown', event => {
  if (!(event.target as Element).closest('.layers')) togglePanel(false)
})
button('info').onclick = () => about.showModal()
button('fullscreen').hidden = !document.fullscreenEnabled
button('fullscreen').onclick = () => document.fullscreenElement
  ? document.exitFullscreen()
  : document.documentElement.requestFullscreen()
document.onfullscreenchange = () => {
  const full = button('fullscreen')
  full.title = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'
  full.setAttribute('aria-label', full.title)
  full.querySelector('path')!.setAttribute('d', document.fullscreenElement
    ? 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5'
    : 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5')
}

if (matchMedia('(pointer: coarse)').matches) {
  document.querySelector('#drag-hint')!.textContent = 'Swipe to rotate'
  document.querySelector('#zoom-hint')!.textContent = 'Pinch to zoom'
}

async function start() {
  let lost = false
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  } catch {
    message.textContent = 'WebGL 2 is unavailable. Enable hardware acceleration or try another browser.'
    retry.hidden = false
    return
  }
  renderer.setClearColor(0x030509)
  let dirty = true
  function invalidate() {
    dirty = true
  }

  function resize() {
    const maxRatio = Math.sqrt(3_000_000 / (innerWidth * innerHeight))
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, maxRatio))
    renderer.setSize(innerWidth, innerHeight, false)
    invalidate()
  }
  resize()
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', invalidate)

  const planet = await createPlanet(renderer)
  let geography: Awaited<ReturnType<typeof explore>> | undefined
  const controls = orbit(canvas, event => geography?.tap(event))
  for (const input of panel.querySelectorAll<HTMLInputElement>('input:not(#borders)')) {
    input.onchange = () => {
      planet.setLayer(input.id, input.checked)
      invalidate()
    }
    planet.setLayer(input.id, input.checked)
  }

  updateMotion()
  button('motion').onclick = () => {
    playing = !playing
    updateMotion()
  }
  button('in').onclick = () => controls.dolly(0.29)
  button('out').onclick = () => controls.dolly(-0.29)
  function reset() {
    geography?.clear()
    controls.reset()
  }
  button('reset').onclick = reset

  const island = document.getElementById('island')!
  const trip = journey(renderer, planet, controls, invalidate)
  const cinema = showcase(trip, reset)
  const recovery = document.getElementById('reconnect')!
  button('reload').onclick = () => location.reload()
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    lost = true
    document.querySelector<HTMLDialogElement>('dialog[open]')?.close()
    if (cinema.active) cinema.pause()
    else trip.tour?.suspend()
    recovery.hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    trip.tour?.resetShadows()
    lost = false
    resize()
    recovery.hidden = true
  })
  const boarding = document.getElementById('boarding')!

  window.addEventListener('keydown', event => {
    if (lost || document.querySelector('dialog[open]') || event.altKey || event.metaKey || event.ctrlKey) return
    if (cinema.key(event)) return
    if (!boarding.hidden) {
      if (event.key === 'Escape') button('cancel').click()
      return
    }
    if (!island.hidden) {
      if (!document.getElementById('environment')!.hidden) {
        if (event.key === 'Escape') button('close-weather').click()
        return
      }
      if (event.code === 'KeyC' && !event.repeat) button('open-photo').click()
      if (trip.tour?.walking) return
      if (event.key === 'Escape') button('leave').click()
      if (event.key === 'ArrowLeft') button('prev').click()
      if (event.key === 'ArrowRight') button('next').click()
      if (event.key.toLowerCase() === 'h') document.body.classList.toggle('hidden-ui')
      if (event.key === ' ' && event.target === document.body && !event.repeat) {
        event.preventDefault()
        button('play').click()
      }
      return
    }
    if (event.key === '/' && geography) {
      event.preventDefault()
      togglePanel(false)
      document.body.classList.remove('hidden-ui')
      invalidate()
      button('find').click()
    }
    if (event.key === 'Escape') {
      if (!panel.hidden) button('layers').focus()
      else if (document.body.classList.contains('exploring') && !document.body.classList.contains('hidden-ui')) reset()
      togglePanel(false)
      document.body.classList.remove('hidden-ui')
      invalidate()
    }
    if (event.key.toLowerCase() === 'h') {
      togglePanel(false)
      document.body.classList.toggle('hidden-ui')
      invalidate()
    }
    if (event.key.toLowerCase() === 'r') reset()
    if (event.key === ' ' && event.target === document.body && !event.repeat) button('motion').click()
    if (event.key === '+' || event.key === '=') controls.dolly(0.17)
    if (event.key === '-') controls.dolly(-0.17)
    if (event.key === 'ArrowRight') controls.rotate(-36, 0)
    if (event.key === 'ArrowLeft') controls.rotate(36, 0)
    if (event.key === 'ArrowUp') controls.rotate(0, 36)
    if (event.key === 'ArrowDown') controls.rotate(0, -36)
  })

  controls.update(0.001)
  planet.update(0, controls.camera)
  await renderer.compileAsync(planet.scene, controls.camera)
  renderer.render(planet.scene, controls.camera)
  document.body.classList.add('ready')
  async function loadGeography() {
    retry.hidden = true
    retry.onclick = null
    message.textContent = 'Loading places and island journeys…'
    status.hidden = false
    try {
      geography = await explore(canvas, planet.earth, controls, invalidate)
      status.hidden = true
    } catch (error) {
      console.warn('Geographic exploration unavailable', error)
      message.textContent = 'Places and island journeys couldn’t load. Check your connection.'
      retry.onclick = loadGeography
      retry.hidden = false
    }
  }
  void loadGeography()

  let previous = performance.now()
  let time = 0
  let refining = false
  renderer.setAnimationLoop(now => {
    let dt = Math.max(0.001, Math.min(0.08, (now - previous) / 1000))
    previous = now
    const inOrbit = Boolean(geography && !lost && !cinema.active && boarding.hidden && island.hidden)
    if (refining !== inOrbit) {
      refining = inOrbit
      planet.refine(inOrbit, invalidate)
    }
    if (lost) return
    if (cinema.frame(dt)) {
      // Resizing clears the buffer. Repaint once without advancing a paused shot.
      if (!dirty) return
      dt = 0
    }
    const redraw = dirty
    dirty = false
    if (trip.frame(dt, time)) {
      geography?.update()
      return
    }
    const tour = trip.tour
    if (!island.hidden && tour) {
      tour.frame(renderer, dt)
      return
    }
    const rotate = playing || cinema.active
    const updateCamera = redraw || controls.moving(rotate)
    if (!rotate && !updateCamera) return
    if (rotate) time += dt
    if (updateCamera) controls.update(dt)
    planet.update(time, controls.camera)
    controls.camera.updateMatrixWorld()
    geography?.update()
    renderer.render(planet.scene, controls.camera)
  })
}

retry.onclick = () => location.reload()
start().catch(error => {
  console.error(error)
  message.textContent = 'Earth’s maps couldn’t load. Check your connection and retry.'
  retry.hidden = false
})
