import { siteUrl } from './env'

// What heads an account's emails (D-142): the same thing as on its booking page. A business has its logo. A personal
// account has the person's photo, and never a logo, because it has nowhere to change one: one that was a business
// before may still have an old one saved.

export interface Sender {
  id: string
  kind: 'personal' | 'business'
  logoPath: string | null
  /** The owner's photo, on a personal account. */
  photoPath: string | null
}

export function senderMark({ id, kind, logoPath, photoPath }: Sender): { logoUrl: string | null; photoUrl: string | null } {
  return kind === 'personal'
    ? { logoUrl: null, photoUrl: photoPath ? personalPhotoUrl(id, photoPath) : null }
    : { logoUrl: logoPath ? emailLogoUrl(id, logoPath) : null, photoUrl: null }
}

/**
 * A lasting address for the photo on a personal account, answered by app/api/photo. It always gives their photo as it
 * is now, so emails sent long ago still work. `v` only changes with the photo, so mail apps don't keep showing the old one.
 */
export const personalPhotoUrl = (accountId: string, photoPath: string) => `${siteUrl}/api/photo/${accountId}?v=${version(photoPath)}`

/** The same for a business's logo, answered by app/api/logo, so emails only show pictures from our own address (D-148). */
export const emailLogoUrl = (businessId: string, logoPath: string) => `${siteUrl}/api/logo/${businessId}?v=${version(logoPath)}`

const version = (path: string) => path.split('/')[1]?.slice(0, 8) ?? ''
