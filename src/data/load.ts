import { MAGIC_NAMES } from './magic'
import { ALL_PROFICIENCIES } from './proficiencies'
import { STATS } from './stats'
import { idFromName, isId } from './ids'
import type { BackgroundKind, DataKind, EntryId } from '@/types'

// The game data (weapons, spells, traits and backgrounds) lives in the JSON files in data/json.
// This reads them and checks every entry. A mistake doesn't break the app: it's listed at the top of the page, and a
// broken entry is left out. Every entry has an "id", a GUID, and entries point to each other by it (data/ids).

/** Mistakes found in the data files, e.g. 'weapons.json, Short sword: "hands" should be 1 or 2, not 3'. */
export const DATA_PROBLEMS: string[] = []

/** Names a file can refer to. */
export const PROFICIENCY_NAMES: readonly string[] = ALL_PROFICIENCIES.map((p) => p.name)
export const MAGIC_VALUE_NAMES: readonly string[] = MAGIC_NAMES
export const STAT_NAMES: readonly string[] = STATS

class DataError extends Error {}

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

/** How a value looks in a message: "3", '"close"', "a list". */
function show(value: unknown): string {
  if (value === undefined) return 'missing'
  if (Array.isArray(value)) return 'a list'
  if (isFields(value)) return 'an object'
  return JSON.stringify(value)
}

/** "1 or 2", '"action" or "reaction"' */
function either(options: readonly (string | number)[]): string {
  const shown = options.map((option) => JSON.stringify(option))
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} or ${shown[shown.length - 1]}`
}

/** One object in a data file, read field by field. Reading a field marks it as known. */
export class Entry {
  private readonly read = new Set<string>()
  private readonly children: Entry[] = []
  /** Mistakes that don't stop the entry from being used. */
  private readonly warnings: string[] = []

  constructor(
    readonly where: string,
    private readonly fields: Fields,
  ) {}

  /** Stops reading: the entry is left out. */
  fail(message: string): never {
    throw new DataError(`${this.where}: ${message}`)
  }

  /** Notes a mistake, but keeps the entry. */
  warn(message: string) {
    this.warnings.push(`${this.where}: ${message}`)
  }

  has(key: string): boolean {
    return this.fields[key] !== undefined
  }

  /** The field as it is, unchecked. */
  raw(key: string): unknown {
    this.read.add(key)
    return this.fields[key]
  }

  /**
   * The entry's own "id". Without one it still works, with the id that belongs to its name: but then a new name makes it
   * another entry.
   */
  id<K extends DataKind>(kind: K, background?: BackgroundKind): EntryId<K> {
    const value = this.raw('id')
    if (value === undefined) {
      const id = idFromName(kind, this.text('name'), background)
      this.warn(`"id" is missing. Add "id": "${id}", or a renamed one isn't found again`)
      return id
    }
    if (!isId(value)) this.fail(`"id" should be a GUID, not ${show(value)}`)
    return value as EntryId<K>
  }

  /** The id of another entry, e.g. a creature's weapon, or null for none. Whether it's there is checked later. */
  link<K extends DataKind>(key: string, _kind: K): EntryId<K> | null {
    return this.textOrNull(key) as EntryId<K> | null
  }

  /** The ids of other entries, e.g. the spells something teaches. */
  links<K extends DataKind>(key: string, _kind: K): EntryId<K>[] {
    return this.texts(key) as EntryId<K>[]
  }

  text(key: string): string {
    const value = this.raw(key)
    if (typeof value !== 'string' || value.trim() === '') this.fail(`"${key}" should be some text, not ${show(value)}`)
    return value.trim()
  }

  number(key: string, { min, whole = true }: { min?: number; whole?: boolean } = {}): number {
    const value = this.raw(key)
    if (typeof value !== 'number' || !Number.isFinite(value)) this.fail(`"${key}" should be a number, not ${show(value)}`)
    if (whole && !Number.isInteger(value)) this.fail(`"${key}" should be a whole number, not ${value}`)
    if (min !== undefined && value < min) this.fail(`"${key}" should be ${min} or more, not ${value}`)
    return value
  }

  /** Some text, or null for "none". Left out counts as none too. */
  textOrNull(key: string): string | null {
    const value = this.raw(key)
    return value === null || value === undefined ? null : this.text(key)
  }

  /** A number, or null for "none". */
  numberOrNull(key: string, options?: { min?: number }): number | null {
    return this.raw(key) === null ? null : this.number(key, options)
  }

  bool(key: string): boolean {
    const value = this.raw(key)
    if (typeof value !== 'boolean') this.fail(`"${key}" should be true or false, not ${show(value)}`)
    return value
  }

  oneOf<T extends string | number>(key: string, options: readonly T[]): T {
    const value = this.raw(key)
    if (!options.includes(value as T)) this.fail(`"${key}" should be ${either(options)}, not ${show(value)}`)
    return value as T
  }

  /** A name from a list, e.g. a proficiency. */
  name(key: string, names: readonly string[], what: string): string {
    const value = this.text(key)
    if (!names.includes(value)) this.fail(`"${key}": "${value}" isn't a known ${what}`)
    return value
  }

  texts(key: string): string[] {
    const value = this.raw(key)
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
      this.fail(`"${key}" should be a list of texts, like ["…", "…"]`)
    return value as string[]
  }

  /** A list of numbers that must each be one of the options, e.g. die sizes. */
  numbersFrom<T extends number>(key: string, options: readonly T[]): T[] {
    const value = this.raw(key)
    if (!Array.isArray(value) || value.some((item) => !options.includes(item as T)))
      this.fail(`"${key}" should be a list of ${either(options)}`)
    return value as T[]
  }

  /**
   * Numbers by name, e.g. { "Swords": 2, "Strength": 1 }. A name that isn't known is left out with a warning:
   * the rest of the entry still counts.
   */
  amounts(key: string, names: readonly string[], what: string): Record<string, number> {
    const value = this.raw(key)
    if (!isFields(value)) this.fail(`"${key}" should be an object of names and numbers, like { "Swords": 2 }`)
    const amounts: Record<string, number> = {}
    for (const [name, amount] of Object.entries(value)) {
      if (typeof amount !== 'number' || !Number.isInteger(amount))
        this.fail(`"${key}": ${name} should be a whole number, not ${show(amount)}`)
      if (names.includes(name)) amounts[name] = amount
      else this.warn(`"${key}": "${name}" isn't a known ${what}, so it's left out`)
    }
    return amounts
  }

  /** How many of other entries, by their ids: { "…": 20 }. */
  counts<K extends DataKind>(key: string, _kind: K): { id: EntryId<K>; count: number }[] {
    const value = this.raw(key)
    if (!isFields(value)) this.fail(`"${key}" should be an object of ids and numbers, like { "…": 20 }`)
    return Object.entries(value).map(([id, count]) => {
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1)
        this.fail(`"${key}" should have whole numbers of 1 or more, not ${show(count)}`)
      return { id: id as EntryId<K>, count }
    })
  }

  /** A nested object, e.g. a roll. */
  object(key: string, label = key): Entry {
    const value = this.raw(key)
    if (!isFields(value)) this.fail(`"${key}" should be an object { … }, not ${show(value)}`)
    const child = new Entry(`${this.where}, ${label}`, value)
    this.children.push(child)
    return child
  }

  /** A list of objects, e.g. a card's actions. Each is named after its "name" field where it has one. */
  list(key: string): Entry[] {
    const value = this.raw(key)
    if (!Array.isArray(value)) this.fail(`"${key}" should be a list [ … ], not ${show(value)}`)
    return value.map((item, index) => {
      if (!isFields(item)) this.fail(`"${key}" ${index + 1} should be an object { … }, not ${show(item)}`)
      const label = typeof item.name === 'string' && item.name.trim() ? item.name : `${key} ${index + 1}`
      const child = new Entry(`${this.where}, ${label}`, item)
      this.children.push(child)
      return child
    })
  }

  /** Warnings, and fields that were never read: most likely a typo, like "damgae". */
  problems(): string[] {
    const unknown = Object.keys(this.fields)
      .filter((key) => !this.read.has(key))
      .map((key) => `${this.where}: "${key}" isn't a known field, so it's ignored`)
    return [...this.warnings, ...unknown, ...this.children.flatMap((child) => child.problems())]
  }
}

