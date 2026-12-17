import * as T from 'three'
import { instances } from './instances'
import { channel } from './landform'
import type { Terrain } from './terrain'

const rand = T.MathUtils.seededRandom
// Fractured stones share the cliff material. Axes differ across the outcrop,
// river and strand so they sit into the slope at different depths.
export function rocks(land: Terrain, material: T.ShaderMaterial) {
  const stone = new T.ShaderMaterial({
    uniforms: material.uniforms,
    defines: { STONE: 1 },
    vertexShader: material.vertexShader,
    fragmentShader: material.fragmentShader,
  })
  const geo = new T.IcosahedronGeometry(1, 2)
  geo.deleteAttribute('uv')
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const grain =
      1 + 0.105 * Math.sin(6 * x + 3 * y) * Math.cos(5 * z - 2 * y) + 0.06 * Math.cos(14 * x + 9 * y + 4 * z)
    p.setXYZ(i, x * grain + 0.16 * y, Math.min(0.72, y) * grain, z * grain)
  }
  geo.computeVertexNormals()
  for (let i = 0; i < p.count; i++) {
    const n = new T.Vector3().fromBufferAttribute(geo.attributes.normal, i)
    n.lerp(new T.Vector3().fromBufferAttribute(p, i).normalize(), 0.52).normalize()
    geo.attributes.normal.setXYZ(i, n.x, n.y, n.z)
  }

  const pieces: T.Matrix4[] = []
  const transform = new T.Object3D()
  function place(x: number, z: number, r: number, tall: number) {
    const y = land.height(x, z)
    if (y < -r * 0.7) return
    if (z > -55 && z < -18 && Math.abs(x - channel(z).x) < 6 + r) return
    // Nest outcrops in the uphill side of the cliff instead of balancing on its face.
    const slopeX = land.height(x + 1, z) - land.height(x - 1, z)
    const slopeZ = land.height(x, z + 1) - land.height(x, z - 1)
    const slope = Math.hypot(slopeX, slopeZ)
    const inset = (0.61 * r) / Math.max(4, slope)
    transform.position.set(x + slopeX * inset, y - 0.24 * r, z + slopeZ * inset)
    transform.rotation.set((rand() - 0.5) * 0.48, rand() * 6.28, (rand() - 0.5) * 0.49)
    transform.scale.set(r, tall, r * (0.43 + 0.55 * rand()))
    transform.updateMatrix()
    pieces.push(transform.matrix.clone())
    land.shade(x, z, 1.25 * r, 0.57)
  }

  for (let i = 0; i < 4600; i++) {
    const x = rand() * 1110 - 555,
      z = rand() * 870 - 500
    const y = land.height(x, z)
    const slope =
      Math.abs(land.height(x, z - 3) - land.height(x, z + 3)) +
      Math.abs(land.height(x - 3, z) - land.height(x + 3, z))
    if (y > 7 && slope > 9) {
      const r = 1.3 + rand() * 3.7
      place(x, z, r, r * (1.3 + rand() * 2.6))
    } else if (y > -2 && y < 2.9 && rand() < 0.46) {
      const size = 0.35 + rand() ** 2 * 3.7
      for (let j = 0; j < 7; j++) {
        const r = size * (1 - j * 0.13)
        place(x + (rand() - 0.5) * size * 5, z + (rand() - 0.5) * size * 5, r, r * 1.12)
      }
    }
  }
  for (let i = 0; i < 500; i++) {
    const z = rand() * 131 - 49,
      c = channel(z)
    const bank = (i % 2 ? 1 : -1) * (c.half + rand() * 8 - 1.1)
    const r = 0.3 + rand() ** 2 * (z < -24 ? 3.8 : 2.1)
    place(c.x + bank, z, r, z < -24 ? 3 * r : r)
  }
  for (let i = 0; i < 44; i++) {
    const r = 0.6 + rand() ** 2 * 4.1
    const x = (i % 2 ? 1 : -1) * (8 + rand() * 29)
    place(49 + x, -35 + rand() * 12, r, 2 * r)
  }
  return instances(geo, stone, pieces)
}
