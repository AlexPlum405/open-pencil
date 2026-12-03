import { afterEach, describe, expect, test } from 'bun:test'

import {
  clearDownloadedFontCache,
  createTauriDownloadedFontCache,
  downloadedFontCacheSummary
} from '@/app/editor/fonts/cache'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

const encoder = new TextEncoder()

afterEach(async () => {
  await clearTauriMocks()
})

describe('Tauri downloaded font cache helpers', () => {
  test('summarizes manifest entries through mocked plugin-fs IPC', async () => {
    await mockTauriIPC((cmd, args) => {
      expect(cmd).toBe('plugin:fs|read_file')
      expect(args).toMatchObject({ path: 'cache/v1/font-cache/v1/manifest' })
      return [
        ...encoder.encode(
          JSON.stringify({
            updatedAt: 300,
            value: {
              version: 1,
              entries: {
                one: {
                  family: 'Noto Sans SC',
                  style: 'Regular',
                  file: 'one.ttf',
                  byteLength: 10,
                  sha256: 'a',
                  updatedAt: 100
                },
                two: {
                  family: 'Noto Naskh Arabic',
                  style: 'Regular',
                  file: 'two.ttf',
                  byteLength: 25,
                  sha256: 'b',
                  updatedAt: 250
                }
              }
            }
          })
        )
      ]
    })

    await expect(downloadedFontCacheSummary()).resolves.toEqual({
      count: 2,
      byteLength: 35,
      updatedAt: 250
    })
  })

  test('returns an empty summary when manifest is missing', async () => {
    await mockTauriIPC((cmd) => {
      expect(cmd).toBe('plugin:fs|read_file')
      throw new Error('missing')
    })

    await expect(downloadedFontCacheSummary()).resolves.toEqual({
      count: 0,
      byteLength: 0,
      updatedAt: null
    })
  })

  test('clears the cache directory through mocked plugin-fs IPC', async () => {
    const calls: Array<{ cmd: string; args: unknown }> = []
    await mockTauriIPC((cmd, args) => {
      calls.push({ cmd, args })
      return null
    })

    await clearDownloadedFontCache()

    const { BaseDirectory } = await import('@tauri-apps/plugin-fs')
    expect(calls).toEqual([
      {
        cmd: 'plugin:fs|remove',
        args: {
          path: 'cache/v1/font-cache/v1',
          options: { baseDir: BaseDirectory.AppLocalData, recursive: true }
        }
      }
    ])
  })

  test('falls back to whole-face cache entry when page characters change', async () => {
    const files = new Map<string, number[]>()
    await mockTauriIPC((cmd, args, options) => {
      if (cmd === 'plugin:fs|write_file') {
        const headers = (options as { headers?: { path?: string } } | undefined)?.headers
        const path = decodeURIComponent(headers?.path ?? '')
        let contents: number[] = []
        if (args instanceof Uint8Array) contents = [...args]
        else if (args instanceof ArrayBuffer) contents = [...new Uint8Array(args)]
        files.set(path, contents)
        return null
      }
      if (cmd === 'plugin:fs|read_file') {
        const path = (args as { path?: string } | undefined)?.path ?? ''
        const stored = files.get(path)
        if (!stored) throw new Error('missing')
        return stored
      }
      return null
    })

    const cache = createTauriDownloadedFontCache()
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer
    await cache.write('JetBrains Mono', 'Medium', bytes, '')

    const hit = await cache.readFace?.('JetBrains Mono', 'Medium', 'Page 2 组件文本')
    expect(hit?.whole).toBe(true)
    expect(hit?.data.byteLength).toBe(8)
  })

  test('reuses legacy character-hashed whole font entries and deduplicates writes by sha256', async () => {
    const files = new Map<string, number[]>()
    const writtenFontFiles: string[] = []
    await mockTauriIPC((cmd, args, options) => {
      if (cmd === 'plugin:fs|write_file') {
        const headers = (options as { headers?: { path?: string } } | undefined)?.headers
        const path = decodeURIComponent(headers?.path ?? '')
        let contents: number[] = []
        if (args instanceof Uint8Array) contents = [...args]
        else if (args instanceof ArrayBuffer) contents = [...new Uint8Array(args)]
        files.set(path, contents)
        if (path.endsWith('.ttf')) writtenFontFiles.push(path)
        return null
      }
      if (cmd === 'plugin:fs|read_file') {
        const path = (args as { path?: string } | undefined)?.path ?? ''
        const stored = files.get(path)
        if (!stored) throw new Error('missing')
        return stored
      }
      return null
    })

    const cache = createTauriDownloadedFontCache()
    const bigFont = new Uint8Array(64 * 1024)
    bigFont.fill(7)
    // Simulate a legacy character-hashed write of a full 64 KiB variable font.
    await cache.write('JetBrains Mono', 'Medium', bigFont.buffer, 'OldPageChars')
    expect(writtenFontFiles).toHaveLength(1)

    // Reading for a completely different page hits the legacy whole-face entry without network.
    const hit = await cache.readFace?.('JetBrains Mono', 'Medium', 'BrandNewPage')
    expect(hit?.whole).toBe(true)
    expect(hit?.data.byteLength).toBe(64 * 1024)

    // Writing the identical variable font bytes for Bold reuses the same content-addressed file.
    await cache.write('JetBrains Mono', 'Bold', bigFont.buffer, '')
    expect(writtenFontFiles).toHaveLength(1)
  })
})
