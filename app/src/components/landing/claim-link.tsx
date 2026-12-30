'use client'

import { useId, useRef, useState } from 'react'
import Form from 'next/form'
import { ArrowRight } from 'lucide-react'
import { LinkIsFree, typedLink, useLinkCheck } from '@/components/link-check'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Type the link you'd like, see whether it's free, and sign up with it (D-183). Without a script it goes to sign-up just the same. */
export function ClaimLink({ className }: { className?: string }) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [link, setLink] = useState('')
  // Signing up tidies the ends, so a dash they're still typing after isn't a mistake.
  const slug = link.replace(/^-+|-+$/g, '')
  const { problem, asking } = useLinkCheck(slug)
  return (
    <Form
      action="/sign-up"
      onSubmit={(event) => {
        // Nothing typed is fine: they choose one once they've signed up.
        if (!problem) return
        event.preventDefault()
        field.current?.focus()
      }}
      className={cn('grid w-full max-w-xl grid-cols-1 gap-2.5', className)}
    >
      {/* One box around both where there's room. On phones the answer comes between them, right under what it's about. */}
      <div className={cn('max-sm:contents sm:bg-background sm:border-input sm:has-[input:focus-visible]:border-ring sm:has-[input:focus-visible]:ring-ring/30 sm:flex sm:gap-2.5 sm:transition-[color,box-shadow,border-color] sm:rounded-xl sm:border sm:p-1.5 sm:shadow-sm sm:has-[input:focus-visible]:ring-[3px]', problem && 'sm:border-destructive')}>
        <label htmlFor={id} className={cn('max-sm:bg-background max-sm:border-input max-sm:has-focus-visible:border-ring max-sm:has-focus-visible:ring-ring/30 flex h-12 min-w-0 cursor-text sm:flex-1 items-center rounded-md px-3.5 transition-[color,box-shadow,border-color] max-sm:border max-sm:shadow-xs max-sm:has-focus-visible:ring-[3px]', problem && 'max-sm:border-destructive')}>
          <span className="sr-only">The link you’d like: </span>
          <span className="text-muted-foreground shrink-0 select-none">schedulefa.st/</span>
          <input ref={field} id={id} name="link" value={link} onChange={(event) => setLink(typedLink(event.target.value))} placeholder="your-name" maxLength={50} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-note`} className="placeholder:text-muted-foreground/70 h-full min-w-0 flex-1 bg-transparent font-medium outline-none" />
        </label>
        <Button type="submit" className="h-12 px-5 max-sm:order-2 sm:text-[0.9375rem]">Get your free link <ArrowRight aria-hidden="true" /></Button>
      </div>
      <p id={`${id}-note`} aria-live="polite" className={cn('min-h-5 text-[0.8125rem] leading-5 max-sm:order-1', problem ? 'text-destructive' : 'text-muted-foreground')}>
        {problem ?? (problem === null ? <LinkIsFree /> : asking ? <span aria-hidden="true">Checking…</span> : link && slug.length < 3 ? 'At least 3 letters or numbers' : link ? 'We’ll check it when you sign up' : 'Type the link you’d like and see if it’s free')}
      </p>
    </Form>
  )
}
