import { CONTACT_EMAIL } from '@/lib/site'
import type { CalendarAttachment } from './calendar-file'
import { shades } from '@/lib/brand-color'
import { byText, changeLabel, type CancelOnly } from './meeting'

// Booking emails (D-056). Pure templates: each returns a subject plus plain-text and HTML bodies.

export interface EmailMessage {
  subject: string
  text: string
  html: string
  attachments?: CalendarAttachment[]
}

export interface CallDetails {
  businessName: string
  title: string
  hostName: string
  guestName: string
  start: Date
  end: Date
  /** Set when the guest chose from several lengths (D-100). */
  lengthMinutes?: number
  timeZone: string
  /** Email addresses of people the guest is bringing (D-101). */
  others?: string[]
  location?: string | null
  manageUrl?: string
  /** Guests can cancel it, but not move it. */
  cancelOnly?: CancelOnly
  /** e.g. "$45 paid" */
  paymentLine?: string
  /** The business's public logo (D-071), shown at the top of the email. */
  logoUrl?: string | null
  /** The host's own color (D-108). */
  color?: string | null
  /** Leaves out “Sent by schedulefa.st” (D-083). */
  hideBranding?: boolean
  /** The email carries a calendar file (D-087). */
  calendarFile?: boolean
}

/** Who an email is from: the business's logo (or its name, without one) heads the message. */
export interface Brand {
  name: string
  logoUrl?: string | null
  color?: string | null
  hideBranding?: boolean
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function whenText(start: Date, end: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(start)
  const t = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
  const zone = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(start).find((p) => p.type === 'timeZoneName')?.value ?? timeZone
  return `${day}, ${t.format(start)} – ${t.format(end)} ${zone}`
}

function brandHeader(brand: Brand) {
  return brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}" height="48" style="display:block;height:48px;max-width:200px;width:auto;margin:0 0 24px;border:0;object-fit:contain">`
    : `<p style="font-size:15px;font-weight:600;margin:0 0 24px;color:#17181c">${esc(brand.name)}</p>`
}

