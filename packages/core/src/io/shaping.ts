import type { CanvasKit } from '@open-pencil/canvaskit'
import type { ShapedText } from '@open-pencil/fig/node-change'
import type { SceneNode } from '@open-pencil/scene-graph'

import { shapeText } from '#core/canvas/text/shape'
import { fontManager } from '#core/text/font/manager'

const MAX_SHAPED_TEXT_CACHE_ENTRIES = 4096

let cachedGeneration = -1
const shapedTextCache = new Map<string, ShapedText | null>()

/**
 * Deterministic cache key covering every `SceneNode` text layout/shaping input read by
 * `shapeText` / `buildParagraph`, so unchanged or identical text layers skip redundant
 * CanvasKit paragraph layout and glyph outline extraction on repeated `.fig` saves.
 */
export function shapeTextCacheKey(node: SceneNode): string {
  return JSON.stringify([
    node.text,
    node.textPathData,
    node.width,
    node.height,
    node.fontFamily,
    node.fontSize,
    node.fontWeight,
    node.italic,
    node.fontFeatures,
    node.fontVariations,
    node.opticalSizeFromFontSize,
    node.letterSpacing,
    node.lineHeight,
    node.maxLines,
    node.leadingTrim,
    node.hangingList,
    node.listSpacing,
    node.paragraphIndent,
    node.paragraphSpacing,
    node.textAlignHorizontal,
    node.textAlignVertical,
    node.textAutoResize,
    node.textCase,
    node.textDirection,
    node.textLanguage,
    node.textTruncation,
    node.styleRuns,
    node.textParagraphs
  ])
}

/** Clears cached shaped text entries (primarily for tests). */
export function clearShapedTextCache(): void {
  shapedTextCache.clear()
  cachedGeneration = -1
}

function shapeTextCached(
  canvasKit: CanvasKit,
  provider: ReturnType<typeof fontManager.acquireProvider>,
  node: SceneNode
): ShapedText | null {
  const generation = fontManager.generation()
  if (generation !== cachedGeneration) {
    shapedTextCache.clear()
    cachedGeneration = generation
  }
  const key = shapeTextCacheKey(node)
  if (shapedTextCache.has(key)) {
    const hit = shapedTextCache.get(key) ?? null
    shapedTextCache.delete(key)
    shapedTextCache.set(key, hit)
    return hit
  }
  const shaped = shapeText(canvasKit, provider, node)
  if (shapedTextCache.size >= MAX_SHAPED_TEXT_CACHE_ENTRIES) {
    const oldest = shapedTextCache.keys().next().value
    if (oldest !== undefined) shapedTextCache.delete(oldest)
  }
  shapedTextCache.set(key, shaped)
  return shaped
}

/**
 * Run `use` with text shaped as the canvas lays it out, from the font provider the canvas of
 * `canvasKit` draws from, or one made for it that the last call to finish deletes.
 */
export async function withTextShaper<T>(
  canvasKit: CanvasKit,
  use: (shape: (node: SceneNode) => ShapedText | null) => Promise<T>
): Promise<T> {
  const provider = fontManager.acquireProvider(canvasKit)
  try {
    return await use((node) => shapeTextCached(canvasKit, provider, node))
  } finally {
    fontManager.releaseProvider(provider)
  }
}
