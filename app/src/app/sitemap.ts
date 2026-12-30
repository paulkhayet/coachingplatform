import type { MetadataRoute } from 'next'
import { homeUrl } from '@/lib/env'
import { SUPPORT_PATH, WEBHOOKS_HELP_PATH, ZOOM_HELP_PATH } from '@/lib/settings-paths'

/** Our own public pages (D-097). Never anyone's booking page: those stay out of search results. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/contact', SUPPORT_PATH, ZOOM_HELP_PATH, WEBHOOKS_HELP_PATH, '/privacy', '/terms'].map((path) => ({ url: `${homeUrl}${path}` }))
}
