import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Dots } from '@/components/booking/booking-list'
import { CopyButton } from '@/components/copy-button'
import { StatusBadge } from '@/components/ui/badge'
import { offerUrl } from '@/lib/booking/offers'
import { OfferMenu } from './offer-menu'

export interface OfferRow { id: string; title: string; href: string; edit?: string; on: boolean; sold: number; facts: (string | null | false)[]; /** What stops people paying for it. */ problem?: string | false }

/** Packages, or payment links: what each one is, how it's doing, and its link. */
export function OfferList({ rows, sold }: { rows: OfferRow[]; /** "3 sold", or "3 payments" */ sold: (n: number) => string }) {
  return (
    <ul className="bg-card @container divide-y overflow-hidden rounded-xl border shadow-xs">
      {rows.map((r) => {
        const url = offerUrl(r.id)
        return (
          <li key={r.id} className="has-[h2_a:focus-visible]:ring-ring hover:bg-muted/60 relative flex items-start gap-x-3.5 px-4 py-4 transition-colors first:rounded-t-xl last:rounded-b-xl has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-inset sm:px-5 @2xl:items-center">
            <div className="grid min-w-0 flex-1 gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
              <div className="grid min-w-0 gap-0.5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="min-w-0 text-sm font-semibold break-words"><Link href={r.href} className="outline-none after:absolute after:inset-0">{r.title}</Link></h2>
                  {!r.on ? <StatusBadge tone="neutral">Off</StatusBadge> : r.problem && <StatusBadge tone="warning">{r.problem}</StatusBadge>}
                </div>
                <Dots>{r.facts}</Dots>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 justify-self-start">
                <p className="text-sm font-medium tabular-nums">{sold(r.sold)}</p>
                {url && r.on && <div className="relative z-1"><CopyButton text={url} describe={`Copy the link for ${r.title}`} /></div>}
              </div>
            </div>
            <div className="relative z-1 -mr-2 flex max-w-44 shrink-0 flex-wrap justify-end text-right"><OfferMenu id={r.id} title={r.title} on={r.on} sold={r.sold > 0} url={url} edit={r.edit} /></div>
            <ChevronRight className="text-muted-foreground/70 size-4 shrink-0 @max-2xl:mt-2" aria-hidden="true" />
          </li>
        )
      })}
    </ul>
  )
}
