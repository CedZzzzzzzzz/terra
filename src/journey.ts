import { MathUtils, type WebGLRenderer } from 'three'
import { ambience } from './island/ambience'
import volume from './clouds.glsl?raw'
import type { createTour } from './island/tour'
import type { createPlanet } from './planet'
import type { orbit } from './orbit'
import { crossing, passage } from './passage'

const get = (id: string) => document.getElementById(id)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
type Tour = Awaited<ReturnType<typeof createTour>>

export function journey(
  renderer: WebGLRenderer,
  planet: Awaited<ReturnType<typeof createPlanet>>,
  controls: ReturnType<typeof orbit>,
  invalidate: () => void,
) {
  const sound = ambience()
  const island = get('island')
  const boarding = get('boarding')
  const title = boarding.querySelector('span')!
  const main = document.querySelector('main')!
  const skip = get('skip')
  let air: ReturnType<typeof passage> | undefined
  let tour: Tour | undefined
  let loading: Promise<Tour> | undefined
  let flight: { outbound: boolean; progress: number; skip: boolean; started: boolean } | undefined

  function finish(arrived: boolean) {
    sound.setLevel(arrived ? 1 : 0)
    if (arrived) {
      if (!flight?.outbound && !flight?.started) tour!.start()
    } else {
      sound.stop()
      tour?.stop()
      invalidate()
    }
    flight = undefined
    main.inert = island.inert = false
    document.body.classList.remove('travelling', 'hidden-ui')
    document.body.classList.toggle('on-island', arrived)
    island.hidden = !arrived
    boarding.hidden = true
    get(arrived ? 'leave' : 'visit').focus({ preventScroll: true })
  }

  async function begin(outbound: boolean) {
    if (flight || !boarding.hidden || outbound === island.hidden) return
    const trip = { outbound, progress: outbound ? 1 : 0, skip: reduced.matches, started: false }
    flight = trip
    main.inert = island.inert = true
    document.body.classList.add('travelling')
    boarding.style.setProperty('--progress', '0')
    boarding.hidden = false
    skip.hidden = trip.skip
    title.textContent = !outbound && trip.skip ? 'Preparing the coast' : outbound
      ? 'Leaving Amihan'
      : 'Flying to Amihan, a fictional island in the Philippines'
    get('cancel').focus({ preventScroll: true })
    air ??= passage(volume)
    if (outbound) return
    const attempt = loading ??= import('./island/tour')
      .then((module) => module.createTour(sound, renderer))
    try {
      const ready = await attempt
      if (trip === flight) tour = ready
    } catch (error) {
      if (loading === attempt) loading = undefined
      if (trip !== flight) return
      console.warn('Unable to load Amihan', error)
      flight = undefined
      invalidate()
      skip.hidden = true
      title.textContent = 'Island unavailable. Return to Earth and try again.'
    }
  }
  get('visit').onclick = () => begin(false)
  get('leave').onclick = () => begin(true)
  get('cancel').onclick = () => finish(Boolean(flight?.outbound))
  skip.onclick = () => {
    if (flight) flight.skip = true
    skip.hidden = true
    title.textContent = flight?.outbound ? 'Returning to Earth' : 'Preparing the coast'
    get('cancel').focus()
  }

  function frame(dt: number, time: number) {
    const trip = flight
    if (!trip || !air) return false
    if (!dt && (trip.skip || trip.progress === 0 || trip.progress === 1)) return false
    if (trip.skip && tour) {
      if (!trip.outbound) controls.finishFlight()
      finish(!trip.outbound)
      return false
    }
    if (!trip.outbound && controls.flying()) return false
    if (trip.skip) return false
    const next = trip.progress + (trip.outbound ? -dt / 9 : dt / 11)
    trip.progress = tour ? next : Math.min(next, crossing - 0.01)
    const t = trip.progress
    sound.setLevel(MathUtils.smoothstep(t, crossing, 0.94))
    if (t <= 0 || t >= 1) {
      finish(!trip.outbound)
      return false
    }
    if (t < crossing) {
      controls.update(0)
      const camera = air.approach(controls.camera, t)
      planet.update(time, camera, t)
      renderer.render(planet.scene, camera)
    } else if (tour) {
      if (!trip.started && !trip.outbound) tour.start()
      trip.started = true
      tour.travel(renderer, air.coast(t, trip.outbound ? tour.lastView : undefined), dt)
    }
    air.draw(renderer, t, dt)
    boarding.style.setProperty('--progress', String(trip.outbound ? 1 - t : t))
    const label =
      t > 0.2
        ? !tour
          ? t >= crossing - 0.01 ? 'Waiting for island data…' : 'Preparing the coast'
          : t < 0.58
            ? 'Through the clouds'
            : 'Amihan Island'
        : trip.outbound
          ? 'Returning to Earth'
          : 'Philippines'
    if (title.textContent !== label) title.textContent = label
    return true
  }
  return {
    frame,
    mute: sound.mute,
    returnImmediately: () => finish(false),
    get tour() {
      return tour
    },
    get active() {
      return Boolean(flight)
    },
  }
}
