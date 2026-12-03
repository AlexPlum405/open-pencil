import { uniq } from 'es-toolkit'
import type { FontFaceData, RemoteFontSource, ResolveFontResult } from 'unifont'

import { minOf } from '@open-pencil/std/arrays'
import { toError } from '@open-pencil/std/errors'

import {
  ARABIC_CHARACTER,
  HAN_CHARACTER,
  HANGUL_CHARACTER,
  KANA_CHARACTER
} from '#core/text/fallbacks'
import { standardFace, type FamilyFace } from '#core/text/font/faces'
import { isRemoteFontSource } from '#core/text/web-font/providers'

const DEFAULT_WEB_FONT_SUBSETS = [
  'latin',
  'latin-ext',
  'vietnamese',
  'cyrillic',
  'cyrillic-ext',
  'greek',
  'greek-ext'
]

export const STANDARD_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900]

export function normalizedCoverageText(text: string): string {
  return uniq(Array.from(text)).sort().join('')
}

export function webFontSubsetsForText(text: string): string[] {
  const subsets = new Set(DEFAULT_WEB_FONT_SUBSETS)
  if (ARABIC_CHARACTER.test(text)) subsets.add('arabic')
  if (HANGUL_CHARACTER.test(text)) subsets.add('korean')
  if (KANA_CHARACTER.test(text)) subsets.add('japanese')
  if (HAN_CHARACTER.test(text)) {
    subsets.add('chinese-simplified')
    subsets.add('chinese-traditional')
    subsets.add('japanese')
  }
  return [...subsets]
}

function preferredRemoteSource(face: FontFaceData): RemoteFontSource | undefined {
  const sources = face.src.filter(isRemoteFontSource)
  // WOFF2 is decoded on arrival, and it is the only format Google serves variable fonts in.
  return (
    sources.find((source) => source.format === 'woff2') ??
    sources.find((source) => source.format === 'truetype' || source.format === 'ttf') ??
    sources.find((source) => source.format === 'opentype' || source.format === 'otf') ??
    sources.find((source) => source.format === 'woff') ??
    sources[0]
  )
}

/** The standard weights a face covers: one, or every one in a variable font's range. */
function faceWeights(weight: FontFaceData['weight']): number[] {
  const bounds = Array.isArray(weight)
    ? weight
    : String(weight ?? 400)
        .trim()
        .split(/\s+/u)
        .map(Number)
  const [min = 400, max = min] = bounds
  return STANDARD_WEIGHTS.filter((value) => value >= min && value <= max)
}

/**
 * Where a font file lives, as far as telling one provider's files from a page's own: its origin
 * and first path segment, as `https://cdn.jsdelivr.net/fontsource` tells Fontsource's files from
 * other packages on the same CDN.
 */
export function fontFileHome(url: string): string | null {
  if (!URL.canParse(url)) return null
  const { origin, pathname } = new URL(url)
  return `${origin}/${pathname.split('/')[1] ?? ''}`
}

/** Where a provider's answer for a family serves its files. */
export function fileHomesOf(result: ResolveFontResult): Set<string> {
  const homes = new Set<string>()
  for (const font of result.fonts) {
    for (const source of font.src) {
      const home = isRemoteFontSource(source) ? fontFileHome(source.url) : null
      if (home) homes.add(home)
    }
  }
  return homes
}

export function familyFacesOf(result: ResolveFontResult): FamilyFace[] {
  const faces = new Map<string, FamilyFace>()
  for (const font of result.fonts) {
    const italic = font.style === 'italic' || font.style?.startsWith('oblique') === true
    for (const weight of faceWeights(font.weight))
      faces.set(`${weight}${italic ? 'i' : ''}`, standardFace(weight, italic))
  }
  return [...faces.values()]
}

