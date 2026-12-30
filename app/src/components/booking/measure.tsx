import { headers } from 'next/headers'
import { asksFirst } from '@/lib/booking/measure'
import { measuringOf } from '@/lib/booking/server'
import { MeasureVisit, type MeasuredVisit } from './measure-visit'

/** Counts a visit to a public booking page in the host's own Google Analytics and Meta Pixel (D-164). Nothing at all without them. */
export async function Measure({ business, ...visit }: { business: { id: string; name: string } } & Pick<MeasuredVisit, 'path' | 'title' | 'booked'>) {
  const measuring = await measuringOf(business.id)
  return measuring && <MeasureVisit business={{ id: business.id, name: business.name }} measuring={measuring} ask={asksFirst(await headers())} {...visit} />
}
