'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cleanJar, measuredPage, pixelUrl, type MeasuredEvent, type MeasuredPage, type Measuring } from '@/lib/booking/measure'
import { whenSeen } from './count-visit'

// A host's own Google Analytics and Meta Pixel on their booking pages (D-164). Nothing of either loads, and nothing is
// saved, until the guest says yes, or is somewhere people only have to be told. See src/lib/booking/measure.ts.

type Answer = 'yes' | 'no'
interface Kept { answer?: Answer; /** When they answered, in milliseconds. */ at?: number; /** Google's notes on their visits. */ jar?: string }

/** After this we ask again, as regulators suggest. */
const ASK_AGAIN_MS = 180 * 86_400_000
const keyFor = (business: string) => `measure:${business}`

function kept(business: string): Kept {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(business)) ?? '{}') as Kept
    return saved.answer && Date.now() - (saved.at ?? 0) > ASK_AGAIN_MS ? {} : saved
  } catch {
    return {}
  }
}
function keep(business: string, change: Kept) {
  try {
    localStorage.setItem(keyFor(business), JSON.stringify({ ...kept(business), ...change }))
  } catch {
    // Private windows and some websites that show our pages don't let us. Then we ask each time.
  }
}

/** The one frame, which stays while they go from page to page. */
let running: { business: string; count: (event: MeasuredEvent, page: MeasuredPage) => void; stop: () => void } | null = null
/** The page they're on, for counting a booking made on it. */
let current: { business: string; measuring: Measuring; page: MeasuredPage; allowed: boolean } | null = null

function start(business: string, id: string) {
  const frame = document.createElement('iframe')
  frame.src = '/api/measure'
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.title = 'Visit count'
  frame.hidden = true
  let waiting: unknown[] | null = [{ start: id, jar: kept(business).jar }]
  const send = (message: unknown) => (waiting ? waiting.push(message) : frame.contentWindow?.postMessage(message, '*'))
  const hear = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow) return
    if (event.data?.ready && waiting) {
      const all = waiting
      waiting = null
      all.forEach(send)
    } else if (event.data?.measured) {
      const jar = cleanJar(event.data.measured)
      if (jar) keep(business, { jar })
    }
  }
  addEventListener('message', hear)
  document.body.append(frame)
  running = { business, count: (event, page) => send({ count: event, page }), stop: () => { removeEventListener('message', hear); frame.remove(); running = null } }
}

function count(event: MeasuredEvent) {
  if (!current?.allowed) return
  const { business, measuring, page } = current
  if (measuring.googleAnalyticsId) {
    if (running && running.business !== business) running.stop()
    if (!running) start(business, measuring.googleAnalyticsId)
    running!.count(event, page)
  }
  if (measuring.metaPixelId) new Image().src = pixelUrl(measuring.metaPixelId, event, page)
}

/** Counts a booking made on this page, once. */
export function measureBooking(id: string, requested: boolean) {
  try {
    if (sessionStorage.getItem(`measured:${id}`)) return
    if (current?.allowed) sessionStorage.setItem(`measured:${id}`, '1')
  } catch {
    // Counted again if they reload, which is better than not at all.
  }
  count(requested ? 'booking_requested' : 'booking_made')
}

export interface MeasuredVisit {
  business: { id: string; name: string }
  measuring: Measuring
  /** Whether they have to agree first. */
  ask: boolean
  /** The page's public path. Never the address bar's, which can have a booking's ID or a guest's details in it. */
  path: string
  title: string
  /** The booking they've just made, on the page that says so. */
  booked?: { id: string; requested: boolean }
}

export function MeasureVisit({ business, measuring, ask, path, title, booked }: MeasuredVisit) {
  // Undefined until we've looked at what they said before.
  const [answer, setAnswer] = useState<Answer | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const words = useId()

  useEffect(() => {
    // Their browser says no for them to every website (Global Privacy Control).
    if ((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return setAnswer('no')
    setAnswer(kept(business.id).answer ?? (ask ? null : 'yes'))
  }, [business.id, ask])

  const bookedId = booked?.id
  const requested = booked?.requested ?? false
  useEffect(() => {
    if (answer === undefined) return
    const page = measuredPage({ origin: location.origin, path, title, search: location.search, referrer: document.referrer })
    current = { business: business.id, measuring, page, allowed: answer === 'yes' }
    if (answer !== 'yes') return
    return whenSeen(() => {
      count('page_view')
      if (bookedId) measureBooking(bookedId, requested)
    })
    // Its fields are what matter: the object is new each time the page is drawn.
  }, [answer, business.id, measuring.googleAnalyticsId, measuring.metaPixelId, path, title, bookedId, requested])

  function choose(next: Answer) {
    keep(business.id, { answer: next, at: Date.now(), ...(next === 'no' && { jar: undefined }) })
    if (next === 'no') running?.stop()
    setAnswer(next)
    setOpen(false)
  }

  const tools = [measuring.googleAnalyticsId && 'Google Analytics', measuring.metaPixelId && 'Meta Pixel'].filter(Boolean).join(' and ')
  if (answer === undefined) return null
  if (answer !== null && !open) return <button type="button" onClick={() => setOpen(true)} className="text-muted-foreground hover:text-foreground focus-ring mx-auto mt-4 block rounded-sm text-xs hover:underline">Privacy choices</button>
  return (
    <section aria-labelledby={words} className="bg-popover text-popover-foreground animate-in slide-in-from-bottom-2 fixed inset-x-3 bottom-3 z-40 grid gap-3 rounded-xl border p-4 text-sm shadow-lg duration-200 sm:left-auto sm:max-w-sm">
      <div className="grid gap-1">
        <h2 id={words} className="font-semibold">Can {business.name} count your visit?</h2>
        <p className="text-muted-foreground">{tools} would save an ID in your browser and see which pages you open here, but never your name, email or answers. You can book either way.</p>
      </div>
      {/* The same size and look, so neither answer is easier to give. */}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" aria-pressed={open ? answer === 'no' : undefined} onClick={() => choose('no')}>No thanks</Button>
        <Button type="button" variant="outline" aria-pressed={open ? answer === 'yes' : undefined} onClick={() => choose('yes')}>Yes, that’s fine</Button>
      </div>
    </section>
  )
}
