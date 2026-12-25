'use client'

import { useLinkStatus } from 'next/link'
import { useFormStatus } from 'react-dom'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

// For links and searches that stay on the same page, where there's no loading page to show: the thing that was
// pressed says it's working. Quick ones finish before it appears.

const slowly = 'animate-in fade-in fill-mode-both delay-150 duration-150'

/** Goes inside a <Link>. Its icon turns into a spinner while the next page is on its way. */
export function LinkIcon({ className, children }: { className?: string; children: React.ReactNode }) {
  const { pending } = useLinkStatus()
  return pending ? <LoaderCircle aria-hidden="true" className={cn('animate-spin', className)} /> : children
}

/** Goes inside a <Link> without an icon: a line under its words. The link needs to be `relative`. */
export function LinkLine() {
  const { pending } = useLinkStatus()
  return pending ? <span aria-hidden="true" className={cn('absolute inset-x-3 bottom-1 h-0.5 overflow-hidden rounded-full', slowly)}><span className="block h-full animate-pulse rounded-full bg-current" /></span> : null
}

/** Goes inside a <Form> that searches. */
export function SearchIcon({ className, children }: { className?: string; children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return pending ? <LoaderCircle aria-hidden="true" className={cn('animate-spin', className)} /> : children
}
