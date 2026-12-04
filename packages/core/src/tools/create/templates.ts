import * as v from 'valibot'

import { finishRenderPlacement, resolveRenderPlacement } from '#core/design-jsx/placement'
import { graphOf } from '#core/figma-api/graph'
import { prepareSlotInsertion } from '#core/figma-api/slots'
import { getStarterTemplate, listStarterTemplates } from '#core/templates'
import { defineTool, layoutPosition, toolFailure } from '#core/tools/schema'

export const listTemplates = defineTool({
  name: 'list_templates',
  description:
    'List built-in code-based starter templates (SaaS Dashboard, Mobile App Shell, Marketing Landing, Design System Starter, Wireframe Kit, Slide Deck Starter).',
  execution: { kind: 'sync', mutation: 'none' },
  input: v.strictObject({}),
  execute: () => ({
    templates: listStarterTemplates().map((template) => ({
      id: template.id,
      name: template.name,
      category: template.category,
      width: template.width,
      height: template.height,
      description: template.description
    }))
  })
})

export const createFromTemplate = defineTool({
  name: 'create_from_template',
  description:
    'Instantiate a built-in starter template directly onto the current page using Design JSX. Call list_templates first to discover valid template IDs.',
  execution: { kind: 'async', mutation: 'document' },
  input: v.strictObject({
    template_id: v.pipe(
      v.string(),
      v.description(
        'Template ID (e.g. saas-dashboard, mobile-app-shell, marketing-landing, design-system-starter, wireframe-kit, slide-deck-starter)'
      )
    ),
    parent_id: v.optional(v.pipe(v.string(), v.description('Optional parent node ID to render into'))),
    x: v.optional(layoutPosition('Optional X position for the root frame')),
    y: v.optional(layoutPosition('Optional Y position for the root frame'))
  }),
  execute: async (figma, args) => {
    const template = getStarterTemplate(args.template_id)
    if (!template) {
      const validIDs = listStarterTemplates()
        .map((item) => item.id)
        .join(', ')
      return toolFailure(`Unknown template "${args.template_id}". Available templates: ${validIDs}`)
    }

    const { designJSXRenderer } = await graphOf(figma).waitOutsideEdit(import('#core/design-jsx'))
    const { renderJSX } = designJSXRenderer(figma.icons)

    const placement = resolveRenderPlacement(
      graphOf(figma),
      { parent_id: args.parent_id, x: args.x, y: args.y },
      figma.currentPageId
    )
    prepareSlotInsertion(graphOf(figma), placement.parentId, 'create_from_template')
    const rendered = await renderJSX(graphOf(figma), template.jsx, placement)
    const results = finishRenderPlacement(graphOf(figma), rendered, placement)
    const result = results[0]

    return {
      templateId: template.id,
      templateName: template.name,
      id: result.id,
      name: result.name,
      type: result.type,
      children: result.childIds
    }
  }
})
