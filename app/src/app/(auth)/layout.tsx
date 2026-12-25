import { SetupNotice } from '@/components/setup-notice'
import { SitePage } from '@/components/site-frame'
import { isSupabaseConfigured } from '@/lib/env'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <SitePage className="max-w-sm">{isSupabaseConfigured ? children : <SetupNotice />}</SitePage>
}
