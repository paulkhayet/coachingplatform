import * as React from 'react'
import { cn } from '@/lib/utils'

// Checkboxes, radio buttons and switches are the browser's own inputs, so they work in any form. globals.css draws them.

type Control = Omit<React.ComponentProps<'input'>, 'type'>

export function Checkbox({ className, ...props }: Control) {
  return <input type="checkbox" data-slot="checkbox" className={cn('check', className)} {...props} />
}
export function Radio({ className, ...props }: Control) {
  return <input type="radio" data-slot="radio" className={cn('check check-round', className)} {...props} />
}
/** For something that's on or off by itself. A checkbox is for picking from a list, or agreeing. */
export function Switch({ className, ...props }: Control) {
  return <input type="checkbox" role="switch" data-slot="switch" className={cn('switch', className)} {...props} />
}

const controls = { checkbox: Checkbox, radio: Radio, switch: Switch }

/** A control with its words beside it, and a quieter second line when it needs one. All of it can be clicked. */
export function Choice({ type = 'checkbox', hint, children, className, ...props }: Control & { type?: keyof typeof controls; hint?: React.ReactNode }) {
  const Control = controls[type]
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-60', type === 'switch' && 'gap-3', className)}>
      <Control className={type === 'switch' ? '' : 'mt-0.5'} {...props} />
      <span className="min-w-0">
        {children}
        {hint && <span className="text-muted-foreground mt-0.5 block text-xs">{hint}</span>}
      </span>
    </label>
  )
}
