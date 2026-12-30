'use client'

import { useState } from 'react'
import { BookingDemo } from './booking-demo'
import { Frame } from './frame'
import { EXAMPLES } from './sample'

/** The booking page to try (D-126), as it would be for whoever's looking (D-183): they say what they do, and it becomes theirs. */
export function DemoExamples({ now }: { now: number }) {
  const [example, setExample] = useState(EXAMPLES[0])
  const [tried, setTried] = useState(false)
  return (
    <>
      <fieldset className="flex max-w-full items-center justify-center gap-x-3 gap-y-2 max-sm:flex-col">
        <legend className="sr-only">Show the booking page of</legend>
        <span aria-hidden="true" className="text-sm font-medium">I’m a</span>
        <div className="bg-muted flex max-w-full gap-0.5 rounded-lg p-0.5 text-sm">
          {EXAMPLES.map((e) => (
            <label key={e.who} className="text-muted-foreground hover:text-foreground has-checked:bg-card dark:has-checked:bg-accent has-checked:text-foreground has-focus-visible:outline-ring relative flex min-h-10 cursor-pointer items-center rounded-[calc(var(--radius)+1px)] px-2.5 max-[22rem]:px-2 transition-colors has-checked:font-medium has-checked:shadow-xs has-focus-visible:outline-2 sm:min-h-9 sm:px-4">
              <input type="radio" name="demo-example" value={e.who} checked={e === example} onChange={() => { setExample(e); setTried(true) }} className="sr-only" />
              {/* As wide as it is when chosen, so its neighbors stay put. */}
              <span className="grid"><span className="[grid-area:1/1] text-center">{e.who}</span><span aria-hidden="true" className="invisible font-medium [grid-area:1/1]">{e.who}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <Frame live url={`schedulefa.st/${example.slug}`} label={`A ${example.who.toLowerCase()}’s booking page to try`}>
        <BookingDemo key={example.who} now={now} example={example} tried={tried} onTry={() => setTried(true)} />
      </Frame>
    </>
  )
}
