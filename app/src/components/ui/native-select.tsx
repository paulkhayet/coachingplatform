import * as React from 'react'
import { cn } from '@/lib/utils'
import { inputClass } from './input'

/**
 * A dropdown. It's the browser's own, so it works in any form, by keyboard, and with a phone's own picker.
 * globals.css draws the arrow, and the menu too in browsers that allow it.
 */
export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(inputClass, 'select pr-9', className)} {...props} />
}
