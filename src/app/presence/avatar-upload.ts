import { parseDataURL } from '@open-pencil/scene-graph/images'

/** Maximum raw file size accepted for custom avatar uploads (10 MiB). */
export const MAX_AVATAR_FILE_BYTES = 10 * 1024 * 1024
/** Square output dimension (px) for persisted avatars: sharp on 2x/3x displays while staying small. */
const AVATAR_OUTPUT_SIZE = 160
const AVATAR_IMAGE_QUALITY = 0.88
const ALLOWED_AVATAR_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
const ALPHA_IMAGE_TYPES = new Set(['image/png', 'image/webp', 'image/gif', 'image/svg+xml'])

let activeFileInput: HTMLInputElement | null = null

export function isValidAvatarDataURL(value: string): boolean {
  const parsed = parseDataURL(value)
  return (
    parsed !== null && parsed.bytes.length > 0 && ALLOWED_AVATAR_MIME_TYPES.has(parsed.mimeType)
  )
}

/**
 * Opens a native image file picker attached to `document.body` so closing an enclosing popover
 * while the OS dialog is open never drops the selection event (including in macOS WKWebView).
 */
export function pickAvatarImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    activeFileInput?.remove()
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.tabIndex = -1
    input.setAttribute('aria-hidden', 'true')
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    input.style.width = '1px'
    input.style.height = '1px'
    input.style.opacity = '0'
    activeFileInput = input

    const finish = (file: File | null) => {
      if (activeFileInput === input) activeFileInput = null
      input.remove()
      resolve(file)
    }

    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => finish(null), { once: true })
    document.body.append(input)
    input.click()
  })
}

function loadImageFromURL(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to decode avatar image'))
    image.src = url
  })
}

/**
 * Center-crops and resizes a user-chosen image file into a compact square data URL suitable for
 * localStorage persistence.
 */
export async function processAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not an image')
  }
  if (file.size === 0 || file.size > MAX_AVATAR_FILE_BYTES) {
    throw new Error('Selected image exceeds the size limit')
  }
  const objectURL = URL.createObjectURL(file)
  try {
    const image = await loadImageFromURL(objectURL)
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (width <= 0 || height <= 0) {
      throw new Error('Selected image has empty dimensions')
    }
    const side = Math.min(width, height)
    const sx = (width - side) / 2
    const sy = (height - side) / 2
    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_OUTPUT_SIZE
    canvas.height = AVATAR_OUTPUT_SIZE
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Could not create canvas context')
    }
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE)
    const webp = canvas.toDataURL('image/webp', AVATAR_IMAGE_QUALITY)
    if (parseDataURL(webp)?.mimeType === 'image/webp') return webp
    if (ALPHA_IMAGE_TYPES.has(file.type)) return canvas.toDataURL('image/png')
    return canvas.toDataURL('image/jpeg', AVATAR_IMAGE_QUALITY)
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}
