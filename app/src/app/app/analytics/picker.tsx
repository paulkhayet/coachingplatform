'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'

/** Shows one person or event type instead of all of them. `choices` say where each one goes, starting with all. */
export function Picker({ label, current, choices }: { label: string; current: string; choices: { id: string; name: string; href: string }[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <NativeSelect aria-label={label} value={current} aria-busy={pending} className={cn('min-w-32 flex-1 transition-opacity sm:w-auto sm:max-w-56 sm:flex-none', pending && 'opacity-60')}
      onChange={(e) => { const to = choices.find((c) => c.id === e.target.value)?.href; if (to) start(() => router.push(to)) }}>
      {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </NativeSelect>
  )
}
