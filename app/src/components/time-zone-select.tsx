'use client'

import { NativeSelect } from '@/components/ui/native-select'
import { useEffect, useMemo, useRef, useState } from 'react'
import { US_TIME_ZONES, isTimeZone, timeZoneCity, timeZoneGroups, timeZoneLabel, timeZoneOffset } from '@/lib/time-zones'
import { cn } from '@/lib/utils'

/**
 * Every time zone, in a plain menu: type a city to jump to it. Without a `defaultValue` it starts on the
 * zone this device is set to. The full list is filled in after loading, because browsers and the server
 * don't know quite the same zones.
 */
export function TimeZoneSelect({ id = 'timezone', name = 'timezone', defaultValue, invalid, className }: { id?: string; name?: string; defaultValue?: string; invalid?: boolean; className?: string }) {
  const [zone, setZone] = useState(defaultValue ?? '')
  const [detected, setDetected] = useState<string | null>(null)
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone
    const usable = isTimeZone(here) ? here : 'UTC'
    setDetected(usable)
    setZone((z) => z || usable)
  }, [])
  // React resets a form after its action runs, which would put this menu back on the zone it started with
  // (and save that one next time). Put the chosen zone back.
  const select = useRef<HTMLSelectElement>(null)
  useEffect(() => {
    const el = select.current
    const form = el?.form
    if (!el || !form) return
    const restore = () => queueMicrotask(() => { el.value = zone })
    form.addEventListener('reset', restore)
    return () => form.removeEventListener('reset', restore)
  }, [zone])
  const groups = useMemo(() => {
    if (!detected) return null
    const common = [...new Set([detected, ...(defaultValue ? [defaultValue] : []), ...US_TIME_ZONES.map((z) => z.value as string)])]
    return { common, regions: timeZoneGroups() }
  }, [detected, defaultValue])
  return (
    <NativeSelect
      ref={select}
      id={id}
      name={name}
      value={zone}
      onChange={(e) => setZone(e.target.value)}
      aria-invalid={invalid}
      className={cn('border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full min-w-0 rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]', className)}
    >
      {!groups ? <option value={zone}>{zone ? timeZoneLabel(zone) : 'Finding your time zone…'}</option> : (
        <>
          <optgroup label="Suggested">
            {groups.common.map((z) => <option key={z} value={z}>{timeZoneLabel(z)} ({timeZoneOffset(z)}){z === detected ? ', yours now' : ''}</option>)}
          </optgroup>
          {groups.regions.map((g) => (
            <optgroup key={g.region} label={g.region}>
              {g.zones.map((z) => <option key={z} value={z}>{timeZoneCity(z)} ({timeZoneOffset(z)})</option>)}
            </optgroup>
          ))}
        </>
      )}
    </NativeSelect>
  )
}
