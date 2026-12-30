'use client'

import { useMemo, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { SlotPicker } from '@/components/booking/slot-picker'
import { SlotsLoading, useGuestTimezone } from '@/components/booking/time-grid'
import { TimeZonePicker } from '@/components/booking/time-zone-picker'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { emailTimes, MAX_EMAIL_TIMES, type EmailTimes } from '@/lib/booking/email-times'

/** Copies something with links in it: whatever it's pasted into takes the links if it can, and the plain text if it can't. */
async function copyRich({ html, text }: { html: string; text: string }) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
  } catch {
    // Some browsers only copy plain text.
    await navigator.clipboard.writeText(text)
  }
}

/** Picks the times and shows what will be pasted. */
export function Times({ starts, unavailable, title, details }: { starts: string[]; /** Its hosts' calendars can't be read. */ unavailable: boolean; title?: string; details: Omit<EmailTimes, 'starts' | 'timeZone'> }) {
  const mine = useGuestTimezone()
  const [zone, setZone] = useState<string | null>(null)
  const tz = zone ?? mine
  const [day, setDay] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const chosen = useMemo(() => new Set(picked), [picked])
  const full = picked.length >= MAX_EMAIL_TIMES
  const email = tz && picked.length > 0 ? emailTimes({ ...details, starts: picked, timeZone: tz }) : null

  const toggle = (start: string) => {
    setCopied(null)
    setPicked((all) => (all.includes(start) ? all.filter((s) => s !== start) : all.length < MAX_EMAIL_TIMES ? [...all, start] : all))
  }
  const copy = async () => {
    if (!email) return
    try {
      await copyRich(email)
      setCopied('yes')
      setTimeout(() => setCopied(null), 2500)
    } catch {
      setCopied('failed')
    }
  }

  if (!starts.length) return <Card><CardContent><p className="text-sm">{unavailable ? 'Google Calendar can’t be checked right now, so we can’t show times. Please try again in a few minutes.' : 'It has no open times right now.'}</p></CardContent></Card>
  return (
    <>
      <Card>
        <CardContent className="grid grid-cols-1 gap-5">
          <div className="grid gap-0.5">
            <h2 className="font-semibold break-words">{title ? `Pick times for ${title}` : 'Pick the times'}</h2>
            <p role="status" className="text-muted-foreground text-sm">{full ? `That’s ${MAX_EMAIL_TIMES}, the most for one email.` : picked.length ? `${picked.length} picked` : 'Choose a day, then the times you want to offer.'}</p>
          </div>
          {tz ? <SlotPicker starts={starts} tz={tz} day={day} onDay={setDay} onPick={toggle} picked={chosen} under={<TimeZonePicker value={tz} onChange={setZone} detected={mine ?? tz} />} /> : <SlotsLoading />}
        </CardContent>
      </Card>
      {email && (
        <Card>
          <CardContent className="grid grid-cols-1 gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">What you’ll paste</h2>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => { setPicked([]); setCopied(null) }}>Start again</Button>
                <Button type="button" size="sm" onClick={copy}>{copied === 'yes' ? <Check /> : <Copy />} {copied === 'yes' ? 'Copied' : 'Copy'}</Button>
              </div>
            </div>
            {copied === 'failed' && <p role="alert" className="text-destructive text-sm">Your browser didn’t let us copy it. Select the text below and copy it yourself.</p>}
            {/* The same HTML that's copied, so this can't look any different. Everything in it is escaped. */}
            <div className="bg-muted/40 [&_a]:text-primary grid gap-3 rounded-lg border p-4 text-sm leading-relaxed break-words [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2" dangerouslySetInnerHTML={{ __html: email.html }} />
            <p className="text-muted-foreground text-xs">A time stops working once it’s taken, and whoever clicks it is shown what’s still open.</p>
          </CardContent>
        </Card>
      )}
    </>
  )
}
