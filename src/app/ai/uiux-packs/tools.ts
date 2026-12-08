import { tool } from 'ai'
import { z } from 'zod'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import type { EditorStore } from '@/app/editor/active-store'

import { buildDesignSystemBoard } from './board'
import { searchUIUXComponents } from './catalog'
import { saveDesignSystemContract, syncContractColorsToVariables } from './contract'
import { enabledUIUXPacks, uiuxPackPreferences } from './preferences'
import { recommendUIUXStack } from './scenarios'

export const UIUX_PACK_TOOL_NAMES: readonly string[] = [
  'list_uiux_packs',
  'recommend_uiux_stack',
  'search_uiux_components',
  'create_design_system_board'
]

export function createUIUXPackTools(store: EditorStore, getCurrentRunId: () => string = () => '') {
  return {
    list_uiux_packs: tool({
      description:
        'List all enabled local modern UI/UX component libraries (micro-interactions, modern animated UI, and UX patterns) and current user preferences.',
      inputSchema: z.object({}),
      execute: () => ({
        preferLocalLibrary: uiuxPackPreferences.value.preferLocalLibrary,
        designSystemFirst: uiuxPackPreferences.value.designSystemFirst,
        confirmDesignSystemFirst: uiuxPackPreferences.value.confirmDesignSystemFirst,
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

    recommend_uiux_stack: tool({
      description:
        'Smartly curate a cohesive 4-5 component modern UI/UX stack from enabled local packs tailored to a product scenario before creating the Design System board.',
      inputSchema: z.object({
        scenario: z
          .enum([
            'reader',
            'saas-dashboard',
            'mobile-app',
            'landing-page',
            'fintech',
            'ai-workspace',
            'ecommerce'
          ])
          .describe('Product scenario that best matches the user request')
      }),
      execute: ({ scenario }) => {
        const items = recommendUIUXStack(scenario, uiuxPackPreferences.value.enabledPackIds)
        return {
          scenario,
          count: items.length,
          recommended: items.map((item) => ({
            packId: item.packId,
            packName: item.packName,
            reason: item.reason,
            ...item.component
          }))
        }
      }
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
          .describe(
            'Optional category (button, dialog, drawer, navigation, card, input, data, overlay, feedback, layout, background, text)'
          ),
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
        'Create a visual Design System & UI/UX Showcase board on the canvas (Hero + 60/30/10 color bar, color palette, live typography & spacing/radius specimens, live UI mini-components, and chosen local UI/UX specs), auto-sync palette tokens to document Variables, and lock the Design System contract for subsequent screens.',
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
      execute: (input) => {
        const theme = input.theme ?? 'dark'
        const boardResult = buildDesignSystemBoard(store, input)
        const syncedVariables = syncContractColorsToVariables(store, input.colors, theme)
        const awaitingUserApproval = uiuxPackPreferences.value.confirmDesignSystemFirst
        const docKey = chatDocumentId(store)

        saveDesignSystemContract(docKey, {
          documentKey: docKey,
          boardFrameId: boardResult.frameId,
          title: input.title,
          theme,
          aestheticDirection: input.aestheticDirection,
          typography: input.typography,
          surfaceRules: input.surfaceRules,
          colors: [...input.colors],
          components: [...input.components],
          confirmed: !awaitingUserApproval,
          createdInRunId: getCurrentRunId() || null,
          updatedAt: Date.now()
        })

        return {
          ...boardResult,
          syncedVariables,
          awaitingUserApproval,
          nextStep: awaitingUserApproval
            ? 'Design System board is live on canvas and tokens are synced to Variables. STOP here and ask the user to review and confirm (or request tweaks) before drawing product screens.'
            : 'Design System board is locked and tokens are synced to Variables. Proceed to draw the product screens strictly following this contract.'
        }
      }
    })
  }
}
