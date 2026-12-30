import { shades } from '@/lib/brand-color'
import { homeUrl } from '@/lib/env'

// How every email looks (D-118): like the booking pages, in the host's color when it has one. Mail apps don't
// agree on much, so the styles are written on each element and the layout is made of tables. The <style> block
// only adds what some apps support: our dark colors, and no box around the message on a phone. Apps that turn
// an email dark by themselves can, because every text says its own color and sits on a background that does too.

/** Who an email is from: a business's logo heads the message, or someone's photo beside their name (D-142), or just the name. Without a brand it's from us. */
export interface Brand {
  name: string
  logoUrl?: string | null
  /** A personal account's photo. */
  photoUrl?: string | null
  /** The host's own color (D-108). */
  color?: string | null
  /** Leaves out “Sent by schedulefa.st” (D-083). */
  hideBranding?: boolean
}

/** A fact and what it's called. A time also says when it is, so it can be drawn as a little calendar leaf. */
export type Row = [label: string, value: string, when?: { start: Date; end: Date; timeZone: string }]

export type Action = { label: string; url: string; quiet?: boolean }

export interface Letter {
  heading: string
  paragraphs: string[]
  details?: Row[]
  /** `quiet` for something they can do rather than something to do next, like the same button on the booking page. */
  action?: Action
  /** Something else they can do, as a link under the button. */
  also?: Action
  footer?: string
  /** Small, after the footer: how to stop emails like this one. */
  stop?: Action
  brand?: Brand
}

