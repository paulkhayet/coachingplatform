'use client'

import { usePathname } from 'next/navigation'
import { HelpLink } from '@/components/help/help-link'

const GUIDES = { integrations: 'google-calendar', plan: 'buy-a-plan', account: 'your-password' }

/** The guide for the part of Settings that's open. They share one title, which stays put between them. */
export function SettingsHelp({ personal }: { personal: boolean }) {
  const part = usePathname().split('/')[3]
  return <HelpLink guide={part === 'business' && !personal ? 'business-details' : (part && GUIDES[part as keyof typeof GUIDES]) || 'your-profile'} />
}
