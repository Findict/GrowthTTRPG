import { beforeEach, vi } from 'vitest'

// What the app's logic needs of a browser, for the tests: they run without one. Every test starts with nothing saved.

/** A browser's storage. `full`: nothing more fits. */
class TestStorage implements Storage {
  #saved = new Map<string, string>()
  full = false

  get length() {
    return this.#saved.size
  }
  key(index: number) {
    return [...this.#saved.keys()][index] ?? null
  }
  getItem(key: string) {
    return this.#saved.get(key) ?? null
  }
  setItem(key: string, value: string) {
    if (this.full) throw new DOMException('Full', 'QuotaExceededError')
    this.#saved.set(key, value)
  }
  removeItem(key: string) {
    this.#saved.delete(key)
  }
  clear() {
    this.#saved.clear()
    this.full = false
  }
}

export const storage = new TestStorage()
vi.stubGlobal('localStorage', storage)
vi.stubGlobal('window', new EventTarget())

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('window', new EventTarget())
})
