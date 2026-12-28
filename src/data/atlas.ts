import { settledAreas, type DetailArea, type Settlement } from '@/logic/atlas/healpix'
import type { Travel } from '@/logic/atlas/measure'
import details from './json/atlas-details.json'
import paths from './json/atlas-paths.json'
import settlements from './json/atlas-settlements.json'
import cultures from './json/cultures.json'
import places from './json/atlas.json'
import travel from './json/travel.json'

// The places on the globe (the /atlas page): data/json/atlas.json. "lat" and "lon" are degrees north and east; "in" is the
// id of the place it's part of. "facts" are shown as they are. "note" is the name of a note in Documentation/Rules: what's
// written there is shown with the place. The id is in the page's address (atlas/#marland). A city or village also has a "size", how
// many kilometres across it is drawn, and a "style": who built it. "icon" is what's on
// the pin of a city or place.
//
// Who lives there is in data/json/cultures.json. "species" is what's shown, and "note" its note in the rules; a culture without
// them has a species the rules don't have yet. "lives" is how much of a region's land is theirs, in percent. "ground" is
// what their land looks like, for the images (scripts/atlas.ts).
//
// Which areas have closer images than the rest is in data/json/atlas-details.json: up to "level", for everything in the
// "outline" (its corners, as [north, east] in degrees), or for what's "around" a place or "along" a path ("across": that
// many kilometres). The paths are in data/json/atlas-paths.json: "npm run atlas -- --paths" finds their "line", and where
// people live around them: data/json/atlas-settlements.json, which have closer images too.
//
// How fast people travel, for measuring, is in data/json/travel.json. The rules don't say yet.

export type PlaceKind = 'continent' | 'region' | 'area' | 'city' | 'village' | 'ocean' | 'water' | 'place' | 'culture'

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
  /** What a village is built around: the road through it, the river, or a green. */
  layout?: 'road' | 'river' | 'green'
  style?: 'orian' | 'harland' | 'village' | 'storholm'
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

/**
 * `through`: the places it goes to, by id or as [north, east]. Another path's id is wherever that one is nearest. `line` and
 * `bridges` are found from that. `surface`: large roads have stones. `wide`: how many metres, if
 * it's not as wide as most.
 */
export interface AtlasPath {
  id: string
  name: string
  surface: 'stone' | 'dirt'
  wide?: number
  through: (string | [number, number])[]
  line: [number, number][]
  bridges: [[number, number], [number, number]][]
}
export const PATHS = paths as unknown as AtlasPath[]

export const SETTLEMENTS = settlements as unknown as Settlement[]

export const DETAILS: DetailArea[] = [
  ...(details as { level: number; outline?: number[][]; around?: string; along?: string; across?: number }[]).map(({ level, outline, around, along, across }) => ({
  level,
  outline: outline as [number, number][] | undefined,
  around: findAtlasPlace(around),
  along: PATHS.find(({ id }) => id === along)?.line,
  across,
  })),
  ...settledAreas(SETTLEMENTS),
]

export const isCulture = (place: Place | undefined): place is Culture => place?.kind === 'culture'

/** Who lives in a region, or on a continent: whoever has the most land first. */
export function culturesIn(place: Place): Culture[] {
  const regions = place.kind === 'continent' ? PLACES.filter((other) => other.kind === 'region' && other.in === place.id) : [place]
  const most = ({ lives }: Culture) => Math.max(0, ...regions.map(({ id }) => lives[id] ?? 0))
  return CULTURES.filter((culture) => most(culture) > 0).sort((a, b) => most(b) - most(a))
}
