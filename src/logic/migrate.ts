// The game used to be called Tomes and Homes, and the browser kept its saves under "tomes-and-homes.…". They're
// moved to "growth.…" once, before anything reads them: this runs first (see main.ts).

const OLD_PREFIX = 'tomes-and-homes.'
const NEW_PREFIX = 'growth.'

function moveKeys(storage: Storage) {
  const old: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(OLD_PREFIX)) old.push(key)
  }
  for (const key of old) {
    const renamed = NEW_PREFIX + key.slice(OLD_PREFIX.length)
    const value = storage.getItem(key)
    // Something saved under the new name already wins.
    if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
    storage.removeItem(key)
  }
}

try {
  moveKeys(localStorage)
  moveKeys(sessionStorage)
} catch {
  // Storage that can't be read (private mode, blocked): there's nothing to move.
}
