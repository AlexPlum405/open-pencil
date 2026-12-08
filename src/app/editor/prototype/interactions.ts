import * as v from 'valibot'
import { ref } from 'vue'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import {
  jsonPluginDataField,
  readPluginData,
  withPluginData
} from '@open-pencil/scene-graph/plugin-data'

import type { EditorStore } from '@/app/editor/active-store'

export type PrototypeTrigger = 'ON_CLICK' | 'ON_HOVER'
export type PrototypeAction = 'NAVIGATE' | 'BACK' | 'OPEN_LINK' | 'OPEN_OVERLAY' | 'CLOSE_OVERLAY'
export type PrototypeTransition =
  | 'INSTANT'
  | 'DISSOLVE'
  | 'SLIDE_LEFT'
  | 'SLIDE_RIGHT'
  | 'SLIDE_UP'
  | 'SLIDE_DOWN'
export type PrototypeOverlayPosition = 'CENTER' | 'TOP_CENTER' | 'BOTTOM_CENTER' | 'LEFT' | 'RIGHT'

export interface PrototypeInteraction {
  trigger: PrototypeTrigger
  action: PrototypeAction
  destinationId?: string
  url?: string
  transition?: PrototypeTransition
  overlayPosition?: PrototypeOverlayPosition
  overlayBackdrop?: boolean
  closeOnOutsideClick?: boolean
}

const prototypeInteractionSchema = v.object({
  trigger: v.picklist(['ON_CLICK', 'ON_HOVER']),
  action: v.picklist(['NAVIGATE', 'BACK', 'OPEN_LINK', 'OPEN_OVERLAY', 'CLOSE_OVERLAY']),
  destinationId: v.optional(v.string()),
  url: v.optional(v.string()),
  transition: v.optional(
    v.picklist(['INSTANT', 'DISSOLVE', 'SLIDE_LEFT', 'SLIDE_RIGHT', 'SLIDE_UP', 'SLIDE_DOWN'])
  ),
  overlayPosition: v.optional(v.picklist(['CENTER', 'TOP_CENTER', 'BOTTOM_CENTER', 'LEFT', 'RIGHT'])),
  overlayBackdrop: v.optional(v.boolean()),
  closeOnOutsideClick: v.optional(v.boolean())
})

export const PROTOTYPE_INTERACTIONS_FIELD = jsonPluginDataField<PrototypeInteraction[]>(
  'prototype-interactions',
  'content',
  v.array(prototypeInteractionSchema)
)

/** Whether prototype flow connector arrows are always shown across the active canvas. */
export const showPrototypeFlows = ref(false)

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

/** Reads the interaction matching `trigger` on a node, if any. */
export function readInteractionByTrigger(
  node: SceneNode | undefined,
  trigger: PrototypeTrigger
): PrototypeInteraction | null {
  return readNodeInteractions(node).find((item) => item.trigger === trigger) ?? null
}

