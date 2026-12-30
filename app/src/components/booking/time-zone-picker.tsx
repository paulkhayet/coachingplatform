'use client'

import { useEffect, useState } from 'react'
import { Globe } from 'lucide-react'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { timeZoneLabel, US_TIME_ZONES, WORLD_ZONES } from '@/lib/time-zones'

/** Which time zone to show times in. `detected` is offered first when it isn't one of the usual ones. */
export function TimeZonePicker({ value, onChange, detected }: { value: string; onChange: (tz: string) => void; detected: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  const clock = (tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(now).toLowerCase().replace(/\s/, '')
  const known = [...US_TIME_ZONES, ...WORLD_ZONES].some((z) => z.value === detected)
  const option = (z: { value: string; label: string }) => (
    <SelectItem key={z.value} value={z.value}>{z.label} <span className="text-muted-foreground">({clock(z.value)})</span></SelectItem>
  )
  return (
    <Select value={value} onValueChange={onChange}>
      {/* Right for nearly everyone already, so it's a quiet line and not a field. */}
      <SelectTrigger aria-label="Time zone" className="hover:bg-muted mx-auto w-auto max-w-full gap-2 border-transparent bg-transparent px-3 shadow-none dark:bg-transparent">
        <Globe className="size-4" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!known && (
          <SelectGroup>
            <SelectLabel>Your time zone</SelectLabel>
            {option({ value: detected, label: timeZoneLabel(detected) })}
          </SelectGroup>
        )}
        <SelectGroup>
          <SelectLabel>United States</SelectLabel>
          {US_TIME_ZONES.map(option)}
        </SelectGroup>
        <SelectGroup>
          <SelectLabel>Rest of the world</SelectLabel>
          {WORLD_ZONES.map(option)}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
