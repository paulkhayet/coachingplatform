import { PublicShell } from '@/components/booking/public-shell'
import { offerById, offerIdFromToken } from '@/lib/booking/offers'

export default async function OfferLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = offerIdFromToken((await params).token)
  return <PublicShell businessId={(id && (await offerById(id))?.businessId) || null}>{children}</PublicShell>
}
