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
export function hostPreview(business: { name: string; about: string | null }, hideBranding: boolean) {
  const about = business.about?.replace(/\s+/g, ' ').trim()
  const short = about && about.length > ABOUT_LENGTH ? `${about.slice(0, ABOUT_LENGTH).replace(/\s+\S*$/, '')}…` : about
  return preview(`Book with ${business.name}`, short || 'Choose a meeting and pick a time that suits you.', hideBranding)
}
