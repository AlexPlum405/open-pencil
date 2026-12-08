import * as v from 'valibot'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  jsonPluginDataField,
  readPluginData,
  withPluginData
} from '@open-pencil/scene-graph/plugin-data'

import type { EditorStore } from '@/app/editor/active-store'

export type PrototypeTrigger = 'ON_CLICK'
export type PrototypeAction = 'NAVIGATE' | 'BACK' | 'OPEN_LINK'
export type PrototypeTransition = 'INSTANT' | 'DISSOLVE' | 'SLIDE_LEFT' | 'SLIDE_RIGHT'

export interface PrototypeInteraction {
  trigger: PrototypeTrigger
  action: PrototypeAction
  destinationId?: string
  url?: string
  transition?: PrototypeTransition
}

const prototypeInteractionSchema = v.object({
  trigger: v.picklist(['ON_CLICK']),
  action: v.picklist(['NAVIGATE', 'BACK', 'OPEN_LINK']),
  destinationId: v.optional(v.string()),
  url: v.optional(v.string()),
  transition: v.optional(v.picklist(['INSTANT', 'DISSOLVE', 'SLIDE_LEFT', 'SLIDE_RIGHT']))
})

export const PROTOTYPE_INTERACTIONS_FIELD = jsonPluginDataField<PrototypeInteraction[]>(
  'prototype-interactions',
  'content',
  v.array(prototypeInteractionSchema)
)

const DESTINATION_FRAME_TYPES = new Set([
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET',
  'INSTANCE',
  'SLIDE'
])

/** Reads all prototype interactions attached to a scene node. */
export function readNodeInteractions(node: SceneNode | undefined): PrototypeInteraction[] {
  if (!node) return []
  return readPluginData(node.pluginData, PROTOTYPE_INTERACTIONS_FIELD) ?? []
}

/** Reads the first ON_CLICK interaction on a node, if any. */
export function readClickInteraction(node: SceneNode | undefined): PrototypeInteraction | null {
  return readNodeInteractions(node)[0] ?? null
}

/** Replaces the prototype interactions on a node with undo support. */
export function setNodeInteractions(
  store: EditorStore,
  nodeId: string,
  interactions: readonly PrototypeInteraction[]
): boolean {
  const node = store.graph.getNode(nodeId)
  if (!node) return false
  const nextValue = interactions.length > 0 ? [...interactions] : undefined
  const pluginData = withPluginData(node.pluginData, PROTOTYPE_INTERACTIONS_FIELD, nextValue)
  store.updateNodeWithUndo(nodeId, { pluginData }, 'Update interaction')
  return true
}

/** Validates an external URL for OPEN_LINK interactions (http/https only). */
export function isSafePrototypeURL(raw: string | undefined): boolean {
  if (!raw) return false
  try {
    const parsed = new URL(raw.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Lists top-level frames/slides on the page that can be targeted by NAVIGATE actions. */
export function listPageDestinationFrames(
  graph: SceneGraph,
  pageId: string
): { id: string; name: string }[] {
  return graph
    .getChildren(pageId)
    .filter((node) => node.visible && DESTINATION_FRAME_TYPES.has(node.type))
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
    .map((node) => ({ id: node.id, name: node.name || node.id }))
}

export interface PrototypeHit {
  nodeId: string
  interaction: PrototypeInteraction
}

function pointInNode(graph: SceneGraph, node: SceneNode, worldX: number, worldY: number): boolean {
  const pos = graph.getAbsolutePosition(node.id)
  return (
    worldX >= pos.x &&
    worldX <= pos.x + node.width &&
    worldY >= pos.y &&
    worldY <= pos.y + node.height
  )
}

/**
 * Walks ancestors from `nodeId` up to `rootFrameId` to find the nearest ON_CLICK interaction.
 * Clicking a text label or icon inside a button triggers the button's interaction.
 */
function resolveAncestorInteraction(
  graph: SceneGraph,
  nodeId: string,
  rootFrameId: string
): PrototypeHit | null {
  let current = graph.getNode(nodeId)
  while (current) {
    const interaction = readClickInteraction(current)
    if (interaction) return { nodeId: current.id, interaction }
    if (current.id === rootFrameId || !current.parentId) break
    current = graph.getNode(current.parentId)
  }
  return null
}

/**
 * Hit-tests the topmost interactive node under `(worldX, worldY)` inside `rootFrameId`.
 * Children are checked back-to-front in reverse (topmost painted first).
 */
export function hitTestInteractiveNode(
  graph: SceneGraph,
  rootFrameId: string,
  worldX: number,
  worldY: number
): PrototypeHit | null {
  const root = graph.getNode(rootFrameId)
  if (!root || !root.visible) return null

  function walk(node: SceneNode): PrototypeHit | null {
    if (!node.visible || node.opacity <= 0) return null
    const inside = pointInNode(graph, node, worldX, worldY)
    if (node.clipsContent && !inside) return null

    const children = graph.getChildren(node.id)
    for (let i = children.length - 1; i >= 0; i--) {
      const hit = walk(children[i])
      if (hit) return hit
    }

    if (inside) return resolveAncestorInteraction(graph, node.id, rootFrameId)
    return null
  }

  return walk(root)
}

export interface PrototypeHotspotRect {
  nodeId: string
  /** Coordinates relative to the root frame's top-left corner, in scene pixels. */
  x: number
  y: number
  width: number
  height: number
}

/** Collects all interactive node rectangles inside `rootFrameId` for hotspot hints. */
export function collectHotspotsInFrame(
  graph: SceneGraph,
  rootFrameId: string
): PrototypeHotspotRect[] {
  const root = graph.getNode(rootFrameId)
  if (!root || !root.visible) return []
  const rootPos = graph.getAbsolutePosition(root.id)
  const result: PrototypeHotspotRect[] = []

  function walk(node: SceneNode): void {
    if (!node.visible || node.opacity <= 0) return
    if (readClickInteraction(node)) {
      const pos = graph.getAbsolutePosition(node.id)
      result.push({
        nodeId: node.id,
        x: pos.x - rootPos.x,
        y: pos.y - rootPos.y,
        width: node.width,
        height: node.height
      })
    }
    for (const child of graph.getChildren(node.id)) walk(child)
  }

  walk(root)
  return result
}

/** Whether any frame in `frameIds` contains at least one prototype interaction. */
export function framesHaveInteractions(
  graph: SceneGraph,
  frameIds: readonly string[]
): boolean {
  return frameIds.some((id) => collectHotspotsInFrame(graph, id).length > 0)
}
