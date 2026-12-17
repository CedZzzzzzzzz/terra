import { MathUtils, Vector3 } from 'three'

type Height = (x: number, z: number) => number
export const beach = { x: 14, z: 94, yaw: -0.34 }

// Positions are in metres at the player's feet. Integrate short, equal steps
// independently of the frame rate so a long frame cannot skip a narrow trunk.
export function walker(height: Height, water: Height, blocked: (x: number, y: number, z: number) => boolean) {
  const feet = new Vector3()
  const speed = new Vector3()
  let remainder = 0
  let grounded = true
  let distance = 0
  const step = 1 / 120

  function reset() {
    feet.set(beach.x, height(beach.x, beach.z), beach.z)
    speed.set(0, 0, 0)
    distance = remainder = 0
    grounded = true
  }
  reset()

  function advance(x: number, z: number) {
    const floor = height(x, z)
    const dx = feet.x - x,
      dz = feet.z - z
    const run = Math.hypot(dx, dz)
    // Allow natural banks, but do not climb cliff faces by pressing into them.
    if (floor - feet.y > 0.89 * run + 1e-6 || feet.y - floor > 2.2) return false
    if (water(x, z) - floor > 0.94) return false
    let y = Math.max(feet.y, floor)
    if (Math.max(height(x + 0.32, z), height(x - 0.32, z), height(x, z + 0.32), height(x, z - 0.32)) > y + 0.46)
      return false
    if (blocked(x, y, z)) {
      // Step over small stones. Limit height relative to the terrain so this
      // cannot be used as a ladder up an outcrop.
      if (!grounded || y > floor + 0.28 || blocked(x, floor + 0.28, z)) return false
      while (y < floor + 0.28 && blocked(x, y, z)) y = Math.min(floor + 0.28, y + 0.035)
    }
    feet.set(x, y, z)
    return true
  }

  function move(dt: number, right: number, forward: number, yaw: number, running: boolean) {
    if (
      !Number.isFinite(feet.x + feet.y + feet.z) ||
      Math.max(Math.abs(feet.x), Math.abs(feet.z)) > 760 ||
      feet.y < height(feet.x, feet.z) - 0.2 ||
      feet.y > 255 ||
      water(feet.x, feet.z) - height(feet.x, feet.z) > 1
    )
      reset()
    const depth = water(feet.x, feet.z) - feet.y
    const pace =
      MathUtils.lerp(running ? 5.5 : 2.35, 1.08, MathUtils.smoothstep(depth, 0, 0.73)) /
      Math.max(1, Math.hypot(right, forward))
    const dx = (Math.cos(yaw) * right - Math.sin(yaw) * forward) * pace
    const dz = (-Math.sin(yaw) * right - Math.cos(yaw) * forward) * pace
    remainder += Math.min(dt, 0.15)
    while (remainder >= step) {
      remainder -= step
      const acceleration = grounded ? 16 : 3
      speed.x = MathUtils.damp(speed.x, dx, acceleration, step)
      speed.z = MathUtils.damp(speed.z, dz, acceleration, step)
      const x = feet.x,
        z = feet.z
      const nx = x + speed.x * step,
        nz = z + speed.z * step
      if (Math.abs(speed.x) + Math.abs(speed.z) > 0.001) {
        if (!advance(nx, nz)) {
          advance(nx, z)
          advance(feet.x, nz)
        }
      }
      const floor = height(feet.x, feet.z)
      speed.y -= 16 * step
      const nextY = Math.max(floor, feet.y + speed.y * step - (grounded ? 0.065 : 0))
      if (blocked(feet.x, nextY, feet.z)) {
        grounded = speed.y < 0
        speed.y = 0
      } else {
        feet.y = nextY
        grounded = feet.y === floor
        if (grounded) speed.y = 0
      }
      if (grounded) distance += Math.hypot(feet.x - x, feet.z - z)
    }
  }
  return {
    feet,
    speed,
    move,
    reset,
    get grounded() {
      return grounded
    },
    get distance() {
      return distance
    },
    jump() {
      if (grounded) {
        speed.y = 4.75
        grounded = false
      }
    },
  }
}