/**
 * Reads a list of objects, each with its own "id". An entry with a mistake is left out, and the mistake is listed in
 * `problems`.
 */
export function readEntries<T extends { id: string; name: string }>(
  file: string,
  data: unknown,
  readOne: (entry: Entry) => T,
): { list: T[]; problems: string[] } {
  if (!Array.isArray(data)) return { list: [], problems: [`${file}: should be a list: [ { … }, { … } ]`] }
  const list: T[] = []
  const problems: string[] = []
  data.forEach((value, index) => {
    const named = isFields(value) && typeof value.name === 'string' && value.name.trim() !== ''
    const where = `${file}, ${named ? value.name : `entry ${index + 1}`}`
    if (!isFields(value)) {
      problems.push(`${where}: should be an object { … }, not ${show(value)} (left out)`)
      return
    }
    try {
      const entry = new Entry(where, value)
      const item = readOne(entry)
      const twin = list.find((other) => other.id === item.id)
      if (twin) entry.fail(`it has the same "id" as ${twin.name}: give it one of its own`)
      problems.push(...entry.problems())
      list.push(item)
    } catch (error) {
      if (!(error instanceof DataError)) throw error
      problems.push(`${error.message} (left out)`)
    }
  })
  return { list, problems }
}

/** The ids of everything in the game's own files. */
const VANILLA = new Set<string>()

/** Whether it's one of the game's own, or homebrew that takes the place of one. */
export const isVanilla = (id: string) => VANILLA.has(id)

/** Reads one of the game's data files. Mistakes go to DATA_PROBLEMS, shown at the top of the page. */
export function readList<T extends { id: string; name: string }>(
  file: string,
  data: unknown,
  readOne: (entry: Entry) => T,
): T[] {
  const { list, problems } = readEntries(file, data, readOne)
  DATA_PROBLEMS.push(...problems)
  for (const { id } of list) VANILLA.add(id)
  return list
}

/** An entry's name in a list to pick from: homebrew with the same name as another one says so. */
export function labelIn(entry: { id: string; name: string }, list: readonly { id: string; name: string }[]): string {
  const shared = list.some((other) => other.name === entry.name && other.id !== entry.id)
  return shared && !isVanilla(entry.id) ? `${entry.name} (homebrew)` : entry.name
}

/**
 * Replaces what's in a list, keeping the list itself: whatever imported it sees the change. The data in use is the
 * game's, or the game's with a campaign's homebrew (logic/homebrew/homebrew), and changes with what's on screen.
 */
export function replaceAll<T>(list: T[], items: readonly T[]) {
  list.splice(0, list.length, ...items)
}

/** "+2 Swords, +1 Shields, −1 Charisma", in the order they're written. */
export function describeAmounts(amounts: Record<string, number>): string {
  return Object.entries(amounts)
    .map(([name, amount]) => `${amount < 0 ? '−' : '+'}${Math.abs(amount)} ${name}`)
    .join(', ')
}
