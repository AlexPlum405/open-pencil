import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { sumBy } from 'es-toolkit'
import * as v from 'valibot'

import type { DownloadedFontCache } from '@open-pencil/core/text'
import { maxOf } from '@open-pencil/std/arrays'

import {
  readCacheBytes,
  readCacheJSON,
  removeCachePrefix,
  writeCacheBytes,
  writeCacheJSON
} from '@/app/cache'

type FontCacheEntry = {
  family: string
  style: string
  file: string
  byteLength: number
  sha256: string
  updatedAt: number
}

type FontCacheManifest = {
  version: 1
  entries: Partial<Record<string, FontCacheEntry>>
}

const cachedFontManifestSchema = v.object({
  version: v.literal(1),
  entries: v.record(
    v.string(),
    v.object({
      family: v.string(),
      style: v.string(),
      file: v.string(),
      byteLength: v.number(),
      sha256: v.string(),
      updatedAt: v.number()
    })
  )
}) satisfies v.GenericSchema<unknown, FontCacheManifest>

export interface DownloadedFontCacheSummary {
  count: number
  byteLength: number
  updatedAt: number | null
}

const CACHE_DIR = 'font-cache/v1'
const MANIFEST_PATH = `${CACHE_DIR}/manifest`
const FILE_DIR = `${CACHE_DIR}/files`
/**
 * Legacy character-hashed cache entries of at least 48 KiB represent full single-file web fonts
 * (e.g. Fontsource/Google Latin or variable TTFs) rather than tiny `text=` glyph cuts, so they
 * can satisfy whole-face reads without forcing a cold network re-download.
 */
const LEGACY_WHOLE_MIN_BYTES = 48 * 1024

async function cacheKey(family: string, style: string, characters = '') {
  return bytesToHex(
    sha256(utf8ToBytes(`${family}\0${style}\0${Array.from(new Set(characters)).sort().join('')}`))
  )
}

async function readManifestFromDisk(): Promise<FontCacheManifest> {
  return (
    (await readCacheJSON(MANIFEST_PATH, cachedFontManifestSchema)) ?? { version: 1, entries: {} }
  )
}

async function writeManifestToDisk(manifest: FontCacheManifest) {
  await writeCacheJSON(MANIFEST_PATH, manifest)
}

export async function downloadedFontCacheSummary(): Promise<DownloadedFontCacheSummary> {
  const manifest = await readManifestFromDisk()
  const entries = Object.values(manifest.entries).filter(
    (entry): entry is FontCacheEntry => !!entry
  )
  const uniqueFiles = new Map<string, number>()
  for (const entry of entries) uniqueFiles.set(entry.file, entry.byteLength)
  return {
    count: entries.length,
    byteLength: sumBy([...uniqueFiles.values()], (size) => size),
    updatedAt: entries.length > 0 ? maxOf(entries.map((entry) => entry.updatedAt)) : null
  }
}

export async function clearDownloadedFontCache(): Promise<void> {
  await removeCachePrefix(CACHE_DIR)
}

async function readVerifiedEntry(entry: FontCacheEntry | undefined): Promise<ArrayBuffer | null> {
  if (!entry) return null
  const buffer = await readCacheBytes(`${FILE_DIR}/${entry.file}`)
  if (!buffer) return null
  if (buffer.byteLength !== entry.byteLength) return null
  if (bytesToHex(sha256(new Uint8Array(buffer))) !== entry.sha256) return null
  return buffer
}

function findLegacyWholeEntry(
  manifest: FontCacheManifest,
  family: string,
  style: string
): FontCacheEntry | undefined {
  let best: FontCacheEntry | undefined
  for (const entry of Object.values(manifest.entries)) {
    if (!entry || entry.family !== family || entry.style !== style) continue
    if (entry.byteLength < LEGACY_WHOLE_MIN_BYTES) continue
    if (
      !best ||
      entry.byteLength > best.byteLength ||
      (entry.byteLength === best.byteLength && entry.updatedAt > best.updatedAt)
    ) {
      best = entry
    }
  }
  return best
}

export function createTauriDownloadedFontCache(): DownloadedFontCache {
  let cachedManifest: FontCacheManifest | null = null

  async function readManifest(): Promise<FontCacheManifest> {
    if (cachedManifest) return cachedManifest
    cachedManifest = await readManifestFromDisk()
    return cachedManifest
  }

  async function writeManifest(manifest: FontCacheManifest) {
    cachedManifest = manifest
    await writeManifestToDisk(manifest)
  }

  async function readFace(
    family: string,
    style: string,
    characters = ''
  ): Promise<{ data: ArrayBuffer; whole: boolean } | null> {
    const manifest = await readManifest()
    const exactKey = await cacheKey(family, style, characters)
    const exact = await readVerifiedEntry(manifest.entries[exactKey])
    if (exact) return { data: exact, whole: characters.length === 0 }

    // Full non-cut web fonts are stored under the base `(family, style)` key so page switches
    // and edits do not miss the disk cache when unrelated characters change.
    const wholeKey = characters ? await cacheKey(family, style, '') : exactKey
    if (characters) {
      const whole = await readVerifiedEntry(manifest.entries[wholeKey])
      if (whole) return { data: whole, whole: true }
    }

    // Reuse an existing legacy whole-face file from earlier character-hashed cache versions and
    // promote it to the base key so future opens hit O(1) without touching the network.
    const legacy = findLegacyWholeEntry(manifest, family, style)
    const legacyData = await readVerifiedEntry(legacy)
    if (!legacy || !legacyData) return null
    manifest.entries[wholeKey] = { ...legacy, updatedAt: Date.now() }
    void writeManifest(manifest).catch(() => undefined)
    return { data: legacyData, whole: true }
  }

  return {
    async read(family, style, characters) {
      return (await readFace(family, style, characters))?.data ?? null
    },

    readFace,

    async write(family, style, data, characters) {
      const key = await cacheKey(family, style, characters)
      const digest = bytesToHex(sha256(new Uint8Array(data)))
      const manifest = await readManifest()
      const existingSameContent = Object.values(manifest.entries).find(
        (entry) => entry?.sha256 === digest && entry.byteLength === data.byteLength
      )
      const file = existingSameContent?.file ?? `${digest}.ttf`
      if (!existingSameContent) {
        await writeCacheBytes(`${FILE_DIR}/${file}`, data)
      }

      if (!characters) {
        manifest.entries = Object.fromEntries(
          Object.entries(manifest.entries).filter(
            ([entryKey, entry]) =>
              entryKey === key ||
              !entry ||
              entry.family !== family ||
              entry.style !== style ||
              entry.sha256 !== digest
          )
        )
      }

      manifest.entries[key] = {
        family,
        style,
        file,
        byteLength: data.byteLength,
        sha256: digest,
        updatedAt: Date.now()
      }
      await writeManifest(manifest)
    }
  }
}
