import { MathUtils, Vector3 } from 'three'

export type Coordinate = [longitude: number, latitude: number]
export type Country = {
  name: string
  code: string
  region: string
  center: Coordinate
  rings: Coordinate[][]
  places: { name: string, point: Coordinate }[]
}
export type Destination = { country: Country, point: Coordinate, city?: string }
export type Atlas = { countries: Country[], borders: Coordinate[][] }

export async function loadAtlas(): Promise<Atlas> {
  const response = await fetch('atlas.json.gz')
  if (!response.ok || !response.body) throw new Error('Country atlas unavailable')
  // Some static hosts set Content-Encoding and the browser decompresses automatically.
  if (response.headers.get('Content-Encoding') === 'gzip') return response.json()
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}

// Three's default sphere puts Greenwich on +X and 90° east on -Z.
export function surfacePoint([longitude, latitude]: Coordinate) {
  const lon = MathUtils.degToRad(longitude)
  const lat = MathUtils.degToRad(latitude)
  return new Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon))
}

export function coordinates({ x, y, z }: Vector3): Coordinate {
  return [MathUtils.radToDeg(Math.atan2(-z, x)), MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z)))]
}

// Count crossings across all rings. Holes cancel the enclosing polygon.
export function inside([x, y]: Coordinate, rings: Coordinate[][]) {
  let hit = false
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1]
      const [bx, by] = ring[i]
      if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) hit = !hit
    }
  }
  return hit
}

export function bounds(rings: Coordinate[][]) {
  let west = 180, east = -180, south = 90, north = -90
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      west = Math.min(west, lon)
      east = Math.max(east, lon)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
  }
  return { west, east, south, north }
}

// Fit a spherical cap around the chosen point. Detached territories more than
// 20° away should not shrink the local view, even across the date line.
export function countryZoom(country: Country, focus: Vector3) {
  const center = coordinates(focus)
  let radius = 0
  for (const ring of country.rings) {
    let nearest = Math.PI, farthest = 0
    for (const point of ring) {
      const angle = focus.angleTo(surfacePoint(point))
      nearest = Math.min(angle, nearest)
      farthest = Math.max(angle, farthest)
    }
    if (nearest < MathUtils.degToRad(20) || inside(center, [ring])) {
      radius = Math.max(radius, farthest)
    }
  }
  // Leave headroom for controls above and below a country at the default FOV.
  const distance = Math.cos(radius) + 4.45 * Math.sin(radius)
  const zoom = Math.log(4 / Math.sqrt(Math.max(1, distance * distance - 1)))
  return MathUtils.clamp(zoom, 0, 0.9)
}

export function countryLookup(countries: Country[]) {
  // Each island has its own box. A Pacific archipelago can span both edges of the map.
  const index = countries.map(country => ({
    country, boxes: country.rings.map(ring => bounds([ring])),
  }))
  return (point: Coordinate) => {
    const [x, y] = point
    for (const { country, boxes } of index) {
      const possible = boxes.some(({ west, east, south, north }) =>
        x >= west && x <= east && y >= south && y <= north)
      if (possible && inside(point, country.rings)) return country
    }
  }
}
