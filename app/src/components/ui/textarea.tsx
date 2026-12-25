import * as React from 'react'
import { cn } from '@/lib/utils'
import { inputClass } from './input'

/** Grows with what's typed, where the browser can. */
export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(inputClass, 'field-sizing-content h-auto max-h-80 min-h-16 py-2 md:h-auto', className)} {...props} />
}
