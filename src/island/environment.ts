import { MathUtils, Vector3 } from 'three'

export const weather = {
  Clear: { cloud: 0.08, wind: 0.16, rain: 0 },
  'Partly cloudy': { cloud: 0.32, wind: 0.32, rain: 0 },
  Overcast: { cloud: 0.84, wind: 0.53, rain: 0 },
  'Tropical rain': { cloud: 0.92, wind: 0.72, rain: 0.72 },
  Storm: { cloud: 1, wind: 1, rain: 1 },
}
export type Weather = keyof typeof weather
export type Environment = { hour: number; cloud: number; wind: number; rain: number; wet: number }

const { smoothstep, damp } = MathUtils
export const wrapHour = (hour: number) => (hour + 24) % 24

// The first circuit follows the six existing 15-second shots. Water on leaves
// and sand dries more slowly than the passing squall.
export function afternoon(seconds: number): Environment {
  const swell = (a: number, b: number, c: number, d: number) =>
    smoothstep(seconds, a, b) - smoothstep(seconds, c, d)
  return {
    hour: 15.55 + 2.05 * smoothstep(seconds, 0, 90),
    cloud: 0.26 + 0.72 * swell(9, 40, 58, 84),
    wind: 0.3 + 0.65 * swell(19, 43, 55, 79),
    rain: 0.93 * swell(32, 48, 56, 70),
    wet: swell(33, 49, 67, 113),
  }
}

// A local, stylized solar arc. East is +X and south is +Z.
export function solarDirection(hour: number, out = new Vector3()) {
  const angle = ((hour - 6) * Math.PI) / 12
  const height = Math.sin(angle)
  return out.set(Math.cos(angle), height * 0.9, height * 0.43 + 0.065).normalize()
}

export function climate() {
  const state = afternoon(0)
  let sequence = 0
  let cycle = false
  let target = state.hour
  let preset: Weather = 'Partly cloudy'
  let transition = 0
  const start = afternoon(0)

  function manual() {
    if (sequence >= 0) {
      target = state.hour
      preset =
        state.rain > 0.82
          ? 'Storm'
          : state.rain > 0.25
            ? 'Tropical rain'
            : state.cloud > 0.64
              ? 'Overcast'
              : 'Partly cloudy'
      sequence = -1
    }
  }
  function update(dt: number, playing: boolean) {
    if (sequence >= 0) {
      if (playing) sequence += dt
      const next = afternoon(sequence)
      transition = Math.max(0, transition - dt)
      if (transition === 0) Object.assign(state, next)
      else {
        const weight = 1 - smoothstep(transition, 0, 3)
        state.hour = wrapHour(start.hour + (((next.hour - start.hour + 36) % 24) - 12) * weight)
        for (const key of ['cloud', 'wind', 'rain', 'wet'] as const)
          state[key] = MathUtils.lerp(start[key], next[key], weight)
      }
      if (sequence >= 90) {
        manual()
        cycle = true
        preset = 'Partly cloudy'
      }
    } else {
      if (cycle) target = wrapHour(target + dt / 15)
      const delta = ((target - state.hour + 36) % 24) - 12
      state.hour = wrapHour(state.hour + damp(0, delta, 4, dt))
      const to = weather[preset]
      state.cloud = damp(state.cloud, to.cloud, 0.86, dt)
      state.wind = damp(state.wind, to.wind, 0.78, dt)
      state.rain = damp(state.rain, to.rain, 0.88, dt)
      state.wet = damp(state.wet, Math.min(1, state.rain * 2), state.rain > 0.25 ? 0.55 : 0.055, dt)
    }
    return state
  }
  return {
    update,
    get automatic() {
      return sequence >= 0
    },
    get cycling() {
      return cycle
    },
    get preset() {
      return preset
    },
    get hour() {
      return target
    },
    setTime(value: number) {
      manual()
      cycle = false
      target = value
    },
    setCycle(enabled: boolean) {
      manual()
      cycle = enabled
    },
    setWeather(value: Weather) {
      manual()
      preset = value
    },
    replay(immediate = false) {
      sequence = 0
      cycle = false
      Object.assign(start, state)
      transition = immediate ? 0 : 3
    },
  }
}
