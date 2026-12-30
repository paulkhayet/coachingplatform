import { GUIDES } from '@/help/guides'
import { entry } from '@/help/search'

export const dynamic = 'force-static'

/** Every guide's words, for the search box. */
export const GET = () => Response.json(GUIDES.map(entry))
