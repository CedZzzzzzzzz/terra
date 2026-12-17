// Only offscreen passes and scene density change. The display buffer retains
// the same dimensions and antialiasing in every preset.
export const presets = {
  Performance: { shadow: 1536, mirror: 256, drops: 14000, birds: 5 },
  Balanced: { shadow: 2048, mirror: 384, drops: 26000, birds: 10 },
  High: { shadow: 3072, mirror: 512, drops: 44000, birds: 16 },
  Ultra: { shadow: 4096, mirror: 768, drops: 44000, birds: 16 },
}
type Quality = keyof typeof presets

export function graphics() {
  const menu = document.querySelector<HTMLSelectElement>('#quality')!
  let current: Quality = 'High'
  try {
    const saved = localStorage.getItem('terra.graphics')
    if (saved && Object.hasOwn(presets, saved)) current = saved as Quality
  } catch {
    /* Preferences are optional in private browsing. */
  }
  for (const name of Object.keys(presets)) menu.add(new Option(name))
  menu.value = current
  menu.onchange = () => {
    current = menu.value as Quality
    try {
      localStorage.setItem('terra.graphics', current)
    } catch {
      /* Keep the in-memory selection. */
    }
  }
  return () => presets[current]
}
