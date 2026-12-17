import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afternoon, climate, solarDirection, weather } from '../src/island/environment.ts'

test('sun crosses from east to west and wraps through midnight', () => {
  assert.ok(solarDirection(6).x > 0.99)
  assert.ok(solarDirection(12).y > 0.85)
  assert.ok(solarDirection(18).x < -0.99)
  assert.ok(solarDirection(0).y < 0)
  assert.ok(solarDirection(0).distanceTo(solarDirection(24)) < 1e-10)
})

test('clouds and wind precede the squall, then the ground stays wet as the sky clears', () => {
  assert.equal(afternoon(0).rain, 0)
  assert.ok(afternoon(27).cloud > afternoon(0).cloud)
  assert.ok(afternoon(27).wind > afternoon(0).wind)
  assert.equal(afternoon(27).rain, 0)
  assert.ok(afternoon(48).rain > 0.9)
  assert.ok(afternoon(66).rain < afternoon(48).rain)
  assert.equal(afternoon(70).rain, 0)
  assert.ok(afternoon(70).wet > 0.9)
  assert.ok(afternoon(90).cloud < 0.3)
  assert.ok(afternoon(90).hour > 17.5)
})

test('the automatic sequence pauses, reaches golden hour and hands off to the day cycle', () => {
  const sky = climate()
  const start = sky.update(0, true).hour
  assert.equal(sky.update(30, false).hour, start)
  assert.equal(sky.update(90, true).hour, afternoon(90).hour)
  assert.equal(sky.cycling, true)
  assert.ok(sky.update(1, true).hour > 17.6)
  sky.replay(true)
  assert.deepEqual(sky.update(0, true), afternoon(0))
})

test('manual time follows the short path through midnight and weather blends independently', () => {
  const sky = climate()
  sky.setTime(23.9)
  sky.update(4, false)
  sky.setTime(0.1)
  assert.ok(sky.update(0.1, false).hour > 23.9)
  sky.setWeather('Storm')
  const drizzle = sky.update(0.15, false).rain
  assert.ok(drizzle > 0 && drizzle < 0.5)
  for (const preset of Object.keys(weather)) {
    sky.setWeather(preset)
    const state = sky.update(20, false)
    assert.ok(Math.abs(state.hour - 0.1) < 1e-4)
    for (const property of ['rain', 'wind', 'cloud']) {
      assert.ok(Math.abs(state[property] - weather[preset][property]) < 1e-4)
    }
  }
  const last = { ...sky.update(0, false) }
  sky.replay()
  assert.deepEqual(sky.update(0, true), last)
  assert.equal(sky.update(3, true).rain, 0)
})
