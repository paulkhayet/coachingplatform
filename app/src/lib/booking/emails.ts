import { CONTACT_EMAIL } from '@/lib/site'
import { fillIn, isFollowUp, type AutoEmail } from './auto-emails'
import type { CalendarAttachment } from './calendar-file'
import { letterHtml, letterText, whenText, type Action, type Brand, type Row } from '@/lib/email/layout'
import { byText, changeLabel, type CancelOnly } from './meeting'
import { leftText, sessionsText, type SessionsLeft } from './sessions-left'

export { whenText }

// Booking emails (D-056). Pure templates: each returns a subject plus plain-text and HTML bodies.

export interface EmailMessage {
  subject: string
  text: string
  html: string
  attachments?: CalendarAttachment[]
  /** For the mail app, like how to stop these. */
  headers?: Record<string, string>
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
  /** The host has to send the meeting link themselves. */
  hostSendsLink?: boolean
  manageUrl?: string
  /** Guests can cancel it, but not move it. */
  cancelOnly?: CancelOnly
  /** The host's own words about cancelling (D-161), in the guest's emails about a booking that's on. */
  cancelPolicy?: string | null
  /** e.g. "$45 paid" */
  paymentLine?: string
  /** The business's public logo (D-071), shown at the top of the email. */
  logoUrl?: string | null
  /** A personal account's photo, shown there instead (D-142). */
  photoUrl?: string | null
  /** The host's own color (D-108). */
  color?: string | null
  /** Leaves out “Sent by schedulefa.st” (D-083). */
  hideBranding?: boolean
  /** The email carries a calendar file (D-087). */
  calendarFile?: boolean
  /** Booked with a client link (D-137): what's left on it, and the link itself in emails to whoever it's for. */
  sessions?: SessionsLeft & { url?: string }
  /** Booked with a one-off link (D-167). */
  oneOff?: boolean
}

/** Both versions of an email. How it looks is in lib/email/layout.ts. */
function render(heading: string, paragraphs: string[], details: Row[], action?: Action, footer?: string, brand?: Brand, also?: Action, stop?: Action): { text: string; html: string } {
  const letter = { heading, paragraphs, details, action, also, footer, brand, stop }
  return { text: letterText(letter), html: letterHtml(letter) }
}

function detailRows(d: CallDetails): Row[] {
  const rows: Row[] = [
    ['What', d.title],
    ['When', whenText(d.start, d.end, d.timeZone), { start: d.start, end: d.end, timeZone: d.timeZone }],
    ['With', d.hostName],
  ]
  if (d.lengthMinutes) rows.splice(2, 0, ['Length', `${d.lengthMinutes} minutes`])
  if (d.others?.length) rows.push(['Also invited', d.others.join(', ')])
  if (d.location) rows.push(['Where', d.location])
  if (d.paymentLine) rows.push(['Payment', d.paymentLine])
  return rows
}

/** For a guest whose booking is still to come: the details, and what the host says about cancelling. */
const guestRows = (d: CallDetails, rows = detailRows(d)): Row[] => (d.cancelPolicy ? [...rows, ['Cancellation policy', d.cancelPolicy]] : rows)

const brandOf = (d: Pick<CallDetails, 'businessName' | 'logoUrl' | 'photoUrl' | 'color' | 'hideBranding'>): Brand => ({ name: d.businessName, logoUrl: d.logoUrl, photoUrl: d.photoUrl, color: d.color, hideBranding: d.hideBranding })

const changeFooter = (d: CallDetails) => (d.manageUrl ? `You can ${d.cancelOnly === 'place' ? 'cancel your place' : d.cancelOnly ? 'cancel' : 'reschedule or cancel'} with the button above until it starts. Reply to this email to reach the host.` : 'Reply to this email to reach the host.')
/** The button that opens the guest's own booking page. */
const changeButton = (d: CallDetails): Action | undefined => (d.manageUrl ? { label: changeLabel(d.cancelOnly), url: d.manageUrl, quiet: true } : undefined)
/** What's left on their client link (D-137), and the way back to it. */
const sessionsLine = ({ sessions: s }: CallDetails) => (!s?.url || s.total === null || (s.total === 1 && !s.left) ? [] : [s.left ? `You have ${leftText(s)}.` : `${leftText(s)}.`])
const nextSession = (d: CallDetails): Action | undefined => (d.sessions?.url && d.sessions.left !== 0 ? { label: 'Book your next session', url: d.sessions.url } : undefined)
/** For emails that carry a calendar file: what it's for. */
const fileFooter = (d: CallDetails) => (d.calendarFile ? ' If this isn’t on your calendar yet, open the attached file to add it.' : '')

