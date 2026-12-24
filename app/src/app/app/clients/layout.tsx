import { requireCoaching } from '@/lib/workspace'

/** Part of the coaching suite (D-077): not there for workspaces without it. */
export default async function CoachingLayout({ children }: { children: React.ReactNode }) {
  await requireCoaching()
  return children
}
