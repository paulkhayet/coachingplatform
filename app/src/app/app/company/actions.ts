'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireCompany } from '@/lib/company/access'
import { markAnswered } from '@/lib/company/numbers'

/** Takes a contact form message off the list on our own page (D-147). */
export async function answered(formData: FormData) {
  await requireCompany()
  const id = z.uuid().safeParse(formData.get('id'))
  if (id.success) await markAnswered(id.data)
  revalidatePath('/app/company')
}
