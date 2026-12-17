import * as T from 'three'
import { radius, spacing, width } from './landform'

export async function loadTerrain() {
  const response = await fetch('island/relief.bin.gz')
  if (!response.ok || !response.body) throw new Error('Island elevation unavailable')
  const stream =
    response.headers.get('Content-Encoding') === 'gzip'
      ? response.body
      : response.body.pipeThrough(new DecompressionStream('gzip'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  if (data.length !== width * width * 4) throw new Error('Incomplete elevation data')
  const heights = new Float32Array(width * width)
  for (let i = 0; i < heights.length; i++) heights[i] = (data[i * 4] * 256 + data[i * 4 + 1]) / 160 - 64

  // Replace the original fixed afternoon sun mask. Keep the elevation and
  // ambient occlusion, and let rock placement paint the contact shadows.
  for (let i = 2; i < data.length; i += 4) data[i] = 255

  function height(x: number, z: number) {
    if (Math.max(Math.abs(x), Math.abs(z)) >= radius) return -52
    const u = (x + radius) / spacing,
      v = (z + radius) / spacing
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * width + i
    const dx = u - i,
      dz = v - j
    // Interpolate on the actual triangle beneath the plant or boulder.
    if (dx + dz < 1) return heights[k] * (1 - dx - dz) + heights[k + 1] * dx + heights[k + width] * dz
    return heights[k + width + 1] * (dx + dz - 1) + heights[k + 1] * (1 - dz) + heights[k + width] * (1 - dx)
  }

  async function grid(step: number) {
    const n = (width - 1) / step
    // Write directly into the final grid instead of building and rotating a
    // flat plane with temporary UVs, normals and several million JS numbers.
    const geo = new T.BufferGeometry()
    const pos = new T.BufferAttribute(new Float32Array((n + 1) ** 2 * 3), 3)
    const indices = new Uint32Array(n * n * 6)
    let k = 0
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const a = j * (n + 1) + i
        pos.setXYZ(a, i * step * spacing - radius, heights[(j * width + i) * step], j * step * spacing - radius)
        if (i === n || j === n) continue
        const b = a + n + 1
        indices[k++] = a
        indices[k++] = b
        indices[k++] = a + 1
        indices[k++] = b
        indices[k++] = b + 1
        indices[k++] = a + 1
      }
    }
    geo.setAttribute('position', pos)
    geo.setIndex(new T.BufferAttribute(indices, 1))
    if (step === 1) await new Promise(requestAnimationFrame)
    geo.computeVertexNormals()
    if (step === 1) await new Promise(requestAnimationFrame)
    // Deep water is opaque. Avoid rasterizing the ocean floor behind it.
    const visible = new Uint32Array(indices.length)
    k = 0
    // The tour approaches from the south. Draw the nearest ridges first.
    for (let i = indices.length - 3; i >= 0; i -= 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2]
      if (Math.max(pos.getY(a), pos.getY(b), pos.getY(c)) > -12) {
        visible[k++] = a
        visible[k++] = b
        visible[k++] = c
      }
    }
    geo.setIndex(new T.BufferAttribute(visible.slice(0, k), 1))
    return geo
  }

  // RG stores elevation, blue holds contact shadows and alpha holds ambient occlusion.
  function shade(x: number, z: number, size: number, opacity: number) {
    const cx = (x + radius) / spacing,
      cz = (z + radius) / spacing
    const r = Math.max(0.75, size / spacing)
    for (let i = Math.ceil(cx - r); i <= cx + r; i++) {
      for (let j = Math.ceil(cz - r); j <= cz + r; j++) {
        const t = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (r * r)
        if (t <= 0) continue
        const k = (j * width + i) * 4
        data[k + 2] = Math.min(data[k + 2], 255 * (1 - opacity * t))
        data[k + 3] = Math.min(data[k + 3], 255 * (1 - opacity * 0.42 * t))
      }
    }
  }
  const relief = new T.DataTexture(data, width, width)
  relief.minFilter = relief.magFilter = T.LinearFilter
  relief.needsUpdate = true
  return { height, grid, relief, shade }
}
export type Terrain = Awaited<ReturnType<typeof loadTerrain>>
