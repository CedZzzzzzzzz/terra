import * as THREE from 'three'
import { bounds, surfacePoint, type Coordinate, type Country } from './geography'

function lines(paths: Coordinate[][]) {
  const positions: number[] = []
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1]
      const [x2, y2] = path[i]
      // The atlas splits islands at ±180°. Don't draw the cuts or the polar cap.
      if ((Math.abs(x) === 180 && Math.abs(x2) === 180) || Math.abs(x2 - x) > 180) continue
      // Subdivide long, straight borders so the chords don't sink into the sphere.
      const steps = Math.ceil(Math.max(Math.abs(x2 - x), Math.abs(y2 - y)))
      let a = surfacePoint(path[i - 1])
      for (let j = 1; j <= steps; j++) {
        const b = surfacePoint([x + (x2 - x) * j / steps, y + (y2 - y) * j / steps])
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z)
        a = b
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

function outline(geometry: THREE.BufferGeometry, color: number, opacity: number) {
  const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
  }))
  line.scale.setScalar(1.00008)
  line.renderOrder = 2
  return line
}

export function boundaries(earth: THREE.Mesh, paths: Coordinate[][], canvas: HTMLCanvasElement) {
  const group = new THREE.Group()
  earth.add(group)
  const borders = outline(lines(paths), 0xfff1d6, 0.32)
  group.add(borders)

  // Reuse the exact surface mesh. Only rasterize the active country's bounds
  // into a small mask when the country changes, never during camera movement.
  function highlight(selected: boolean) {
    const mask = document.createElement('canvas')
    mask.width = 768
    mask.height = 512
    const ctx = mask.getContext('2d')!
    const map = new THREE.CanvasTexture(mask)
    map.generateMipmaps = false
    map.minFilter = THREE.LinearFilter
    const fill = new THREE.Mesh(earth.geometry, new THREE.MeshBasicMaterial({
      map, color: 0xffc475, transparent: true, opacity: selected ? 0.21 : 0.12,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }))
    const edge = outline(new THREE.BufferGeometry(), 0xffda9e, selected ? 1 : 0.73)
    // Release the old renderer's buffers before the next country replaces this geometry.
    // The CPU vertices remain available to redraw the current outline on restore.
    canvas.addEventListener('webglcontextlost', () => edge.geometry.dispose())
    edge.renderOrder = 3
    fill.visible = edge.visible = false
    group.add(fill, edge)

    return (country?: Country) => {
      fill.visible = edge.visible = Boolean(country)
      if (!country) return
      edge.geometry.dispose()
      edge.geometry = lines(country.rings)
      const { west, east, south, north } = bounds(country.rings)
      // Masks spanning the date line must filter across the seam without a clear margin.
      const wrap = west === -180 && east === 180
      map.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
      const pad = wrap ? 0 : 4
      const sx = (mask.width - 2 * pad) / (east - west)
      const sy = (mask.height - 8) / (north - south)
      ctx.clearRect(0, 0, mask.width, mask.height)
      ctx.beginPath()
      for (const ring of country.rings) {
        ctx.moveTo(pad + (ring[0][0] - west) * sx, 4 + (north - ring[0][1]) * sy)
        for (const [lon, lat] of ring) ctx.lineTo(pad + (lon - west) * sx, 4 + (north - lat) * sy)
        ctx.closePath()
      }
      ctx.fillStyle = 'white'
      ctx.fill('evenodd')
      map.repeat.set(360 * sx / mask.width, 180 * sy / mask.height)
      map.offset.set((pad - (west + 180) * sx) / mask.width, (4 - (south + 90) * sy) / mask.height)
      map.needsUpdate = true
    }
  }

  return { group, borders, hover: highlight(false), select: highlight(true) }
}
