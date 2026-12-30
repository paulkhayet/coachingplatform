import { blocks, lines, plain } from './text'

// Searching the guides, in the reader's own browser (D-186).

/** One guide, as search knows it. `parts` are its headings and what's under each, the first being what comes before any. */
export type Entry = { name: string; title: string; description: string; section: string; words: string; parts: { id: string; heading: string; text: string }[] }
export type Found = { name: string; title: string; section: string; /** The heading it was found under, when that isn't the guide itself. */ part?: { id: string; heading: string }; description: string }

export function entry(guide: { name: string; title: string; description: string; words?: string; body: string; section: { title: string } }): Entry {
  const parts: Entry['parts'] = [{ id: '', heading: '', text: '' }]
  for (const b of blocks(guide.body)) {
    if (b.type === 'heading') parts.push({ id: b.id, heading: plain(b.text), text: '' })
    else parts.at(-1)!.text += ` ${lines([b]).map(plain).join(' ')}`
  }
  return { name: guide.name, title: guide.title, description: guide.description, section: guide.section.title, words: guide.words ?? '', parts: parts.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.heading || p.text) }
}

/** What people call things elsewhere, and what we call them. */
const ALSO: Record<string, string[]> = {
  invitee: ['guest'], invitees: ['guest'], attendee: ['guest'], attendees: ['guest'], customer: ['guest', 'client'], customers: ['guest', 'client'], client: ['guest'], clients: ['guest'],
  gcal: ['google calendar'], google: ['google'], outlook: ['calendar'], ical: ['calendar'], hangouts: ['google meet'],
  reschedule: ['move'], rescheduling: ['move'], postpone: ['move'], change: ['move', 'edit'], cancelled: ['cancel'], canceled: ['cancel'], canceling: ['cancel'], cancellation: ['cancel'],
  noshow: ['no-show', 'show up'], 'no-show': ['show up'], notification: ['email'], notifications: ['email'], sms: ['reminder'], text: ['reminder'],
  widget: ['website'], embed: ['website'], embedding: ['website'], iframe: ['website'], wordpress: ['website'], squarespace: ['website'], wix: ['website'],
  coupon: ['discount'], coupons: ['discount'], promo: ['discount'], voucher: ['discount'], bundle: ['package'], bundles: ['package'], retainer: ['package'], bill: ['invoice'], billing: ['plan', 'invoice'],
  subscription: ['plan', 'price'], price: ['price', 'charge'], pricing: ['price', 'plan'], cost: ['price', 'fee'], upgrade: ['pro', 'plan'], payout: ['money arrives'], payouts: ['money arrives'], stripe: ['stripe'],
  buffer: ['gap'], buffers: ['gap'], padding: ['gap'], lead: ['notice'], vacation: ['days off'], holiday: ['days off'], holidays: ['days off'], pto: ['days off'], schedule: ['hours', 'availability'],
  timezone: ['time zone'], timezones: ['time zone'], dst: ['clock changes'], colour: ['color'], branding: ['color', 'logo'], logo: ['logo', 'photo'], picture: ['photo'], avatar: ['photo'],
  domain: ['link'], url: ['link'], slug: ['link'], username: ['link'], login: ['sign in', 'password'], signin: ['sign in'], colleague: ['team'], colleagues: ['team'], coworker: ['team'], staff: ['team'], employee: ['team'], member: ['team'], members: ['team'],
  'round-robin': ['whoever'], robin: ['whoever'], collective: ['everyone'], admin: ['administrator'], admins: ['administrator'], permission: ['role'], permissions: ['role'], gdpr: ['delete', 'download'], export: ['download'], csv: ['download', 'spreadsheet'], spam: ['spam'], junk: ['spam'],
  survey: ['poll'], doodle: ['poll'], vote: ['poll'], voting: ['poll'], crm: ['contacts'], stats: ['analytics'], statistics: ['analytics'], pixel: ['meta pixel'], facebook: ['meta pixel'], phone: ['phone'], receipt: ['receipt'], tax: ['tax'],
}
const SMALL = new Set(['a', 'an', 'and', 'the', 'to', 'of', 'in', 'on', 'for', 'is', 'are', 'do', 'does', 'did', 'i', 'my', 'me', 'you', 'your', 'it', 'its', 'how', 'what', 'where', 'when', 'why', 'can', 'cant', 'with', 'or', 'from', 'be', 'get', 'set', 'up', 'use', 'someone', 'this', 'that', 'not', 'have', 'has', 'if', 'at', 'by', 'as', 'who', 'which', 'much', 'many', 'will', 'was', 'am', 'want', 'need', 'should', 'there', 'they', 'them', 'their', 'we', 'our', 'so'])

