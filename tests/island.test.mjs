import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { instances } from '../src/island/instances.ts'
import { channel, radius, spacing, width } from '../src/island/landform.ts'

const path = new URL('../public/island/relief.bin.gz', import.meta.url)
const pixels = gunzipSync(readFileSync(path))

function height(x, z) {
  const column = Math.round((x + radius) / spacing)
  const row = Math.round((z + radius) / spacing)
  return pixels.readUInt16BE(4 * (row * width + column)) / 160 - 64
}

test('the island rises above the lagoon and the ocean hides the grid edges', () => {
  assert.equal(pixels.length, width * width * 4)
  assert.ok(height(0, 220) < -10)
  assert.ok(height(-205, -125) > 140)
  for (let i = -radius; i <= radius; i += spacing) {
    assert.ok(height(-radius, i) < -12 && height(radius, i) < -12)
    assert.ok(height(i, -radius) < -12 && height(i, radius) < -12)
  }
})

test('the stream descends to the sea and clears its baked channel', () => {
  assert.equal(channel(-38).height - channel(-24).height, 46)
  let previous = Infinity
  for (let z = -154; z <= 90; z += spacing) {
    const water = channel(z)
    assert.ok(water.height <= previous && water.half > 0)
    assert.ok(height(water.x, z) < water.height, 'Stream blocked at ' + z)
    previous = water.height
  }
  assert.ok(previous <= 0)
})

test('culling keeps palm tints paired with transforms and restores all shadow casters', () => {
  const transforms = [-5, 0, 5].map(x => new T.Matrix4().makeTranslation(x, 0, 0))
  const colors = [0xff0000, 0x00ff00, 0x0000ff].map(rgb => new T.Color(rgb))
  const batch = instances(new T.BoxGeometry(), new T.ShaderMaterial(), transforms, colors)
  const view = new T.Frustum()
  const pan = x => batch.show(view.setFromProjectionMatrix(new T.Matrix4().makeTranslation(-x, 0, 0)))
  const check = (slot, source) => {
    const matrix = new T.Matrix4()
    const color = new T.Color()
    batch.mesh.getMatrixAt(slot, matrix)
    batch.mesh.getColorAt(slot, color)
    assert.ok(matrix.equals(transforms[source]))
    assert.ok(color.equals(colors[source]))
  }
  pan(5)
  assert.equal(batch.mesh.count, 1)
  check(0, 2)
  pan(12)
  assert.equal(batch.mesh.count, 0)
  pan(0)
  check(0, 1)
  batch.show()
  assert.equal(batch.mesh.count, 3)
  transforms.forEach((_, i) => check(i, i))
})
