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

const RANK = { region: 1, continent: 2, place: 3 }
/** How much room a name takes, in pixels. */
const roomFor = ({ kind, name }: Place) =>
  kind === 'continent' ? { width: name.length * 26, height: 34 } : { width: name.length * 9 + 14, height: kind === 'place' ? 44 : 26 }

/** How far from the globe's edge a name has to be, or it hangs over it. More for the wide ones. */
const MARGINS = { region: 0.12, continent: 0.25, place: 0.05 }

export function labelsFor(places: readonly Place[], view: View, size: Size, selected: string | null = null): Label[] {
  const shown: Label[] = []
  const inOrder = [...places].sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || RANK[a.kind] - RANK[b.kind])
  for (const place of inOrder) {
    if (place.id !== selected) {
      if (place.kind === 'continent' && view.altitude < CONTINENTS_FROM) continue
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
