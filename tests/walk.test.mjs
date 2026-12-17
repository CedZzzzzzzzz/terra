import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Quaternion } from 'three'
import { obstacles } from '../src/island/collision.ts'
import { walker, beach } from '../src/island/motion.ts'
import { waterHeight } from '../src/island/landform.ts'

const flat = () => 0
const free = () => false

test('fixed steps preserve walking distance, diagonal speed and recovery after a drop', () => {
  function travel(fps, side) {
    const player = walker(flat, flat, free)
    for (let i = 0; i < fps * 3; i++) player.move(1 / fps, side, 1, 0, false)
    const d = player.distance
    player.feet.y = -12
    player.move(0.02, 0, 0, 0, false)
    assert.deepEqual(player.feet.toArray(), [beach.x, 0, beach.z])
    return d
  }
  const distance = travel(60, 0)
  assert.ok(distance > 6.8 && distance < 7)
  for (const fps of [10, 24, 30, 90, 144]) assert.ok(Math.abs(travel(fps, 1) - distance) < 0.03)
})

test('collision stops sprinting at a narrow trunk and allows travel through a gap', () => {
  const grid = obstacles()
  for (const x of [beach.x, beach.x + 2]) {
    grid.add(new Vector3(x, 1, 90), new Vector3(0.15, 2, 0.15), new Quaternion())
  }
  const player = walker(flat, flat, grid.blocked)
  for (let i = 0; i < 25; i++) player.move(0.1, 0, 1, 0, true)
  assert.ok(player.feet.z > 90.3 && player.feet.z < 91)
  player.feet.x++
  for (let i = 0; i < 20; i++) player.move(0.1, 0, 1, 0, true)
  assert.ok(player.feet.z < 86)
})

test('one jump lands at ground level and a steep wall cannot be climbed', () => {
  const h = (_, z) => Math.max(0, 90 - z) * 2
  const player = walker(h, flat, free)
  player.jump()
  for (let i = 0; i < 15; i++) {
    player.move(1 / 60, 0, 0, 0, false)
    player.jump()
  }
  assert.ok(player.feet.y > 0.59 && player.feet.y < 0.76)
  for (let i = 0; i < 200; i++) player.move(0.02, 0, 1, 0, false)
  assert.equal(player.grounded, true)
  assert.equal(player.feet.y, 0)
  assert.ok(player.feet.z >= 90 && player.feet.z < 91)
})

test('wading slows travel and deep water stops movement in both sea and channel', () => {
  const player = walker((x, z) => Math.min(0, (z - 94) * 0.22), waterHeight, free)
  for (let i = 0; i < 240; i++) player.move(1 / 60, 0, 1, 0, true)
  assert.ok(player.feet.y >= -0.94 && player.feet.y < -0.8)
  assert.ok(waterHeight(53, -12) > 5)
  assert.equal(waterHeight(12, -12), 0)
})

test('steps clear low stones but a rotated boulder blocks across cell boundaries', () => {
  const grid = obstacles()
  grid.add(new Vector3(14, 0, 92), new Vector3(0.5, 0.19, 0.5), new Quaternion())
  const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
  grid.add(new Vector3(14, 0.35, 87.5), new Vector3(1.8, 1.3, 0.8), tilt)
  const player = walker(flat, flat, grid.blocked)
  let highest = 0
  for (let i = 0; i < 180; i++) {
    player.move(1 / 60, 0, 1, 0, false)
    highest = Math.max(highest, player.feet.y)
    assert.equal(grid.blocked(...player.feet.toArray()), false)
  }
  assert.ok(highest >= 0.18 && highest <= 0.28)
  assert.ok(player.feet.z > 89 && player.feet.z < 90)
})

test('standing still on a bank does not slide and invalid positions reset safely', () => {
  const player = walker((_, z) => 0.47 * z, flat, free)
  const start = player.feet.clone()
  for (let i = 0; i < 120; i++) player.move(1 / 24, 0, 0, 0, false)
  assert.ok(start.equals(player.feet))
  for (const x of [NaN, Infinity, 800]) {
    player.feet.x = x
    player.move(1 / 60, 0, 0, 0, false)
    assert.ok(start.equals(player.feet))
  }
})
