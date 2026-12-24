import { reactive } from 'vue'

// Everything saved in the browser (localStorage) is read and written here, so that a save that can't be read is never
// lost: what's unreadable is set aside under a key of its own, before anything is written over it, and the rest still
// loads. The app says so at the top of the page (components/shared/SaveProblems).

/** Something in a save that couldn't be read, kept as it was. */
export interface Unreadable {
  /** The key it's kept under now. */
  key: string
  /** The key it was saved under. */
  from: string
  /** What it is, e.g. "Character: Ada". */
  what: string
  /** Exactly what was saved. */
  text: string
  /** When it was set aside. */
  at: string
}

const ASIDE_PREFIX = 'growth.unreadable.'

/** What's been set aside, until the user removes it. */
export const unreadable = reactive<Unreadable[]>([])

/** The keys the last save didn't work for, e.g. because the browser's storage is full: changes to them aren't kept. */
export const notSaved = reactive(new Set<string>())

/**
 * Keys with something unreadable that couldn't be set aside. They aren't written to: that would be the end of it.
 */
const blocked = new Set<string>()

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

function listUnreadable() {
  const found: Unreadable[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(ASIDE_PREFIX)) continue
      const text = localStorage.getItem(key) ?? ''
      try {
        const { from, what, text: saved, at } = JSON.parse(text) as Partial<Unreadable>
        found.push({ key, from: String(from), what: String(what), text: String(saved), at: String(at) })
      } catch {
        found.push({ key, from: key, what: 'Something saved', text, at: '' })
      }
    }
  } catch {
    // Storage that can't be read (blocked): there's nothing in it.
  }
  unreadable.splice(0, unreadable.length, ...found.sort((a, b) => a.at.localeCompare(b.at)))
}
listUnreadable()
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key.startsWith(ASIDE_PREFIX)) listUnreadable()
})

/** Removes something set aside, for good. */
export function removeUnreadable(key: string) {
  localStorage.removeItem(key)
  listUnreadable()
}

/** Saves a value. When that doesn't work, the app says so. */
export function save(key: string, value: unknown) {
  if (blocked.has(key)) return
  try {
    localStorage.setItem(key, JSON.stringify(value))
    notSaved.delete(key)
  } catch {
    notSaved.add(key)
  }
}

/** Reads one thing from a save. Null, or an error: it can't be read. */
export type Read<T> = (value: unknown) => T | null

/** Reads each thing in a list inside a save, e.g. a campaign's characters. What can't be read is set aside. */
export type ReadEach = <T>(values: unknown, what: string, read: Read<T>) => T[]

const nameIn = (value: unknown): string => {
  if (!isFields(value)) return ''
  const name = [value, value.character, value.ruleset].map((one) => (isFields(one) ? one.name : undefined))
  return String(name.find((one) => typeof one === 'string' && one.trim()) ?? '')
}

/** Loads a key with `read`, and sets aside what that couldn't read. */
function load<T>(key: string, what: string, empty: T, read: (saved: unknown, each: ReadEach) => T | null): T {
  let text: string | null
  try {
    text = localStorage.getItem(key)
  } catch {
    return empty
  }
  blocked.delete(key)
  notSaved.delete(key)
  if (text === null) return empty

  const found: Pick<Unreadable, 'what' | 'text'>[] = []
  const each: ReadEach = (values, kind, readOne) =>
    (Array.isArray(values) ? values : []).flatMap((value: unknown) => {
      try {
        const one = readOne(value)
        if (one !== null) return [one]
      } catch {
        // Set aside, below.
      }
      found.push({ what: [kind, nameIn(value)].filter(Boolean).join(': '), text: JSON.stringify(value) })
      return []
    })
  let result: T | null = null
  try {
    result = read(JSON.parse(text), each)
  } catch {
    // Not even JSON: all of it is set aside.
  }
  if (result === null) found.splice(0, found.length, { what: `All of: ${what}`, text })
  const loaded = result ?? empty
  if (found.length === 0) return loaded

  try {
    for (const one of found) {
      const aside = { from: key, ...one, at: new Date().toISOString() }
      localStorage.setItem(`${ASIDE_PREFIX}${crypto.getRandomValues(new Uint32Array(2)).join('-')}`, JSON.stringify(aside))
    }
  } catch {
    // No room: the save stays as it is, and isn't written to.
    blocked.add(key)
    notSaved.add(key)
    listUnreadable()
    return loaded
  }
  // They're safe: out of the save, so they aren't found again the next time.
  save(key, loaded)
  listUnreadable()
  return loaded
}

/** A saved list. `kind`: what one of them is, e.g. "Character". */
export function loadList<T>(key: string, what: string, kind: string, read: (value: unknown, each: ReadEach) => T | null): T[] {
  return load<T[]>(key, what, [], (saved, each) =>
    Array.isArray(saved) ? each(saved, kind, (value) => read(value, each)) : null,
  )
}

/** Things saved by id. */
export function loadRecord<T>(key: string, what: string, read: Read<T>): Record<string, T> {
  return load<Record<string, T>>(key, what, {}, (saved, each) =>
    isFields(saved)
      ? Object.fromEntries(
          each(Object.entries(saved), what, (entry) => {
            const [id, value] = entry as [string, unknown]
            const one = read(value)
            return one === null ? null : ([id, one] as const)
          }),
        )
      : null,
  )
}

/** For what's made whole later, where it's used: all it has to be is an object. */
export const readFields = <T>(value: unknown): T | null => (isFields(value) ? (value as T) : null)
