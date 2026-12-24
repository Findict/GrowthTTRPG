import { describe, expect, it } from 'vitest'
import { findNote, HOME, noteAt, NOTES, renderNote, searchNotes } from '@/logic/rules/rulesDocs'
import { render } from '@/logic/rules/markdown'

// The Rules page: the notes in Documentation/Rules, and the Markdown they're written in.

const html = (text: string) => render(text, () => null)

describe('Markdown', () => {
  it('becomes headings, lists and tables', () => {
    expect(html('# Title')).toBe('<h2 id="h-title">Title</h2>')
    expect(html('- a\n\t- b\n- c')).toBe('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')
    expect(html('| a | b |\n| --- | --- |\n| 1 | **2** |')).toContain('<td>1</td><td><strong>2</strong></td>')
  })

  it('never lets HTML through', () => {
    const nasty = '<img src=x onerror="alert(1)">'
    for (const text of [nasty, `# ${nasty}`, `- ${nasty}`, `\`${nasty}\``, `[[${nasty}]]`, `> ${nasty}`]) expect(html(text)).not.toContain('<img')
  })
})

describe('the notes', () => {
  it('are there, and all of them can be shown', () => {
    expect(noteAt(HOME)).toBeDefined()
    for (const note of NOTES) expect(() => renderNote(note)).not.toThrow()
  })

  it('only link to notes that exist', () => {
    const broken = NOTES.flatMap((note) =>
      [...renderNote(note).matchAll(/class="rules-missing"[^>]*>([^<]*)/g)].map(([, shown]) => `${note.path}: ${shown}`),
    )
    expect(broken).toEqual([])
  })

  it('are found by name, and by what is in them', () => {
    expect(findNote('Defending/Dodging')?.path).toBe('Combat/Defending/Dodging')
    expect(searchNotes('dodging')[0].note.name).toBe('Dodging')
    expect(searchNotes('')).toEqual([])
  })
})
