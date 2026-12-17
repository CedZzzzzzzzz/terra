import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { SphereGeometry, Vector3 } from 'three'
import { coordinates, countryLookup, countryZoom, surfacePoint } from '../src/geography.ts'

const data = readFileSync(new URL('../public/atlas.json.gz', import.meta.url))
const { countries } = JSON.parse(gunzipSync(data))
const locate = countryLookup(countries)

test('geographic coordinates match the UVs and positions of the Earth sphere', () => {
  const { position, uv } = new SphereGeometry(1, 64, 32).attributes
  for (let i = 0; i < position.count; i++) {
    const point = new Vector3().fromBufferAttribute(position, i)
    const lon = 360 * uv.getX(i) - 180
    const lat = 180 * uv.getY(i) - 90
    assert.ok(point.distanceTo(surfacePoint([lon, lat])) < 1e-6)
    const [x, y] = coordinates(point)
    assert.ok(Math.abs(y - lat) < 1e-5)
    // Longitude is ambiguous at either pole and at the two edges of the map.
    if (Math.abs(lat) < 90 && Math.abs(lon) < 180) assert.ok(Math.abs(x - lon) < 1e-5)
  }
})

test('every country destination is selectable and framed within the zoom limits', () => {
  assert.equal(countries.length, 242)
  for (const country of countries) {
    const point = surfacePoint(country.center)
    assert.equal(locate(coordinates(point)), country, country.name)
    const zoom = countryZoom(country, point)
    assert.ok(zoom >= 0 && zoom <= 0.9, country.name)
    for (const { name, point: [lon, lat] } of country.places) {
      assert.ok(Math.abs(lon) <= 180 && Math.abs(lat) <= 90, name)
    }
  }
})

test('picking distinguishes islands, polar land, enclaves and open water', () => {
  for (const lon of [-179.99, 179.99]) {
    assert.equal(locate([lon, -16.8])?.code, 'FJI')
    assert.equal(locate([lon, -89.9])?.code, 'ATA')
  }
  assert.equal(locate([15.62, 78.22])?.code, 'NOR')
  assert.equal(locate([28.5, -29.5])?.code, 'LSO')
  assert.equal(locate([103.82, 1.36])?.code, 'SGP')
  assert.equal(locate([0, 0]), undefined)
})
