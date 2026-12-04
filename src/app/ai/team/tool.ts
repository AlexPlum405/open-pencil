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
    v.description('Detailed content, layout, and styling instructions for this section')
  ),
  maxSteps: v.optional(
    v.pipe(
      v.number(),
      v.description('Optional tool-step budget for this worker (default 8, max 12)')
    )
  )
})

const dispatchDesignTeamInputSchema = v.object({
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

function buildSharedTeamContext(store: EditorStore): string {
  const docKey = chatDocumentId(store)
  const parts: string[] = []
  const designSystem = buildDesignSystemContext(getDocumentDesignSystem(docKey), store.graph)
  if (designSystem) parts.push(designSystem)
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
        'Delegate 2-6 independent, non-overlapping placeholder Frame slots on the current page to parallel UI builder workers. Create the page skeleton and placeholder slot Frames first, then call this tool so each worker builds its assigned slot concurrently while sharing the active Design System and Variables. After it returns, inspect the assembled page with `describe`.',
      inputSchema: valibotSchema(dispatchDesignTeamInputSchema),
      execute: async ({ tasks, concurrency }, { abortSignal }) => {
        const sharedContext = buildSharedTeamContext(options.store)
        return runDesignTeam({
          graph: options.store.graph,
          tasks,
          concurrency,
          signal: abortSignal,
          runWorker: (task, { workerId, registry }) =>
            runDesignTeamWorker({
              store: options.store,
              model: options.model,
              effectiveModelID: options.effectiveModelID,
              maxOutputTokens: options.maxOutputTokens,
              sharedContext,
              task,
              workerId,
              registry,
              encodeModelImage: options.encodeModelImage,
              signal: abortSignal,
              onTranscript: options.onTranscript
            })
        })
      }
    })
  }
}
