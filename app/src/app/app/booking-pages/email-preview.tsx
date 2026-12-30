'use client'

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { Send } from 'lucide-react'
import { FormMessage } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Hint } from '@/components/ui/field'
import { isFollowUp, type AutoEmail } from '@/lib/booking/auto-emails'
import { SAMPLE_GUEST, sampleAutomatic, sampleReminder, type ReminderSample, type SenderLook } from '@/lib/booking/reminder-sample'
import { inTheme } from '@/lib/email/layout'
import { sendTestEmail } from './actions'

/** The email guests will get, as it's typed (D-141), and a way to have it land in your own inbox. `email` is for one that isn't a reminder (D-158). */
export function EmailPreview({ look, sample, email: own }: { look: SenderLook; sample: ReminderSample; email?: Pick<AutoEmail, 'on' | 'subject' | 'body' | 'again'> }) {
  const [now] = useState(() => new Date())
  const heading = useId()
  const [shown, shownOwn] = [useDeferredValue(sample), useDeferredValue(own)]
  const email = useMemo(() => (shownOwn ? sampleAutomatic(look, shown, shownOwn, { now, manageUrl: '#' }) : sampleReminder(look, shown, { now, manageUrl: '#' })), [look, shown, shownOwn, now])
  const [sent, setSent] = useState<{ ok?: boolean; message?: string }>({})
  const [sending, start] = useTransition()
  const send = () => start(async () => {
    setSent({})
    setSent(await sendTestEmail(sample, own && { on: own.on, subject: own.subject, body: own.body, again: own.again }).catch(() => ({ message: 'We couldn’t send it. Check your connection, then try again.' })))
  })
  return (
    <section aria-labelledby={heading} className="grid grid-cols-1 gap-2.5">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 id={heading} className="text-sm leading-none font-medium">What guests get</h3>
        <Button type="button" variant="outline" size="sm" disabled={sending} onClick={send}><Send aria-hidden="true" /> {sending ? 'Sending…' : 'Send me a test'}</Button>
      </div>
      <FormMessage state={sent} />
      <div className="overflow-hidden rounded-lg border">
        <p className="bg-muted/50 border-b px-4 py-2.5 text-sm break-words"><span className="text-muted-foreground">Subject:</span> {email.subject}</p>
        <EmailFrame html={email.html} title="Email preview" />
      </div>
      <Hint>{SAMPLE_GUEST}{own && isFollowUp(own.on) ? ' is' : ' and the time are'} made up. The rest is what your guests see.</Hint>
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