const tidy = (text: string) => ` ${text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9%$-]+/g, ' ').trim()} `

/** 2 for a whole word, 1 for the start of one. */
const has = (text: string, word: string) => (text.includes(` ${word} `) || text.includes(` ${word}s `) ? 2 : word.length > 1 && text.includes(` ${word}`) ? 1 : 0)

/** A word, what we call it, and each without an "s" at the end, with how much finding it counts. */
const forms = (word: string): [form: string, weight: number][] => [[word, 1], ...(/[^s]s$/.test(word) && word.length > 3 ? [[word.slice(0, -1), 0.9] as [string, number]] : []), ...(ALSO[word] ?? ALSO[word.replace(/s$/, '')] ?? []).map((w): [string, number] => [w, 0.6])]

export function search(entries: Entry[], asked: string, most = 8): Found[] {
  const all = tidy(asked).trim().split(' ').filter(Boolean)
  const words = all.filter((w) => !SMALL.has(w))
  const wanted = words.length ? words : all
  if (!wanted.length) return []
  const scored = entries.flatMap((e) => {
    const title = tidy(e.title), extra = tidy(`${e.words} ${e.section}`), description = tidy(e.description)
    const parts = e.parts.map((p) => ({ ...p, h: tidy(p.heading), t: tidy(p.text) }))
    let score = 0
    // Every word has to be somewhere, in their words or ours.
    const best = new Map<string, number>()
    for (const word of wanted) {
      // Where it's found counts most, and being found in several places settles a tie.
      const at = { title: 0, extra: 0, description: 0, part: 0 }
      for (const [form, weight] of forms(word)) {
        for (const p of parts) {
          const here = Math.max(has(p.h, form) * 4, has(p.t, form)) * weight
          // Only for their own words: ours may be in a heading about something else.
          if (here && weight > 0.6) best.set(p.id, (best.get(p.id) ?? 0) + here)
          at.part = Math.max(at.part, here)
        }
        at.title = Math.max(at.title, has(title, form) * 10 * weight)
        at.extra = Math.max(at.extra, has(extra, form) * 6 * weight)
        at.description = Math.max(at.description, has(description, form) * 3 * weight)
      }
      const places = Object.values(at), top = Math.max(...places)
      if (!top) return []
      score += top + 0.2 * (places.reduce((sum, n) => sum + n, 0) - top)
    }
    if (wanted.length > 1 && title.includes(` ${wanted.join(' ')}`)) score += 20
    const [id, inPart] = [...best].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
    const inTitle = wanted.filter((w) => forms(w).some(([form]) => has(title, form))).length
    const part = parts.find((p) => p.id === id)
    // A heading of its own that answers it better than the guide's title does.
    const under = part?.id && inPart >= 4 * wanted.length && inTitle < wanted.length ? { id: part.id, heading: part.heading } : undefined
    return [{ score, found: { name: e.name, title: e.title, section: e.section, description: e.description, ...(under && { part: under }) } }]
  })
  return scored.sort((a, b) => b.score - a.score).slice(0, most).map((s) => s.found)
}
