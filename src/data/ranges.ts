import type { Entry } from './load'

// How far weapons and spells reach, in meters (Rules/Equipment/Weapons#Range). 0: only yourself.

/** Ranges had names before they were numbers: homebrew from then still has them. */
const NAMED: Record<string, number> = { self: 0, touch: 1, close: 1, reach: 2, short: 10, long: 30 }

/** A range as it's in a file, in meters. Anything else comes back as it was. */
export const toMeters = (range: unknown): unknown => (typeof range === 'string' && Object.hasOwn(NAMED, range) ? NAMED[range] : range)

export function readRange(entry: Entry): number {
  const range = entry.raw('range')
  const meters = toMeters(range)
  return meters === range ? entry.number('range', { min: 0, whole: false }) : (meters as number)
}

/** "10 m" */
export const describeRange = (meters: number) => `${meters} m`
