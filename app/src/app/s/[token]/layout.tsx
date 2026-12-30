import { PublicShell } from '@/components/booking/public-shell'
import { stopLink } from '@/lib/booking/server'

export default async function StopEmailsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  return <PublicShell businessId={(await stopLink((await params).token))?.businessId ?? null}>{children}</PublicShell>
}