const INDIGO = '#3f61ea'
const LIGHT = { page: '#f6f7f9', card: '#ffffff', line: '#e5e7eb', text: '#17181c', quiet: '#5f646e' }
const DARK = { page: '#0c0d0f', card: '#131417', line: '#2b2d33', text: '#f6f6f7', quiet: '#a4a8b1' }
const FONT = `font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const lines = (s: string) => esc(s).replace(/\n/g, '<br>')
const isLink = (s: string) => /^https?:\/\/\S+$/.test(s)

export function whenText(start: Date, end: Date, timeZone: string) {
  const { day, time } = whenParts(start, end, timeZone)
  return `${day}, ${time}`
}

function whenParts(start: Date, end: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(start)
  const t = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((p) => p.type === 'timeZoneName')?.value ?? timeZone
  return { day, time: `${t.format(start)} – ${t.format(end)} ${zone}` }
}

/** The plain-text version, for apps that show nothing else. */
export function letterText({ heading, paragraphs, details = [], action, also, footer, stop }: Letter) {
  return [heading, '', ...paragraphs, ...(details.length ? [''] : []), ...details.map(([k, v]) => `${k}: ${v}`), ...[action, also].flatMap((a) => (a ? ['', `${a.label}: ${a.url}`] : [])), ...(footer ? ['', footer] : []), ...(stop ? ['', `${stop.label}: ${stop.url}`] : [])].join('\n')
}

/** An email drawn light or dark, whatever the computer is set to: for showing one inside the app, which has a theme of its own (D-141). */
export const inTheme = (html: string, theme: 'light' | 'dark') => html.replaceAll('(prefers-color-scheme:dark)', theme === 'dark' ? '(min-width:0)' : '(max-width:0)')

export function letterHtml({ heading, paragraphs, details = [], action, also, footer, stop, brand }: Letter) {
  const color = brand?.color ?? INDIGO
  const [light, dark] = [shades(color, 'light'), shades(color, 'dark')]
  const time = details.find((row) => row[2])
  const facts = details.filter((row) => row !== time)

  // The picture has a name of its own when pictures are blocked, and a white back in the dark.
  const from = brand?.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}" height="44" class="logo" style="display:block;height:44px;width:auto;max-width:200px;border:0;object-fit:contain;${FONT};font-size:15px;font-weight:600;color:${LIGHT.text}">`
    : brand?.photoUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="44" valign="middle"><img src="${esc(brand.photoUrl)}" alt="" width="44" height="44" style="display:block;width:44px;height:44px;border:0;border-radius:22px;object-fit:cover"></td><td class="tx" valign="middle" style="padding-left:12px;font-size:15px;line-height:1.4;font-weight:600;color:${LIGHT.text}">${esc(brand.name)}</td></tr></table>`
      : brand
      ? `<p class="tx" style="margin:0;font-size:15px;line-height:1.4;font-weight:600;color:${LIGHT.text}">${esc(brand.name)}</p>`
      // Our icon has a back of its own, so it shows on light and dark.
      : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="28" valign="middle"><img src="${homeUrl}/brand/app-icon-512.png" alt="" width="28" height="28" style="display:block;width:28px;height:28px;border:0"></td><td class="tx" valign="middle" style="padding-left:9px;font-size:16px;line-height:28px;font-weight:600;letter-spacing:-0.01em;color:${LIGHT.text}">schedulefa.st</td></tr></table>`

  const leaf = time?.[2] ? (({ start, end, timeZone }) => {
    const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(start)
    const { day, time } = whenParts(start, end, timeZone)
    return `<tr><td colspan="2" style="padding:0 0 ${facts.length ? 14 : 0}px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="46" valign="top"><table role="presentation" width="46" cellpadding="0" cellspacing="0" border="0" class="ln" style="width:46px;border:1px solid ${LIGHT.line};border-radius:8px;border-collapse:separate;overflow:hidden;text-align:center"><tr><td class="fill" bgcolor="${light.fill}" style="background:${light.fill};color:${light.on};border-radius:7px 7px 0 0;font-size:10px;line-height:16px;font-weight:600">${part({ month: 'short' }).toUpperCase()}</td></tr><tr><td class="tx" style="font-size:17px;line-height:28px;font-weight:600;color:${LIGHT.text}">${part({ day: 'numeric' })}</td></tr></table></td>
<td valign="middle" style="padding-left:14px"><p class="tx" style="margin:0;font-size:16px;line-height:1.4;font-weight:600;color:${LIGHT.text}">${esc(day)}</p><p class="qt" style="margin:0;font-size:15px;line-height:1.4;color:${LIGHT.quiet}">${esc(time)}</p></td>
</tr></table></td></tr>`
  })(time[2]) : ''

  const fact = ([label, value]: Row) => {
    const shown = isLink(value) ? `<a href="${esc(value)}" class="lk" style="color:${light.text};font-weight:500">${esc(value.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : lines(value)
    const name = `font-size:13px;line-height:20px;color:${LIGHT.quiet}`
    const body = `font-size:14px;line-height:20px;color:${LIGHT.text};word-break:break-word`
    // A guest's answer goes under its question.
    return label.length > 14
      ? `<tr><td colspan="2" style="padding:5px 0"><p class="qt" style="margin:0;${name}">${esc(label)}</p><p class="tx" style="margin:0;${body}">${shown}</p></td></tr>`
      : `<tr><td class="qt" width="86" valign="top" style="width:86px;padding:5px 12px 5px 0;${name}">${esc(label)}</td><td class="tx" valign="top" style="padding:5px 0;${body}">${shown}</td></tr>`
  }

  const button = action?.quiet ? { back: LIGHT.card, text: LIGHT.text, edge: '#d3d6dc' } : { back: light.fill, text: light.on, edge: light.fill }

  // What the inbox shows after the subject. It's how the message starts, unless there's a time, which matters more. That's
  // the one thing here nobody sees in the message itself: spam filters distrust hidden text, so keep it short (D-148).
  const preview = time ? `<div style="display:none;max-height:0;overflow:hidden">${esc(time[1])}</div>\n` : ''

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(heading)}</title><style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (max-width:600px){.out{padding:0!important}.card{border:0!important;border-radius:0!important;padding:28px 20px!important}.page,.card{background:${LIGHT.card}!important}.foot{padding:0 20px 28px!important}.btn a{display:block!important}.btn{width:100%!important}}
@media (prefers-color-scheme:dark){.page{background:${DARK.page}!important}.card{background:${DARK.card}!important}.card,.ln{border-color:${DARK.line}!important}.tx{color:${DARK.text}!important}.qt{color:${DARK.quiet}!important}.lk{color:${dark.text}!important}.fill{background:${dark.fill}!important;color:${dark.on}!important}.fill{border-color:${dark.fill}!important}.fill a{color:${dark.on}!important}.quiet{background:${DARK.card}!important;border-color:#43464f!important}.quiet a{color:${DARK.text}!important}.logo{background:#ffffff!important;border-radius:8px!important;padding:6px!important}}
@media (max-width:600px) and (prefers-color-scheme:dark){.page,.card{background:${DARK.card}!important}}
</style></head><body class="page" bgcolor="${LIGHT.page}" style="margin:0;padding:0;background:${LIGHT.page};color:${LIGHT.text};${FONT};-webkit-text-size-adjust:100%">
${preview}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" bgcolor="${LIGHT.page}" style="background:${LIGHT.page};${FONT}"><tr><td align="center" class="out" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;text-align:left">
<tr><td class="card" bgcolor="${LIGHT.card}" style="background:${LIGHT.card};border:1px solid ${LIGHT.line};border-radius:14px;padding:32px;${FONT}">
${from}
<h1 class="tx" style="margin:24px 0 12px;font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:${LIGHT.text}">${esc(heading)}</h1>
${paragraphs.map((p) => `<p class="tx" style="margin:0 0 12px;font-size:15px;line-height:1.55;color:${LIGHT.text}">${lines(p)}</p>`).join('\n')}
${details.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ln" style="margin:20px 0 0;border-top:1px solid ${LIGHT.line};border-bottom:1px solid ${LIGHT.line};border-collapse:separate"><tr><td style="padding:18px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${leaf}
${facts.map(fact).join('\n')}
</table></td></tr></table>` : ''}
${action ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn" style="margin:24px 0 0"><tr><td class="${action.quiet ? 'quiet' : 'fill'}" align="center" bgcolor="${button.back}" style="background:${button.back};color:${button.text};border:1px solid ${button.edge};border-radius:8px"><a href="${esc(action.url)}" style="display:inline-block;padding:11px 19px;font-size:15px;line-height:20px;font-weight:${action.quiet ? 500 : 600};color:${button.text};text-decoration:none">${esc(action.label)}</a></td></tr></table>` : ''}
${also ? `<p style="margin:${action ? 16 : 24}px 0 0;font-size:15px;line-height:1.5"><a href="${esc(also.url)}" class="lk" style="color:${light.text};font-weight:500">${esc(also.label)}</a></p>\n` : ''}${footer ? `<p class="qt" style="margin:24px 0 0;font-size:13px;line-height:1.5;color:${LIGHT.quiet}">${esc(footer)}${stop ? ` <a href="${esc(stop.url)}" class="qt" style="color:${LIGHT.quiet};text-decoration:underline">${esc(stop.label)}</a>` : ''}</p>` : ''}
</td></tr>
${brand?.hideBranding ? '' : `<tr><td class="foot qt" align="center" style="padding:20px 0 0;font-size:12px;line-height:1.5;color:${LIGHT.quiet};${FONT}">Sent by schedulefa.st, simple scheduling software.</td></tr>`}
</table></td></tr></table></body></html>`
}
