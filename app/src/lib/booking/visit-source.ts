// Where someone came from before they opened a booking page (D-146). Only the website's name or a campaign's, never the
// whole address, which can say more about a person than a host needs to know. Pure, for the browser and the server.

const KNOWN: [RegExp, string][] = [
  [/^mail\.google\.com$|^com\.google\.android\.gm$|^gmail$/, 'Gmail'],
  [/^calendar\.google\.com$/, 'Google Calendar'],
  [/^(.+\.)?google\.[a-z.]{2,6}$|^google$/, 'Google'],
  [/^outlook\.(live|office|office365)\.com$|^outlook$/, 'Outlook'],
  [/^(.+\.)?bing\.com$|^bing$/, 'Bing'],
  [/^(.+\.)?duckduckgo\.com$|^duckduckgo$/, 'DuckDuckGo'],
  [/^(.+\.)?instagram\.com$|^instagram$|^ig$/, 'Instagram'],
  [/^(.+\.)?facebook\.com$|^fb\.me$|^facebook$|^fb$/, 'Facebook'],
  [/^(.+\.)?linkedin\.com$|^lnkd\.in$|^linkedin$/, 'LinkedIn'],
  [/^(.+\.)?(x|twitter)\.com$|^t\.co$|^x$|^twitter$/, 'X'],
  [/^(.+\.)?tiktok\.com$|^tiktok$/, 'TikTok'],
  [/^(.+\.)?youtube\.com$|^youtu\.be$|^youtube$/, 'YouTube'],
  [/^(.+\.)?whatsapp\.com$|^wa\.me$|^whatsapp$/, 'WhatsApp'],
  [/^linktr\.ee$|^linktree$/, 'Linktree'],
  [/^chatgpt\.com$|^chatgpt$/, 'ChatGPT'],
]

/** A source as we save it, or null for anything that isn't plainly a name. That keeps out things like email addresses. */
export function cleanSource(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.trim().toLowerCase().replace(/^www\./, '')
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u.test(text)) return null
  return KNOWN.find(([pattern]) => pattern.test(text))?.[1] ?? text
}

/** How we show one. Campaigns are saved in small letters, so "Spring" and "spring" add up. */
export const sourceName = (source: string | null) => (source === null ? 'Direct or unknown' : source.includes('.') ? source : source[0].toUpperCase() + source.slice(1))

/** The campaign in the link (`utm_source`), or else the website it was on. Null for our own pages and when there's no telling. */
export function sourceFrom(search: string, referrer: string, ourHost: string): string | null {
  const said = new URLSearchParams(search)
  // Our own "Powered by" links, on booking pages and the ones other websites show.
  if (['booking-page', 'embed'].includes(said.get('ref') ?? '')) return 'a booking page'
  const tagged = cleanSource(said.get('utm_source'))
  if (tagged) return tagged
  if (!URL.canParse(referrer)) return null
  const { hostname } = new URL(referrer)
  return hostname === ourHost ? null : cleanSource(hostname)
}
