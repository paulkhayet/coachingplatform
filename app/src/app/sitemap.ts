import type { MetadataRoute } from 'next'
import { homeUrl } from '@/lib/env'

/** Our own public pages (D-097). Never anyone's booking page: those stay out of search results. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/contact', '/privacy', '/terms'].map((path) => ({ url: `${homeUrl}${path}` }))
}
