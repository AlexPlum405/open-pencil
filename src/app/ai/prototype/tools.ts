import { tool } from 'ai'
import { z } from 'zod'

import type { EditorStore } from '@/app/editor/active-store'
import {
  collectHotspotsInFrame,
  isSafePrototypeURL,
  listPageDestinationFrames,
  readNodeInteractions,
  removeNodeInteraction,
  upsertNodeInteraction,
  type PrototypeInteraction
} from '@/app/editor/prototype/interactions'

export const PROTOTYPE_TOOL_NAMES: readonly string[] = ['set_interaction', 'list_interactions']

export function createPrototypeTools(store: EditorStore) {
  return {
    set_interaction: tool({
      description:
        'Attach, update, or remove a prototype interaction on a node (click or hover trigger; navigate with transition, open/close overlay modal/drawer, back, or open URL) for interactive Present preview.',
      inputSchema: z.object({
        nodeId: z.string().describe('Target node ID (e.g. a button frame or interactive element)'),
        trigger: z
          .enum(['ON_CLICK', 'ON_HOVER'])
          .optional()
          .describe('Trigger type: ON_CLICK (default) or ON_HOVER'),
        action: z
          .enum(['NAVIGATE', 'OPEN_OVERLAY', 'CLOSE_OVERLAY', 'BACK', 'OPEN_LINK', 'NONE'])
          .describe(
            'NAVIGATE to another frame, OPEN_OVERLAY to show a modal/drawer frame on top, CLOSE_OVERLAY to dismiss the current overlay, BACK to previous screen, OPEN_LINK, or NONE to clear'
          ),
        destinationId: z
          .string()
          .optional()
          .describe('Destination top-level frame ID when action is NAVIGATE or OPEN_OVERLAY'),
        transition: z
          .enum(['INSTANT', 'DISSOLVE', 'SLIDE_LEFT', 'SLIDE_RIGHT', 'SLIDE_UP', 'SLIDE_DOWN'])
          .optional()
          .describe('Transition animation when action is NAVIGATE (default INSTANT)'),
        overlayPosition: z
          .enum(['CENTER', 'TOP_CENTER', 'BOTTOM_CENTER', 'LEFT', 'RIGHT'])
          .optional()
          .describe('Overlay placement when action is OPEN_OVERLAY (default CENTER)'),
        overlayBackdrop: z
          .boolean()
          .optional()
          .describe('Dim background behind overlay when action is OPEN_OVERLAY (default true)'),
        closeOnOutsideClick: z
          .boolean()
          .optional()
          .describe('Close overlay when clicking outside it (default true)'),
        url: z
          .string()
          .optional()
          .describe('External http/https URL when action is OPEN_LINK')
      }),
      execute: ({
        nodeId,
        trigger = 'ON_CLICK',
        action,
        destinationId,
        transition,
        overlayPosition,
        overlayBackdrop,
        closeOnOutsideClick,
        url
      }) => {
        const node = store.graph.getNode(nodeId)
        if (!node) return { error: `Node ${nodeId} not found` }

        if (action === 'NONE') {
          removeNodeInteraction(store, nodeId, trigger)
          return { ok: true, nodeId, interactions: readNodeInteractions(store.graph.getNode(nodeId)) }
        }

        if (action === 'NAVIGATE' || action === 'OPEN_OVERLAY') {
          if (!destinationId) return { error: `destinationId is required for ${action}` }
          const dest = store.graph.getNode(destinationId)
          if (!dest) return { error: `Destination node ${destinationId} not found` }
          const interaction: PrototypeInteraction =
            action === 'NAVIGATE'
              ? {
                  trigger,
                  action: 'NAVIGATE',
                  destinationId,
                  ...(transition ? { transition } : {})
                }
              : {
                  trigger,
                  action: 'OPEN_OVERLAY',
                  destinationId,
                  overlayPosition: overlayPosition ?? 'CENTER',
                  overlayBackdrop: overlayBackdrop ?? true,
                  closeOnOutsideClick: closeOnOutsideClick ?? true
                }
          upsertNodeInteraction(store, nodeId, interaction)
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
            trigger,
            action: 'OPEN_LINK',
            url: url?.trim()
          }
          upsertNodeInteraction(store, nodeId, interaction)
          return { ok: true, nodeId, nodeName: node.name, interaction }
        }

        const interaction: PrototypeInteraction = {
          trigger,
          action
        }
        upsertNodeInteraction(store, nodeId, interaction)
        return { ok: true, nodeId, nodeName: node.name, interaction }
      }
    }),

    list_interactions: tool({
      description:
        'List all prototype interactions (click and hover) and available destination frames on the current page.',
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
              interactions: readNodeInteractions(node)
            }
          })
        )
        return { pageId, frames, interactions }
      }
    })
  }
}
