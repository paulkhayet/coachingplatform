import { PublicShell } from '@/components/booking/public-shell'
import { purchaseById, purchaseIdFromToken } from '@/lib/booking/offers'

export default async function PaidLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = purchaseIdFromToken((await params).token)
  return <PublicShell businessId={(id && (await purchaseById(id))?.businessId) || null}>{children}</PublicShell>
}
