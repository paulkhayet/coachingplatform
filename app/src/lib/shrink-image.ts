// Shrinks a chosen photo or logo in the browser before it's uploaded. Server actions accept at most
// 1 MB, and a phone photo is often several MB; a profile photo or logo never needs more than this.

const MAX_SIDE = 512
/** What the profile-photo and logo actions accept (they check again on the server). */
export const IMAGE_UPLOAD_MAX_BYTES = 750 * 1024

/** Checks a chosen image and shrinks it to fit the upload limit; returns a message when it can't be used. */
export async function prepareImage(file: File, keepAlpha = false): Promise<File | string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return 'Choose a JPG, PNG, or WebP image.'
  const small = await shrinkImage(file, IMAGE_UPLOAD_MAX_BYTES, keepAlpha)
  return small ?? 'This image couldn’t be read. Try a different JPG, PNG, or WebP file.'
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

/**
 * Returns a copy at most 512 px on its longest side, under `maxBytes`: a JPEG, or a PNG when `keepAlpha` is set, which
 * keeps a logo's transparency. Both go in emails (D-142), and some mail apps, like Outlook on Windows, can't show WebP.
 * Returns null if the image can't be read, so the caller can show a message.
 */
export async function shrinkImage(file: File, maxBytes: number, keepAlpha = false): Promise<File | null> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return null
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  if (!keepAlpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height) }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  // A logo with too much detail for a PNG is the only thing left as WebP.
  const formats: [type: string, quality?: number][] = keepAlpha
    ? [['image/png'], ['image/webp', 0.86], ['image/webp', 0.6]]
    : [['image/jpeg', 0.86], ['image/jpeg', 0.75], ['image/jpeg', 0.6]]
  for (const [type, quality] of formats) {
    const blob = await encode(canvas, type, quality)
    if (blob && blob.size <= maxBytes) {
      const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
      return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'image'}.${ext}`, { type: blob.type })
    }
  }
  return null
}
