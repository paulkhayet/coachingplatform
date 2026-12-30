'use client'

import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { checkLink } from '@/app/onboarding/actions'

/** What can't be in a link turns into a dash as it's typed. */
export const typedLink = (typed: string) => typed.toLowerCase().replace(/[^a-z0-9-]/g, '-')

/** Whether a link is free, asked once they stop typing. `problem` is null when it is, otherwise why not, and undefined when we don't know. */
export function useLinkCheck(slug: string): { problem: string | null | undefined; asking: boolean } {
  // The answer is kept with the link it was about, so an old answer never shows against a new link.
  const [checked, setChecked] = useState<{ slug: string; problem: string | null | undefined } | null>(null)
  useEffect(() => {
    if (slug.length < 3) return
    let current = true
    const timer = setTimeout(() => {
      checkLink(slug).catch(() => undefined).then((problem) => { if (current) setChecked({ slug, problem }) })
    }, 400)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [slug])
  const known = checked?.slug === slug
  return { problem: known ? checked.problem : undefined, asking: slug.length >= 3 && !known }
}

export const LinkIsFree = () => <span className="text-success inline-flex items-center gap-1 align-top"><CircleCheck className="size-3.5 shrink-0" aria-hidden="true" /> This link is yours if you want it</span>
