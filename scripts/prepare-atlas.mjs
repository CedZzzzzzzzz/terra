// Run with Node 24. Only the compressed result is needed by the app.
import { gzipSync } from 'node:zlib'
import { writeFile } from 'node:fs/promises'
import { inside } from '../src/geography.ts'

async function features(name) {
  const url = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_' + name + '.geojson'
  const response = await fetch(url)
  if (!response.ok) throw new Error(url + ' returned ' + response.status)
  return (await response.json()).features
}

// Some labels are offshore. Use the widest interior interval on the
// middle parallel of the largest polygon in that case.
function interiorPoint(polygons) {
  const area = ring => Math.abs(ring.slice(1).reduce((sum, [x, y], i) =>
    sum + ring[i][0] * y - ring[i][1] * x, 0))
  const largest = polygons.reduce((a, b) => area(a[0]) > area(b[0]) ? a : b)
  const latitudes = largest[0].map(p => p[1])
  const lat = (Math.min(...latitudes) + Math.max(...latitudes)) / 2
  const crossings = []
  for (const ring of largest) {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1]
      const [x2, y2] = ring[i]
      if ((y > lat) !== (y2 > lat)) crossings.push(x + (lat - y) * (x2 - x) / (y2 - y))
    }
  }
  crossings.sort((a, b) => a - b)
  let best = 0
  for (let i = 2; i < crossings.length; i += 2) {
    if (crossings[i + 1] - crossings[i] > crossings[best + 1] - crossings[best]) best = i
  }
  return [(crossings[best] + crossings[best + 1]) / 2, lat]
}

const places = await features('populated_places_simple')
// Natural Earth's place record assigns Kaédi to the other bank of the Senegal River.
const kaedi = places.find(place => place.properties.name === 'Kaédi')
kaedi.properties.adm0_a3 = 'MRT'
const codes = { SSD: 'SDS', SJM: 'NOR' }
const seen = new Set()
const borders = []
const countries = (await features('admin_0_countries')).map(({ properties: p, geometry }) => {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const rings = polygons.flat().map(ring => ring.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]))
  // Only shared land borders appear in the default view. Retain coastlines for picking.
  for (const ring of rings) {
    let line
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i]
      const key = [a, b].sort().join('|')
      if (seen.has(key)) {
        if (!line) {
          line = [a]
          borders.push(line)
        }
        line.push(b)
      } else {
        seen.add(key)
        line = undefined
      }
    }
  }
  // Russia's print label is in the west. Frame both coasts from central Siberia.
  let center = p.ADM0_A3 === 'RUS' ? [100, 62] : [p.LABEL_X, p.LABEL_Y]
  if (!inside(center, rings)) center = interiorPoint(polygons)
  if (!inside(center, rings)) throw new Error('Invalid destination for ' + p.NAME_EN)
  return {
    code: p.ADM0_A3, name: p.ADM0_A3 === 'CHN' ? 'China' : p.NAME_EN, region: p.SUBREGION, center, rings,
    places: places.filter(({ properties: city }) => (codes[city.adm0_a3] ?? city.adm0_a3) === p.ADM0_A3)
      .map(({ properties, geometry }) => ({ name: properties.name, point: geometry.coordinates })),
  }
})
countries.sort((a, b) => a.name.localeCompare(b.name, 'en'))
const data = gzipSync(JSON.stringify({ countries, borders }), { level: 9 })
await writeFile(new URL('../public/atlas.json.gz', import.meta.url), data)
console.log(countries.length, 'countries and territories,', borders.length, 'border paths,', data.length, 'bytes')
