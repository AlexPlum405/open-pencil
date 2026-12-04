import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { imageDataURL } from '@open-pencil/scene-graph/images'

import type { EditorStore } from '@/app/editor/active-store'

import type { DesignExemplar, DesignFingerprint } from './types'

const MAX_COLORS = 8
const MAX_FONTS = 4
const MAX_FONT_SIZES = 6
const MAX_RADII = 5
const MAX_SPACINGS = 6
const MAX_THUMBNAIL_BYTES = 180_000

function bump(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

function bumpNumber(counts: Map<number, number>, value: number): void {
  if (!Number.isFinite(value) || value <= 0) return
  const rounded = Math.round(value)
  counts.set(rounded, (counts.get(rounded) ?? 0) + 1)
}

function topStrings(counts: Map<string, number>, limit: number): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key)
}

function topNumbers(counts: Map<number, number>, limit: number): number[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([key]) => key)
}

function collectNodeMetrics(
  node: SceneNode,
  colorSpace: SceneGraph['documentColorSpace'],
  colors: Map<string, number>,
  fonts: Map<string, number>,
  fontSizes: Map<number, number>,
  radii: Map<number, number>,
  spacings: Map<number, number>
): void {
  for (const fill of node.fills) {
    if (!fill.visible || fill.type !== 'SOLID') continue
    bump(colors, colorToSRGBHex(fill.color, colorSpace).toLowerCase())
  }
  for (const stroke of node.strokes) {
    if (!stroke.visible) continue
    bump(colors, colorToSRGBHex(stroke.color, colorSpace).toLowerCase())
  }
  if (node.type === 'TEXT') {
    if (node.fontFamily) bump(fonts, node.fontFamily)
    bumpNumber(fontSizes, node.fontSize)
  }
  if (node.cornerRadius > 0) bumpNumber(radii, node.cornerRadius)
  if (node.layoutMode !== 'NONE') {
    bumpNumber(spacings, node.itemSpacing)
    bumpNumber(spacings, node.paddingTop)
    bumpNumber(spacings, node.paddingLeft)
  }
}

/** Walks a node subtree and extracts a compact, deterministic visual style fingerprint. */
export function extractDesignFingerprint(graph: SceneGraph, rootId: string): DesignFingerprint {
  const colors = new Map<string, number>()
  const fonts = new Map<string, number>()
  const fontSizes = new Map<number, number>()
  const radii = new Map<number, number>()
  const spacings = new Map<number, number>()

  const visit = (id: string, depth: number) => {
    if (depth > 16) return
    const node = graph.getNode(id)
    if (!node || !node.visible) return
    collectNodeMetrics(node, graph.documentColorSpace, colors, fonts, fontSizes, radii, spacings)
    for (const childId of node.childIds) visit(childId, depth + 1)
  }

  visit(rootId, 0)

  return {
    colors: topStrings(colors, MAX_COLORS),
    fonts: topStrings(fonts, MAX_FONTS),
    fontSizes: topNumbers(fontSizes, MAX_FONT_SIZES).sort((a, b) => b - a),
    radii: topNumbers(radii, MAX_RADII).sort((a, b) => a - b),
    spacings: topNumbers(spacings, MAX_SPACINGS).sort((a, b) => a - b)
  }
}

async function renderExemplarThumbnail(
  store: EditorStore,
  nodeId: string,
  width: number,
  height: number
): Promise<string | undefined> {
  const maxDim = Math.max(width, height, 1)
  const scale = Math.min(1, 320 / maxDim)
  try {
    const png = await store.renderExportImage([nodeId], Math.max(0.15, scale), 'PNG')
    if (!png || png.byteLength === 0 || png.byteLength > MAX_THUMBNAIL_BYTES) return undefined
    return imageDataURL(png)
  } catch {
    return undefined
  }
}

/** Builds a pinned exemplar snapshot (metadata, fingerprint, and optional lightweight thumbnail). */
export async function buildDesignExemplar(
  store: EditorStore,
  nodeId: string,
  note?: string
): Promise<DesignExemplar | null> {
  const node = store.graph.getNode(nodeId)
  if (!node || node.type === 'CANVAS') return null
  const page = store.graph.closest(nodeId, (candidate) => candidate.type === 'CANVAS')
  const pageId = page?.id ?? store.state.currentPageId
  const fingerprint = extractDesignFingerprint(store.graph, nodeId)
  const thumbnailDataURL = await renderExemplarThumbnail(store, nodeId, node.width, node.height)
  return {
    nodeId: node.id,
    pageId,
    name: node.name || node.type,
    width: Math.round(node.width),
    height: Math.round(node.height),
    note: note?.trim() || undefined,
    thumbnailDataURL,
    fingerprint,
    pinnedAt: Date.now()
  }
}
