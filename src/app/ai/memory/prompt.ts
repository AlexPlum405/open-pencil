import type { SceneGraph } from '@open-pencil/scene-graph'

import { computeExploreSlots } from './explore'
import type { DocumentDesignMemory, ExploreConfig } from './types'

function formatExemplarLine(
  exemplar: DocumentDesignMemory['exemplars'][number],
  live: boolean
): string {
  const parts: string[] = []
  const link = live
    ? `[${exemplar.name}](openpencil://node/${exemplar.nodeId})`
    : `${exemplar.name} (snapshot)`
  parts.push(`- ${link} (${exemplar.width}×${exemplar.height})`)
  if (exemplar.note) parts.push(`  Note: ${exemplar.note}`)
  const fp = exemplar.fingerprint
  const metrics: string[] = []
  if (fp.colors.length > 0) metrics.push(`palette: ${fp.colors.slice(0, 6).join(', ')}`)
  if (fp.fonts.length > 0) metrics.push(`fonts: ${fp.fonts.join(', ')}`)
  if (fp.fontSizes.length > 0) metrics.push(`type scale: ${fp.fontSizes.join('/')}px`)
  if (fp.radii.length > 0) metrics.push(`radii: ${fp.radii.join('/')}px`)
  if (fp.spacings.length > 0) metrics.push(`spacing: ${fp.spacings.join('/')}px`)
  if (metrics.length > 0) parts.push(`  Fingerprint: ${metrics.join(' | ')}`)
  return parts.join('\n')
}

/**
 * Renders the active Design Memory (pinned exemplars + enabled decisions) into a concise prompt
 * block. Returns an empty string when there is nothing active.
 */
export function buildDesignMemoryContext(
  memory: DocumentDesignMemory | null,
  graph?: SceneGraph
): string {
  if (!memory) return ''
  const activeDecisions = memory.decisions.filter((item) => item.enabled)
  if (memory.exemplars.length === 0 && activeDecisions.length === 0) return ''

  const sections: string[] = []
  if (memory.exemplars.length > 0) {
    const lines = memory.exemplars.map((exemplar) =>
      formatExemplarLine(exemplar, Boolean(graph?.getNode(exemplar.nodeId)))
    )
    sections.push(
      `Pinned exemplar frames (match their visual rhythm, surface hierarchy, and proportions; inspect them with get_node/describe if needed):\n${lines.join('\n')}`
    )
  }

  if (activeDecisions.length > 0) {
    const lines = activeDecisions.map((item) => `- [${item.category}] ${item.summary}`)
    sections.push(
      `Standing design decisions (honor unless the user explicitly overrides):\n${lines.join('\n')}`
    )
  }

  return sections.join('\n\n')
}

/**
 * Renders the Explore Mode instruction block when enabled, telling the model to generate `count`
 * distinct, non-overlapping artboards side by side for easy comparison and Fork/Adopt.
 */
export function buildExploreModeContext(
  config: ExploreConfig,
  graph: SceneGraph,
  pageId: string
): string {
  if (!config.enabled) return ''
  const slots = computeExploreSlots(graph, pageId, config.count)
  const slotLines = slots
    .map(
      (slot) =>
        `- Name root frame "[Option ${slot.letter}] ${slot.name}" at x=${slot.x}, y=${slot.y}: ${slot.brief}`
    )
    .join('\n')

  return [
    `Explore Mode is ON: produce ${config.count} genuinely distinct design variations side by side instead of a single screen so the user can compare and adopt one.`,
    'Rules:',
    `- Create ${config.count} separate top-level root frames using the exact "[Option A]".."[Option ${slots[slots.length - 1]?.letter ?? 'C'}]" name prefixes and non-overlapping coordinates below.`,
    '- Keep each variation complete, coherent, and clearly differentiated in layout structure, typography weight/hierarchy, or surface treatment—not trivial color swaps.',
    '- After rendering all options, call zoom_to_fit with the ids of every option root frame so the user sees them side by side, and summarize the key trade-off of each option in 1 short bullet.',
    'Placement & directions:',
    slotLines
  ].join('\n')
}
