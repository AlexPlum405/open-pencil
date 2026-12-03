import { describe, expect, test } from 'bun:test'

import { useCollabIdentity } from '@/app/collab/identity'
import {
  isValidAvatarDataURL,
  MAX_AVATAR_FILE_BYTES,
  processAvatarImage
} from '@/app/presence/avatar-upload'
import { pagePresenceRows, presenceRows } from '@/components/presence/rows'

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0ioAAAAASUVORK5CYII='

describe('avatar upload helpers', () => {
  test('validates safe raster image data URLs and rejects unsafe or non-data values', () => {
    expect(isValidAvatarDataURL(SAMPLE_PNG_DATA_URL)).toBe(true)
    expect(isValidAvatarDataURL('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true)
    expect(isValidAvatarDataURL('data:image/jpeg;base64,/9j/4AAQ')).toBe(true)
    expect(isValidAvatarDataURL('data:image/gif;base64,R0lGODlhAQAB')).toBe(true)

    expect(isValidAvatarDataURL('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false)
    expect(isValidAvatarDataURL('data:text/html;base64,PHNjcmlwdD4=')).toBe(false)
    expect(isValidAvatarDataURL('https://example.com/avatar.png')).toBe(false)
    expect(isValidAvatarDataURL('data:image/png;base64,')).toBe(false)
    expect(isValidAvatarDataURL('')).toBe(false)
  })

  test('rejects non-image, empty, and oversized files before decoding', async () => {
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await expect(processAvatarImage(textFile)).rejects.toThrow('not an image')

    const emptyImage = new File([], 'empty.png', { type: 'image/png' })
    await expect(processAvatarImage(emptyImage)).rejects.toThrow('size limit')

    const hugeFile = {
      type: 'image/png',
      size: MAX_AVATAR_FILE_BYTES + 1
    } as File
    await expect(processAvatarImage(hugeFile)).rejects.toThrow('size limit')
  })

  test('stores, validates, and clears custom avatar in collab identity', () => {
    const identity = useCollabIdentity()
    identity.setAvatar(null)
    expect(identity.avatar.value).toBeNull()

    identity.setAvatar(SAMPLE_PNG_DATA_URL)
    expect(identity.avatar.value).toBe(SAMPLE_PNG_DATA_URL)

    identity.setAvatar('data:image/svg+xml;base64,PHN2Zy8+')
    expect(identity.avatar.value).toBeNull()

    identity.setAvatar(SAMPLE_PNG_DATA_URL)
    expect(identity.avatar.value).toBe(SAMPLE_PNG_DATA_URL)
    identity.setAvatar(null)
    expect(identity.avatar.value).toBeNull()
  })

  test('propagates local custom avatar into presence rows', () => {
    const color = { r: 0.5, g: 0.2, b: 0.8, a: 1 }
    const rows = presenceRows(
      { name: 'Alex', color, avatar: SAMPLE_PNG_DATA_URL, agents: [] },
      [],
      () => undefined
    )
    expect(rows[0]?.avatar).toBe(SAMPLE_PNG_DATA_URL)

    const onPage = pagePresenceRows(
      {
        name: 'Alex',
        color,
        avatar: SAMPLE_PNG_DATA_URL,
        agents: [
          {
            id: 'a1',
            name: 'Helper',
            status: 'editing',
            cursor: { x: 10, y: 20, pageId: 'p1' }
          }
        ]
      },
      [],
      'p1'
    )
    expect(onPage[0]?.avatar).toBe(SAMPLE_PNG_DATA_URL)
  })
})
