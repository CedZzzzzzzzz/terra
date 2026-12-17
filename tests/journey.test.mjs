import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Ray, Sphere, Vector3 } from 'three'
import { crossing, passage } from '../src/passage.ts'
import { presets } from '../src/island/quality.ts'

const path = passage('')
const earth = new Sphere(new Vector3(), 1)

test('approach keeps the selected surface point on the camera axis and clears the Earth', () => {
  for (const distance of [1.91, 4.12, 7]) {
    const view = new PerspectiveCamera(37, 16 / 9, 0.01, 30)
    view.position.set(-0.48, 0.22, -0.85).setLength(distance)
    view.lookAt(0, 0, 0)
    const point = view.position.clone().normalize()
    for (let i = 0; i <= 100; i++) {
      const camera = path.approach(view, crossing * i / 100)
      const ray = new Ray(camera.position, camera.getWorldDirection(new Vector3()))
      assert.ok(ray.intersectSphere(earth, new Vector3()).distanceTo(point) < 1e-7)
      assert.ok(camera.position.length() > 1 + camera.near)
    }
    assert.ok(Math.abs(view.position.length() - distance) < 1e-8)
  }
})

test('arrival matches the first lagoon frame and departure follows the actual visitor camera', () => {
  globalThis.innerWidth = 1920
  globalThis.innerHeight = 1080
  const view = new PerspectiveCamera(48, 16 / 9)
  view.position.set(220, 117, 454)
  view.lookAt(-103, 49, 5)
  const check = camera => {
    assert.ok(camera.position.distanceTo(view.position) < 1e-7)
    assert.ok(camera.quaternion.angleTo(view.quaternion) < 1e-6)
    assert.equal(camera.fov, view.fov)
  }
  check(path.coast(1))
  view.position.set(14, 2.1, 94)
  view.lookAt(-5, 12, 36)
  view.fov = 74
  check(path.coast(1, view))
  for (let i = 0; i <= 100; i++) {
    const camera = path.coast(1 - i * (1 - crossing) / 100, view)
    assert.ok(camera.position.y >= 2.1 - 1e-7)
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite))
  }
})

test('graphics presets scale offscreen passes and preserve the original High budgets', () => {
  assert.equal(presets.High.shadow, 3072)
  assert.equal(presets.High.mirror, 512)
  const levels = Object.values(presets)
  for (const [i, level] of levels.entries()) {
    if (!i) continue
    for (const key of Object.keys(level)) assert.ok(level[key] >= levels[i - 1][key])
  }
})