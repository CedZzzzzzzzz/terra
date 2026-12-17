import type { Environment } from './environment'

export type Listener = { coast: number; fallsPan: number; seaPan: number; shelter: number }
type Surface = 'sand' | 'leaves' | 'rock' | 'water'

// All sound is synthesized locally. The graph is built inside the first click.
function createSoundscape(level: number) {
  const context = new AudioContext()
  const master = context.createGain()
  master.gain.value = 0.68 * level
  master.connect(context.destination)
  const noise = context.createBuffer(1, context.sampleRate * 9, context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const fallsPan = context.createStereoPanner()
  const seaPan = context.createStereoPanner()
  fallsPan.connect(master)
  seaPan.connect(master)
  function band(frequency: number, width: number, output: AudioNode = master) {
    const source = context.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = width
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(output)
    source.start(0, Math.random() * 8)
    return gain.gain
  }
  const surf = band(360, 0.71, seaPan)
  const leaves = band(1240, 1.4)
  const falls = band(2450, 0.56, fallsPan)
  const shower = band(5600, 0.83)
  const thunder = band(84, 1.2)
  const insects = band(4830, 29)
  let nextCall = 0
  const foot = context.createStereoPanner()
  foot.connect(master)
  let lastFoot = 1
  let nextRumble = 0
  let nextUpdate = 0

  // Short pitch sweeps in irregular phrases, from different positions in the trees.
  function birds(now: number, strength: number, direction?: number) {
    const pitch = 1260 + Math.random() * 940
    const pan = context.createStereoPanner()
    pan.pan.value = direction ?? Math.random() * 1.6 - 0.8
    pan.connect(master)
    const count = 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < count; i++) {
      const at = now + i * 0.19
      const tone = context.createOscillator()
      const volume = context.createGain()
      tone.frequency.setValueAtTime(pitch * (1 + i * 0.04), at)
      tone.frequency.exponentialRampToValueAtTime(pitch * 1.37, at + 0.058)
      tone.frequency.exponentialRampToValueAtTime(pitch * (0.85 + Math.random() * 0.3), at + 0.14)
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(strength * 0.037, at + 0.025)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.15)
      tone.connect(volume).connect(pan)
      tone.start(at)
      tone.stop(at + 0.16)
    }
  }

  // Combine the low footfall with a shorter layer of displaced material.
  function step(surface: Surface, running: boolean) {
    if (context.state !== 'running') return
    lastFoot *= -1
    foot.pan.value = lastFoot * 0.16
    const tone = { sand: 1900, leaves: 3400, rock: 850, water: 4600 }[surface]
    const duration = surface === 'water' ? 0.29 : surface === 'rock' ? 0.09 : 0.18
    const t = context.currentTime
    for (const hz of [165, tone]) {
      const source = context.createBufferSource()
      source.buffer = noise
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = hz * (0.83 + 0.34 * Math.random())
      filter.Q.value = surface === 'rock' ? 1.5 : 0.63
      const gain = context.createGain()
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime((hz === 165 ? 0.7 : 0.23) * (running ? 1.3 : 1), t + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
      source.connect(filter).connect(gain).connect(foot)
      source.start(t, Math.random() * 7, duration)
    }
  }
  function update(
    env: Environment,
    distance: number,
    altitude: number,
    day: number,
    listener?: Listener,
    callPan?: number,
  ) {
    const t = context.currentTime
    if (context.state !== 'running' || t < nextUpdate) return
    nextUpdate = t + 0.052
    const { wind, rain } = env
    const near = Math.exp(-altitude / 420)
    const swell = Math.sin(t * 0.86 + 0.7 * Math.sin(t * 0.33))
    const shore = listener ? Math.exp(-listener.coast / 45) : near
    fallsPan.pan.setTargetAtTime(listener?.fallsPan ?? 0, t, 0.12)
    seaPan.pan.setTargetAtTime(listener?.seaPan ?? 0, t, 0.12)
    surf.setTargetAtTime((0.2 + wind * 0.18) * (0.72 + swell * 0.27) * shore, t, 0.35)
    leaves.setTargetAtTime(
      (0.025 + 0.065 * (listener?.shelter ?? 0) + wind * wind * 0.2) * (0.85 + 0.15 * Math.sin(t * 1.46)),
      t,
      0.35,
    )
    falls.setTargetAtTime(
      ((listener ? 0.41 : 0.25) + rain * 0.08) * Math.exp(-distance / (listener ? 45 : 135)),
      t,
      0.3,
    )
    shower.setTargetAtTime(0.19 * rain * (1 - 0.55 * (listener?.shelter ?? 0)), t, 0.15)
    const trill = Math.max(0, Math.sin(t * 5.9)) * (0.6 + 0.4 * Math.sin(t * 27))
    insects.setTargetAtTime((0.016 + 0.14 * (1 - day)) * (1 - rain) * near * trill, t, 0.019)
    if (t >= nextCall && day > 0.32 && rain < 0.5) {
      birds(t, day * (1 - rain) * near, callPan)
      nextCall = t + 3 + Math.random() * 7
    }
    if (t >= nextRumble && rain > 0.85) {
      thunder.setTargetAtTime(0.82, t, 0.18)
      thunder.setTargetAtTime(0, t + 0.49, 1.3)
      nextRumble = t + 8 + Math.random() * 13
    }
  }
  return {
    context,
    update,
    step,
    setLevel(value: number) {
      master.gain.setTargetAtTime(0.68 * value, context.currentTime, 0.1)
    },
  }
}

export function ambience() {
  let graph: ReturnType<typeof createSoundscape> | undefined
  const button = document.getElementById('sound')!
  const toggles = ['film-sound', 'flight-sound'].map((id) => document.getElementById(id)!)
  let level = 0
  let muted = false
  for (const toggle of toggles) toggle.onclick = () => button.click()
  function indicate(on: boolean) {
    for (const toggle of toggles) toggle.setAttribute('aria-pressed', String(on))
    button.setAttribute('aria-pressed', String(on))
    document
      .getElementById('waves')!
      .setAttribute('d', on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'm16 10 5 5m0-5-5 5')
  }
  function stop() {
    graph?.context.suspend()
    indicate(false)
  }
  button.onclick = async () => {
    if (button.getAttribute('aria-pressed') === 'true') return stop()
    graph ??= createSoundscape(muted ? 0 : level)
    graph.setLevel(muted ? 0 : level)
    await graph.context.resume()
    indicate(graph.context.state === 'running')
  }
  return {
    stop,
    setLevel(value: number) {
      if (value === level) return
      level = value
      if (!muted && graph?.context.state === 'running') graph.setLevel(level)
    },
    mute(value: boolean) {
      muted = value
      graph?.setLevel(value ? 0 : level)
    },
    step(surface: Surface, running: boolean) {
      graph?.step(surface, running)
    },
    update(
      env: Environment,
      distance: number,
      altitude: number,
      day: number,
      listener?: Listener,
      callPan?: number,
    ) {
      graph?.update(env, distance, altitude, day, listener, callPan)
    },
  }
}
