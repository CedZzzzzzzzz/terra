import { Mesh, Raycaster, Sphere, Vector2, Vector3 } from 'three'
import { boundaries } from './boundaries'
import { bounds, countryLookup, countryZoom, coordinates, loadAtlas, surfacePoint, type Country, type Destination } from './geography'
import type { orbit } from './orbit'

const byId = (id: string) => document.getElementById(id)!
const finder = document.querySelector<HTMLDialogElement>('#finder')!
const marker = byId('marker')
const tooltip = byId('hover')

function formatPoint(value: number, directions: string) {
  return Math.abs(value).toFixed(2) + '° ' + directions[value >= 0 ? 0 : 1]
}

function search(countries: Country[], select: (destination: Destination) => void) {
  const input = document.querySelector<HTMLInputElement>('#query')!
  const list = byId('matches')
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const choices = countries.flatMap(country => [
    { country, point: country.center, city: undefined },
    ...country.places.map(place => ({ country, point: place.point, city: place.name })),
  ]).map(item => ({ ...item, key: normalize(item.city ?? item.country.name) }))

  function populate() {
    const term = normalize(input.value.trim())
    const rank = (key: string) => key === term ? 0 : key.startsWith(term) ? 1 : 2
    const results = choices.filter(({ key, country, city }) => term
      ? key.includes(term) || (!city && country.code.toLowerCase() === term)
      : !city)
    if (term) results.sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))
    list.replaceChildren()
    list.scrollTop = 0
    for (const item of results) {
      const button = document.createElement('button')
      button.textContent = item.city ?? item.country.name
      const detail = document.createElement('small')
      detail.textContent = item.city ? item.country.name : item.country.region
      button.append(detail)
      button.onclick = () => {
        finder.close()
        select(item)
      }
      list.append(button)
    }
    if (term && 'amihan island'.startsWith(term)) {
      const island = document.createElement('button')
      island.textContent = 'Amihan Island'
      const detail = document.createElement('small')
      detail.textContent = 'Fictional island in the Philippines'
      island.append(detail)
      island.onclick = () => {
        finder.close()
        byId('amihan').click()
      }
      list.append(island)
    }
    if (!list.childElementCount) {
      const message = document.createElement('p')
      message.textContent = 'No matching places.'
      list.append(message)
    }
  }

  input.oninput = populate
  finder.onkeydown = event => {
    if (event.key === 'Enter' && event.target === input) {
      // Closing the dialog restores focus. Don't activate that button with the same Enter.
      event.preventDefault()
      list.querySelector('button')?.click()
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const active = list.querySelector('button:focus')
      const next = event.key === 'ArrowDown'
        ? (active ? active.nextElementSibling : list.firstElementChild)
        : (active?.previousElementSibling ?? input)
      if (next instanceof HTMLElement) next.focus()
    }
  }
  byId('find').hidden = false
  byId('find').onclick = () => {
    input.value = ''
    populate()
    finder.showModal()
    input.focus()
  }
}

