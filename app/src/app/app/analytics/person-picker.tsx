'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'

/** Whose bookings to count. `hrefs` says where each choice goes, starting with everyone. */
export function PersonPicker({ current, choices }: { current: string; choices: { id: string; name: string; href: string }[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <NativeSelect aria-label="Whose bookings" value={current} aria-busy={pending} className={cn('w-auto max-w-56 transition-opacity', pending && 'opacity-60')}
      onChange={(e) => { const to = choices.find((c) => c.id === e.target.value)?.href; if (to) start(() => router.push(to)) }}>
      {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </NativeSelect>
  )
}
