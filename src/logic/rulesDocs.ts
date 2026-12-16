import { headingId, render, type LinkResolver } from './markdown'

// The rules notes (Documentation/Rules), built into the app, to read in it. Links between notes work like in Obsidian:
// [[Note]], [[Folder/Note]], [[Note#Heading|shown text]], or [[#Heading]] within the same note.

const files = import.meta.glob('../../Documentation/Rules/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

export interface RulesNote {
  /** Inside Rules, without .md: "Combat/Health and Wounds". */
  path: string
  /** The file's name: "Health and Wounds", or "_Combat" for a folder's own note. */
  name: string
  /** What it's called: "Combat" for "_Combat". */
  title: string
  /** The folders it's in: ["Combat"]. */
  folders: string[]
  text: string
}

const PREFIX = '../../Documentation/Rules/'

export const NOTES: RulesNote[] = Object.entries(files)
  .map(([file, text]) => {
    const path = file.slice(PREFIX.length).replace(/\.md$/, '')
    const parts = path.split('/')
    const name = parts[parts.length - 1]
    return { path, name, title: name.replace(/^_+/, ''), folders: parts.slice(0, -1), text }
  })
  .sort((a, b) => a.path.localeCompare(b.path))

/** The start: Overview, the rules' table of contents. */
export const HOME = 'Overview'

export function noteAt(path: string): RulesNote | undefined {
  return NOTES.find((note) => note.path === path)
}

/**
 * The note a link means, from the note it's in. Like Obsidian: a path's end ("Defending/Shields"), or a name. When
 * a name fits more than one note, the one nearest to `from` wins.
 */
export function findNote(target: string, from?: RulesNote): RulesNote | undefined {
  const wanted = target.replace(/\.md$/, '').toLowerCase()
  const fits = NOTES.filter((note) => {
    const path = note.path.toLowerCase()
    return path === wanted || path.endsWith(`/${wanted}`)
  })
  if (fits.length <= 1 || !from) return fits[0]
  // Nearest: shares the most folders with the note the link is in.
  const shared = (note: RulesNote) => {
    let n = 0
    while (n < note.folders.length && note.folders[n] === from.folders[n]) n++
    return n
  }
  return [...fits].sort((a, b) => shared(b) - shared(a) || a.path.length - b.path.length)[0]
}

/** A folder's own note, like Combat/_Combat, if it has one. */
export function folderNote(folders: string[]): RulesNote | undefined {
  const name = folders[folders.length - 1]
  return name ? noteAt(`${folders.join('/')}/_${name}`) : undefined
}

/** A note as HTML. Links carry the note and heading they go to, in data-note and data-heading. */
export function renderNote(note: RulesNote): string {
  const resolve: LinkResolver = (target, heading) => {
    const to = target ? findNote(target, note) : note
    if (!to) return null
    return { href: `#rules/${encodeURIComponent(to.path)}${heading ? `/${headingId(heading)}` : ''}`, note: to.path, heading }
  }
  return render(note.text, resolve)
}

/** Notes that fit a search: titles first, then text, each with a bit of the text around the first match. */
export function searchNotes(query: string): { note: RulesNote; snippet: string }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const plain = (text: string) =>
    text.replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').replace(/[*#>|]/g, ' ').replace(/\s+/g, ' ')
  const results: { note: RulesNote; snippet: string; score: number }[] = []
  for (const note of NOTES) {
    const text = plain(note.text)
    const haystack = `${note.title} ${text}`.toLowerCase()
    if (!words.every((word) => haystack.includes(word))) continue
    const at = text.toLowerCase().indexOf(words[0])
    const snippet = at === -1 ? text.slice(0, 140) : `${at > 40 ? '…' : ''}${text.slice(Math.max(0, at - 40), at + 100)}…`
    const score = words.every((word) => note.title.toLowerCase().includes(word)) ? 0 : 1
    results.push({ note, snippet: snippet.trim(), score })
  }
  return results.sort((a, b) => a.score - b.score || a.note.title.localeCompare(b.note.title)).slice(0, 30)
}
