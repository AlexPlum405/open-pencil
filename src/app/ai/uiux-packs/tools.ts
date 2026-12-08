import { tool } from 'ai'
import { z } from 'zod'

import type { EditorStore } from '@/app/editor/active-store'

import { buildDesignSystemBoard } from './board'
import { searchUIUXComponents } from './catalog'
import { enabledUIUXPacks, uiuxPackPreferences } from './preferences'

export const UIUX_PACK_TOOL_NAMES: readonly string[] = [
  'list_uiux_packs',
  'search_uiux_components',
  'create_design_system_board'
]

export function createUIUXPackTools(store: EditorStore) {
  return {
    list_uiux_packs: tool({
      description:
        'List all enabled local modern UI/UX component libraries (micro-interactions, modern animated UI, and UX patterns) and current user preferences.',
      inputSchema: z.object({}),
      execute: () => ({
        preferLocalLibrary: uiuxPackPreferences.value.preferLocalLibrary,
        designSystemFirst: uiuxPackPreferences.value.designSystemFirst,
        packs: enabledUIUXPacks.value.map((pack) => ({
          id: pack.id,
          name: pack.name,
          category: pack.category,
          summary: pack.summary,
          demoURL: pack.demoURL,
          components: pack.components.map((c) => ({
            id: c.id,
            name: c.name,
            category: c.category,
            kind: c.kind
          }))
        }))
      })
    }),

    search_uiux_components: tool({
      description:
        'Search enabled local modern UI/UX libraries for concrete visual recipes, motion specs, and OpenPencil prototype wiring patterns before designing screens.',
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe('Keywords such as drawer, modal, command, bento, tabs, button, toast, hover'),
        packId: z
          .string()
          .optional()
          .describe('Optional specific pack ID (e.g. ui-moments, motion-primitives, coss-ui, vaul)'),
        category: z
          .string()
          .optional()
          .describe('Optional category (button, dialog, drawer, navigation, card, input, data, overlay, feedback, layout, background, text)'),
        kind: z
          .enum(['micro-interaction', 'ui-component', 'ux-pattern'])
          .optional()
          .describe('Filter by component kind'),
        limit: z.number().int().min(1).max(30).optional().describe('Max results (default 10)')
      }),
      execute: ({ query, packId, category, kind, limit }) => {
        const results = searchUIUXComponents({
          query,
          packId,
          category,
          kind,
          enabledPackIds: uiuxPackPreferences.value.enabledPackIds,
          limit: limit ?? 10
        })
        return {
          count: results.length,
          results: results.map((entry) => ({
            packId: entry.packId,
            packName: entry.packName,
            packCategory: entry.packCategory,
            ...entry.component
          }))
        }
      }
    }),

    create_design_system_board: tool({
      description:
        'Create a structured Design System & UI/UX Spec board directly on the canvas (color tokens, typography, surface rules, and chosen local UI/UX components + motion/interaction specs). Call this FIRST before drawing product screens.',
      inputSchema: z.object({
        title: z.string().describe('Product or design system title'),
        theme: z.enum(['dark', 'light']).optional().describe('Board theme (default dark)'),
        aestheticDirection: z
          .string()
          .describe('Concise 1-2 sentence aesthetic and UX direction summary'),
        typography: z
          .string()
          .describe('Display, body, and mono font choices with key sizes and weights'),
        surfaceRules: z
          .string()
          .describe('Corner radius scale, hairline border strategy, elevation, and spacing rhythm'),
        colors: z
          .array(
            z.object({
              name: z.string(),
              hex: z.string().describe('Hex color like #3B82F6'),
              role: z.string().optional()
            })
          )
          .min(2)
          .max(8)
          .describe('Core color palette tokens'),
        components: z
          .array(
            z.object({
              packName: z.string().describe('Source local pack name (e.g. COSS UI, Vaul, UI Moments)'),
              componentName: z.string().describe('Selected component name'),
              kind: z.enum(['UI', 'UX', 'Motion']),
              usage: z.string().describe('Where this component will be used in the screens'),
              interactionSpec: z
                .string()
                .describe('Motion feel or Present-mode interaction behavior')
            })
          )
          .min(1)
          .max(12)
          .describe('Selected UI/UX components from the enabled local libraries')
      }),
      execute: (input) => buildDesignSystemBoard(store, input)
    })
  }
}
