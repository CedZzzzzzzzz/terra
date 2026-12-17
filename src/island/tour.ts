import * as T from 'three'
import { landscape } from './landscape'
import { climate, weather, type Weather } from './environment'
import { photography } from './photo'
import type { ambience } from './ambience'

// Each shot is an aerial dolly with independent look targets. Cuts happen
// behind a fade so no flight path has to cross a ridge or a forest canopy.
const shots = [
  {
    name: 'The lagoon',
    lens: 48,
    from: [220, 117, 454],
    to: [67, 80, 364],
    aim: [-103, 49, 5],
    end: [-68, 59, -36],
  },
  {
    name: 'Palm coast',
    lens: 49,
    from: [-92, 19, 128],
    to: [-3, 10, 120],
    aim: [108, 14, 80],
    end: [173, 12, 106],
  },
  {
    name: 'Rainforest',
    lens: 51,
    from: [-127, 82, 87],
    to: [-13, 55, 50],
    aim: [26, 44, -5],
    end: [56, 33, -32],
  },
  {
    name: 'The falls',
    lens: 51,
    from: [88, 36, 53],
    to: [50, 22, 37],
    aim: [50, 28, -30],
    end: [49, 25, -27],
  },
  {
    name: 'Limestone spires',
    lens: 53,
    from: [-86, 104, 389],
    to: [-149, 170, 308],
    aim: [-315, 74, 74],
    end: [-310, 85, -29],
  },
  {
    name: 'Above Amihan',
    lens: 44,
    from: [842, 634, 857],
    to: [290, 692, 1150],
    aim: [-20, 29, -55],
    end: [-16, 23, -45],
  },
]
const get = (id: string) => document.getElementById(id)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export async function createTour(sound: ReturnType<typeof ambience>, renderer: T.WebGLRenderer) {
  const world = await landscape()
  const sky = climate()
  const camera = new T.PerspectiveCamera(48, 1, 0.65, 7000)
  await world.prepare(renderer, camera)
  const target = new T.Vector3()
  const vertical = new T.Vector3(0, 1, 0)
  const surface = get('flight')
  const pause = get('play')
  const progress = get('progress')
  let current = 0,
    elapsed = 0,
    time = 0
  let fadingIn = false
  let playing = true
  let pan = 0,
    tilt = 0,
    zoom = 0,
    lens = 1
  const toward = new T.Vector3()
  const right = new T.Vector3()
  let walk: ReturnType<typeof import('./walk').createWalk> | undefined
  let presentation = -1
  async function loadWalk() {
    if (walk) return walk
    const { createWalk } = await import('./walk')
    walk ??= createWalk(world, sound)
    await renderer.compileAsync(world.scene, camera)
    return walk
  }
  const explore = get('walk') as HTMLButtonElement
  const walkLabel = explore.querySelector('span')!
  explore.onclick = async () => {
    explore.disabled = true
    try {
      const player = await loadWalk()
      walkLabel.textContent = 'Explore on Foot'
      if (get('island').hidden || !get('boarding').hidden) return
      pointers.clear()
      openPanel(false)
      player.enter()
    } catch {
      walkLabel.textContent = 'Retry walking mode'
    } finally {
      explore.disabled = false
    }
  }
  const duration = 15
  const { clamp, lerp } = T.MathUtils

  function play(value: boolean) {
    playing = value
    pause.title = playing ? 'Pause tour' : 'Play tour'
    pause.setAttribute('aria-label', pause.title)
    pause
      .querySelector('path')!
      .setAttribute('d', playing ? 'M5 4h3.3v12H5zm6.7 0H15v12h-3.3z' : 'M5 3l12 7-12 7z')
  }
  function change(next: number, automatic = false) {
    fadingIn = automatic
    current = (next + shots.length) % shots.length
    get('chapter').textContent = '0' + (current + 1) + '\u2003' + shots[current].name
    elapsed = pan = tilt = zoom = 0
    lens = 1
  }
  get('prev').onclick = () => change(current - 1)
  get('next').onclick = () => change(current + 1)
  pause.onclick = () => play(!playing)

  const pointers = new Map<number, PointerEvent>()
  surface.onpointerdown = (e) => {
    if (walk?.active) return
    surface.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
  }
  surface.onpointerup =
    surface.onlostpointercapture =
    surface.onpointercancel =
      (e) => pointers.delete(e.pointerId)
  surface.onpointermove = (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    play(false)
    pointers.set(e.pointerId, e)
    const other = Array.from(pointers.values()).find((p) => p !== e)
    if (other) {
      const distance = (p: PointerEvent) => Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY)
      zoom = clamp(zoom + (distance(e) - distance(old)) * 0.005, 0, 0.82)
    } else {
      pan += (e.clientX - old.clientX) * 0.0025 * lens
      tilt = clamp(tilt + (e.clientY - old.clientY) * 0.0025 * lens, -0.52, 0.62)
    }
  }
  surface.onwheel = (e) => {
    e.preventDefault()
    if (walk?.active) return
    zoom = clamp(zoom - e.deltaY * 0.001, 0, 0.82)
  }

  const conditions = get('conditions')
  const panel = get('environment')
  const hour = get('hour') as HTMLInputElement
  const cycle = get('cycle') as HTMLInputElement
  const forecast = get('weather') as HTMLSelectElement
  const falls = new T.Vector3(53, 6, -22)
  for (const label of Object.keys(weather)) forecast.add(new Option(label))

  function openPanel(open: boolean) {
    panel.hidden = !open
    conditions.setAttribute('aria-expanded', String(open))
    if (open) refreshPanel()
  }
  conditions.onclick = () => openPanel(Boolean(panel.hidden))
  get('close-weather').onclick = () => {
    openPanel(false)
    conditions.focus()
  }
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target as Node) && !conditions.contains(event.target as Node))
      openPanel(false)
  })
  hour.oninput = () => sky.setTime(hour.valueAsNumber / 60)
  cycle.onchange = () => sky.setCycle(cycle.checked)
  forecast.onchange = () => sky.setWeather(forecast.value as Weather)
  get('sequence').onclick = () => {
    sky.replay()
    change(0)
    play(true)
    openPanel(false)
    conditions.focus()
  }

  let lastMinute = -1
  function displayTime(value: number) {
    const minutes = Math.round(value * 60) % 1440
    if (minutes !== lastMinute) {
      const text =
        String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
      get('local-time').textContent = text
      get('clock').textContent = text
      hour.setAttribute('aria-valuetext', text)
      lastMinute = minutes
    }
    if (!panel.hidden) refreshPanel()
  }
  function refreshPanel() {
    const requested = sky.automatic || sky.cycling ? lastMinute : Math.round(sky.hour * 60) % 1440
    if (hour.valueAsNumber !== requested) hour.valueAsNumber = requested
    const chosen = sky.automatic ? 'auto' : sky.preset
    if (forecast.value !== chosen) forecast.value = chosen
    if (cycle.checked !== sky.cycling) cycle.checked = sky.cycling
  }

  const photo = photography(world)
  let lastView = camera
  get('open-photo').onclick = () => {
    openPanel(false)
    if (walk?.active) walk.pause()
    photo.open(lastView, sky.update(0, false))
  }
  function travel(renderer: T.WebGLRenderer, view: T.PerspectiveCamera, dt: number) {
    time += dt
    const environment = sky.update(0, false)
    world.render(renderer, view, time, environment, dt)
    if (!dt) return
    sound.update(environment, view.position.distanceTo(falls), view.position.y, world.daylight.value)
  }

  function frame(renderer: T.WebGLRenderer, dt: number) {
    if (photo.active) return photo.render(renderer, time, !!walk?.active, dt)
    if (presentation >= 0) {
      presentation += dt
      if (presentation > 89 && walk && !walk.active) {
        sky.setTime(17.18)
        sky.setWeather('Partly cloudy')
        walk.enter(true)
      }
      if (presentation > 101) sky.setTime(17.18 + 4.8 * T.MathUtils.smoothstep(presentation, 101, 121))
    }
    const onFoot = walk?.active
    const moving = onFoot ? !walk!.paused : playing
    if (!onFoot && playing) elapsed += dt
    if (moving || !reduced.matches) time += dt
    if (elapsed >= duration) change(current + 1, true)
    const shot = shots[current]
    const t = elapsed / duration
    const blend = (a: number[], b: number[]) => a.map((v, i) => lerp(v, b[i], t))
    camera.position.fromArray(blend(shot.from, shot.to))
    target.fromArray(blend(shot.aim, shot.end))
    camera.aspect = innerWidth / innerHeight
    lens = T.MathUtils.damp(lens, Math.exp(-zoom), 10, dt)
    camera.fov = Math.min(85, shot.lens / Math.min(1, Math.sqrt(camera.aspect))) * lens
    camera.updateProjectionMatrix()
    camera.lookAt(target)
    camera.rotateOnWorldAxis(vertical, pan)
    camera.rotateX(tilt)
    progress.style.transform = 'scaleX(' + t + ')'
    const cut = fadingIn ? Math.min(elapsed, duration - elapsed) : duration - elapsed
    surface.style.backgroundColor =
      !onFoot && playing && !reduced.matches && cut < 0.38
        ? 'rgba(10,18,21,' + (1 - cut / 0.38) + ')'
        : 'transparent'
    const environment = sky.update(dt, moving)
    displayTime(environment.hour)
    const view = onFoot ? walk!.frame(dt, presentation - 89) : camera
    lastView = view
    world.render(renderer, view, time, environment, dt, onFoot)
    if (!dt) return
    right.setFromMatrixColumn(view.matrixWorld, 0)
    const panToBird = world.caller && toward.subVectors(world.caller, view.position).normalize().dot(right)
    sound.update(
      environment,
      view.position.distanceTo(falls),
      view.position.y,
      world.daylight.value,
      onFoot ? walk!.listener : undefined,
      panToBird,
    )
  }

  function start() {
    time = 0
    sky.replay(true)
    change(0)
    play(!reduced.matches)
  }
  function stop() {
    presentation = -1
    walk?.stop()
    pointers.clear()
    openPanel(false)
  }
  return {
    frame,
    travel,
    present(onFailure: () => void) {
      presentation = 0
      play(true)
      void loadWalk().catch(() => {
        if (presentation < 0) return
        walkLabel.textContent = 'Retry walking mode'
        onFailure()
      })
    },
    suspend() {
      walk?.pause()
      sound.stop()
    },
    takeControl() {
      presentation = -1
      if (walk?.active) walk.pause()
    },
    get lastView() {
      return lastView
    },
    start,
    stop,
    resetShadows: world.resetShadows,
    get walking() {
      return walk?.active
    },
  }
}
