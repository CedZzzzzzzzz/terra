// Metres. The bay opens to the south (+Z). The crest and channel also guide the water meshes.
export const radius = 768
export const spacing = 2
export const width = (2 * radius) / spacing + 1

// Low growth on the exposed shoulder above the western riverbank. The
// walking meshes and their trunk colliders must use the same height.
export function treeScale(x: number, z: number) {
  const across = (x - 25 - 0.5 * (z - 5)) / 9
  const along = (z - 13) / 17
  return 0.08 + 0.92 * smooth(0.46, 1.15, across * across + along * along)
}

export function smooth(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function channel(z: number) {
  const x = 50 + 10 * Math.sin((z + 24) / 24) + 4 * Math.sin((z + 38) / 11)
  const pool = 17 * Math.exp(-(((z + 12) / 16) ** 2))
  const height =
    Math.max(-1, 5.8 - 0.065 * Math.max(z, 0)) + 46 * (1 - smooth(-38, -24, z)) + 0.105 * Math.max(0, -38 - z)
  return { x, height, half: 3.7 + pool + 1.3 * Math.sin(z / 10) + 4 * smooth(55, 98, z) }
}

// Use mean sea level for the walking limit so individual crests cannot trap
// the player. The stream mesh extends three metres into each bank.
export function waterHeight(x: number, z: number) {
  if (z < -154 || z > 91 || x < 15 || x > 90) return 0
  const river = channel(z)
  if (Math.abs(x - river.x) > river.half + 3) return 0
  return Math.max(0, river.height + 0.08)
}
