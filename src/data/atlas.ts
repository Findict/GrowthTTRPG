import type { DetailArea } from '@/logic/atlas/healpix'
import type { Travel } from '@/logic/atlas/measure'
import details from './json/atlas-details.json'
import cultures from './json/cultures.json'
import places from './json/atlas.json'
import travel from './json/travel.json'

// The places on the globe (the /atlas page): data/json/atlas.json. "lat" and "lon" are degrees north and east; "in" is the
// id of the place it's part of. "facts" are shown as they are. "note" is the name of a note in Documentation/Rules: what's
// written there is shown with the place. The id is in the page's address (atlas/#marland). A city also has a "size", how
// many kilometres across it is drawn, and a "style": who built it. "icon" is what's on
// the pin of a city or place.
//
// Who lives there is in data/json/cultures.json. "species" is what's shown, and "note" its note in the rules; a culture without
// them has a species the rules don't have yet. "lives" is how much of a region's land is theirs, in percent. "ground" is
// what their land looks like, for the images (scripts/atlas.ts).
//
// Which areas have closer images than the rest is in data/json/atlas-details.json: up to "level", for everything in the
// "outline" (its corners, as [north, east] in degrees), or for what's "around" a place ("across": that many kilometres).
//
// How fast people travel, for measuring, is in data/json/travel.json. The rules don't say yet.

export type PlaceKind = 'continent' | 'region' | 'city' | 'ocean' | 'water' | 'place' | 'culture'

/** The small drawings on the pins. `src/components/atlas/PlaceIcon.vue` has what they look like. */
export const PLACE_ICONS = ['capital', 'city', 'port', 'village', 'peak', 'waterfall', 'lake', 'island', 'castle', 'ruin', 'temple', 'cave', 'lighthouse', 'camp'] as const
export type PlaceIcon = (typeof PLACE_ICONS)[number]

export interface Place {
  id: string
  kind: PlaceKind
  name: string
  lat: number
  lon: number
  in?: string
  note?: string
  summary: string
  facts: Record<string, string>
  /** On its pin. */
  icon?: PlaceIcon
  size?: number
  style?: 'orian' | 'harland'
}

export interface Culture extends Place {
  kind: 'culture'
  species?: string
  color: string
  lives: Record<string, number>
}

export const TRAVEL: Travel[] = travel

export const PLACES = places as unknown as Place[]

export const CULTURES = cultures.map((culture) => ({ ...culture, kind: 'culture', summary: '', facts: {} })) as unknown as Culture[]

export const findAtlasPlace = (id: string | null | undefined): Place | Culture | undefined =>
  PLACES.find((place) => place.id === id) ?? CULTURES.find((culture) => culture.id === id)

export const DETAILS: DetailArea[] = details.map(({ level, outline, around, across }) => ({
  level,
  outline: outline as [number, number][] | undefined,
  around: findAtlasPlace(around),
  across,
}))

export const isCulture = (place: Place | undefined): place is Culture => place?.kind === 'culture'

/** Who lives in a region, or on a continent: whoever has the most land first. */
export function culturesIn(place: Place): Culture[] {
  const regions = place.kind === 'continent' ? PLACES.filter((other) => other.kind === 'region' && other.in === place.id) : [place]
  const most = ({ lives }: Culture) => Math.max(0, ...regions.map(({ id }) => lives[id] ?? 0))
  return CULTURES.filter((culture) => most(culture) > 0).sort((a, b) => most(b) - most(a))
}
