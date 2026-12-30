'use client'

import { usePathname } from 'next/navigation'
import { PageHeader } from '@/components/ui/page-header'
import { Segments } from '@/components/ui/segments'

export type SectionTab = {
  label: string
  href: string
  /** One line about it, under the title. */
  about: string
  /** The guide about it, by name. */
  help: string
  /** The button for making a new one, if their plan has it. */
  action?: React.ReactNode
  /** Only shown while it, or another one like it, is open. */
  quiet?: boolean
}

/**
 * The top of a section with tabs, for its layout (D-181). A layout stays on screen while a page inside it loads, so the title,
 * the tabs and whatever has the keyboard's focus never go away. Only what's under them changes.
 */
export function Tabbed({ title, label, tabs, children }: { title: string; label: string; tabs: SectionTab[]; children: React.ReactNode }) {
  const path = usePathname()
  const open = tabs.find((t) => t.href === path) ?? tabs[0]
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title={title} actions={open.action} help={open.help}>{open.about}</PageHeader>
      <Segments label={label} items={tabs.filter((t) => !t.quiet || open.quiet).map((t) => ({ label: t.label, href: t.href, current: t === open }))} />
      {children}
    </div>
  )
}