/** Whether a face's `unicode-range` (`U+3000-303F`, `U+4E??`) holds `codePoint`. */
export function inUnicodeRange(range: readonly string[], codePoint: number): boolean {
  return range.some((part) => {
    const [start = '', end = start] = part.trim().replace(/^U\+/iu, '').split('-')
    const low = Number.parseInt(start.replaceAll('?', '0'), 16)
    const high = Number.parseInt(end.replaceAll('?', 'F'), 16)
    return codePoint >= low && codePoint <= high
  })
}

/**
 * The `unicode-range` descriptors of provider faces that were not downloaded for the current text,
 * so the font manager only re-fetches when later text introduces characters the provider actually
 * serves in another subset.
 */
export function uncoveredUnicodeRanges(
  result: ResolveFontResult,
  downloadedUrls: ReadonlySet<string>
): string[] {
  const ranges: string[] = []
  for (const face of result.fonts) {
    if (!face.unicodeRange?.length) continue
    const source = preferredRemoteSource(face)
    if (source && downloadedUrls.has(source.url)) continue
    for (const part of face.unicodeRange) ranges.push(part)
  }
  return uniq(ranges)
}

/**
 * The faces to download for `characters`: those whose `unicode-range` holds one of them, as a
 * browser picks the files of a split family. A CJK family comes in a hundred or more such shards.
 * Without characters, every face; when no range holds one, such as an emoji asked of a text
 * family, only the first face, the provider's default subset, so the family still loads.
 */
function facesForCharacters(result: ResolveFontResult, characters: string): FontFaceData[] {
  const codePoints = Array.from(characters, (character) => character.codePointAt(0) ?? 0)
  if (codePoints.length === 0) return result.fonts
  const covering = result.fonts.filter(
    (face) =>
      !face.unicodeRange ||
      codePoints.some((codePoint) => inUnicodeRange(face.unicodeRange ?? [], codePoint))
  )
  return covering.length > 0 ? covering : result.fonts.slice(0, 1)
}

/** The subsets Google serves as one file each, which a text in their script downloads whole. */
const LANGUAGE_FILE_SUBSETS: ReadonlySet<string> = new Set([...DEFAULT_WEB_FONT_SUBSETS, 'arabic'])

/**
 * The faces of `result` that are such a file: a named subset with its `unicode-range`. CJK comes
 * in numbered shards instead, a hundred or more, and a whole static file has no range at all.
 */
export function languageFiles(result: ResolveFontResult): ResolveFontResult {
  return {
    ...result,
    fonts: result.fonts.filter(
      (face) =>
        face.unicodeRange !== undefined && LANGUAGE_FILE_SUBSETS.has(String(face.meta?.subset))
    )
  }
}

/** The characters among `characters` that none of `files` holds. */
export function charactersOutside(files: ResolveFontResult, characters: string): string {
  return Array.from(characters)
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return !files.fonts.some((face) => inUnicodeRange(face.unicodeRange ?? [], codePoint))
    })
    .join('')
}

export function resolvedRemoteFaces(
  result: ResolveFontResult,
  characters: string
): Array<{
  source: RemoteFontSource
  init?: RequestInit
}> {
  const candidates = facesForCharacters(result, characters).flatMap((face) => {
    const source = preferredRemoteSource(face)
    return source ? [{ source, init: face.meta?.init, priority: face.meta?.priority ?? 0 }] : []
  })
  const preferredPriority = minOf(candidates.map((candidate) => candidate.priority))
  const seen = new Set<string>()
  const faces: Array<{ source: RemoteFontSource; init?: RequestInit }> = []
  for (const candidate of candidates) {
    if (candidate.priority !== preferredPriority || seen.has(candidate.source.url)) continue
    seen.add(candidate.source.url)
    faces.push({ source: candidate.source, init: candidate.init })
  }
  return faces
}

export function waitForFontOperation<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      try {
        signal.throwIfAborted()
      } catch (error) {
        reject(toError(error))
      }
    }
    signal.addEventListener('abort', abort, { once: true })
    void operation.then(
      (value) => {
        signal.removeEventListener('abort', abort)
        resolve(value)
        return undefined
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort)
        reject(toError(error))
        return undefined
      }
    )
  })
}