function render(heading: string, paragraphs: string[], details: [string, string][], action?: { label: string; url: string }, footer?: string, brand?: Brand): { text: string; html: string } {
  const text = [heading, '', ...paragraphs, '', ...details.map(([k, v]) => `${k}: ${v}`), ...(action ? ['', `${action.label}: ${action.url}`] : []), ...(footer ? ['', footer] : [])].join('\n')
  // Emails have a light background everywhere.
  const { fill, on, text: link } = brand?.color ? shades(brand.color, 'light') : { fill: '#3f61ea', on: '#fff', text: '#3f61ea' }
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#17181c">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
${brand ? brandHeader(brand) : ''}
<h1 style="font-size:20px;margin:0 0 16px">${esc(heading)}</h1>
${paragraphs.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${esc(p)}</p>`).join('\n')}
${details.length ? `<table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fff;border:1px solid #e5e7eb;border-radius:8px">
${details.map(([k, v]) => `<tr><td style="padding:10px 14px;font-size:13px;color:#6b7280;width:110px;vertical-align:top">${esc(k)}</td><td style="padding:10px 14px;font-size:14px">${/^https?:\/\//.test(v) ? `<a href="${esc(v)}" style="color:${link}">${esc(v)}</a>` : esc(v)}</td></tr>`).join('\n')}
</table>` : ''}
${action ? `<p style="margin:20px 0"><a href="${esc(action.url)}" style="background:${fill};color:${on};text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;display:inline-block">${esc(action.label)}</a></p>` : ''}
${footer ? `<p style="font-size:12px;color:#6b7280;margin-top:24px">${esc(footer)}</p>` : ''}
${brand?.hideBranding ? '' : '<p style="font-size:12px;color:#9ca3af;margin-top:24px">Sent by schedulefa.st, simple scheduling software.</p>'}
</div></body></html>`
  return { text, html }
}

function detailRows(d: CallDetails): [string, string][] {
  const rows: [string, string][] = [
    ['What', d.title],
    ['When', whenText(d.start, d.end, d.timeZone)],
    ['With', d.hostName],
  ]
  if (d.lengthMinutes) rows.splice(2, 0, ['Length', `${d.lengthMinutes} minutes`])
  if (d.others?.length) rows.push(['Also invited', d.others.join(', ')])
  if (d.location) rows.push(['Where', d.location])
  if (d.paymentLine) rows.push(['Payment', d.paymentLine])
  return rows
}

const brandOf = (d: CallDetails): Brand => ({ name: d.businessName, logoUrl: d.logoUrl, color: d.color, hideBranding: d.hideBranding })

const changeFooter = (d: CallDetails) => (d.manageUrl ? `You can ${d.cancelOnly === 'place' ? 'cancel your place' : d.cancelOnly ? 'cancel' : 'reschedule or cancel'} with the button above until it starts. Reply to this email to reach the host.` : 'Reply to this email to reach the host.')
/** The button that opens the guest's own booking page. */
const changeButton = (d: CallDetails) => (d.manageUrl ? { label: changeLabel(d.cancelOnly), url: d.manageUrl } : undefined)
/** For emails that carry a calendar file: what it's for. */
const fileFooter = (d: CallDetails) => (d.calendarFile ? ' If this isn’t on your calendar yet, open the attached file to add it.' : '')

export function guestConfirmation(d: CallDetails): EmailMessage {
  const subject = `Booked: ${d.title} with ${d.businessName}`
  return { subject, ...render(`You’re booked, ${d.guestName}`, [`Your ${d.title} with ${d.businessName} is confirmed.`], detailRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
}

/** `host` when it was the host's side that moved it (D-088). */
export function guestRescheduled(d: CallDetails, host?: { note?: string; paid: boolean }): EmailMessage {
  const subject = `New time: ${d.title} with ${d.businessName}`
  const lines = [host ? `${d.hostName} moved your ${d.title} with ${d.businessName} to a new time.` : `Your ${d.title} with ${d.businessName} has moved.`]
  if (host?.note) lines.push(`Message from ${d.hostName}: “${host.note}”`)
  if (host) lines.push(`If this doesn’t suit you, use the button below to ${d.cancelOnly ? 'cancel' : 'pick another time or cancel'}${host.paid ? ' for a full refund' : ''}.`)
  return { subject, ...render('Your booking has a new time', lines, detailRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
}

/** Their link wasn't ready when they booked (D-092). */
export function guestMeetingLink(d: CallDetails): EmailMessage {
  const subject = `Your meeting link: ${d.title} with ${d.businessName}`
  return { subject, ...render('Here’s your meeting link', [`Use the link below to join your ${d.title} with ${d.businessName}.`], detailRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
}

export function hostMeetingLink(d: CallDetails, kind: 'Zoom' | 'Google Meet'): EmailMessage {
  const subject = `Meeting link ready: ${d.title} with ${d.guestName}`
  return { subject, ...render(subject, [`This booking has its ${kind} link now. We’ve emailed it to ${d.guestName}, so you don’t need to send one.`], detailRows(d)) }
}

/** `note` is the host's own words for this event type (D-104). */
export function guestReminder(d: CallDetails, note?: string | null): EmailMessage {
  const subject = `Reminder: ${d.title} with ${d.businessName}`
  return { subject, ...render(`See you soon, ${d.guestName}`, [`This is a reminder of your ${d.title} with ${d.businessName}.`, ...(note ?? '').split('\n').map((line) => line.trim()).filter(Boolean)], detailRows(d), changeButton(d), changeFooter(d), brandOf(d)) }
}

export function reservationPaymentReminder(d: CallDetails, cutoff: Date | null): EmailMessage {
  const subject = `Payment needed for ${d.title} with ${d.businessName}`
  const paragraphs = ['We’re holding this time for your coaching session. Contact the business to arrange payment and receive your meeting details.']
  const rows = detailRows({ ...d, location: null, paymentLine: undefined })
  if (cutoff) {
    const format = new Intl.DateTimeFormat('en-US', { timeZone: d.timeZone, dateStyle: 'full', timeStyle: 'short' })
    rows.push(['Pay by', format.format(cutoff)])
    paragraphs.push('The reservation will be released if payment hasn’t covered the session by the deadline.')
  }
  return { subject, ...render(subject, paragraphs, rows, undefined, changeFooter(d), brandOf(d)) }
}

export function reservationPaymentCancelled(d: CallDetails): EmailMessage {
  const subject = `Reservation cancelled for ${d.title} with ${d.businessName}`
  return { subject, ...render(subject, ['The payment deadline passed and the reserved time was released. Contact the business to arrange a new session.'],
    detailRows({ ...d, location: null, paymentLine: undefined }), undefined, changeFooter(d), brandOf(d)) }
}

export function guestCancelled(d: CallDetails, by: 'guest' | 'business', refund: 'full' | 'none' | 'not_paid', note?: string | null): EmailMessage {
  const subject = `Cancelled: ${d.title} with ${d.businessName}`
  const lines = [by === 'guest' ? `You cancelled your ${d.title} with ${d.businessName}.` : `${d.businessName} cancelled your ${d.title}.`]
  if (note) lines.push(`Message from ${d.hostName}: “${note}”`)
  if (refund === 'full') lines.push('You’ll get a full refund to your card. It usually appears within 5–10 business days.')
  if (refund === 'none') lines.push('This was cancelled after the refund cutoff, so the payment isn’t refunded. Reply to this email if you have questions.')
  return { subject, ...render('Your booking is cancelled', lines, detailRows({ ...d, paymentLine: undefined, location: undefined }), undefined, undefined, brandOf(d)) }
}

/**
 * To someone the guest is bringing (D-101). They may not know the host, or want to come, so it says who added
 * them. What's only the guest's stays out: the link to change the booking, the payment and who else is invited.
 */
export function invitedEmail(d: CallDetails, kind: 'booked' | 'moved' | 'cancelled' | 'link' | 'host'): EmailMessage {
  const what = `${d.title} with ${d.businessName}`
  const copy = {
    booked: { subject: `Invitation: ${what}`, heading: `You’re invited: ${d.title}`, line: `${d.guestName} booked this with ${d.hostName} and added you.` },
    moved: { subject: `New time: ${what}`, heading: 'Your meeting has a new time', line: `${what} has moved.` },
    cancelled: { subject: `Cancelled: ${what}`, heading: 'Your meeting is cancelled', line: `${what} isn’t going ahead.` },
    link: { subject: `Your meeting link: ${what}`, heading: 'Here’s your meeting link', line: `Use the link below to join ${what}.` },
    host: { subject: `Change of hosts: ${what}`, heading: 'A change to who you’re meeting', line: `${d.hostName} will meet you now. The time hasn’t changed.` },
  }[kind]
  const rows = detailRows({ ...d, others: undefined, paymentLine: undefined, ...(kind === 'cancelled' ? { location: undefined } : {}) })
  const footer = `You’re getting this because ${d.guestName} added you${kind === 'cancelled' ? '.' : '. Only they can change or cancel it.'} Reply to this email to reach the host.`
  return { subject: copy.subject, ...render(copy.heading, [copy.line], rows, undefined, footer + (kind === 'cancelled' ? '' : fileFooter(d)), brandOf(d)) }
}

export function hostNewBooking(d: CallDetails & { guestEmail: string | null; staffBooked?: boolean; /** Who booked it for the guest (D-106). */ addedBy?: string; extras: [string, string][] }): EmailMessage {
  const subject = `New booking: ${d.title} with ${d.guestName}`
  return { subject, ...render(d.staffBooked || d.addedBy ? `${d.title} with ${d.guestName}` : `${d.guestName} booked ${d.title}`, [d.staffBooked ? 'A coaching session was scheduled for you.' : d.addedBy ? `${d.addedBy} booked this for ${d.guestName}.` : 'Someone booked time with you through your booking page.'], [...detailRows(d), ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName], ...d.extras], undefined, `See all bookings in schedulefa.st → Bookings.${fileFooter(d)}`) }
}

/**
 * Someone else is taking the booking, at the same time (D-094). `googleInvited`: Google will cancel the old
 * host's invitation. `together`: they were one of several hosts, and the others are still coming (D-095).
 */
export function guestNewHost(d: CallDetails, was: { host: string; paid: boolean; googleInvited: boolean; together?: boolean }): EmailMessage {
  const subject = `${was.together ? 'Change of hosts' : 'New host'}: ${d.title} with ${d.businessName}`
  const lines = [`${was.host} can’t make your ${d.title} with ${d.businessName}, ${was.together ? `but ${d.hostName} will still meet you` : `so ${d.hostName} will meet you instead`}. The time hasn’t changed.`]
  if (was.googleInvited) lines.push(`Google Calendar may tell you that ${was.host}’s invitation is cancelled. Your booking is still on.`)
  lines.push(`If this doesn’t suit you, use the button below to ${d.cancelOnly ? 'cancel' : 'pick another time or cancel'}${was.paid ? ' for a full refund' : ''}.`)
  return { subject, ...render(was.together ? 'A change to who you’re meeting' : 'Your booking has a new host', lines, detailRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
}

export function hostHandedOver(d: CallDetails & { guestEmail: string | null; extras: [string, string][] }, was: { host: string; checkLocation: boolean }): EmailMessage {
  const subject = `New booking: ${d.title} with ${d.guestName}`
  const lines = [`${was.host} has left ${d.businessName}, so this booking is now yours. We’ve told ${d.guestName}.`]
  if (was.checkLocation) lines.push('Check that the place or link below still works for you. If it doesn’t, let them know.')
  return { subject, ...render(`${d.title} with ${d.guestName} is now yours`, lines, [...detailRows(d), ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName], ...d.extras], undefined, `See all bookings in schedulefa.st → Bookings.${fileFooter(d)}`) }
}

/** To the people still hosting a booking after one of them left (D-095). */
export function hostLeftBooking(d: CallDetails, was: { host: string }): EmailMessage {
  const subject = `Change of hosts: ${d.title} with ${d.guestName}`
  return { subject, ...render(subject, [`${was.host} has left ${d.businessName}. This booking goes ahead without them, and we’ve told ${d.guestName}.`], detailRows(d), undefined, `See all bookings in schedulefa.st → Bookings.${fileFooter(d)}`) }
}

export function hostGuestChange(d: CallDetails & { guestEmail: string | null; staffMoved?: 'session' | 'booking'; /** One of several people hosting it, or an owner, cancelled it (D-095). */ cancelledByTeam?: boolean; /** For a group event (D-102): "3 of 10", or "none" when that was the last guest. */ placesTaken?: string }, change: 'cancelled' | 'rescheduled', refund?: 'full' | 'none' | 'not_paid'): EmailMessage {
  const subject = `${change === 'cancelled' ? 'Cancelled' : 'Rescheduled'}: ${d.title} with ${d.guestName}`
  const lines = [change === 'cancelled' && d.cancelledByTeam ? `Someone at ${d.businessName} cancelled this booking, and we’ve told ${d.guestName}.` : change === 'cancelled' ? `${d.guestName} cancelled their ${d.title}.` : d.staffMoved === 'session' ? 'This coaching session was moved to a new time.' : d.staffMoved ? 'This booking was moved to a new time.' : `${d.guestName} moved their ${d.title} to a new time.`]
  if (refund === 'full') lines.push('They were refunded in full automatically.')
  if (refund === 'none') lines.push('It was after the refund cutoff, so no refund was made.')
  if (d.placesTaken) lines.push(d.placesTaken === 'none' ? 'Nobody else had a place, so this time is free again.' : `It’s still on for everyone else: ${d.placesTaken} places are taken.`)
  return { subject, ...render(subject, lines, [...detailRows(change === 'cancelled' ? { ...d, location: undefined } : d), ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName]]) }
}

// ── Requests (D-105) ─────────────────────────────────────────────────────────────────────────────────
// Guests get the meeting details only once their booking is confirmed.

const requestRows = (d: CallDetails) => detailRows({ ...d, location: undefined, paymentLine: undefined })
const guestRow = (d: CallDetails & { guestEmail: string | null }): [string, string] => ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName]
const REACH_HOST = 'Reply to this email to reach the host.'

/** `price` is what they'll pay if the host accepts. */
export function guestRequested(d: CallDetails, ask: { answerBy: Date; price?: string }): EmailMessage {
  const lines = [`You asked ${d.hostName} for this time. It isn’t confirmed yet, so wait for our next email before you count on it.`,
    `We’re holding the time until ${byText(ask.answerBy, d.timeZone)}, and we’ll email you whatever they decide.`]
  if (ask.price) lines.push(`You haven’t been charged. If they accept, we’ll send you a link to pay ${ask.price}.`)
  return { subject: `Request sent: ${d.title} with ${d.businessName}`, ...render('Your request is sent', lines, requestRows(d), d.manageUrl ? { label: 'Take back this request', url: d.manageUrl } : undefined, REACH_HOST, brandOf(d)) }
}

/** `url` opens a page where they answer. Nothing is decided by opening it: mail software follows links by itself. */
export function hostRequest(d: CallDetails & { guestEmail: string | null; extras: [string, string][] }, ask: { answerBy: Date; price?: string; url: string }): EmailMessage {
  const lines = [`Accept or decline by ${byText(ask.answerBy, d.timeZone)}. We’re holding the time until then. If nobody answers, the request runs out and we tell ${d.guestName}.`]
  if (ask.price) lines.push(`If you accept, we’ll ask them to pay ${ask.price}. It’s booked once they do.`)
  return { subject: `Request: ${d.title} with ${d.guestName}`, ...render(`${d.guestName} asked to book ${d.title}`, lines, [...detailRows(d), guestRow(d), ...d.extras], { label: 'Accept or decline', url: ask.url }, 'You can also answer in schedulefa.st → Bookings. Anyone with this link can answer, so don’t forward it.') }
}

/** The host said yes, and now the guest has to pay. */
export function guestPayNow(d: CallDetails, ask: { payBy: Date; price: string; refundCutoffHours: number; url: string }): EmailMessage {
  const lines = [`${d.hostName} accepted your request for ${d.title}. Pay ${ask.price} by ${byText(ask.payBy, d.timeZone)} to confirm it. We’re holding the time until then.`,
    ask.refundCutoffHours > 0 ? `You’ll get a full refund if you cancel ${ask.refundCutoffHours} ${ask.refundCutoffHours === 1 ? 'hour' : 'hours'} or more before it starts.` : 'You’ll get a full refund if you cancel before it starts.']
  return { subject: `Accepted: pay to confirm ${d.title} with ${d.businessName}`, ...render('Your request was accepted', lines, requestRows(d), { label: `Pay ${ask.price}`, url: ask.url }, REACH_HOST, brandOf(d)) }
}

/** `bookUrl` is where they can choose another time. */
export function guestRequestClosed(d: CallDetails, why: 'declined' | 'unanswered' | 'unpaid', o: { note?: string | null; priced: boolean; bookUrl: string }): EmailMessage {
  const copy = {
    declined: { heading: 'Your request wasn’t accepted', line: `${d.hostName} didn’t accept your request for ${d.title}, so it isn’t booked.` },
    unanswered: { heading: 'Your request ran out', line: `${d.hostName} didn’t answer in time, so ${d.title} isn’t booked.` },
    unpaid: { heading: 'This isn’t booked', line: `${d.title} wasn’t paid for in time, so we’ve stopped holding it for you.` },
  }[why]
  const lines = [copy.line]
  if (o.note) lines.push(`Message from ${d.hostName}: “${o.note}”`)
  if (o.priced) lines.push('You haven’t been charged.')
  return { subject: `Not booked: ${d.title} with ${d.businessName}`, ...render(copy.heading, lines, requestRows(d), { label: 'Choose another time', url: o.bookUrl }, REACH_HOST, brandOf(d)) }
}

export function hostRequestClosed(d: CallDetails & { guestEmail: string | null }, why: 'withdrawn' | 'declined' | 'unanswered' | 'unpaid'): EmailMessage {
  const line = {
    withdrawn: `${d.guestName} doesn’t want this time any more.`,
    declined: `Someone at ${d.businessName} declined this request, and we’ve told ${d.guestName}.`,
    unanswered: `Nobody answered this request in time, so it isn’t booked. We’ve told ${d.guestName}.`,
    unpaid: `${d.guestName} didn’t pay in time, so it isn’t booked. We’ve told them.`,
  }[why]
  const subject = `${{ withdrawn: 'Request taken back', declined: 'Request declined', unanswered: 'Request ran out', unpaid: 'Not paid' }[why]}: ${d.title} with ${d.guestName}`
  return { subject, ...render(subject, [line, 'The time is free again.'], [...detailRows({ ...d, location: undefined }), guestRow(d)]) }
}

/** The last email we send someone (D-084). It also warns them if it wasn't them. */
export function accountDeletedEmail(d: { name: string }): EmailMessage {
  return { subject: 'Your schedulefa.st account was deleted', ...render('Your account was deleted',
    [`${d.name.split(' ')[0]}, your schedulefa.st account and everything in it is gone, including your booking links. If any bookings were still to come, the guests were told they’re cancelled.`,
      `If you didn’t do this, email ${CONTACT_EMAIL} straight away.`], []) }
}

/** Google stopped letting us in, so nobody can book them until they reconnect (D-079). */
export function reconnectCalendarEmail(d: { name: string | null; url: string }): EmailMessage {
  const subject = 'Reconnect Google Calendar: people can’t book you'
  return { subject, ...render(`${d.name ? `${d.name.split(' ')[0]}, your` : 'Your'} booking page has stopped showing times`,
    ['Google is no longer sharing your calendar with schedulefa.st. This can happen after a password change, or if access was removed in your Google account.', 'We don’t offer times we can’t check, so nobody can book you until you reconnect. Bookings you already have aren’t affected.'],
    [], { label: 'Reconnect Google Calendar', url: d.url }) }
}

const possessive = (name: string) => `${name}’s`

/**
 * D-073: a copy of a student's session email for a parent or guardian with family portal access. Written
 * about the student rather than to them, with a link to the portal instead of a manage link.
 */
export function familySessionEmail(d: CallDetails & { portalUrl: string }, kind: 'booked' | 'moved' | 'reminder' | 'cancelled'): EmailMessage {
  const student = possessive(d.guestName)
  const copy = {
    booked: { subject: `Booked: ${student} ${d.title}`, heading: `${student} session is booked`, line: `${student} ${d.title} with ${d.businessName} is confirmed.` },
    moved: { subject: `New time: ${student} ${d.title}`, heading: `${student} session has a new time`, line: `${student} ${d.title} with ${d.businessName} has moved.` },
    reminder: { subject: `Reminder: ${student} ${d.title}`, heading: `${student} session is coming up`, line: `This is a reminder of ${student} ${d.title} with ${d.businessName}.` },
    cancelled: { subject: `Cancelled: ${student} ${d.title}`, heading: `${student} session is cancelled`, line: `${student} ${d.title} with ${d.businessName} was cancelled.` },
  }[kind]
  const rows = kind === 'cancelled' ? detailRows({ ...d, location: null, paymentLine: undefined }) : detailRows({ ...d, paymentLine: undefined })
  return {
    subject: copy.subject,
    ...render(copy.heading, [copy.line], rows, { label: 'Open the family portal', url: d.portalUrl },
      `You’re getting this because ${d.businessName} gave you access to ${student} family portal. Reply to this email to reach the coach.`, brandOf(d)),
  }
}

/** D-060: an owner invites someone to join their business. */
export function teamInviteEmail(d: { businessName: string; logoUrl?: string | null; inviterName: string; roleLabel: string; url: string; expires: Date }): EmailMessage {
  const until = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(d.expires)
  return {
    subject: `${d.inviterName} invited you to join ${d.businessName}`,
    ...render(
      `Join ${d.businessName} on schedulefa.st`,
      [
        `${d.inviterName} invited you to join ${d.businessName} as ${/^[aeiou]/i.test(d.roleLabel) ? 'an' : 'a'} ${d.roleLabel.toLowerCase()}.`,
        'If you already use schedulefa.st, your account, hours and calendar carry over, and you can switch between your businesses. If you’re new, you’ll create a free account first.',
      ],
      [['Business', d.businessName], ['Role', d.roleLabel]],
      { label: 'Accept the invitation', url: d.url },
      `The link works once and expires on ${until}. If you weren’t expecting this, you can ignore it.`,
      { name: d.businessName, logoUrl: d.logoUrl },
    ),
  }
}

/** D-073: a coaching business invites a parent or guardian to the family portal. */
export function familyInviteEmail(d: { businessName: string; logoUrl?: string | null; inviterName: string; clientName: string; url: string; expires: Date }): EmailMessage {
  const until = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(d.expires)
  return {
    subject: `${d.businessName} invited you to follow ${d.clientName}’s coaching`,
    ...render(
      `Your family portal for ${d.businessName}`,
      [
        `${d.inviterName} at ${d.businessName} invited you to the family portal for ${d.clientName}.`,
        'You’ll see upcoming sessions and meeting links, session credits and anything the coach shares with you. If you’re new to schedulefa.st, you’ll create a free account with this email first.',
      ],
      [['Business', d.businessName], ['Student', d.clientName]],
      { label: 'Open the invitation', url: d.url },
      `The link works once and expires on ${until}. If you weren’t expecting this, you can ignore it.`,
      { name: d.businessName, logoUrl: d.logoUrl },
    ),
  }
}

// ── Package payments (D-076) ─────────────────────────────────────────────────────────────────────────

const usd = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100)

/** To the family: a link to pay for a package by card. */
export function paymentRequestEmail(d: { businessName: string; logoUrl?: string | null; studentName: string; packageName: string; amountCents: number; instalments: string | null; url: string; senderName: string }): EmailMessage {
  const rows: [string, string][] = [['Package', d.packageName], ['Student', d.studentName], ['Amount due', usd(d.amountCents)]]
  if (d.instalments) rows.push(['Or pay in', d.instalments])
  return {
    subject: `Payment for ${d.studentName}’s ${d.packageName}`,
    ...render(
      `Pay for ${d.packageName}`,
      [`${d.senderName} at ${d.businessName} sent you a link to pay for ${d.studentName}’s coaching by card.`],
      rows,
      { label: 'Pay securely', url: d.url },
      'Payments go straight to the business through Stripe. Reply to this email with any questions.',
      { name: d.businessName, logoUrl: d.logoUrl },
    ),
  }
}

/** To the family: we got your payment. */
export function packageReceiptEmail(d: { businessName: string; logoUrl?: string | null; studentName: string; packageName: string; amountCents: number; remainingCents: number; nextLine: string | null }): EmailMessage {
  const rows: [string, string][] = [['Package', d.packageName], ['Student', d.studentName], ['Paid', usd(d.amountCents)], ['Still to pay', d.remainingCents > 0 ? usd(d.remainingCents) : 'Nothing: it’s paid in full']]
  if (d.nextLine) rows.push(['Next payment', d.nextLine])
  return {
    subject: `Payment received: ${d.packageName}`,
    ...render(
      `Thank you`,
      [`${d.businessName} received your payment for ${d.studentName}’s ${d.packageName}.`, 'Stripe sends a separate card receipt.'],
      rows,
      undefined,
      'Reply to this email to reach the business.',
      { name: d.businessName, logoUrl: d.logoUrl },
    ),
  }
}

/** To the staff member who sent the link: the family paid. */
export function packagePaidStaffEmail(d: { studentName: string; packageName: string; amountCents: number; remainingCents: number; url: string }): EmailMessage {
  return {
    subject: `${d.studentName} paid ${usd(d.amountCents)}`,
    ...render(
      `${d.studentName}’s family paid by card`,
      [d.remainingCents > 0 ? `${usd(d.remainingCents)} is still to pay on ${d.packageName}.` : `${d.packageName} is paid in full.`, 'The credits are funded and ready to book.'],
      [['Package', d.packageName], ['Paid', usd(d.amountCents)]],
      { label: 'Open the client', url: d.url },
    ),
  }
}

// ── Intake (D-074) ───────────────────────────────────────────────────────────────────────────────────

/** To the family: we got your inquiry. */
export function inquiryReceivedEmail(d: { businessName: string; logoUrl?: string | null; contactName: string; studentName: string; self: boolean }): EmailMessage {
  return {
    subject: `${d.businessName} got your inquiry`,
    ...render(
      `Thanks, ${d.contactName.split(' ')[0]}`,
      [
        `${d.businessName} received your inquiry${d.self ? '' : ` about coaching for ${d.studentName}`}.`,
        'Someone from the team will be in touch about next steps. You don’t need to do anything else for now.',
      ],
      [],
      undefined,
      'Reply to this email if you’d like to add anything.',
      { name: d.businessName, logoUrl: d.logoUrl },
    ),
  }
}

/** To the staff who handle intake: a new inquiry arrived. */
export function newInquiryEmail(d: { businessName: string; contactName: string; contactEmail: string; studentName: string; subjects: string[]; goals: string | null; url: string }): EmailMessage {
  const rows: [string, string][] = [['Student', d.studentName], ['Contact', `${d.contactName} <${d.contactEmail}>`]]
  if (d.subjects.length) rows.push(['Subjects', d.subjects.join(', ')])
  if (d.goals) rows.push(['Goals', d.goals.length > 300 ? `${d.goals.slice(0, 300)}…` : d.goals])
  return {
    subject: `New inquiry: ${d.studentName}`,
    ...render(`New inquiry for ${d.businessName}`, [`${d.contactName} filled in your inquiry form.`], rows, { label: 'Open the inquiry', url: d.url }, 'Reply to this email to answer the family directly.'),
  }
}

/** To the proposed coach: you've been asked to take a first call. */
export function firstCallCoachEmail(d: { businessName: string; assignerName: string; studentName: string; subjects: string[]; url: string }): EmailMessage {
  const rows: [string, string][] = [['Student', d.studentName]]
  if (d.subjects.length) rows.push(['Subjects', d.subjects.join(', ')])
  return {
    subject: `First call: ${d.studentName}`,
    ...render(
      `You’ve been matched with ${d.studentName}`,
      [`${d.assignerName} proposed you as the coach for this family at ${d.businessName}. You’ll take the first call; once it’s booked it appears in your bookings and calendar.`],
      rows,
      { label: 'See the inquiry', url: d.url },
      'After the call, record how it went on the inquiry.',
    ),
  }
}

/** D-067: a sales enquiry from the public contact form, sent to the schedulefa.st team. */
export function contactRequestEmail(d: { name: string; email: string; organization: string; teamSize: string; message: string | null; plan: string | null }): EmailMessage {
  // Only people asking about a team say where they're from (D-084).
  const team: [string, string][] = d.organization ? [['Organization', d.organization], ['Team size', d.teamSize], ['Plan', d.plan ?? 'Not specified']] : []
  return {
    subject: d.organization ? `New ${d.plan === 'corporate' ? 'Corporate plan ' : ''}enquiry from ${d.organization}` : `Message from ${d.name}`,
    ...render(
      `${d.name}${d.organization ? ` from ${d.organization}` : ''} got in touch`,
      [d.message ? d.message : 'No message added.'],
      [['Name', d.name], ['Email', d.email], ...team],
      undefined,
      'Reply to this email to answer them directly.',
    ),
  }
}
