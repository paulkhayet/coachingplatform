'use client'

import { ImageUpload } from '@/components/image-upload'
import { SaveField } from '@/components/ui/save-field'
import { saveProfileName, type ProfileState } from './actions'

export function ProfileNameForm({ name }: { name: string }) {
  return <SaveField id="profile-name" name="name" label="Display name" value={name} save={saveProfileName} autoComplete="name" maxLength={80} required />
}

export function ProfilePhotoForm({ save, hasPhoto, preview }: {
  save: (state: ProfileState, form: FormData) => Promise<ProfileState>
  hasPhoto: boolean
  preview: React.ReactNode
}) {
  return <ImageUpload preview={preview} field="photo" hasImage={hasPhoto} save={save} label="photo" hint="JPG, PNG or WebP. Large photos are resized for you." />
}
