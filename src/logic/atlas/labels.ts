import type { Place } from '@/data/atlas'
import { project, type Size, type View } from './camera'

// Which names and pins are on the globe, and where: none on the far side or over another one.

export interface Label {
  place: Place
  x: number
  y: number
}

/** From how high up each kind is shown. Continents are the other way around: gone once you're close. */
const CONTINENTS_FROM = 1.3
const PLACES_UNTIL = 2.2
const CULTURES_UNTIL = 1.9
const CITIES_UNTIL = 1.2
const WATERS_UNTIL = 1.5
const AREAS_UNTIL = 0.7
const VILLAGES_UNTIL = 0.16

const RANK = { region: 1, ocean: 2, continent: 3, culture: 4, city: 5, water: 6, area: 7, place: 8, village: 9 }
/** How much room a name takes, in pixels. */
const roomFor = ({ kind, name }: Place) =>
  kind === 'ocean' ? { width: name.length * 15, height: 30 } : kind === 'continent' ? { width: name.length * 26, height: 34 } : { width: name.length * 9 + 14, height: kind === 'place' ? 56 : kind === 'city' || kind === 'village' ? 44 : 26 }

/** How far from the globe's edge a name has to be, or it hangs over it. More for the wide ones. */
const MARGINS = { region: 0.12, ocean: 0.3, continent: 0.25, culture: 0.12, city: 0.05, water: 0.1, area: 0.1, place: 0.05, village: 0.05 }

export function labelsFor(places: readonly Place[], view: View, size: Size, selected: string | null = null): Label[] {
  const shown: Label[] = []
  const inOrder = [...places].sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || RANK[a.kind] - RANK[b.kind])
  for (const place of inOrder) {
    if (place.id !== selected) {
      if (place.kind === 'continent' && view.altitude < CONTINENTS_FROM) continue
      if (place.kind === 'culture' && view.altitude > CULTURES_UNTIL) continue
      if (place.kind === 'city' && view.altitude > CITIES_UNTIL) continue
      if (place.kind === 'water' && view.altitude > WATERS_UNTIL) continue
      if (place.kind === 'area' && view.altitude > AREAS_UNTIL) continue
      if (place.kind === 'village' && view.altitude > VILLAGES_UNTIL) continue
      if (place.kind === 'place' && view.altitude > PLACES_UNTIL) continue
    }
    const at = project(view, size, place, place.id === selected ? 0 : MARGINS[place.kind])
    if (!at || at.x < -40 || at.y < -40 || at.x > size.width + 40 || at.y > size.height + 40) continue
    const room = roomFor(place)
    const covered = shown.some((other) => {
      const there = roomFor(other.place)
      return Math.abs(other.x - at.x) < (there.width + room.width) / 2 && Math.abs(other.y - at.y) < (there.height + room.height) / 2
    })
    if (!covered) shown.push({ place, ...at })
  }
  return shown
}