/** Reads the first ON_CLICK interaction on a node, if any. */
export function readClickInteraction(node: SceneNode | undefined): PrototypeInteraction | null {
  return readInteractionByTrigger(node, 'ON_CLICK')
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

/** Inserts or updates the interaction for `interaction.trigger`, preserving other triggers. */
export function upsertNodeInteraction(
  store: EditorStore,
  nodeId: string,
  interaction: PrototypeInteraction
): boolean {
  const node = store.graph.getNode(nodeId)
  if (!node) return false
  const existing = readNodeInteractions(node)
  const index = existing.findIndex((item) => item.trigger === interaction.trigger)
  const next =
    index !== -1
      ? existing.map((item, i) => (i === index ? interaction : item))
      : [...existing, interaction]
  return setNodeInteractions(store, nodeId, next)
}

/** Removes interactions matching `trigger`, or all interactions when `trigger` is omitted. */
export function removeNodeInteraction(
  store: EditorStore,
  nodeId: string,
  trigger?: PrototypeTrigger
): boolean {
  const node = store.graph.getNode(nodeId)
  if (!node) return false
  if (!trigger) return setNodeInteractions(store, nodeId, [])
  const next = readNodeInteractions(node).filter((item) => item.trigger !== trigger)
  return setNodeInteractions(store, nodeId, next)
}

/** Returns the inverse transition used when navigating back. */
export function reverseTransition(transition?: PrototypeTransition): PrototypeTransition {
  switch (transition) {
    case 'SLIDE_LEFT':
      return 'SLIDE_RIGHT'
    case 'SLIDE_RIGHT':
      return 'SLIDE_LEFT'
    case 'SLIDE_UP':
      return 'SLIDE_DOWN'
    case 'SLIDE_DOWN':
      return 'SLIDE_UP'
    case 'DISSOLVE':
      return 'DISSOLVE'
    default:
      return 'INSTANT'
  }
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

/** Lists top-level frames/slides on the page that can be targeted by NAVIGATE or OPEN_OVERLAY. */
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
  /** World-space bounding rect of the matched interactive node. */
  rect: Rect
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
 * Walks ancestors from `nodeId` up to `rootFrameId` to find the nearest interaction matching
 * `trigger` (or any interaction when `trigger` is omitted).
 */
function resolveAncestorInteraction(
  graph: SceneGraph,
  nodeId: string,
  rootFrameId: string,
  trigger?: PrototypeTrigger
): PrototypeHit | null {
  let current = graph.getNode(nodeId)
  while (current) {
    const interaction = trigger
      ? readInteractionByTrigger(current, trigger)
      : (readNodeInteractions(current)[0] ?? null)
    if (interaction) {
      const pos = graph.getAbsolutePosition(current.id)
      return {
        nodeId: current.id,
        interaction,
        rect: { x: pos.x, y: pos.y, width: current.width, height: current.height }
      }
    }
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
  worldY: number,
  trigger: PrototypeTrigger = 'ON_CLICK'
): PrototypeHit | null {
  return hitTestWithTrigger(graph, rootFrameId, worldX, worldY, trigger)
}

/** Hit-tests the topmost node with any prototype interaction (click or hover). */
export function hitTestAnyInteractiveNode(
  graph: SceneGraph,
  rootFrameId: string,
  worldX: number,
  worldY: number
): PrototypeHit | null {
  return hitTestWithTrigger(graph, rootFrameId, worldX, worldY, undefined)
}

function hitTestWithTrigger(
  graph: SceneGraph,
  rootFrameId: string,
  worldX: number,
  worldY: number,
  trigger?: PrototypeTrigger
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

    if (inside) return resolveAncestorInteraction(graph, node.id, rootFrameId, trigger)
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
  triggers: PrototypeTrigger[]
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
    const interactions = readNodeInteractions(node)
    if (interactions.length > 0) {
      const pos = graph.getAbsolutePosition(node.id)
      result.push({
        nodeId: node.id,
        x: pos.x - rootPos.x,
        y: pos.y - rootPos.y,
        width: node.width,
        height: node.height,
        triggers: interactions.map((item) => item.trigger)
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

export interface PrototypeConnection {
  id: string
  sourceNodeId: string
  sourceFrameId: string
  destinationFrameId: string
  trigger: PrototypeTrigger
  action: 'NAVIGATE' | 'OPEN_OVERLAY'
  transition?: PrototypeTransition
  sourceRect: Rect
  targetRect: Rect
}

/** Collects all NAVIGATE and OPEN_OVERLAY connections on `pageId` for canvas flow arrows. */
export function collectPrototypeConnections(
  graph: SceneGraph,
  pageId: string
): PrototypeConnection[] {
  const topFrames = graph
    .getChildren(pageId)
    .filter((node) => node.visible && DESTINATION_FRAME_TYPES.has(node.type))
  const frameMap = new Map(topFrames.map((frame) => [frame.id, frame]))
  const connections: PrototypeConnection[] = []

  for (const frame of topFrames) {
    const walk = (node: SceneNode): void => {
      if (!node.visible) return
      const interactions = readNodeInteractions(node)
      for (const interaction of interactions) {
        if (
          (interaction.action === 'NAVIGATE' || interaction.action === 'OPEN_OVERLAY') &&
          interaction.destinationId
        ) {
          const target = frameMap.get(interaction.destinationId)
          if (target) {
            const sourcePos = graph.getAbsolutePosition(node.id)
            const targetPos = graph.getAbsolutePosition(target.id)
            connections.push({
              id: `${node.id}:${interaction.trigger}:${target.id}`,
              sourceNodeId: node.id,
              sourceFrameId: frame.id,
              destinationFrameId: target.id,
              trigger: interaction.trigger,
              action: interaction.action,
              transition: interaction.transition,
              sourceRect: {
                x: sourcePos.x,
                y: sourcePos.y,
                width: node.width,
                height: node.height
              },
              targetRect: {
                x: targetPos.x,
                y: targetPos.y,
                width: target.width,
                height: target.height
              }
            })
          }
        }
      }
      for (const child of graph.getChildren(node.id)) walk(child)
    }
    walk(frame)
  }

  return connections
}
