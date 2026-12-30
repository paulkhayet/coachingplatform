import type { Metadata } from 'next'
import { GuidePage } from '@/components/help/guide-page'
import { GUIDES, findGuide } from '@/help/guides'

// All made ahead of time. Zoom and webhooks have pages of their own.
export const dynamicParams = false
export const generateStaticParams = () => GUIDES.filter((g) => !g.own).map((g) => ({ guide: g.name }))

type Props = { params: Promise<{ guide: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, description } = findGuide((await params).guide)!
  return { title, description }
}

export default async function HelpGuidePage({ params }: Props) {
  return <GuidePage name={(await params).guide} />
}
