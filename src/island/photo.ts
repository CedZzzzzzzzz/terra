import { PerspectiveCamera } from 'three'
import type { WebGLRenderer } from 'three'
import { weather, type Environment, type Weather } from './environment'
import type { landscape } from './landscape'

// A photograph borrows the live scene and uses a private lens and forecast.
// Leaving it resumes the same frame of the tour or the paused walk.
export function photography(world: Awaited<ReturnType<typeof landscape>>) {
  const panel = document.querySelector<HTMLDialogElement>('#photo')!
  const lens = document.querySelector<HTMLInputElement>('#photo-lens')!
  const hour = document.querySelector<HTMLInputElement>('#photo-hour')!
  const sky = document.querySelector<HTMLSelectElement>('#photo-sky')!
  const save = document.querySelector<HTMLButtonElement>('#save-photo')!
  const camera = new PerspectiveCamera()
  let snapshot: Environment
  let capture = false
  for (const name of Object.keys(weather)) sky.add(new Option(name))
  function open(view: PerspectiveCamera, state: Environment) {
    camera.copy(view)
    lens.value = String(view.fov)
    snapshot = { ...state }
    hour.value = String(Math.round(state.hour * 60) % 1440)
    sky.selectedIndex = 0
    document.body.classList.add('photograph')
    panel.showModal()
  }
  panel.onclose = () => {
    document.body.classList.remove('photograph')
    world.resetShadows()
    capture = false
  }
  save.onclick = () => {
    capture = true
  }
  function render(renderer: WebGLRenderer, time: number, walking: boolean, dt: number) {
    camera.fov = lens.valueAsNumber
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    const state = { ...snapshot, hour: hour.valueAsNumber / 60 }
    if (sky.value) {
      Object.assign(state, weather[sky.value as Weather])
      state.wet = Math.min(1, state.rain * 2)
    }
    if (capture) world.resetShadows()
    world.render(renderer, camera, time, state, dt, walking)
    if (!capture) return
    capture = false
    // Read before the browser clears the drawing buffer for the next frame.
    renderer.domElement.toBlob((blob) => {
      if (!blob) {
        save.textContent = 'Retry PNG'
        return
      }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'TERRA-Amihan.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1500)
    })
  }
  return {
    open,
    render,
    get active() {
      return panel.open
    },
  }
}
