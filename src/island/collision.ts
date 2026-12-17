import { Matrix4, Quaternion, Vector3 } from 'three'
import type { landscape } from './landscape'

const cell = (x: number, z: number) => Math.floor(x / 8) + 1024 * Math.floor(z / 8)
export const radius = 0.32

// An upright capsule becomes a segment in the local space of each expanded
// obstacle. Test only the eight-metre cell containing the player's centre.
export function obstacles() {
  const cells = new Map<number, Matrix4[]>()
  const point = new Vector3()
  function add(center: Vector3, size: Vector3, rotation: Quaternion) {
    size.addScalar(radius)
    const inverse = new Matrix4().compose(center, rotation, size).invert()
    const extent = Math.max(size.x, size.y, size.z)
    for (let x = Math.floor((center.x - extent) / 8); x <= Math.floor((center.x + extent) / 8); x++) {
      for (let z = Math.floor((center.z - extent) / 8); z <= Math.floor((center.z + extent) / 8); z++) {
        const key = x + 1024 * z
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key)!.push(inverse)
      }
    }
  }
  function blocked(x: number, y: number, z: number) {
    const objects = cells.get(cell(x, z))
    if (!objects) return false
    for (const inverse of objects) {
      const e = inverse.elements
      point.set(x, y + radius, z).applyMatrix4(inverse)
      const t = Math.min(
        1.78 - 2 * radius,
        Math.max(0, -(point.x * e[4] + point.y * e[5] + point.z * e[6]) / (e[4] ** 2 + e[5] ** 2 + e[6] ** 2)),
      )
      if ((point.x + t * e[4]) ** 2 + (point.y + t * e[5]) ** 2 + (point.z + t * e[6]) ** 2 < 1) return true
    }
    return false
  }
  return { add, blocked }
}

export function islandObstacles(
  world: Awaited<ReturnType<typeof landscape>>,
  treeScale: (x: number, z: number) => number,
) {
  const grid = obstacles()
  const center = new Vector3(),
    size = new Vector3(),
    rotation = new Quaternion()
  for (const matrix of world.stones.transforms) {
    matrix.decompose(center, rotation, size)
    if (size.y < 0.34) continue
    grid.add(center, size.set(size.x * 1.19, size.y * 0.87, size.z * 1.15), rotation)
  }
  // Trace the same trunk bend as palmShape. The crown is above head height.
  for (const matrix of world.palms.transforms) {
    matrix.decompose(center, rotation, size)
    const width = size.x * 0.24,
      scale = size.y
    for (let i = 0; i < 7; i++) {
      const t = i / 12
      center.set(2.6 * t - 1.1 * t * t, 11 * t - 0.45, 0).applyMatrix4(matrix)
      grid.add(center, size.set(width, 0.78 * scale, width), rotation)
    }
  }
  const m = new Matrix4()
  for (let i = 0; i < world.logs.count; i++) {
    world.logs.getMatrixAt(i, m)
    m.decompose(center, rotation, size)
    grid.add(center, size.set(0.21, size.y * 0.6, 0.21), rotation)
  }
  rotation.identity()
  const { root, variation } = world.canopy.geometry.attributes
  for (let i = 0; i < root.count; i++) {
    if (variation.getW(i) >= 4) continue
    const x = root.getX(i),
      z = root.getZ(i)
    const scale = treeScale(x, z)
    if (scale < 0.25) continue
    const height = root.getW(i) * scale
    const r = height * 0.022
    center.set(x, world.land.height(x, z) + height * 0.24, z)
    grid.add(center, size.set(r, height * 0.4, r), rotation)
  }
  return grid
}
