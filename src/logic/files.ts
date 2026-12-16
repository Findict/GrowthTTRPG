// Saving files from the browser, and writing JSON the way the data files in data/json are written.

/** Downloads text as a file. */
export function download(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** "My homebrew!" → "my-homebrew" */
export function fileNameFor(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'homebrew'
}

/** How wide a line may get before a list or object is spread over several lines. */
const WIDTH = 160

/** On one line: { "a": 1, "b": [2, 3] } */
function oneLine(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return value.length ? `[${value.map(oneLine).join(', ')}]` : '[]'
  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  return entries.length ? `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${oneLine(v)}`).join(', ')} }` : '{}'
}

/**
 * JSON like the data files: each entry over several lines, and anything inside it on one line when it fits, e.g.
 * "mods": { "Swords": 2 }, or a card's action. `spreadBelow`: how deep everything gets lines of its own: 2 for a
 * file (the list, and each entry), 1 for one entry on its own.
 */
export function formatJson(value: unknown, depth = 0, before = 0, spreadBelow = 2): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  const flat = oneLine(value)
  if (depth >= spreadBelow && depth * 2 + before + flat.length + 1 <= WIDTH) return flat
  const pad = '  '.repeat(depth + 1)
  const end = '  '.repeat(depth)
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return `[\n${value.map((item) => pad + formatJson(item, depth + 1, 0, spreadBelow)).join(',\n')}\n${end}]`
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined)
  if (entries.length === 0) return '{}'
  const lines = entries.map(([key, v]) => {
    const label = `${JSON.stringify(key)}: `
    return pad + label + formatJson(v, depth + 1, label.length, spreadBelow)
  })
  return `{\n${lines.join(',\n')}\n${end}}`
}
