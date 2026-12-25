'use client'

import { useEffect, useState } from 'react'
import { byText } from '@/lib/booking/meeting'
import { WhenRow } from './when-row'

function useZone(zone: string | null) {
  const [tz, setTz] = useState(zone ?? 'UTC')
  useEffect(() => {
    if (!zone) setTz(Intl.DateTimeFormat().resolvedOptions().timeZone)
  }, [zone])
  return tz
}

/** A deadline, in the same time zone as the booking. */
export function LocalMoment({ at, zone }: { at: string; zone: string | null }) {
  return <>{byText(new Date(at), useZone(zone))}</>
}

/** Shows the booking in the time zone the guest booked in, or the viewer's own when none was saved. */
export function LocalTime({ start, end, zone }: { start: string; end: string; zone: string | null }) {
  return <WhenRow start={new Date(start)} end={new Date(end)} timeZone={useZone(zone)} />
}
