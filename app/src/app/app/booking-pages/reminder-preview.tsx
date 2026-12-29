'use client'

import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { Send } from 'lucide-react'
import { FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/field'
import { SAMPLE_GUEST, sampleReminder, type ReminderSample, type SenderLook } from '@/lib/booking/reminder-sample'
import { inTheme } from '@/lib/email/layout'
import { sendTestReminder } from './actions'

/** The reminder guests will get, as it's typed (D-141), and a way to have it land in your own inbox. */
export function ReminderPreview({ look, sample }: { look: SenderLook; sample: ReminderSample }) {
  const [now] = useState(() => new Date())
  const shown = useDeferredValue(sample)
  const email = useMemo(() => sampleReminder(look, shown, { now, manageUrl: '#' }), [look, shown, now])
  const [sent, setSent] = useState<{ ok?: boolean; message?: string }>({})
  const [sending, start] = useTransition()
  const send = () => start(async () => {
    setSent({})
    setSent(await sendTestReminder(sample).catch(() => ({ message: 'We couldn’t send it. Check your connection, then try again.' })))
  })
  return (
    <section aria-labelledby="reminder-preview" className="grid grid-cols-1 gap-2.5">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id="reminder-preview" className="text-sm leading-none font-medium">What guests get</h3>
        <Button type="button" variant="outline" size="sm" disabled={sending} onClick={send}><Send aria-hidden="true" /> {sending ? 'Sending…' : 'Send me a test'}</Button>
      </div>
      <FormMessage state={sent} />
      <div className="overflow-hidden rounded-lg border">
        <p className="bg-muted/50 border-b px-4 py-2.5 text-sm break-words"><span className="text-muted-foreground">Subject:</span> {email.subject}</p>
        <EmailFrame html={email.html} title="Reminder email preview" />
      </div>
      <Hint>{SAMPLE_GUEST} and the time are made up. The rest is what your guests see.</Hint>
    </section>
  )
}

const watchTheme = (changed: () => void) => {
  const seen = new MutationObserver(changed)
  seen.observe(document.documentElement, { attributeFilter: ['class'] })
  return () => seen.disconnect()
}
const pageTheme = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light')

/** An email as a mail app draws it, kept apart from this page's own styles. Nothing in it runs, and its links do nothing. */
function EmailFrame({ html, title }: { html: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const latest = useRef(html)
  const theme = useSyncExternalStore(watchTheme, pageTheme)
  // Loaded once for each theme. In between only what's inside is swapped, so it doesn't blink with every letter.
  const page = useMemo(() => inTheme(html, theme), [theme])
  const [height, setHeight] = useState(560)

  const measure = () => {
    const page = frame.current?.contentDocument?.querySelector<HTMLElement>('table.page')
    if (page) setHeight(page.offsetHeight)
  }
  const draw = () => {
    const doc = frame.current?.contentDocument
    const old = doc?.querySelector('table.page')
    const next = new DOMParser().parseFromString(latest.current, 'text/html').querySelector('table.page')
    if (!doc || !old || !next) return
    for (const link of next.querySelectorAll('a')) link.removeAttribute('href')
    // The logo stays where it is, rather than loading again.
    const [logo, nextLogo] = [old.querySelector('img'), next.querySelector('img')]
    if (logo && nextLogo && logo.src === nextLogo.src) nextLogo.replaceWith(logo)
    old.replaceWith(doc.adoptNode(next))
    measure()
  }

  useEffect(() => {
    latest.current = html
    draw()
  }, [html])
  useEffect(() => {
    const seen = new ResizeObserver(measure)
    seen.observe(frame.current!)
    return () => seen.disconnect()
  }, [])

  // It takes no clicks or scrolling, so moving over it still scrolls the form.
  return <iframe ref={frame} title={title} tabIndex={-1} sandbox="allow-same-origin" srcDoc={page} onLoad={draw} style={{ height }} className="pointer-events-none block w-full" />
}
