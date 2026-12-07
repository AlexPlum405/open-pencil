import { valibotSchema } from '@ai-sdk/valibot'
import { tool, type LanguageModel } from 'ai'
import * as v from 'valibot'

import type { AIAdapterOptions } from '@open-pencil/core/tools'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import type { SubagentTranscript } from '@/app/ai/chat/subagents'
import { buildDesignSystemContext, getDocumentDesignSystem } from '@/app/ai/design-system'
import { buildDesignMemoryContext, getDocumentDesignMemory } from '@/app/ai/memory'
import type { EditorStore } from '@/app/editor/active-store'

import {
  DEFAULT_TEAM_CONCURRENCY,
  MAX_TEAM_CONCURRENCY,
  MAX_TEAM_TASKS,
  runDesignTeam
} from './orchestrator'
import { runDesignTeamWorker } from './worker'

export const TEAM_TOOL_NAMES: readonly string[] = ['dispatch_design_team']

/**
 * How long a brief and the shared contract may be. A call whose arguments run past the model's
 * output limit is cut off before it runs, so a longer one is refused where the model can read
 * why and send a shorter call instead.
 */
export const MAX_TEAM_BRIEF_LENGTH = 4_000
export const MAX_STYLE_CONTRACT_LENGTH = 4_000

const teamTaskInputSchema = v.object({
  title: v.pipe(
    v.string(),
    v.description('Short role label, e.g. "Hero Builder" or "Pricing Builder"')
  ),
  slotNodeId: v.pipe(
    v.string(),
    v.description('ID of the placeholder Frame in the skeleton that this worker exclusively owns')
  ),
  brief: v.pipe(
    v.string(),
    v.description(
      `Content, layout, and styling instructions for this section, under ${MAX_TEAM_BRIEF_LENGTH} characters. Point at the shared style contract and the document's Variables by name instead of repeating them.`
    )
  ),
  maxSteps: v.optional(
    v.pipe(
      v.number(),
      v.description('Optional tool-step budget for this worker (default 8, max 12)')
    )
  )
})

const dispatchDesignTeamInputSchema = v.object({
  styleContract: v.optional(
    v.pipe(
      v.string(),
      v.description(
        `Unified visual style contract shared by all workers (exact palette hex/variables, typography scale, corner radii, spacing rhythm, and surface rules) to prevent cross-section styling conflicts. Keep it under ${MAX_STYLE_CONTRACT_LENGTH} characters.`
      )
    )
  ),
  tasks: v.pipe(
    v.array(teamTaskInputSchema),
    v.minLength(1),
    v.maxLength(MAX_TEAM_TASKS),
    v.description('1 to 6 non-overlapping spatial slot tasks to build in parallel')
  ),
  concurrency: v.optional(
    v.pipe(
      v.number(),
      v.description(
        `Parallel worker limit (default ${DEFAULT_TEAM_CONCURRENCY}, hard max ${MAX_TEAM_CONCURRENCY})`
      )
    )
  )
})

export interface DesignTeamToolOptions {
  store: EditorStore
  model: LanguageModel
  effectiveModelID: string
  maxOutputTokens: number
  encodeModelImage?: AIAdapterOptions['encodeModelImage']
  onTranscript?: (transcript: SubagentTranscript) => void
}

function summarizeDocumentVariables(store: EditorStore): string {
  const collections = store.graph.getLiveCollections()
  if (collections.length === 0) return ''
  const lines: string[] = []
  for (const col of collections.slice(0, 4)) {
    const vars = store.graph
      .getVariablesForCollection(col.id)
      .slice(0, 20)
      .map((variable) => variable.name)
    if (vars.length > 0) {
      lines.push(`- Collection "${col.name}": ${vars.join(', ')}`)
    }
  }
  return lines.length > 0
    ? `Document Variables (bind instead of hardcoding):\n${lines.join('\n')}`
    : ''
}

/** The first input too long to survive an output limit, as what the model is told, or null. */
function oversizedTeamInput(
  styleContract: string | undefined,
  tasks: readonly { title: string; brief: string }[]
): string | null {
  if (styleContract && styleContract.length > MAX_STYLE_CONTRACT_LENGTH) {
    return `styleContract is ${styleContract.length} characters; keep it under ${MAX_STYLE_CONTRACT_LENGTH}. Name the shared palette, type scale, and radii once, and let each brief point at them.`
  }
  const index = tasks.findIndex((task) => task.brief.length > MAX_TEAM_BRIEF_LENGTH)
  if (index === -1) return null
  const task = tasks[index]
  return `The brief of task ${index + 1} ("${task.title}") is ${task.brief.length} characters; keep each brief under ${MAX_TEAM_BRIEF_LENGTH} and send fewer slots per call. A longer one is cut off before it runs.`
}

function buildSharedTeamContext(store: EditorStore, styleContract?: string): string {
  const docKey = chatDocumentId(store)
  const parts: string[] = []
  if (styleContract?.trim()) {
    parts.push(
      `Mandatory Style Contract (every worker MUST match exactly):\n${styleContract.trim()}`
    )
  }
  const designSystem = buildDesignSystemContext(getDocumentDesignSystem(docKey), store.graph)
  if (designSystem) parts.push(designSystem)
  const variablesSummary = summarizeDocumentVariables(store)
  if (variablesSummary) parts.push(variablesSummary)
  const memory = buildDesignMemoryContext(getDocumentDesignMemory(docKey), store.graph)
  if (memory) parts.push(memory)
  return parts.join('\n\n')
}

/**
 * Registers the built-in `dispatch_design_team` orchestration tool so direct BYOK models
 * can build a page skeleton first and delegate independent spatial slots to parallel workers.
 */
export function createDesignTeamTools(options: DesignTeamToolOptions) {
  return {
    dispatch_design_team: tool({
      description:
        'Delegate 2-6 independent, non-overlapping placeholder Frame slots on the current page to parallel UI builder workers. Seed Variables / skeleton slot Frames first, pass a unified `styleContract` so all workers share identical colors/typography/radii, and let each worker render strictly INSIDE its assigned slot container under a serialized single-writer canvas commit lock. After it returns, inspect `postCheck` and the assembled page with `describe` / `lint`.',
      inputSchema: valibotSchema(dispatchDesignTeamInputSchema),
      execute: async ({ styleContract, tasks, concurrency }, { abortSignal }) => {
        // Refused as a result the model can act on, not as a schema error that ends the reply.
        const oversized = oversizedTeamInput(styleContract, tasks)
        if (oversized) return { error: oversized }
        const sharedContext = buildSharedTeamContext(options.store, styleContract)
        return runDesignTeam({
          graph: options.store.graph,
          tasks,
          concurrency,
          signal: abortSignal,
          runWorker: (task, { workerId, registry, writeMutex }) =>
            runDesignTeamWorker({
              store: options.store,
              model: options.model,
              effectiveModelID: options.effectiveModelID,
              maxOutputTokens: options.maxOutputTokens,
              sharedContext,
              task,
              workerId,
              registry,
              writeMutex,
              encodeModelImage: options.encodeModelImage,
              signal: abortSignal,
              onTranscript: options.onTranscript
            })
        })
      }
    })
  }
}
