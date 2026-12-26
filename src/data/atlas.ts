import places from './json/atlas.json'

// The places on the globe (the /atlas page): data/json/atlas.json. "lat" and "lon" are degrees north and east; "in" is the
// id of the place it's part of. "facts" are shown as they are. "note" is the name of a note in Documentation/Rules: what's
// written there is shown with the place. The id is in the page's address (atlas/#marland).

export type PlaceKind = 'continent' | 'region' | 'place'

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
}

export const PLACES = places as unknown as Place[]

export const findAtlasPlace = (id: string | null | undefined) => PLACES.find((place) => place.id === id)
