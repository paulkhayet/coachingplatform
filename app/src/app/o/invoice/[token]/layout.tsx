import { PublicShell } from '@/components/booking/public-shell'
import { invoiceById, invoiceIdFromToken } from '@/lib/booking/invoices'

export default async function InvoiceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const id = invoiceIdFromToken((await params).token)
  return <PublicShell businessId={(id && (await invoiceById(id))?.businessId) || null}>{children}</PublicShell>
}
