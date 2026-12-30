import type { MetadataRoute } from 'next'
import { homeUrl } from '@/lib/env'
import { GUIDES, HELP_PATH, guidePath } from '@/help/guides'
import { SUPPORT_PATH } from '@/lib/settings-paths'

/** Our own public pages (D-097). Never anyone's booking page: those stay out of search results. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/contact', SUPPORT_PATH, HELP_PATH, ...GUIDES.map((g) => guidePath(g.name)), '/privacy', '/terms'].map((path) => ({ url: `${homeUrl}${path}` }))
}
