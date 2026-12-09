import * as v from 'valibot'

import type { SceneGraph } from '@open-pencil/scene-graph'

import { finishRenderPlacement, resolveRenderPlacement } from '#core/design-jsx/placement'
import { graphOf } from '#core/figma-api/graph'
import { prepareSlotInsertion } from '#core/figma-api/slots'
import { layoutPosition, toolNumber, defineTool } from '#core/tools/schema'

const MISPLACED_JSX_TOOL_PROP_RE = /^<[\w.-]+[^>]*\b(replace_id|parent_id)\s*=/i
const LATIN_ONLY_FONT_RE = /^(inter|inter tight|geist|space grotesk|plus jakarta sans|dm sans|syne|outfit|manrope)$/i
const CJK_TEXT_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/

function collectRenderDiagnostics(
  graph: SceneGraph,
  rootIds: readonly string[]
): { layoutWarnings: string[]; fontFallbacks: string[] } {
  const layoutWarnings: string[] = []
  const fontFallbacks = new Set<string>()

  const visit = (nodeId: string): void => {
    const node = graph.getNode(nodeId)
    if (!node || !node.visible) return
    if (node.type === 'TEXT') {
      const content = node.text.trim()
      const fontSize = node.fontSize || 14
      if (
        content.length >= 6 &&
        node.width > 0 &&
        node.width < Math.max(fontSize * 2.2, 28) &&
        node.height > fontSize * 3.5 &&
        layoutWarnings.length < 6
      ) {
        layoutWarnings.push(
          `Text "${node.name || content.slice(0, 12)}" collapsed to ${Math.round(node.width)}px wide (${Math.round(node.height)}px tall). Set w="fill" or an explicit width.`
        )
      }
      if (CJK_TEXT_RE.test(content) && LATIN_ONLY_FONT_RE.test(node.fontFamily.trim())) {
        fontFallbacks.add(
          `"${node.fontFamily}" lacks CJK glyphs; Chinese/CJK copy will fall back to system PingFang/Noto Sans (metrics may be wider than expected).`
        )
      }
    }
    for (const childId of node.childIds) visit(childId)
  }

  for (const id of rootIds) visit(id)
  return { layoutWarnings, fontFallbacks: [...fontFallbacks] }
}

export const render = defineTool({
  name: 'render',

  description:
    'Render JSX to design nodes. Draw a shape of your own as one layer with <Vector d="M2 12 L22 12" stroke="#000" />, styled like any layer; inline <svg> is for artwork copied from elsewhere and draws its shapes, without its text. Use replace_id to replace a placeholder while preserving its position, or to edit a layer in place from its get_jsx: it keeps its id, and layers written with keepChildren keep their children.',
  execution: { kind: 'async', mutation: 'document' },
  input: v.strictObject({
    replace_id: v.optional(
      v.pipe(
        v.string(),
        v.description(
          'Node ID to replace — new node takes its position in parent, old node is deleted'
        )
      )
    ),
    parent_id: v.optional(v.pipe(v.string(), v.description('Parent node ID to render into'))),
    insert_index: v.optional(
      toolNumber(
        v.pipe(
          v.number(),
          v.description('Position among siblings (0 = first child). Omit to append at end.')
        )
      )
    ),
    x: v.optional(layoutPosition('X position of the root node')),
    y: v.optional(layoutPosition('Y position of the root node')),
    jsx: v.pipe(v.string(), v.description('JSX string to render'))
  }),
  execute: async (figma, args) => {
    const misplacedMatch = args.jsx.trim().match(MISPLACED_JSX_TOOL_PROP_RE)
    if (misplacedMatch) {
      const propName = misplacedMatch[1]
      throw new Error(
        `Misplaced tool parameter "${propName}" inside JSX attributes. Pass "${propName}" as a top-level argument to the \`render\` tool instead of writing it on the JSX element.`
      )
    }

    const { designJSXRenderer } = await graphOf(figma).waitOutsideEdit(import('#core/design-jsx'))
    const { renderJSX } = designJSXRenderer(figma.icons)

    const graph = graphOf(figma)
    const placement = resolveRenderPlacement(graph, args, figma.currentPageId)
    prepareSlotInsertion(graph, placement.parentId, 'render')
    const rendered = await renderJSX(graph, args.jsx, placement)
    const results = finishRenderPlacement(graph, rendered, placement)
    const result = results[0]

    const diagnostics = collectRenderDiagnostics(
      graph,
      results.map((item) => item.id)
    )

    const response: {
      id: string
      name: string
      type: string
      children: string[]
      warnings?: typeof result.warnings
      layoutWarnings?: string[]
      fontFallbacks?: string[]
      siblings?: Array<{ id: string; name: string; type: string }>
    } = {
      id: result.id,
      name: result.name,
      type: result.type,
      children: result.childIds
    }
    if (result.warnings) response.warnings = result.warnings
    if (diagnostics.layoutWarnings.length > 0) response.layoutWarnings = diagnostics.layoutWarnings
    if (diagnostics.fontFallbacks.length > 0) response.fontFallbacks = diagnostics.fontFallbacks
    if (results.length > 1) {
      response.siblings = results
        .slice(1)
        .map((node) => ({ id: node.id, name: node.name, type: node.type }))
    }
    return response
  }
})
