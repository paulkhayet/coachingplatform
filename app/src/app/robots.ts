import type { MetadataRoute } from 'next'
import { homeUrl } from '@/lib/env'

/**
 * What search engines may visit (D-097). Booking pages aren't blocked here on purpose: they carry a "don't list
 * me" mark, which a search engine only sees if it's allowed to look. The $ and / keep /app from also matching
 * someone's link, like /appleseed.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/app$', '/app/', '/onboarding$', '/onboarding/', '/checkout$', '/checkout?', '/api/', '/auth/'] },
    sitemap: `${homeUrl}/sitemap.xml`,
  }
}
