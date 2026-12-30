import type { Metadata } from 'next'
import { lengthOptions, lengthText } from './lengths'

// What a booking link says about itself when it's sent in a message (D-098). Guests are being asked to book, so it's
// about the meeting and the host, not about schedulefa.st. Pure, so it can be tested.

/** `hideBranding`: paid plans leave our name off here, as they do on the page (D-083). */
function preview(title: string, description: string, hideBranding: boolean): Metadata {
  return {
    // Without `absolute`, the site's own name is added to the end.
    title: hideBranding ? { absolute: title } : title,
    description,
    openGraph: { title, description, type: 'website', siteName: hideBranding ? undefined : 'schedulefa.st' },
  }
}

export function eventPreview(pub: { page: { title: string } & Parameters<typeof lengthOptions>[0]; business: { name: string }; hostName: string }, hideBranding: boolean) {
  return preview(`${pub.page.title} · ${pub.business.name}`, `${lengthText(lengthOptions(pub.page))} with ${pub.hostName}. Pick a time that suits you.`, hideBranding)
}

const ABOUT_LENGTH = 160

/** Someone's main booking link: what they say about themselves, if they've written anything. */
export const hostPreview = (business: { name: string; about: string | null }, hideBranding: boolean) => listingPreview(business.name, business.about, hideBranding)

/** One group's own page (D-152). */
export const groupPreview = (business: { name: string }, group: { name: string; about: string | null }, hideBranding: boolean) => listingPreview(`${group.name} at ${business.name}`, group.about, hideBranding)

/** A form that finds the right meeting (D-165). */
export const formPreview = (business: { name: string }, form: { name: string; intro: string | null }, hideBranding: boolean) => preview(`${form.name} · ${business.name}`, shorten(form.intro) || 'Answer a few questions, and pick a time that suits you.', hideBranding)

function shorten(says: string | null) {
  const text = says?.replace(/\s+/g, ' ').trim()
  return text && text.length > ABOUT_LENGTH ? `${text.slice(0, ABOUT_LENGTH).replace(/\s+\S*$/, '')}…` : text
}

function listingPreview(name: string, says: string | null, hideBranding: boolean) {
  return preview(`Book with ${name}`, shorten(says) || 'Choose a meeting and pick a time that suits you.', hideBranding)
}
