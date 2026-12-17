// Offline terrain sculpt and light bake. Run with Node 24.
import { gzipSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { channel, smooth, radius, width, spacing } from '../src/island/landform.ts'

const { sin, sqrt, min, max, abs, hypot, floor } = Math
let seed = 192015
const field = Float32Array.from({ length: 65536 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2147483648 - 1
})
const mix = (a, b, t) => a + (b - a) * t
function noise(x, y) {
  const i = floor(x),
    j = floor(y)
  const u = smooth(0, 1, x - i),
    v = smooth(0, 1, y - j)
  const row = k => mix(field[(k & 255) * 256 + (i & 255)], field[(k & 255) * 256 + ((i + 1) & 255)], u)
  return mix(row(j), row(j + 1), v)
}

// Crest centres, horizontal radii, elevation, shear and steepness. Grouped ridges
// share a weathered base. The eastern end slopes into a lower, grassy headland.
const ridges = [
  [-242, -172, 159, 145, 207, 0.53, 1.2],
  [-195, -120, 64, 112, 229, 0.36, 0.49],
  [-315, -91, 92, 123, 184, -0.15, 0.6],
  [-375, -72, 63, 54, 140, 0.35, 0.5],
  [-274, 8, 72, 84, 116, 0.38, 0.47],
  [-129, -93, 65, 112, 160, 0.33, 0.5],
  [-78, -223, 166, 152, 167, -0.65, 1.1],
  [-31, -174, 70, 120, 182, -0.44, 0.51],
  [95, -218, 159, 170, 142, -0.38, 1.35],
  [210, -244, 87, 130, 186, 0.13, 0.69],
  [152, -82, 100, 102, 115, -0.35, 0.72],
  [252, -96, 98, 78, 90, 0.7, 1.4],
  [338, -88, 134, 149, 75, 0.24, 1.48],
  [405, 54, 95, 117, 54, 0.42, 1.3],
  [304, 79, 87, 86, 65, 0.14, 1.15],
  [369, 153, 53, 76, 41, 0.23, 0.86],
  [-356, 128, 76, 127, 111, 0.46, 0.47],
  [-328, 207, 55, 88, 142, 0.34, 0.35],
  [-277, 250, 36, 49, 84, 0.16, 0.36],
  [-250, 290, 27, 31, 67, -0.22, 0.39],
  [-423, 189, 31, 49, 69, 0.45, 0.4],
  [-502, -169, 60, 96, 84, 0.15, 0.48],
  [488, -212, 49, 77, 61, -0.37, 0.56],
  [238, 326, 37, 50, 48, -0.35, 0.53],
  [184, 352, 21, 29, 30, 0.19, 0.37],
  [-472, 298, 38, 49, 65, 0.1, 0.39],
]
function elevation(x, z) {
  const fine = noise(x / 4, z / 4) + 0.38 * noise(x / 2, z / 2)
  const crags = noise(x / 12, z / 16) + 0.5 * noise(x / 7, z / 8)
  const fold = noise(x / 35, z / 43)
  const a = x + 38 * noise(x / 119, z / 138) + 9 * fold + 4 * crags + fine
  const b = z + 32 * noise(z / 121, x / 84) - 8 * noise(x / 34, z / 25) + 3 * crags + fine
  const coast = (cx, cz, rx, rz) => (1 - hypot((a - cx) / rx, (b - cz) / rz)) * min(rx, rz)
  let d = max(
    coast(0, -125, 524, 332),
    coast(-340, 97, 101, 191),
    coast(321, 99, 129, 211),
    coast(259, 227, 85, 79),
    coast(80, -321, 297, 176),
  )
  d = min(d, -coast(6, 334, 290, 239))
  const reefs = 1.9 * noise(x / 44, z / 42) + 1.3 * crags + 0.55 * fine
  let h =
    d > 0
      ? 0.112 * d + smooth(16, 167, d) * (35 + fold * 11 + crags * 4 + fine)
      : max(-52, 0.075 * d - 0.00049 * d * d + smooth(0, 45, -d) * reefs)
  const cut = abs(noise((x - 0.31 * z) / 9, z / 32))
  for (const [cx, cz, rx, rz, top, tilt, power] of ridges) {
    const dx = (a - cx - (b - cz) * tilt) / rx,
      dz = (b - cz) / rz
    const t = 1 - dx * dx - dz * dz
    if (t <= 0) continue
    const peak =
      (top * (Math.sqrt(t + 0.009) ** (power * 2) - 0.009 ** power)) / (1 - 0.009 ** power) -
      15 +
      smooth(0, 0.35, t) * (19 * fold + 11 * crags + 5 * fine - 15 * cut)
    // Soft union to avoid a crease along the intersection of two peaks.
    h = mix(h, max(h, peak) + max(0, 1 - abs(h - peak) / 18) ** 2 * 4.5, smooth(0, 0.08, t))
  }
  const river = channel(z)
  const bank = abs(x - river.x) - river.half
  const sides = max(0, bank)
  const water = river.height - 1.4 + sides * (0.58 + 0.25 * fold) + smooth(0, 12, sides) * (crags * 2 + fine)
  const valley = (1 - smooth(0, 48, sides)) * smooth(-194, -141, z) * (1 - smooth(78, 120, z))
  const bed =
    mix(water, min(h, water), smooth(0, 23, sides)) +
    3.8 * crags * smooth(0.2, 12, sides) * smooth(0, 25, river.height)
  return mix(h, bed, valley)
}
const heights = new Float32Array(width * width)
for (let j = 0; j < width; j++) {
  for (let i = 0; i < width; i++) {
    heights[j * width + i] = elevation(i * spacing - radius, j * spacing - radius)
  }
}
const pixels = new Uint8Array(heights.length * 4)
const sample = (i, j) => heights[Math.round(j) * width + Math.round(i)] ?? -52
const directions = Array.from({ length: 10 }, (_, i) => [Math.cos((i * Math.PI) / 5), sin((i * Math.PI) / 5)])
for (let j = 0; j < width; j++) {
  for (let i = 0; i < width; i++) {
    const index = j * width + i
    const h = heights[index]
    let light = 1,
      occlusion = 0
    if (h >= -14) {
      for (let t = 2; t < 176 && i > t; t += 1 + floor(t * 0.08)) {
        const horizon = (sample(i - t, j + 0.55 * t) - h) / (spacing * t)
        light = min(light, 1 - smooth(0.73, 0.91, horizon))
      }
      for (const [dx, dz] of directions) {
        let slope = 0
        for (const t of [2, 5, 11, 28]) slope = max(slope, (sample(i + t * dx, j + t * dz) - h) / (spacing * t))
        occlusion += slope / sqrt(1 + slope * slope)
      }
    }
    const q = Math.round((h + 64) * 160)
    pixels[4 * index] = q >> 8
    pixels[4 * index + 1] = q & 255
    pixels[4 * index + 2] = Math.round(255 * light)
    pixels[4 * index + 3] = Math.round(255 * (1 - occlusion / 10))
  }
}
writeFileSync(new URL('../public/island/relief.bin.gz', import.meta.url), gzipSync(pixels, { level: 9 }))
console.log('Baked elevation, sun visibility and ambient occlusion', width, '×', width)
