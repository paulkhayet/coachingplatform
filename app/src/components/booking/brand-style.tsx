import { brandCss } from '@/lib/brand-color'
import { brandColorOf } from '@/lib/booking/server'

/** Puts a public page in the host's own color (D-108). Nothing at all without one. */
export async function BrandStyle({ businessId }: { businessId: string }) {
  const color = await brandColorOf(businessId)
  return color && <style>{brandCss(color)}</style>
}
