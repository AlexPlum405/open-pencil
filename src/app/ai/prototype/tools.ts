import { tool } from 'ai'
import { z } from 'zod'

import type { EditorStore } from '@/app/editor/active-store'
import {
  collectHotspotsInFrame,
  isSafePrototypeURL,
  listPageDestinationFrames,
  readClickInteraction,
  setNodeInteractions,
  type PrototypeInteraction
} from '@/app/editor/prototype/interactions'

export const PROTOTYPE_TOOL_NAMES: readonly string[] = ['set_interaction', 'list_interactions']

export function createPrototypeTools(store: EditorStore) {
  return {
    set_interaction: tool({
      description:
        'Attach, update, or remove a clickable prototype interaction on a node (e.g., button navigating to another screen/frame, going back, or opening an external URL) for interactive Present preview.',
      inputSchema: z.object({
        nodeId: z.string().describe('Target node ID (e.g. a button frame or clickable element)'),
        action: z
          .enum(['NAVIGATE', 'BACK', 'OPEN_LINK', 'NONE'])
          .describe('NAVIGATE to another frame, BACK to previous screen, OPEN_LINK, or NONE to clear'),
        destinationId: z
          .string()
          .optional()
          .describe('Destination top-level frame ID when action is NAVIGATE'),
        url: z
          .string()
          .optional()
          .describe('External http/https URL when action is OPEN_LINK')
      }),
      execute: ({ nodeId, action, destinationId, url }) => {
        const node = store.graph.getNode(nodeId)
        if (!node) return { error: `Node ${nodeId} not found` }

        if (action === 'NONE') {
          setNodeInteractions(store, nodeId, [])
          return { ok: true, nodeId, interaction: null }
        }

        if (action === 'NAVIGATE') {
          if (!destinationId) return { error: 'destinationId is required for NAVIGATE' }
          const dest = store.graph.getNode(destinationId)
          if (!dest) return { error: `Destination node ${destinationId} not found` }
          const interaction: PrototypeInteraction = {
            trigger: 'ON_CLICK',
            action: 'NAVIGATE',
            destinationId
          }
          setNodeInteractions(store, nodeId, [interaction])
          return {
            ok: true,
            nodeId,
            nodeName: node.name,
            destinationId,
            destinationName: dest.name,
            interaction
          }
        }

        if (action === 'OPEN_LINK') {
          if (!isSafePrototypeURL(url)) {
            return { error: 'A valid http:// or https:// url is required for OPEN_LINK' }
          }
          const interaction: PrototypeInteraction = {
            trigger: 'ON_CLICK',
            action: 'OPEN_LINK',
            url: url?.trim()
          }
          setNodeInteractions(store, nodeId, [interaction])
          return { ok: true, nodeId, nodeName: node.name, interaction }
        }

        const interaction: PrototypeInteraction = {
          trigger: 'ON_CLICK',
          action: 'BACK'
        }
        setNodeInteractions(store, nodeId, [interaction])
        return { ok: true, nodeId, nodeName: node.name, interaction }
      }
    }),

    list_interactions: tool({
      description:
        'List all clickable prototype interactions and available destination frames on the current page.',
      inputSchema: z.object({}),
      execute: () => {
        const pageId = store.state.currentPageId
        const frames = listPageDestinationFrames(store.graph, pageId)
        const interactions = frames.flatMap((frame) =>
          collectHotspotsInFrame(store.graph, frame.id).map((hotspot) => {
            const node = store.graph.getNode(hotspot.nodeId)
            return {
              frameId: frame.id,
              frameName: frame.name,
              nodeId: hotspot.nodeId,
              nodeName: node?.name ?? hotspot.nodeId,
              interaction: readClickInteraction(node)
            }
          })
        )
        return { pageId, frames, interactions }
      }
    })
  }
}
