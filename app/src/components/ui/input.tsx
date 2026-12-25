import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * How every field looks: text, dropdowns, dates, times and longer answers. The text is 16px on phones, because
 * iPhones zoom into anything smaller.
 */
export const fieldClass =
  'border-input bg-background dark:bg-input/30 placeholder:text-muted-foreground w-full min-w-0 rounded-md border text-base shadow-xs transition-[color,box-shadow,border-color] outline-none md:text-sm'
const focusClass = 'focus-visible:border-ring focus-visible:ring-ring/30 focus-visible:ring-[3px]'
const stateClass = 'disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20'
export const inputClass = cn(fieldClass, focusClass, stateClass, 'flex h-(--h-control) px-3 py-1')

/** `before` and `after` sit inside the field, like $ or "minutes". `className` then sizes the whole field. */
export function Input({ className, type, before, after, ...props }: Omit<React.ComponentProps<'input'>, 'before' | 'after'> & { before?: React.ReactNode; after?: React.ReactNode }) {
  if (before === undefined && after === undefined) return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputClass, 'selection:bg-primary selection:text-primary-foreground read-only:bg-muted/50 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium', className)}
      {...props}
    />
  )
  return (
    <span
      className={cn(
        fieldClass,
        'has-focus-visible:border-ring has-focus-visible:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/20 flex h-(--h-control) items-center px-3 has-focus-visible:ring-[3px] has-disabled:opacity-50',
        className,
      )}
    >
      {before !== undefined && <span className="text-muted-foreground mr-1 shrink-0 select-none">{before}</span>}
      <input type={type} data-slot="input" className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent outline-none disabled:cursor-not-allowed" {...props} />
      {after !== undefined && <span className="text-muted-foreground ml-2 shrink-0 select-none">{after}</span>}
    </span>
  )
}
