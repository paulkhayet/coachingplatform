import { createHash } from 'node:crypto'
import type { EmailMessage } from '@/lib/booking/emails'
import { letterHtml, letterText, type Letter } from '@/lib/email/layout'

// What we're told when something fails (D-143): what it was and where, and nothing about whose it was. Pure, so what
// gets taken out can be tested. Sending is in report.ts.

export interface Failure {
  /** What was being done, in our own words. */
  what: string
  /** The kind of page, like /m/[token]. Never the address itself: some of those are keys. */
  where?: string
  name: string
  message: string
  /** What a database or service calls it, like 23505. */
  code?: string
  /** What the error page showed whoever saw it. */
  reference?: string
}

const UUID = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi

/** Takes out what could be about a person or work as a key. Booking and account IDs stay: they're how we find it. */
export function withoutPrivate(text: string) {
  const ids: string[] = []
  return text
    // Drizzle lists everything a query was given.
    .replace(/\nparams: [\s\S]*$/, '')
    .replace(UUID, (id) => `\u0000${ids.push(id) - 1}\u0000`)
    .replace(/\b(https?:\/\/[^\s/"'?#]+)[^\s"')]*/gi, '$1/…')
    .replace(/[^\s@"'<>(),;:=[\]]+@[^\s@"'<>(),;:[\]]+\.[a-z]{2,}/gi, '[email]')
    // Stripe shows the end of a key it turns down.
    .replace(/\b(?:sk|rk|pk|whsec|sb)_[\w*]+/g, '[key]')
    // Quoted text is kept when it's a name in our code or database, not when it's something someone typed.
    .replace(/"([^"\n]*)"/g, (all, inside: string) => (/^[a-z0-9_.]*$/.test(inside) ? all : '"…"'))
    .replace(/\+?\d[\d ().-]{7,}\d/g, '[number]')
    .replace(/[\w-]{20,}(?:\.[\w-]+)*/g, (word) => (/\d/.test(word) && /[a-z]/i.test(word) ? '[key]' : word))
    .replace(/\u0000(\d+)\u0000/g, (_, n) => ids[Number(n)])
}

const short = (text: string, most = 300) => (text.length > most ? `${text.slice(0, most - 1)}…` : text)

export function failure(what: string, error?: unknown, where?: string): Failure {
  const outer = error as { name?: unknown; message?: unknown; code?: unknown; digest?: unknown; cause?: unknown } | undefined
  // The database's own error says what's wrong; the one around it repeats the whole query.
  const own = typeof outer?.message === 'string' && outer.message.startsWith('Failed query:') && outer.cause ? (outer.cause as typeof outer) : outer
  const message = typeof error === 'string' ? error : typeof own?.message === 'string' ? own.message : ''
  return {
    what: short(withoutPrivate(what)),
    where,
    name: typeof own?.name === 'string' ? own.name : 'Error',
    message: short(withoutPrivate(message).trim()),
    ...(own?.code ? { code: short(withoutPrivate(String(own.code)), 60) } : {}),
    ...(outer?.digest ? { reference: short(String(outer.digest), 60) } : {}),
  }
}

/** The same for the same problem, whichever booking or moment it happened to. */
export function sameProblem({ what, where = '', name, message, code = '' }: Failure) {
  const plain = [what, where, name, code, message].join('\n').replace(UUID, '#').replace(/\d+/g, '#')
  return createHash('sha256').update(plain).digest('base64url').slice(0, 24)
}

/** People leaving mid-page, tabs left open across an update, and robots sending nonsense. Nobody can act on these. */
export function isNoise(error: unknown) {
  const { name = '', message = '' } = (error ?? {}) as { name?: string; message?: string }
  return /^(AbortError|ResponseAborted)$/.test(name)
    || /^(aborted|The operation was aborted|Connection closed\.?|The destination stream closed early\.?)$/i.test(message)
    || /Failed to find Server Action|Invalid Server Actions request|Unexpected end of form|Missing content-type|Loading (CSS )?chunk|Failed to load chunk|dynamically imported module/i.test(message)
}

export function alertEmail(f: Failure, { times = 1, hours, last = false, now }: { /** How often it had to fail before we said so. */ times?: number; /** How long until we'd say so again. */ hours: number; /** The last one we'll send today. */ last?: boolean; now: Date }): EmailMessage {
  const letter: Letter = {
    heading: 'Something failed',
    paragraphs: [
      f.what,
      ...(times > 1 ? [`It has failed ${times} times in the last ${hours} hours. The site keeps trying by itself, so this may still sort itself out.`] : []),
      ...(last ? ['This is the last alert today, because there have been so many. Please look at the logs.'] : []),
    ],
    details: [
      ...(f.where ? [['Where', f.where] as [string, string]] : []),
      ['Error', [f.message || 'No message', f.name === 'Error' ? '' : `(${f.name})`].filter(Boolean).join(' ')],
      ...(f.code ? [['Code', f.code] as [string, string]] : []),
      ...(f.reference ? [['Reference', f.reference] as [string, string]] : []),
      ['When', new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'long' }).format(now)],
    ],
    footer: `You won’t get another email about this for ${hours} hours, even if it keeps happening. Names, emails, links and keys are left out. The rest is in Vercel, under Logs.`,
  }
  return { subject: `Something failed: ${short(f.what, 90)}`, text: letterText(letter), html: letterHtml(letter) }
}

const OUR_PAGES = new Set(['', 'contact', 'support', 'privacy', 'terms', 'help', 'sign-in', 'sign-up', 'forgot-password', 'onboarding', 'checkout'])

/** The kind of page an address is, for crashes a browser tells us about. */
export function kindOfPage(path: string) {
  const [first = '', ...rest] = path.split(/[?#]/)[0].split('/').filter(Boolean)
  if (first === 'app') return `/${[first, ...rest].join('/').replace(UUID, '[id]')}`
  if (OUR_PAGES.has(first)) return `/${first}`
  if (first === 'm' || first === 'c' || first === 'p' || first === 's' || first === 'o') return `/${first}/[token]`
  if (first === 'embed') return '/embed/[business]/[page]'
  return rest.length ? '/[business]/[page]' : '/[business]'
}
