import type { journey } from './journey'

const get = (id: string) => document.getElementById(id)!

// The presentation drives the same journey, cameras, player and shell as a
// visitor. Wait for each scene to be ready instead of timing network loads.
export function showcase(trip: ReturnType<typeof journey>, reset: () => void) {
  const player = get('cinema')
  const pause = get('cinema-pause')
  const island = get('island')
  let stage: 'orbit' | 'down' | 'island' | 'up' | 'end' = 'orbit'
  let elapsed = 0
  let paused = false
  let hidden = false
  let lastInput = 0

  function setPaused(value: boolean) {
    paused = value
    trip.mute(value)
    pause.textContent = paused ? 'Resume' : 'Pause'
    lastInput = performance.now()
  }
  function stop() {
    if (player.hidden) return
    player.hidden = true
    trip.mute(false)
    document.body.classList.remove('presenting')
    if (!get('boarding').hidden && !trip.active) {
      // Leave the load error and recovery control visible.
      get('cancel').focus()
      return
    }
    if (!get('boarding').hidden) get('cancel').click()
    trip.tour?.takeControl()
    get(island.hidden ? 'find' : 'leave').focus({ preventScroll: true })
  }
  function start() {
    trip.returnImmediately()
    reset()
    player.hidden = false
    document.body.classList.add('presenting')
    stage = 'orbit'
    elapsed = 0
    hidden = false
    setPaused(false)
    pause.focus({ preventScroll: true })
  }
  get('showcase').onclick = start
  get('cinema-restart').onclick = start
  get('cinema-exit').onclick = stop
  pause.onclick = () => setPaused(!paused)
  player.onpointermove = () => {
    lastInput = performance.now()
  }
  player.onpointerdown = (e) => {
    if (e.target === player) {
      if (hidden || player.classList.contains('quiet')) hidden = false
      else stop()
    }
    lastInput = performance.now()
  }
  player.addEventListener('focusin', () => {
    lastInput = performance.now()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !player.hidden) setPaused(true)
  })
  function key(event: KeyboardEvent) {
    if (player.hidden) return false
    if (event.code === 'Tab') {
      hidden = false
      lastInput = performance.now()
      return true
    }
    if (event.code === 'Enter' || (event.code === 'Space' && event.target instanceof HTMLButtonElement)) {
      hidden = false
      lastInput = performance.now()
      return true
    }
    if (event.key === 'Shift' || event.key === 'Control' || event.key === 'Alt' || event.key === 'Meta') return true
    event.preventDefault()
    if (event.repeat) return true
    if (event.code === 'Space') setPaused(!paused)
    else if (event.code === 'KeyR') start()
    else if (event.code === 'KeyH') hidden = !hidden
    else stop()
    return true
  }
  function frame(dt: number) {
    if (player.hidden) return false
    player.classList.toggle('quiet', hidden || (!paused && performance.now() - lastInput > 3200))
    if (paused) return true
    elapsed += dt
    switch (stage) {
      case 'orbit':
        if (elapsed > 6) {
          stage = 'down'
          get('amihan').click()
        }
        break
      case 'down':
        if (!trip.active && island.hidden) stop()
        if (!island.hidden) {
          stage = 'island'
          elapsed = 0
          trip.tour!.present(stop)
        }
        break
      case 'island':
        if (elapsed > 124) {
          stage = 'up'
          get('leave').click()
        }
        break
      case 'up':
        if (island.hidden) {
          stage = 'end'
          reset()
          elapsed = 0
        }
        break
      case 'end':
        if (elapsed > 6) stop()
    }
    return false
  }
  return {
    frame,
    key,
    pause: () => setPaused(true),
    get active() {
      return !player.hidden
    },
  }
}
