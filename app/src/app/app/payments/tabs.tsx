import { Segments } from '@/components/ui/segments'

const TABS = [
  { tab: 'codes', label: 'Discount codes', href: '/app/payments/codes' },
] as const

export function PaymentTabs({ current }: { current: (typeof TABS)[number]['tab'] }) {
  return <Segments label="Payments" items={TABS.map(({ tab, label, href }) => ({ label, href, current: tab === current }))} />
}