export function guestConfirmation(d: CallDetails): EmailMessage {
  const subject = `Booked: ${d.title} with ${d.businessName}`
  return { subject, ...render(`You’re booked, ${d.guestName}`, [`Your ${d.title} with ${d.businessName} is confirmed.`, ...sessionsLine(d)], guestRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d), nextSession(d)) }
}

/** `host` when it was the host's side that moved it (D-088). */
export function guestRescheduled(d: CallDetails, host?: { note?: string; paid: boolean }): EmailMessage {
  const subject = `New time: ${d.title} with ${d.businessName}`
  const lines = [host ? `${d.hostName} moved your ${d.title} with ${d.businessName} to a new time.` : `Your ${d.title} with ${d.businessName} has moved.`]
  if (host?.note) lines.push(`Message from ${d.hostName}: “${host.note}”`)
  if (host) lines.push(`If this doesn’t suit you, use the button below to ${d.cancelOnly ? 'cancel' : 'pick another time or cancel'}${host.paid ? ' for a full refund' : ''}.`)
  return { subject, ...render('Your booking has a new time', lines, guestRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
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

/** `note` is the host's own words for this event type (D-104). `ending` goes last, for a test they send themselves (D-141). */
export function guestReminder(d: CallDetails, note?: string | null, ending?: string): EmailMessage {
  const subject = `Reminder: ${d.title} with ${d.businessName}`
  return { subject, ...render(`See you soon, ${d.guestName}`, [`This is a reminder of your ${d.title} with ${d.businessName}.`, ...(note ?? '').split('\n').map((line) => line.trim()).filter(Boolean)], guestRows(d), changeButton(d), [changeFooter(d), ending].filter(Boolean).join(' '), brandOf(d)) }
}

/**
 * One an event type sends by itself, in the host's own words (D-158). About a meeting that's over or off, it has nothing
 * but those words, a way to book again if the host wants one, and a way to stop them.
 */
export function automaticEmail(d: CallDetails, email: Pick<AutoEmail, 'on' | 'subject' | 'body' | 'again'>, links: { book: string; stop?: { url: string; post: string } }, ending?: string): EmailMessage {
  const subject = fillIn(email.subject, d)
  const paragraphs = fillIn(email.body, d).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const over = isFollowUp(email.on)
  const again = email.again ? { label: 'Book again', url: links.book } : undefined
  const { stop } = over ? links : {}
  return {
    subject,
    ...render(subject, paragraphs, over ? [] : detailRows(d), over ? again : changeButton(d), [over ? REACH_HOST : changeFooter(d), ending].filter(Boolean).join(' '), brandOf(d), over ? undefined : again, stop && { label: 'Stop these emails', url: stop.url }),
    // Mail apps show their own button for this, which posts there without opening anything.
    ...(stop ? { headers: { 'List-Unsubscribe': `<${stop.post}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
  }
}

export function guestCancelled(d: CallDetails, by: 'guest' | 'business', refund: 'full' | 'none' | 'not_paid', note?: string | null): EmailMessage {
  const subject = `Cancelled: ${d.title} with ${d.businessName}`
  const lines = [by === 'guest' ? `You cancelled your ${d.title} with ${d.businessName}.` : `${d.businessName} cancelled your ${d.title}.`]
  if (note) lines.push(`Message from ${d.hostName}: “${note}”`)
  if (refund === 'full') lines.push('You’ll get a full refund to your card. It usually appears within 5–10 business days.')
  if (refund === 'none') lines.push('This was cancelled after the refund cutoff, so the payment isn’t refunded. Reply to this email if you have questions.')
  if (d.sessions?.url && d.sessions.left !== 0) lines.push(d.sessions.left === null ? 'You can book another time with your link.' : `It’s back on your link: you have ${leftText(d.sessions)}.`)
  return { subject, ...render('Your booking is cancelled', lines, detailRows({ ...d, paymentLine: undefined, location: undefined }), undefined, undefined, brandOf(d), nextSession(d)) }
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

export function hostNewBooking(d: CallDetails & { guestEmail: string | null; /** Who booked it for the guest (D-106). */ addedBy?: string; /** Several people booked together (D-170), in place of one guest. */ everyone?: string[]; extras: [string, string][]; /** Its page in the app. */ url: string }): EmailMessage {
  const who = d.everyone ? `${d.everyone.length} people` : d.guestName
  const subject = `New booking: ${d.title} with ${who}`
  // Replies to this email go to the guest.
  const sendLink = d.hostSendsLink && d.guestEmail ? [`${d.everyone ? 'Everyone coming needs a meeting link from you. Email them one before you meet.' : `${d.guestName} needs a meeting link from you. Reply to this email with one before you meet, and it goes straight to them.`} To have links made for you, connect Google Calendar in Settings → Integrations.`] : []
  return { subject, ...render(d.addedBy ? `${d.title} with ${who}` : `${d.guestName} booked ${d.title}`, [d.addedBy ? `${d.addedBy} booked this for ${who}.` : d.sessions ? 'They booked it with their client link.' : d.oneOff ? 'They booked it with your one-off link, which is now used up.' : 'Someone booked time with you through your booking page.', ...sendLink], [...detailRows(d), d.everyone ? ['Who’s coming', d.everyone.join(', ')] : ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName], ...(d.sessions ? [['Client link', leftText(d.sessions)] as [string, string]] : []), ...d.extras], { label: 'See this booking', url: d.url }, fileFooter(d).trim() || undefined) }
}

/** Their own link to book the sessions they've agreed with the host (D-137). */
export function clientLinkEmail({ sessions: { left, total }, ...d }: { guestName: string; hostName: string; businessName: string; title: string; /** "60 minutes" */ length: string; /** What they pay for each one, if anything. */ price: string | null; sessions: SessionsLeft; /** The last day they can book. */ lastDay: string | null; url: string } & Pick<CallDetails, 'logoUrl' | 'photoUrl' | 'color' | 'hideBranding'>): EmailMessage {
  const many = left !== 1
  const what = `${left === null ? 'sessions' : many ? sessionsText(left) : 'session'} with ${d.businessName}`
  const rows: Row[] = [['What', d.title], ['Length', d.length], ['Sessions', left === null ? 'As many as you like' : left === total ? String(total) : `${left} of ${total} left`]]
  if (d.price) rows.push(['Price', `${d.price}${many ? ' each' : ''}, paid when you book`])
  if (d.lastDay) rows.push(['Last day', d.lastDay])
  return {
    subject: `Book your ${what}`,
    ...render(`Your ${what}`, [
      `Hi ${d.guestName}, ${d.hostName} has set up ${left === null ? 'a link for you to book your sessions' : many ? `${left} sessions for you` : 'a session for you'}. ${many ? 'Pick your times whenever you like: all at once, or one at a time.' : 'Pick a time that suits you.'}`,
    ], rows,
      { label: many ? 'Book your sessions' : 'Book your session', url: d.url },
      `This link is just for you, so keep it to yourself.${many ? ' Come back to it any time to book the next one or see what you’ve booked.' : ''} Reply to this email to reach ${d.hostName}.`, brandOf(d)),
  }
}

/** A receipt for a package or a payment (D-172, D-173). A package's has the link its sessions are booked with. */
export function purchaseReceipt(d: { guestName: string; title: string; sessions: number | null; /** "$360, with $90 off" */ paid: string; bookUrl?: string; /** What they bought, on its own page. */ url: string } & Pick<CallDetails, 'businessName' | 'logoUrl' | 'photoUrl' | 'color' | 'hideBranding'>): EmailMessage {
  const rows: Row[] = [['What', d.title], ...(d.sessions ? [['Sessions', String(d.sessions)] as Row] : []), ['Paid', d.paid], ['To', d.businessName]]
  const book = d.sessions && d.bookUrl
  return {
    subject: book ? `Book your ${d.sessions === 1 ? 'session' : sessionsText(d.sessions!)} with ${d.businessName}` : `Your payment to ${d.businessName}`,
    ...render(book ? `Your ${d.sessions === 1 ? 'session is' : `${sessionsText(d.sessions!)} are`} ready to book` : 'Thanks for your payment', [
      book ? `Hi ${d.guestName}, thanks for your payment. ${d.sessions === 1 ? 'Pick a time that suits you.' : 'Pick your times whenever you like: all at once, or one at a time.'}` : `Hi ${d.guestName}, ${d.businessName} has your payment. This is your receipt.`,
    ], rows, book ? { label: d.sessions === 1 ? 'Book your session' : 'Book your sessions', url: d.bookUrl! } : { label: 'See your payment', url: d.url, quiet: true },
    `${book ? 'This link is just for you, so keep it to yourself. ' : ''}Reply to this email to reach ${d.businessName}.`, brandOf(d)),
  }
}

/** Someone bought a package or sent a payment (D-172, D-173). */
export function hostSale(d: { guestName: string; guestEmail: string; title: string; sessions: number | null; paid: string; url: string }): EmailMessage {
  return {
    subject: `${d.guestName} ${d.sessions ? 'bought' : 'paid for'} ${d.title}`,
    ...render(`${d.guestName} ${d.sessions ? 'bought' : 'paid for'} ${d.title}`, [d.sessions ? `We’ve emailed them a private link to book ${d.sessions === 1 ? 'it' : `all ${d.sessions} sessions`}.` : 'The money goes to your Stripe account.'],
      [['From', `${d.guestName} <${d.guestEmail}>`], ...(d.sessions ? [['Sessions', String(d.sessions)] as Row] : []), ['Paid', d.paid]], { label: d.sessions ? 'See who’s bought it' : 'See who’s paid', url: d.url }, `Reply to this email to reach ${d.guestName}.`),
  }
}

/** A bill, with a link to pay it (D-174). */
export function invoiceEmail(d: { guestName: string; hostName: string; number: string | null; /** What each thing is, and what it comes to. */ lines: [string, string][]; total: string; due: string; overdue: boolean; note: string | null; url: string } & Pick<CallDetails, 'businessName' | 'logoUrl' | 'photoUrl' | 'color' | 'hideBranding'>): EmailMessage {
  return {
    subject: `${d.overdue ? 'Overdue: invoice' : 'Invoice'}${d.number ? ` ${d.number}` : ''} from ${d.businessName}`,
    ...render(`${d.total} ${d.overdue ? `was due ${d.due}` : `due ${d.due}`}`, [`Hi ${d.guestName}, here’s your invoice from ${d.businessName}.`, ...(d.note ? [d.note] : [])],
      [...d.lines, ['Total', d.total], ['Due', d.due]], { label: 'See and pay the invoice', url: d.url }, `You pay on Stripe’s secure page. Reply to this email to reach ${d.hostName}.`, brandOf(d)),
  }
}

/** Someone paid an invoice (D-174). */
export function invoicePaidEmail(d: { guestName: string; guestEmail: string; number: string | null; total: string; url: string }): EmailMessage {
  return {
    subject: `${d.guestName} paid your invoice for ${d.total}`,
    ...render(`${d.guestName} paid ${d.total}`, ['The money goes to your Stripe account.'], [['From', `${d.guestName} <${d.guestEmail}>`], ...(d.number ? [['Invoice', d.number] as Row] : []), ['Paid', d.total]], { label: 'See your invoices', url: d.url }, `Reply to this email to reach ${d.guestName}.`),
  }
}

/** An address a business's software used stopped answering, so we've stopped sending to it (D-175). */
export function webhookOffEmail(d: { name: string | null; businessName: string; address: string; gone: boolean; /** One of Zapier's, which is turned on over there (D-176). */ zap?: boolean; url: string }): EmailMessage {
  const what = d.zap ? 'a Zap' : d.address
  return {
    subject: `We’ve stopped sending bookings to ${what}`,
    ...render(`We’ve stopped sending bookings to ${what}`, [
      `Hi ${d.name ?? 'there'}, ${d.zap ? `Zapier hasn’t answered for three days about one of ${d.businessName}’s Zaps, so we’ve stopped telling it about bookings.` : d.gone ? `${d.address} told us it doesn’t want to hear about ${d.businessName}’s bookings any more, so we’ve turned its webhook off.` : `${d.address} hasn’t answered for three days, so we’ve turned off the webhook that tells it about ${d.businessName}’s bookings.`}`,
      `Your bookings themselves are fine. ${d.zap ? 'To start it again, turn the Zap off and on in Zapier.' : 'Once that software works again, you can turn the webhook back on.'} It won’t hear about bookings it missed.`,
    ], [], { label: d.zap ? 'See Zapier in Settings' : 'See the webhook', url: d.url }),
  }
}

/** Someone answered a host's poll (D-170). */
export function pollAnswerEmail(d: { guestName: string; guestEmail: string; title: string; /** What they can make, in the host's time zone. */ times: string[]; /** How it stands, like "4 answers". */ answers: string; /** The times that suit most people so far. */ best?: string; url: string }): EmailMessage {
  const rows: Row[] = [['From', `${d.guestName} <${d.guestEmail}>`], ['Can make', d.times.length ? d.times.join('\n') : 'None of the times'], ['So far', d.answers]]
  if (d.best) rows.push(['Best time', d.best])
  return { subject: `${d.guestName} answered “${d.title}”`, ...render(`${d.guestName} answered your poll`, [d.times.length ? `${d.guestName} has told you which times work for ${d.title}.` : `None of the times you offered for ${d.title} work for ${d.guestName}.`], rows, { label: 'See all the answers', url: d.url }, `Book a time whenever you’re ready. Reply to this email to reach ${d.guestName}.`) }
}

/** Someone chose a new host for a booking (D-151): whether it has a new time too, and what they want to say about it. */
interface HostChange { moved: boolean; note?: string }

/**
 * Someone else is taking the booking (D-094). `googleInvited`: Google will cancel the old host's invitation. `together`:
 * they were one of several hosts, and the others are still coming (D-095). Without `change`, the old host has left.
 */
export function guestNewHost(d: CallDetails, was: { host: string; paid: boolean; googleInvited: boolean; together?: boolean; /** They meet somewhere else, or in another way (D-150). */ elsewhere?: boolean; change?: HostChange }): EmailMessage {
  const { change } = was
  const what = `${d.title} with ${d.businessName}`
  const subject = `${was.together ? 'Change of hosts' : change?.moved ? 'New time and host' : 'New host'}: ${what}`
  const lines = [change?.moved ? `Your ${what} has a new time, and ${d.hostName} will meet you instead of ${was.host}.`
    : change ? `${d.hostName} will meet you for your ${what}, instead of ${was.host}. The time hasn’t changed.`
    : `${was.host} can’t make your ${what}, ${was.together ? `but ${d.hostName} will still meet you` : `so ${d.hostName} will meet you instead`}. The time hasn’t changed.`]
  if (was.elsewhere) lines.push('How or where you’ll meet has changed, so check the details below.')
  if (change?.note) lines.push(`Message from ${d.businessName}: “${change.note}”`)
  if (was.googleInvited) lines.push(`Google Calendar may tell you that ${was.host}’s invitation is cancelled. Your booking is still on.`)
  lines.push(`If this doesn’t suit you, use the button below to ${d.cancelOnly ? 'cancel' : 'pick another time or cancel'}${was.paid ? ' for a full refund' : ''}.`)
  return { subject, ...render(was.together ? 'A change to who you’re meeting' : change?.moved ? 'Your booking has a new time and host' : 'Your booking has a new host', lines, detailRows(d), changeButton(d), changeFooter(d) + fileFooter(d), brandOf(d)) }
}

export function hostHandedOver(d: CallDetails & { guestEmail: string | null; extras: [string, string][] }, was: { host: string; checkLocation: boolean; change?: HostChange }): EmailMessage {
  const subject = `New booking: ${d.title} with ${d.guestName}`
  const lines = [was.change ? `${was.host} had this booking, and it’s now yours${was.change.moved ? ', at a new time' : ''}. We’ve told ${d.guestName}.` : `${was.host} has left ${d.businessName}, so this booking is now yours. We’ve told ${d.guestName}.`]
  if (was.checkLocation) lines.push('Check that the place or link below still works for you. If it doesn’t, let them know.')
  return { subject, ...render(`${d.title} with ${d.guestName} is now yours`, lines, [...detailRows(d), ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName], ...d.extras], undefined, `See all bookings in schedulefa.st → Bookings.${fileFooter(d)}`) }
}

/** To whoever hosted a booking until someone gave it to a teammate (D-151). `d` is how it was. */
export function hostGaveAway(d: CallDetails & { guestEmail: string | null }, now: { to: string }): EmailMessage {
  const subject = `Now with ${now.to}: ${d.title} with ${d.guestName}`
  return { subject, ...render(`${now.to} is taking this booking`, [`Someone at ${d.businessName} gave this booking to ${now.to}, so you’re free at that time. We’ve told ${d.guestName}.`], [...detailRows({ ...d, location: undefined }), ['Guest', d.guestEmail ? `${d.guestName} <${d.guestEmail}>` : d.guestName]]) }
}

/** To the people still hosting a booking after one of them left (D-095). */
export function hostLeftBooking(d: CallDetails, was: { host: string }): EmailMessage {
  const subject = `Change of hosts: ${d.title} with ${d.guestName}`
  return { subject, ...render(subject, [`${was.host} has left ${d.businessName}. This booking goes ahead without them, and we’ve told ${d.guestName}.`], detailRows(d), undefined, `See all bookings in schedulefa.st → Bookings.${fileFooter(d)}`) }
}

export function hostGuestChange(d: CallDetails & { guestEmail: string | null; /** The host's side moved it (D-088). */ staffMoved?: boolean; /** One of several people hosting it, or an owner, cancelled it (D-095). */ cancelledByTeam?: boolean; /** For a group event (D-102): "3 of 10", or "none" when that was the last guest. */ placesTaken?: string }, change: 'cancelled' | 'rescheduled', refund?: 'full' | 'none' | 'not_paid'): EmailMessage {
  const subject = `${change === 'cancelled' ? 'Cancelled' : 'Rescheduled'}: ${d.title} with ${d.guestName}`
  const lines = [change === 'cancelled' && d.cancelledByTeam ? `Someone at ${d.businessName} cancelled this booking, and we’ve told ${d.guestName}.` : change === 'cancelled' ? `${d.guestName} cancelled their ${d.title}.` : d.staffMoved ? 'This booking was moved to a new time.' : `${d.guestName} moved their ${d.title} to a new time.`]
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
  return { subject: `Request sent: ${d.title} with ${d.businessName}`, ...render('Your request is sent', lines, guestRows(d, requestRows(d)), d.manageUrl ? { label: 'Take back this request', url: d.manageUrl, quiet: true } : undefined, REACH_HOST, brandOf(d)) }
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
  return { subject: `Accepted: pay to confirm ${d.title} with ${d.businessName}`, ...render('Your request was accepted', lines, guestRows(d, requestRows(d)), { label: `Pay ${ask.price}`, url: ask.url }, REACH_HOST, brandOf(d)) }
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

/** A calendar stopped letting us in, so nobody can book them until they reconnect (D-079). `account` says which, when they have several (D-177). `blocks` is false when we don't check that one for busy times. */
export function reconnectCalendarEmail(d: { name: string | null; provider?: 'google' | 'microsoft'; account?: string; blocks?: boolean; url: string }): EmailMessage {
  const { who, calendar } = d.provider === 'microsoft' ? { who: 'Microsoft', calendar: 'Outlook' } : { who: 'Google', calendar: 'Google Calendar' }
  const { blocks = true } = d
  const first = d.name ? `${d.name.split(' ')[0]}, your` : 'Your'
  return {
    subject: `Reconnect ${calendar}: ${blocks ? 'people can’t book you' : 'bookings aren’t reaching it'}`,
    ...render(blocks ? `${first} booking page has stopped showing times` : `${first} ${calendar} needs reconnecting`,
      [`${who} is no longer sharing your calendar${d.account ? ` (${d.account})` : ''} with schedulefa.st. This can happen after a password change, or if access was removed in your ${who} account.`,
        blocks ? 'We don’t offer times we can’t check, so nobody can book you until you reconnect. Bookings you already have aren’t affected.' : 'People can still book you, but new bookings can’t be added to that calendar, or changed there, until you reconnect.'],
      [], { label: `Reconnect ${calendar}`, url: d.url }) }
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

/** Someone has been given a business to run (D-154). */
export function newOwnerEmail(d: { businessName: string; logoUrl?: string | null; formerOwner: string; url: string }): EmailMessage {
  return {
    subject: `You’re now the owner of ${d.businessName}`,
    ...render(
      `${d.businessName} is yours to run`,
      [
        `${d.formerOwner} made you the owner of ${d.businessName} on schedulefa.st. You now look after its plan, its settings and who’s on the team, and ${d.formerOwner} is an administrator.`,
        'Event types and bookings stay as they were. If the business takes payments, they still go to the Stripe account that’s connected, so check it’s the right one in Settings → Integrations.',
      ],
      [['Business', d.businessName], ['Role', 'Owner']],
      { label: 'Open your team', url: d.url },
      `If you weren’t expecting this, reply to ask ${d.formerOwner}.`,
      { name: d.businessName, logoUrl: d.logoUrl },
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
