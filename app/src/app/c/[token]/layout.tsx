import { PublicShell } from '@/components/booking/public-shell'
import { clientLink, clientLinkIdFromToken } from '@/lib/booking/client-links'

export default async function ClientLinkLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = clientLinkIdFromToken((await params).token)
  return <PublicShell businessId={(id && (await clientLink(id))?.businessId) || null}>{children}</PublicShell>
}
