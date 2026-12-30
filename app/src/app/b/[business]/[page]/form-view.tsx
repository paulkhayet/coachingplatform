import Link from 'next/link'
import { GuestFrame } from '@/components/booking/guest-frame'
import { Measure } from '@/components/booking/measure'
import { BusinessMark } from '@/components/business-mark'
import { bookingPath } from '@/lib/booking/links'
import type { Prefill } from '@/lib/booking/prefill'
import { parseQuestions } from '@/lib/booking/questions'
import type { PublicForm } from '@/lib/booking/routing-forms'
import { businessLogoUrl } from '@/lib/business-logo'
import { sendAnswers } from './form-actions'
import { AnswerForm } from './form-flow'

/** A form that sends guests to the right event type, person, message or web page (D-165). */
export function RoutingFormView({ found: { form, business }, prefill, embedded = false }: { found: PublicForm; prefill: Prefill; embedded?: boolean }) {
  const path = bookingPath(business.slug, form.slug)
  return (
    <>
      <Measure business={business} path={path} title={form.name} />
      <GuestFrame boxed={embedded} side={
        <>
          <div className="grid grid-cols-1 gap-3">
            <div className="flex items-center gap-2.5">
              <BusinessMark name={business.name} logoUrl={businessLogoUrl(business.logoPath)} className="size-9 text-sm" />
              {embedded
                ? <span className="text-muted-foreground min-w-0 text-sm font-medium break-words">{business.name}</span>
                : <Link href={bookingPath(business.slug)} className="text-muted-foreground hover:text-foreground min-w-0 text-sm font-medium break-words hover:underline">{business.name}</Link>}
            </div>
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{form.name}</h1>
          </div>
          {form.intro && <p className="text-sm break-words whitespace-pre-line">{form.intro}</p>}
        </>
      }>
        <AnswerForm questions={parseQuestions(form.questions)} askContact={form.askContact} prefill={prefill} business={business.name} visit={{ business: business.slug, page: form.slug }} embedded={embedded} action={sendAnswers.bind(null, business.slug, form.slug, embedded)} />
      </GuestFrame>
    </>
  )
}