export async function explore(canvas: HTMLCanvasElement, earth: Mesh, controls: ReturnType<typeof orbit>, invalidate: () => void) {
  const { countries, borders } = await loadAtlas()
  const locate = countryLookup(countries)
  const layer = boundaries(earth, borders, canvas)
  const { camera } = controls
  const ray = new Raycaster()
  const sphere = new Sphere(new Vector3(), 1)
  const screen = new Vector3()
  const local = new Vector3()
  const direction = new Vector3()
  let selected: Destination | undefined
  let hovered: Country | undefined
  let pointer: PointerEvent | undefined

  const small = countries.map(country => {
    const sizes = country.rings.map(ring => {
      const { west, east, north, south } = bounds([ring])
      return Math.max(east - west, north - south)
    })
    return { country, point: surfacePoint(country.center), size: Math.max(...sizes) }
  }).filter(entry => entry.size < 2.5)

  function project(world: Vector3) {
    if (world.dot(camera.position) <= 1) return false
    screen.copy(world).project(camera)
    screen.x = (1 + screen.x) * innerWidth / 2
    screen.y = (1 - screen.y) * innerHeight / 2
    return true
  }

  function pick(event: PointerEvent): Destination | undefined {
    const { clientX: x, clientY: y } = event
    const touch = event.pointerType === 'touch'
    // Keep the place's attribution at its visible marker, even on a simplified coastline.
    if (selected && !marker.hidden && project(direction) &&
        Math.hypot(x - screen.x, y - screen.y) <= (touch ? 18 : 12)) return selected
    ray.setFromCamera(new Vector2(2 * x / innerWidth - 1, 1 - 2 * y / innerHeight), camera)
    const hit = ray.ray.intersectSphere(sphere, new Vector3())
    if (!hit) return
    const point = coordinates(earth.worldToLocal(hit))
    const country = locate(point)
    // A microstate can share a single pixel with a neighbour. Keep the
    // wider touch allowance for open water, and favour precise land hits.
    let nearest: Country | undefined
    let distance = country ? (touch ? 2 : 0.8) : (touch ? 12 : 5)
    for (const island of small) {
      if (island.country === country) return { country, point }
      if (country && island.size > 0.25) continue
      if (!project(hit.copy(island.point).applyQuaternion(earth.quaternion))) continue
      const d = Math.hypot(x - screen.x, y - screen.y)
      if (d < distance) {
        nearest = island.country
        distance = d
      }
    }
    if (nearest) return { country: nearest, point: nearest.center }
    if (country) return { country, point }
  }

  function hover(country?: Country) {
    if (country === hovered) return
    hovered = country
    layer.hover(country)
    tooltip.hidden = !country
    tooltip.textContent = country?.name ?? ''
    canvas.classList.toggle('over-land', Boolean(country))
    invalidate()
  }

  function select(destination: Destination) {
    const { country, point, city } = destination
    pointer = undefined
    hover()
    selected = destination
    marker.hidden = true
    byId('visit').hidden = country.code !== 'PHL'
    layer.select(country)
    local.copy(surfacePoint(point))
    direction.copy(local).applyQuaternion(earth.quaternion)
    controls.flyTo(direction, city ? 0.9 : countryZoom(country, local))
    byId('region').textContent = city ? country.name + ', ' + country.region : country.region
    const title = byId('place')
    title.textContent = city ?? country.name
    title.classList.toggle('long', title.textContent.length > 15)
    document.querySelector('#coordinate span')!.textContent =
      formatPoint(point[1], 'NS') + ', ' + formatPoint(point[0], 'EW')
    byId('location').hidden = false
    document.body.classList.add('exploring')
    invalidate()
  }

  function clear() {
    if (!selected) return
    selected = undefined
    pointer = undefined
    hover()
    layer.select()
    marker.hidden = byId('location').hidden = true
    document.body.classList.remove('exploring')
    invalidate()
  }

  function update() {
    layer.group.visible = !document.body.matches('.hidden-ui, .travelling, .presenting:not(.exploring)')
    if (selected) {
      direction.copy(local).applyQuaternion(earth.quaternion)
      marker.hidden = !project(direction)
      if (!marker.hidden) marker.style.transform = 'translate(' + screen.x + 'px,' + screen.y + 'px)'
    }
    if (!pointer || controls.flying() || !layer.group.visible || document.querySelector('dialog[open]')) {
      hover()
      return
    }
    const target = pick(pointer)
    hover(target?.country === selected?.country ? undefined : target?.country)
    if (!hovered) return
    const x = Math.min(innerWidth - tooltip.offsetWidth - 10, pointer.clientX + 14)
    const y = pointer.clientY < 52 ? pointer.clientY + 16 : pointer.clientY - 42
    tooltip.style.transform = 'translate(' + x + 'px,' + y + 'px)'
  }

  function tap(event: PointerEvent) {
    if (!layer.group.visible) return
    const target = pick(event)
    if (target) select(target)
  }

  canvas.addEventListener('pointermove', event => {
    pointer = event.buttons || event.pointerType === 'touch' ? undefined : event
    invalidate()
  })
  canvas.addEventListener('pointerleave', () => {
    pointer = undefined
    hover()
  })
  byId('return').onclick = () => {
    clear()
    controls.reset()
  }
  const checkbox = document.querySelector<HTMLInputElement>('#borders')!
  layer.borders.visible = checkbox.checked
  checkbox.onchange = () => {
    layer.borders.visible = checkbox.checked
    invalidate()
  }
  byId('borders-row').hidden = false
  byId('select-hint').hidden = false
  search(countries, select)
  const philippines = countries.find(country => country.code === 'PHL')!
  byId('amihan').hidden = byId('showcase').hidden = false
  byId('amihan').onclick = () => {
    select({country: philippines, point: philippines.center})
    byId('visit').click()
  }
  invalidate()
  byId('visit').addEventListener('click', () => {
    if (!controls.flying() && direction.dot(camera.position.clone().normalize()) < .9999)
      controls.flyTo(direction, countryZoom(philippines, local))
    layer.group.visible = false
  })
  return { tap, update, clear }
}
