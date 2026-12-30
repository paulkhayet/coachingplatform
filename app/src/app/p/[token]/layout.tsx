import { PublicShell } from '@/components/booking/public-shell'
import { pollForPage, pollIdFromToken } from '@/lib/booking/polls'

export default async function PollLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = pollIdFromToken((await params).token)
  return <PublicShell businessId={(id && (await pollForPage(id))?.businessId) || null}>{children}</PublicShell>
}
