import * as T from 'three'
import type { landscape } from './landscape'
import { beach, walker } from './motion'
import { islandObstacles } from './collision'
import { understory } from './understory'
import { shoreLife } from './shorelife'
import { driftwood } from './plants'
import { seashell } from './shell'
import type { ambience } from './ambience'
import { treeScale, waterHeight } from './landform'

const get = (id: string) => document.getElementById(id)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export function createWalk(world: Awaited<ReturnType<typeof landscape>>, sound: ReturnType<typeof ambience>) {
  const grid = islandObstacles(world, treeScale)
  const forest = understory(world)
  const life = shoreLife(world.land, world.uniforms)
  world.scene.add(life.group)
  const distantLogs = world.logs.geometry
  const closeLogs = driftwood(true)
  const shell = seashell(world, grid)
  forest.group.visible = life.group.visible = false
  shell.reset()
  const listener = { coast: 0, seaPan: 0, fallsPan: 0, shelter: 0 }
  const surf = new T.Vector2()
  let printIndex = 0
  let nextStep = 0,
    lastSample = 0,
    bob = 0
  const player = walker(world.land.height, waterHeight, grid.blocked)
  const camera = new T.PerspectiveCamera(69, 1, 0.055, 7000)
  const island = get('island')
  const surface = get('flight')
  const menu = get('walk-menu')
  const fade = get('walk-fade')
  const sensitivity = get('sensitivity') as HTMLInputElement
  const keys = new Set<string>()
  let active = false,
    paused = false,
    locked = false
  let yaw = beach.yaw,
    pitch = 0,
    age = 0
  const touch = matchMedia('(pointer: coarse)').matches
  const stick = new T.Vector2()
  const origin = new T.Vector2()
  let moveId = -1,
    lookId = -1

  function clear() {
    keys.clear()
    moveId = lookId = -1
    stick.set(0, 0)
    player.speed.x = player.speed.z = 0
  }

  function pause() {
    if (!active || paused) return
    paused = true
    clear()
    if (document.pointerLockElement === surface) document.exitPointerLock()
    menu.hidden = false
    island.classList.add('resting')
    get('resume').focus({ preventScroll: true })
  }

  function resume() {
    paused = false
    menu.hidden = true
    island.classList.remove('resting')
    if (touch || !surface.requestPointerLock) return
    // Some browsers deny lock just after Escape. Drag-look remains available.
    surface.requestPointerLock()?.catch(() => {
      if (active && !paused) guide()
    })
  }

  function guide() {
    const text = touch
      ? 'Left thumb to walk, right thumb to look.'
      : 'Walk with WASD. ' + (locked ? 'Move the mouse' : 'Drag') +
        ' to look. Hold Shift to run. Press Space to jump or Esc to pause.'
    get('walk-keys').textContent = text
    get('walk-guide').textContent = text
  }

  function reset() {
    shell.reset()
    island.classList.remove('inspecting')
    player.reset()
    yaw = beach.yaw
    pitch = 0
    age = 0
    for (const print of world.uniforms.prints.value) print.w = -30
    nextStep = 0.72
    lastSample = -1
    bob = 0
    clear()
  }

  function enter(guided = false) {
    active = true
    world.logs.geometry = closeLogs
    reset()
    island.classList.add('walking')
    get('steps').hidden = false
    guide()
    paused = false
    if (!guided) resume()
    fade.animate([{ opacity: 1 }, { opacity: 0 }], reduced.matches ? 0 : 850)
  }

  function stop() {
    if (!active) return
    active = paused = false
    world.logs.geometry = distantLogs
    life.group.visible = forest.group.visible = false
    shell.reset()
    world.uniforms.shelter.value = 0
    world.uniforms.wake.value.z = -10
    clear()
    if (document.pointerLockElement === surface) document.exitPointerLock()
    island.classList.remove('walking', 'resting', 'inspecting')
    get('steps').hidden = true
    menu.hidden = true
  }
  get('resume').onclick = resume
  function interact() {
    shell.toggle()
    island.classList.toggle('inspecting', shell.held)
    if (shell.held) clear()
  }
  get('examine').onclick = interact
  get('hop').onpointerdown = (e) => {
    e.preventDefault()
    if (!shell.held) player.jump()
  }
  get('hop').onclick = (event) => {
    if (event.detail === 0 && !shell.held) player.jump()
  }
  get('halt').onclick = pause
  get('beach').onclick = () => {
    reset()
    resume()
  }
  get('aerial').onclick = () => {
    stop()
    fade.animate([{ opacity: 1 }, { opacity: 0 }], reduced.matches ? 0 : 680)
    get('walk').focus()
  }
  document.addEventListener('pointerlockchange', () => {
    const wasLocked = locked
    locked = document.pointerLockElement === surface
    if (!active && locked) document.exitPointerLock()
    if (wasLocked && !locked) pause()
    guide()
  })
  function pauseManualWalk() {
    if (get('cinema').hidden) pause()
  }
  window.addEventListener('blur', pauseManualWalk)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseManualWalk()
  })
  window.addEventListener('keydown', (e) => {
    if (!active || paused || !get('cinema').hidden || e.altKey || e.metaKey || e.ctrlKey) return
    if (e.code === 'Escape' || e.code === 'KeyP') {
      pause()
      return
    }
    if (e.code === 'KeyE' && !e.repeat) interact()
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
    if (shell.held) return
    if (e.code === 'Space' && !e.repeat) player.jump()
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code))
      e.preventDefault()
    keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))

  function look(x: number, y: number) {
    const rate = sensitivity.valueAsNumber * 0.000022
    if (shell.held) {
      shell.rotate(x * rate * 3, y * rate * 3)
      return
    }
    yaw -= x * rate
    pitch = T.MathUtils.clamp(pitch - y * rate, -1.48, 1.48)
  }
  document.addEventListener('mousemove', (e) => {
    if (active && !paused && locked) look(e.movementX, e.movementY)
  })
  const last = new T.Vector2()
  surface.addEventListener('pointerdown', (e) => {
    if (!active || paused || locked) return
    surface.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) {
      moveId = e.pointerId
      origin.set(e.clientX, e.clientY)
    } else {
      lookId = e.pointerId
      last.set(e.clientX, e.clientY)
    }
  })
  surface.addEventListener('pointermove', (e) => {
    if (e.pointerId === moveId)
      stick
        .set(e.clientX - origin.x, origin.y - e.clientY)
        .divideScalar(52)
        .clampLength(0, 1)
    if (e.pointerId === lookId) {
      look(e.clientX - last.x, e.clientY - last.y)
      last.set(e.clientX, e.clientY)
    }
  })
  surface.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === moveId) {
      moveId = -1
      stick.set(0, 0)
    }
    if (e.pointerId === lookId) lookId = -1
  })
  function footsteps(dt: number) {
    const { x, y, z } = player.feet
    const { height } = world.land
    const running = Math.hypot(player.speed.x, player.speed.z) > 3.1
    const water = waterHeight(x, z) > y + 0.02
    if (player.grounded && player.distance >= nextStep) {
      const steep =
        Math.hypot(height(x + 0.5, z) - height(x - 0.5, z), height(x, z + 0.5) - height(x, z - 0.5)) > 0.55
      sound.step(water ? 'water' : steep ? 'rock' : y < 3 ? 'sand' : 'leaves', running)
      if (water) world.uniforms.wake.value.set(x, z, world.uniforms.time.value)
      else if (!steep && y < 3) {
        const offset = printIndex % 2 ? 0.085 : -0.085
        const heading = Math.atan2(-player.speed.x, -player.speed.z)
        const prints = world.uniforms.prints.value
        prints[printIndex].set(
          x + offset * Math.cos(heading),
          z - offset * Math.sin(heading),
          heading,
          world.uniforms.time.value,
        )
        printIndex = (printIndex + 1) % prints.length
      }
      nextStep = player.distance + (running ? 1.47 : water ? 0.69 : 0.93)
    }
    if (age - lastSample > 0.19) {
      listener.shelter = forest.shelter(camera.position)
      // Weight nearby stretches of open water more heavily than distant ones.
      surf.set(0, 0)
      listener.coast = 150
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6
        const dx = Math.cos(a),
          dz = Math.sin(a)
        let d = 4
        while (d < 150 && height(x + d * dx, z + d * dz) > -0.8) d += 4
        if (d >= 150) continue
        listener.coast = Math.min(listener.coast, d)
        surf.x += dx / (d * d)
        surf.y += dz / (d * d)
      }
      surf.normalize()
      lastSample = age
    }
    const shelter = world.uniforms.shelter
    shelter.value = T.MathUtils.damp(shelter.value, listener.shelter, 3, dt)
    listener.seaPan = 0.64 * (surf.x * Math.cos(yaw) - surf.y * Math.sin(yaw))
    listener.fallsPan =
      (0.82 * ((53 - x) * Math.cos(yaw) + (22 + z) * Math.sin(yaw))) / Math.max(1, Math.hypot(53 - x, 22 + z))
  }
  function frame(dt: number, demo = -1) {
    if (demo >= 0) {
      const ease = T.MathUtils.smoothstep
      pitch = -0.36 * ease(demo, 2.7, 4.3) + 0.39 * ease(demo, 9, 12) + 0.18 * ease(demo, 24, 34)
      yaw = beach.yaw + 2.18 * ease(demo, 15.5, 23)
      if (demo > 4.6 && demo < 9) {
        if (!shell.held) interact()
        shell.rotate(dt * 0.34, dt * 0.08)
      } else if (shell.held) interact()
    }
    if (!paused && !shell.held) {
      age += dt
      const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b))
      player.move(
        dt,
        axis('KeyD', 'KeyA') + stick.x,
        demo >= 0 ? Number(demo > 11 && demo < 15) : axis('KeyW', 'KeyS') + stick.y,
        yaw,
        keys.has('ShiftLeft') || keys.has('ShiftRight'),
      )
    }
    const approach = reduced.matches ? 0 : 1 - T.MathUtils.smoothstep(age, 0, 2.6)
    camera.position.copy(player.feet)
    const moving = player.grounded && Math.hypot(player.speed.x, player.speed.z) > 0.2
    bob = T.MathUtils.damp(
      bob,
      moving && !reduced.matches ? 0.021 * Math.sin(player.distance * 6.5) : 0,
      14,
      dt,
    )
    camera.position.y += 1.66 + approach * 5 + bob
    camera.position.z += approach * 9
    camera.rotation.set(pitch - approach * 0.31, yaw, 0, 'YXZ')
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    forest.update(camera.position)
    life.group.visible = true
    life.update(camera.position, world.uniforms.time.value, world.uniforms.rain.value)
    shell.update(camera, dt, reduced.matches)
    footsteps(dt)
    return camera
  }
  return {
    enter,
    pause,
    stop,
    frame,
    listener,
    get active() {
      return active
    },
    get paused() {
      return paused
    },
  }
}
