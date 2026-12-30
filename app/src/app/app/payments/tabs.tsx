import { Segments } from '@/components/ui/segments'

const TABS = [
  { tab: 'packages', label: 'Packages', href: '/app/payments/packages' },
  { tab: 'links', label: 'Payment links', href: '/app/payments/links' },
  { tab: 'invoices', label: 'Invoices', href: '/app/payments/invoices' },
  { tab: 'codes', label: 'Discount codes', href: '/app/payments/codes' },
] as const

export function PaymentTabs({ current }: { current: (typeof TABS)[number]['tab'] }) {
  return <Segments label="Payments" items={TABS.map(({ tab, label, href }) => ({ label, href, current: tab === current }))} />
}
