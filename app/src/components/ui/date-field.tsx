'use client'

import * as React from 'react'
import { CalendarDays } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Calendar } from './calendar'
import { inputClass } from './input'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const toDate = (key: string | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined
}
const label = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

/** A date from a calendar. `value` and `min` are "2027-01-02", and with a `name` it's sent with the form that way. */
export function DateField({ id, name, value, onChange, min, start, placeholder = 'Choose a date', 'aria-label': ariaLabel, invalid, className }: { /** Its name, when there's no label on show. */ 'aria-label'?: string; id?: string; name?: string; value: string; onChange: (value: string) => void; min?: string; /** The month to open on before there's a date. */ start?: string; placeholder?: string; invalid?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false)
  const chosen = toDate(value)
  const first = toDate(min)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {name && <input type="hidden" name={name} value={value} />}
      <PopoverTrigger id={id} type="button" aria-label={ariaLabel && `${ariaLabel}, ${chosen ? label.format(chosen) : placeholder}`} aria-invalid={invalid || undefined} className={cn(inputClass, 'cursor-pointer items-center gap-2 text-left', className)}>
        <CalendarDays className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span className={cn('truncate', !chosen && 'text-muted-foreground')}>{chosen ? label.format(chosen) : placeholder}</span>
      </PopoverTrigger>
      <PopoverContent>
        <Calendar
          mode="single"
          autoFocus
          selected={chosen}
          defaultMonth={chosen ?? toDate(start) ?? first}
          startMonth={first}
          disabled={first ? { before: first } : undefined}
          onSelect={(d) => {
            if (!d) return setOpen(false)
            onChange(toKey(d))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
