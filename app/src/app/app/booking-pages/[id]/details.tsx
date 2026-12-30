import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { lengthOptions, lengthText, priceText } from '@/lib/booking/lengths'
import { parseQuestions } from '@/lib/booking/questions'
import { LOCATION_TYPES } from '@/lib/booking/schemas'
import { afterSummary, emailsSummary, guestsSummary, priceSummary, questionsSummary, remindersSummary, rulesSummary } from '@/lib/booking/summaries'
import { describeHours } from '@/lib/slots'
import { defaultsFrom, type PageRow } from '../defaults'

/** What an event type is set to, for people on the team who can't change it. */
export function EventTypeDetails({ page, host, group, ask, numbers }: { page: PageRow; host: string; group?: string; /** Who can change it. */ ask: string; /** They can see all of its bookings in Analytics. */ numbers: boolean }) {
  const d = defaultsFrom(page)
  const options = lengthOptions({ durationMinutes: page.duration_minutes, priceCents: page.price_cents, lengths: page.lengths })
  const questions = parseQuestions(page.questions)
  const rows: [string, React.ReactNode][] = [
    ['Length', lengthText(options, 'minutes')],
    ['Where', LOCATION_TYPES.find((l) => l.value === page.location_type)?.label],
    ['Hosted by', host],
    ['Price', priceText(options) ? priceSummary(d.lengths.length ? d.lengths.map((l) => l.price) : [d.price], String(d.refundCutoffHours)) : 'Free'],
    ['Hours', d.hours ? describeHours(d.hours) : 'The host’s usual hours'],
    ['Booking rules', rulesSummary({ minNoticeMinutes: String(d.minNoticeMinutes), windowDays: String(d.windowDays), bufferBeforeMinutes: String(d.bufferBeforeMinutes), bufferAfterMinutes: String(d.bufferAfterMinutes), maxPerDay: d.maxPerDay, maxPerWeek: d.maxPerWeek, maxPerMonth: d.maxPerMonth })],
    ['Guests', guestsSummary({ places: d.places, others: d.allowOthers, accepts: d.needsApproval ? 'a host accepts' : null, listed: d.listed })],
    ['Guests are asked for', questionsSummary(questions.length, d.askNotes)],
    ['After booking', afterSummary({ own: d.afterUrl !== '', url: d.afterUrl, links: d.afterLinks })],
    ['Reminders', remindersSummary(d.reminders)],
    ['Automatic emails', emailsSummary(d.emails)],
    ['Group', group],
  ]
  return (
    <Card>
      <CardContent className="grid gap-5">
        {d.description && <p className="text-sm break-words whitespace-pre-line">{d.description}</p>}
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="min-w-0"><dt className="text-muted-foreground text-xs">{label}</dt><dd className="mt-0.5 text-sm break-words">{value}</dd></div>
          ))}
        </dl>
        <p className="text-muted-foreground border-t pt-4 text-sm">{ask} can change this.{numbers && <> <Link href={`/app/analytics?type=${page.id}`} className="text-primary font-medium hover:underline">See how it’s doing</Link></>}</p>
      </CardContent>
    </Card>
  )
}
