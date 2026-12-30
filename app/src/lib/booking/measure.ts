
// A host's own Google Analytics and Meta Pixel on their booking pages (D-164). Google's and Meta's own scripts can read
// whatever is on the page they run on, including what a guest types, so neither runs on ours. Google's runs in a sealed
// frame that is only told what's here, and Meta gets the address of an image, which is all its pixel needs.

export interface Measuring { googleAnalyticsId: string | null; metaPixelId: string | null }

/** What we say about a page. Nothing else about the guest or the booking ever goes with it. */
export interface MeasuredPage { location: string; title: string; referrer: string }

/** `booking_made` once it's booked, and `booking_requested` when the host still has to say yes. */
export type MeasuredEvent = 'page_view' | 'booking_made' | 'booking_requested'

/** "G-ABC123DEF4". Only Google Analytics: a tag container (GTM-…) could run anything. Kept in step with the database's check. */
export const googleAnalyticsId = (typed: string) => /^G-[A-Z0-9]{6,16}$/.exec(typed.trim().toUpperCase())?.[0] ?? null
/** The number Meta calls the dataset or pixel ID. */
export const metaPixelId = (typed: string) => /^\d{10,20}$/.exec(typed.trim())?.[0] ?? null

/**
 * Where people don't have to agree first, as long as they're told and can say no. Everywhere else asks, and so does a
 * place we can't tell. Quebec asks too, unlike the rest of Canada.
 */
const TELL_ONLY = new Set(['US', 'CA', 'AU', 'NZ'])
export const mustAsk = (country: string | null | undefined, region?: string | null) => !country || !TELL_ONLY.has(country.toUpperCase()) || (country.toUpperCase() === 'CA' && region?.toUpperCase() === 'QC')

/** What a link can say about the ad or campaign someone came from. Everything else in it is left out, such as a name filled in ahead. */
const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'gclid', 'gbraid', 'wbraid', 'fbclid']

export function measuredPage(at: { origin: string; path: string; title: string; search: string; referrer: string }): MeasuredPage {
  const asked = new URLSearchParams(at.search)
  const kept = new URLSearchParams(CAMPAIGN.flatMap((key) => {
    const value = asked.get(key)
    return value && value.length <= 300 && !/[@\s]/.test(value.trim()) ? [[key, value.trim()]] : []
  }))
  // Only the website, never the page on it. Our own pages aren't somewhere people come from.
  const from = URL.canParse(at.referrer) ? new URL(at.referrer).origin : ''
  return { location: `${at.origin}${at.path}${kept.size ? `?${kept}` : ''}`, title: at.title.slice(0, 200), referrer: from && from !== 'null' && from !== at.origin ? `${from}/` : '' }
}

const META_EVENTS: Record<MeasuredEvent, string> = { page_view: 'PageView', booking_made: 'Schedule', booking_requested: 'SubmitApplication' }

/** The image Meta's pixel asks for, which needs no script. */
export function pixelUrl(id: string, event: MeasuredEvent, page: MeasuredPage) {
  const q = new URLSearchParams({ id, ev: META_EVENTS[event], dl: page.location, rl: page.referrer, noscript: '1' })
  if (event !== 'page_view') q.set('cd[content_name]', page.title)
  return `https://www.facebook.com/tr?${q}`
}

/** What a page needs to know from the request about where a guest is. */
export const asksFirst = (headers: Pick<Headers, 'get'>) => mustAsk(headers.get('x-vercel-ip-country'), headers.get('x-vercel-ip-country-region'))

/** Google's own notes on visits, passed between the sealed frame and where we keep them. Nothing that isn't plainly that. */
export const cleanJar = (raw: unknown) => (typeof raw === 'string' && raw.length <= 2000 && /^[\w.$=; -]*$/.test(raw) ? raw : '')

