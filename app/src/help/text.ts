// How guides are written (D-186): plain text with a few marks, so search and the tests can read them too.
//
//   ## Heading          ### Smaller heading
//   1. A step           - A point
//   > Good to know      | A | table |, its first row the headings
//   ![What it shows](picture-name), from pictures.json
//
// In a line: **words on the screen**, [a link](/help/name) and `code`. Bold is only for what's written in the app,
// word for word: a test looks each one up.

export type Block =
  | { type: 'heading'; level: 2 | 3; id: string; text: string }
  | { type: 'text'; text: string }
  | { type: 'note'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'points'; items: string[] }
  | { type: 'table'; rows: string[][] }
  | { type: 'picture'; name: string; alt: string }

export type Inline = { type: 'text' | 'screen' | 'code'; text: string } | { type: 'link'; text: string; href: string }

/** A heading's own address on the page. */
export const headingId = (text: string) => plain(text).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function blocks(text: string): Block[] {
  const out: Block[] = []
  const last = <T extends Block['type']>(type: T) => { const b = out.at(-1); return b?.type === type ? (b as Extract<Block, { type: T }>) : null }
  // A blank line ends a list or table, so two can follow each other.
  let open = false
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) { open = false; continue }
    const heading = /^(##|###) (.+)$/.exec(line)
    const picture = /^!\[(.+)\]\(([a-z0-9-]+)\)$/.exec(line)
    const item = /^(\d+\.|-) (.+)$/.exec(line)
    if (heading) out.push({ type: 'heading', level: heading[1].length as 2 | 3, id: headingId(heading[2]), text: heading[2] })
    else if (picture) out.push({ type: 'picture', alt: picture[1], name: picture[2] })
    else if (item) {
      const type = item[1] === '-' ? 'points' : 'steps'
      const list = open ? last(type) : null
      if (list) list.items.push(item[2])
      else out.push({ type, items: [item[2]] })
    } else if (line.startsWith('|')) {
      const row = line.slice(1, -1).split('|').map((cell) => cell.trim())
      const table = open ? last('table') : null
      if (table) table.rows.push(row)
      else out.push({ type: 'table', rows: [row] })
    } else if (line.startsWith('> ')) out.push({ type: 'note', text: line.slice(2) })
    else out.push({ type: 'text', text: line })
    open = true
  }
  return out
}

export function inline(text: string): Inline[] {
  const out: Inline[] = []
  let at = 0
  for (const m of text.matchAll(/\*\*(.+?)\*\*|\[(.+?)\]\((.+?)\)|`(.+?)`/g)) {
    if (m.index > at) out.push({ type: 'text', text: text.slice(at, m.index) })
    if (m[1]) out.push({ type: 'screen', text: m[1] })
    else if (m[2]) out.push({ type: 'link', text: m[2], href: m[3] })
    else out.push({ type: 'code', text: m[4] })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ type: 'text', text: text.slice(at) })
  return out
}

/** Just the words. */
export const plain = (text: string): string => inline(text).map((i) => i.text).join('')

/** Every line of words in some blocks. */
export function lines(found: Block[]): string[] {
  return found.flatMap((b) => ('items' in b ? b.items : 'rows' in b ? b.rows.flat() : 'alt' in b ? [b.alt] : [b.text]))
}
