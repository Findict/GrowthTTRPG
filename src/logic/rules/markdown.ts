// A small Markdown renderer for the rules notes, which are written in Obsidian: headings, paragraphs, lists (nested
// with tabs), tables, quotes and callouts (> [!question] …), bold and italics, and [[wiki links|like this]].
// Everything is escaped first: the HTML that comes out only has the tags made here.

/** Where a wiki link goes, or null when there's no such note. */
export type LinkResolver = (target: string, heading: string | null) => { href: string; note: string; heading: string | null } | null

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A heading's id, also used by links to it: "Severe wounds" → "h-severe-wounds". */
export function headingId(text: string): string {
  return `h-${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}`
}

/** Links, code and emphasis in one line. */
function inline(text: string, resolve: LinkResolver): string {
  // Links and code first, out of the way of the emphasis marks: note names start with _ (_Combat).
  const kept: string[] = []
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`
  let out = text
    .replace(/`([^`]+)`/g, (_, code: string) => keep(`<code>${escape(code)}</code>`))
    .replace(/!?\[\[([^\]]+?)\]\]/g, (_, inside: string) => {
      const [target, alias] = inside.replace(/\\\|/g, '|').split('|')
      const [note, ...headingParts] = target.split('#')
      const heading = headingParts.length ? headingParts.join('#').trim() : null
      const shown = escape((alias ?? (heading && !note.trim() ? heading : target.replace('#', ' › '))).trim())
      const found = resolve(note.trim(), heading)
      if (!found) return keep(`<span class="rules-missing" title="No such note">${shown}</span>`)
      const data = `data-note="${escape(found.note)}"${found.heading ? ` data-heading="${escape(found.heading)}"` : ''}`
      return keep(`<a href="${escape(found.href)}" class="rules-link" ${data}>${shown}</a>`)
    })
  out = escape(out)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>')
  return out.replace(/\u0000(\d+)\u0000/g, (_, n: string) => kept[Number(n)])
}

/** How deep a list line is: a tab, or two to four spaces, per level. */
function listItem(line: string): { depth: number; ordered: boolean; text: string } | null {
  const match = /^([\t ]*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
  if (!match) return null
  const indent = match[1].replace(/ {2,4}/g, '\t').replace(/ /g, '').length
  return { depth: indent, ordered: /\d/.test(match[2]), text: match[3] }
}

function renderList(lines: string[], resolve: LinkResolver): string {
  const items = lines.map(listItem).filter((item): item is NonNullable<ReturnType<typeof listItem>> => item !== null)
  let html = ''
  const open: { depth: number; tag: string }[] = []
  for (const item of items) {
    const tag = item.ordered ? 'ol' : 'ul'
    while (open.length && open[open.length - 1].depth > item.depth) html += `</li></${open.pop()!.tag}>`
    const top = open[open.length - 1]
    if (!top || item.depth > top.depth) {
      html += `<${tag}>`
      open.push({ depth: item.depth, tag })
    } else {
      html += '</li>'
    }
    html += `<li>${inline(item.text, resolve)}`
  }
  while (open.length) html += `</li></${open.pop()!.tag}>`
  return html
}

/** Cells of a table row: split on | but not on \| (an alias inside a link). */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return inner.split(/(?<!\\)\|/).map((cell) => cell.trim())
}

function renderTable(lines: string[], resolve: LinkResolver): string {
  const [head, , ...rows] = lines
  const th = cells(head).map((cell) => `<th>${inline(cell, resolve)}</th>`).join('')
  const body = rows.map((row) => `<tr>${cells(row).map((cell) => `<td>${inline(cell, resolve)}</td>`).join('')}</tr>`).join('')
  return `<div class="rules-table"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`
}

const CALLOUT_TITLES: Record<string, string> = {
  question: 'Question',
  info: 'Info',
  note: 'Note',
  warning: 'Warning',
  tip: 'Tip',
  example: 'Example',
}

function renderQuote(lines: string[], resolve: LinkResolver, headingShift: number): string {
  const inner = lines.map((line) => line.replace(/^>\s?/, ''))
  const callout = /^\[!(\w+)\][-+]?\s*(.*)$/.exec(inner[0] ?? '')
  if (!callout) return `<blockquote>${render(inner.join('\n'), resolve, headingShift)}</blockquote>`
  const kind = callout[1].toLowerCase()
  const title = callout[2] || CALLOUT_TITLES[kind] || kind
  return (
    `<div class="callout callout-${escape(kind)}"><p class="callout-title">${inline(title, resolve)}</p>` +
    `${render(inner.slice(1).join('\n'), resolve, headingShift)}</div>`
  )
}

/**
 * Markdown to HTML. `headingShift`: how many levels headings go down, e.g. 1 makes # an h2, under the note's own
 * title.
 */
export function render(markdown: string, resolve: LinkResolver, headingShift = 1): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  /** The lines from here on that `belongs` says are part of the same block. */
  const take = (belongs: (line: string) => boolean) => {
    const block: string[] = []
    while (i < lines.length && belongs(lines[i])) block.push(lines[i++])
    return block
  }
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = Math.min(6, heading[1].length + headingShift)
      const text = heading[2].trim()
      out.push(`<h${level} id="${escape(headingId(text))}">${inline(text, resolve)}</h${level}>`)
      i++
      continue
    }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
      out.push('<hr>')
      i++
      continue
    }
    if (line.startsWith('>')) {
      out.push(renderQuote(take((l) => l.startsWith('>')), resolve, headingShift))
      continue
    }
    if (line.trim().startsWith('|') && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) {
      out.push(renderTable(take((l) => l.trim().startsWith('|')), resolve))
      continue
    }
    if (listItem(line)) {
      // A list goes on through its items and their indented lines.
      out.push(renderList(take((l) => listItem(l) !== null), resolve))
      continue
    }
    // A paragraph: up to a blank line or another kind of block. Single line breaks stay, like in Obsidian.
    const paragraph = [
      lines[i++],
      ...take((l) => l.trim() !== '' && !/^#{1,6}\s/.test(l) && !l.startsWith('>') && !listItem(l) && !l.trim().startsWith('|')),
    ]
    out.push(`<p>${paragraph.map((l) => inline(l, resolve)).join('<br>')}</p>`)
  }
  return out.join('\n')
}
