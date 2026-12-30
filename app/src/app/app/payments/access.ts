import 'server-only'
import { notFound } from 'next/navigation'
import { seller } from './offers'

/**
 * The signed-in person and their business, if they run payments here. Every page asks for itself: a layout that says no only
 * hides the page inside it, whose contents are still sent.
 */
export async function requirePayments() {
  return (await seller()) ?? notFound()
}
