import type { SceneGraph } from '@open-pencil/scene-graph'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import type { EditorStore } from '@/app/editor/active-store'

import { buildDesignExemplar } from './extract'
import { pinDesignExemplar } from './store'
import type { ExploreOptionCount, ExploreOptionNode } from './types'

export interface ExploreDirection {
  letter: 'A' | 'B' | 'C' | 'D'
  name: string
  brief: string
}

export interface ExploreSlot {
  letter: 'A' | 'B' | 'C' | 'D'
  name: string
  brief: string
  x: number
  y: number
}

const EXPLORE_DIRECTIONS: readonly ExploreDirection[] = [
  {
    letter: 'A',
    name: 'Precision Utility',
    brief:
      'High-clarity, crisp hairline borders, restrained monochrome neutrals with a single sharp accent, compact scannable information density.'
  },
  {
    letter: 'B',
    name: 'Editorial Craft',
    brief:
      'Generous breathing room, bold typographic hierarchy, asymmetric rhythm, warm/subtle surface contrast, minimal chrome.'
  },
  {
    letter: 'C',
    name: 'Modular Bento',
    brief:
      'Structured bento grid cards, distinct metric/visual anchors, clear elevation tiers, tactile interactive affordances.'
  },
  {
    letter: 'D',
    name: 'Expressive Contemporary',
    brief:
      'Confident visual focal point, refined layered surfaces or subtle tinting, strong CTA contrast, memorable signature layout.'
  }
]

const OPTION_PREFIX_RE = /^\[Option\s+([A-D])\]\s*(.*)$/i
const DEFAULT_FRAME_WIDTH = 1200
const SLOT_GAP_X = 96
const PAGE_MARGIN_X = 120

/**
 * Computes non-overlapping horizontal coordinates on `pageId` so every generated variation lands
 * in clean canvas space beside existing work.
 */
export function computeExploreSlots(
  graph: SceneGraph,
  pageId: string,
  count: ExploreOptionCount,
  estimatedWidth = DEFAULT_FRAME_WIDTH
): ExploreSlot[] {
  const children = graph.getChildren(pageId).filter((node) => node.visible)
  let startX = 0
  let startY = 0
  if (children.length > 0) {
    let maxRight = -Infinity
    let minTop = Infinity
    for (const child of children) {
      maxRight = Math.max(maxRight, child.x + child.width)
      minTop = Math.min(minTop, child.y)
    }
    startX = Math.round(maxRight + PAGE_MARGIN_X)
    startY = Math.round(minTop)
  }

  return EXPLORE_DIRECTIONS.slice(0, count).map((direction, index) => ({
    ...direction,
    x: startX + index * (estimatedWidth + SLOT_GAP_X),
    y: startY
  }))
}

/** Finds top-level variation frames on `pageId` named `[Option A] ...` through `[Option D] ...`. */
export function findExploreOptionNodes(graph: SceneGraph, pageId: string): ExploreOptionNode[] {
  const found: ExploreOptionNode[] = []
  for (const node of graph.getChildren(pageId)) {
    if (!node.visible) continue
    const match = OPTION_PREFIX_RE.exec(node.name.trim())
    if (!match) continue
    const letter = match[1].toUpperCase()
    const rest = match[2].trim()
    found.push({
      id: node.id,
      label: `Option ${letter}`,
      name: rest || `Option ${letter}`,
      x: Math.round(node.x),
      y: Math.round(node.y),
      width: Math.round(node.width),
      height: Math.round(node.height)
    })
  }
  return found.sort((a, b) => a.label.localeCompare(b.label))
}

/**
 * Adopts one exploration option: removes the unselected sibling options in a single undoable step,
 * optionally pins the winner into Design Memory, and focuses the viewport on it.
 */
export async function adoptExploreOption(
  store: EditorStore,
  keepId: string,
  discardIds: readonly string[],
  options: { pinToMemory?: boolean } = {}
): Promise<boolean> {
  const kept = store.graph.getNode(keepId)
  if (!kept) return false

  const existingDiscards = discardIds.filter(
    (id) => id !== keepId && Boolean(store.graph.getNode(id))
  )

  if (existingDiscards.length > 0) {
    store.select(existingDiscards)
    store.deleteSelected()
  }

  // Strip the `[Option X]` prefix so the adopted frame becomes a clean primary artboard.
  const match = OPTION_PREFIX_RE.exec(kept.name.trim())
  if (match) {
    const cleanName = match[2].trim() || kept.name
    store.renameNode(keepId, cleanName)
  }

  store.select([keepId])
  store.zoomToSelection()

  if (options.pinToMemory) {
    const exemplar = await buildDesignExemplar(store, keepId)
    if (exemplar) {
      pinDesignExemplar(chatDocumentId(store), exemplar)
    }
  }

  return true
}
