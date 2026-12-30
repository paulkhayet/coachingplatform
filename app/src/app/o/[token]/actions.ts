'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { findCode, type DiscountCode } from '@/lib/booking/discount-codes'
import { buy, offerById, offerIdFromToken } from '@/lib/booking/offers'
import { guestBookingSchema } from '@/lib/booking/schemas'
import { allow, visitorAddress } from '@/lib/rate-limit'
import { report } from '@/lib/report'
import { fieldErrors, type FieldErrors } from '@/lib/validation'

export interface BuyState { errors?: FieldErrors; message?: string }

const buyer = guestBookingSchema.pick({ name: true, email: true, website: true })

/** Someone buys a package or makes a payment (D-172). The offer's signed link is the only thing they need. */
export async function buyOffer(token: string, _prev: BuyState, formData: FormData): Promise<BuyState> {
  const id = offerIdFromToken(token)
  const offer = id && await offerById(id)
  const gone = { message: `This can’t be bought any more.${offer ? ` Contact ${offer.business.name}.` : ''}` }
  if (!offer || offer.endedAt) return gone
  const text = (name: string) => String(formData.get(name) ?? '')
  const parsed = buyer.safeParse({ name: text('name'), email: text('email'), website: text('website') })
  const errors: FieldErrors = parsed.success ? {} : fieldErrors(parsed.error)
  let url: string
  try {
    const address = visitorAddress(await headers())
    let discount: DiscountCode | undefined
    if (text('code').trim()) {
      if (address && !(await allow('codesPerAddress', address))) errors.code = 'That’s a lot of codes. Please try again in an hour'
      else {
        const found = await findCode(offer.businessId, text('code'))
        if ('problem' in found) errors.code = found.problem
        else discount = found.found
      }
    }
    if (!parsed.success || Object.keys(errors).length) return { errors, message: errors.website }
    if ((address && !(await allow('purchasesPerAddress', address))) || !(await allow('purchasesPerEmail', parsed.data.email))) return { message: 'That’s a lot of payments started in a short time. Please try again later.' }
    const result = await buy(offer, parsed.data, discount)
    if (!result.ok) return result.reason === 'code' ? { errors: { code: 'Someone just had the last use of this code' } } : result.reason === 'gone' ? gone : { message: `${offer.business.name} can’t take payments online right now. Contact them to pay another way.` }
    url = result.url
  } catch (error) {
    report('Starting a purchase failed', error)
    return { message: 'We couldn’t open the payment page. Nothing was charged. Please try again.' }
  }
  redirect(url)
}
