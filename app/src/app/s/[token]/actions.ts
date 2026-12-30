'use server'

import { refresh } from 'next/cache'
import { resumeEmails, stopEmails } from '@/lib/booking/server'

/** Guests stop a business's emails after their meetings, or get them again (D-158). The link is what lets them. */
export async function setStopped(token: string, stop: boolean) {
  await (stop ? stopEmails(token) : resumeEmails(token))
  refresh()
}
