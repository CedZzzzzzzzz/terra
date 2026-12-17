import { MathUtils, PerspectiveCamera, type Vector3 } from 'three'

const { clamp, damp, lerp, smoothstep } = MathUtils
const portrait = matchMedia('(max-aspect-ratio: 1/1), (max-width: 760px) and (min-height: 600px)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export function orbit(canvas: HTMLCanvasElement, onTap: (event: PointerEvent) => void) {
  const camera = new PerspectiveCamera(32, 1, 0.01, 100)
  const altitude = document.querySelector('output')!
  const active = new Map<number, PointerEvent>()
  let tap: PointerEvent | undefined
  let yaw = reduced.matches ? 0 : -0.27
  let pitch = reduced.matches ? 0 : 0.08
  let zoom = reduced.matches ? 0 : -0.22
  let targetYaw = 0, targetPitch = 0, targetZoom = 0
  let opening = !reduced.matches
  let openingTime = 0
  let resetting = false
  let focus: Vector3 | undefined
  let framing = 0, targetFraming = 0
  let flight: {
    yaw: number, pitch: number, zoom: number, framing: number
    elapsed: number, duration: number, pullback: number
  } | undefined

  // Travel in orbital angles, never along a chord through the planet.
  function aim() {
    const heading = focus ? Math.atan2(focus.x, focus.z) : 0
    const delta = heading - targetYaw
    targetYaw += Math.atan2(Math.sin(delta), Math.cos(delta))
    targetPitch = focus ? clamp(Math.asin(clamp(focus.y, -1, 1)), -1.5707, 1.5707) : 0
  }

  function flyTo(direction?: Vector3, level = 0) {
    opening = resetting = false
    focus = direction
    targetFraming = direction ? 1 : 0
    targetZoom = clamp(level, -0.55, 0.9)
    targetYaw = yaw
    aim()
    const arc = Math.hypot(targetYaw - yaw, targetPitch - pitch)
    flight = {
      yaw, pitch, zoom, framing, elapsed: 0,
      duration: 1.1 + 0.5 * arc + 0.55 * Math.abs(targetZoom - zoom),
      pullback: Math.min(0.28, arc * 0.13),
    }
  }

  function interact() {
    if (opening || resetting || flight || focus) {
      focus = undefined
      flight = undefined
      targetYaw = yaw
      targetPitch = pitch
      targetZoom = zoom
      opening = resetting = false
    }
  }

  function rotate(dx: number, dy: number) {
    interact()
    const scale = 2.6 / (Math.min(innerWidth, innerHeight) * Math.exp(zoom))
    targetYaw -= dx * scale
    targetPitch = clamp(targetPitch + dy * scale, -1.56, 1.56)
  }

  function dolly(amount: number) {
    interact()
    targetZoom = clamp(targetZoom + amount, -0.55, 0.9)
  }

  function reset() {
    if (flight || focus || targetFraming) return flyTo()
    opening = false
    resetting = true
    targetYaw = Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI
    targetPitch = targetZoom = 0
  }

  canvas.onpointerdown = (event) => {
    if (event.button !== 0) return
    interact()
    tap = active.size ? undefined : event
    canvas.setPointerCapture(event.pointerId)
    active.set(event.pointerId, event)
  }
  canvas.onpointermove = (event) => {
    const prev = active.get(event.pointerId)
    if (!prev) return
    if (tap && Math.hypot(event.clientX - tap.clientX, event.clientY - tap.clientY) < 5) return
    tap = undefined
    active.set(event.pointerId, event)
    if (active.size === 1) {
      rotate(event.clientX - prev.clientX, event.clientY - prev.clientY)
    } else if (active.size === 2) {
      const other = Array.from(active.values()).find(p => p.pointerId !== event.pointerId)!
      const distance = (p: PointerEvent) => Math.max(1, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY))
      dolly(Math.log(distance(event) / distance(prev)))
    }
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (event) => {
    active.delete(event.pointerId)
    if (tap?.pointerId !== event.pointerId) return
    if (event.type === 'pointerup') onTap(event)
    tap = undefined
  }
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault()
    dolly(clamp(-event.deltaY * (event.deltaMode === 1 ? 0.038 : 0.0014), -0.36, 0.36))
  }, { passive: false })

  function advance(dt: number) {
    if (focus) aim()
    if (flight) {
      flight.elapsed += dt
      const t = reduced.matches ? 1 : smoothstep(flight.elapsed, 0, flight.duration)
      yaw = lerp(flight.yaw, targetYaw, t)
      pitch = lerp(flight.pitch, targetPitch, t)
      zoom = clamp(lerp(flight.zoom, targetZoom, t) - flight.pullback * 4 * t * (1 - t), -0.55, 0.9)
      framing = lerp(flight.framing, targetFraming, t)
      if (t === 1) flight = undefined
      return
    }
    if (focus) {
      yaw = targetYaw
      pitch = targetPitch
      return
    }
    if (opening) openingTime += dt
    const ease = opening ? 1.9 * smoothstep(openingTime, 0, 0.9) : resetting ? 4.6 : 12
    const speed = reduced.matches ? Infinity : ease
    yaw = damp(yaw, targetYaw, speed, dt)
    pitch = damp(pitch, targetPitch, speed, dt)
    zoom = damp(zoom, targetZoom, speed, dt)
    framing = damp(framing, targetFraming, speed, dt)
    if (Math.hypot(yaw - targetYaw, pitch - targetPitch, zoom - targetZoom, framing - targetFraming) < 0.00006) {
      yaw = targetYaw
      pitch = targetPitch
      zoom = targetZoom
      framing = targetFraming
      opening = resetting = false
    }
  }

  function update(dt: number) {
    if (dt > 0) advance(dt)
    // Fit the apparent disc, including perspective, without distorting the sphere.
    const aspect = innerWidth / innerHeight
    const maxHeight = innerHeight < 540 ? 0.74 : 0.84
    const diameter = portrait.matches ? Math.min(0.46, 0.91 * aspect) : Math.min(maxHeight, 0.57 * aspect)
    const distance = Math.hypot(1, 4 * Math.exp(-zoom))
    const baseOffset = 0.15 * (1 - smoothstep(zoom, 0.10, 0.74))
    const offset = portrait.matches ? 0 : lerp(baseOffset, 0.125, framing)
    camera.fov = MathUtils.radToDeg(2 * Math.atan(1 / (4 * diameter)))
    camera.setViewOffset(innerWidth, innerHeight, -innerWidth * offset, 0, innerWidth, innerHeight)
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw)
    camera.lookAt(0, 0, 0)
    const km = Math.round((distance - 1) * 6371).toLocaleString('en-US')
    if (altitude.value !== km) altitude.value = km
    document.body.classList.toggle('closer', zoom > 0.115)
  }

  function moving(playing: boolean) {
    return Boolean(flight || (playing && focus)) || yaw !== targetYaw || pitch !== targetPitch ||
      zoom !== targetZoom || framing !== targetFraming
  }

  function finishFlight() {
    if (!flight) return
    flight.elapsed = flight.duration
    update(0.001)
  }

  return { camera, update, finishFlight, rotate, dolly, reset, moving, flyTo, flying: () => Boolean(flight) }
}
