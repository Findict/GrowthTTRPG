import { sha256 } from '@/logic/shared/hash'
import type { BackgroundKind, DataKind, EntryId } from '@/types'

// Ids: what everything in the data is known by. Every weapon, armor, spell, trait, background, item, creature and
// personality has a GUID, and whatever uses one (a character, an encounter, another entry) points to it by that GUID. So
// a name can change, and two things can share a name, without anything losing track.

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export const isId = (value: unknown): value is string => typeof value === 'string' && GUID.test(value)

/** 32 hex digits, written as a GUID. */
const asGuid = (hex: string) =>
  [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-')

/** A new GUID. */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // randomUUID is only there on https and localhost. Random bytes always are.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return asGuid(Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''))
}

/**
 * The GUID that belongs to a name: always the same one for the same kind and name. For what was made before there were
 * ids, when everything went by name: old characters, encounters and files find their way with it, in any browser. The
 * game's own entries got theirs this way too, so this also finds one of those by the name it had then.
 */
export function idFromName<K extends DataKind>(kind: K, name: string, background?: BackgroundKind): EntryId<K> {
  // A childhood and a young adult background could share a name.
  const hex = sha256(['growth', kind, ...(background ? [background] : []), name.trim()].join('\n'))
  return asGuid(`${hex.slice(0, 12)}8${hex.slice(13, 16)}a${hex.slice(17, 32)}`) as EntryId<K>
}

/** An id as it is, or a name from before there were ids as the id that belongs to it. */
export function toId<K extends DataKind>(kind: K, value: string, background?: BackgroundKind): EntryId<K> {
  return isId(value) ? (value as EntryId<K>) : idFromName(kind, value, background)
}

/** What a data file points to: by id, or written by hand, by name. A name that isn't in the list stays as it is. */
export function linkTo<T extends { id: string; name: string }>(value: string, list: readonly T[]): T['id'] {
  return isId(value) ? value : (list.find((entry) => entry.name === value)?.id ?? value)
}
