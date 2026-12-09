import { stepCountIs, tool, ToolLoopAgent, type LanguageModel } from 'ai'
import { isPlainObject } from 'es-toolkit'

import { isAtomicTool, toolsToAI, type AIAdapterOptions } from '@open-pencil/core/tools'
import { colorToSRGBHex } from '@open-pencil/scene-graph/color'
import { errorMessage } from '@open-pencil/std/errors'

import type { SubagentTranscript } from '@/app/ai/chat/subagents'
import type { ChatMessagePart } from '@/app/ai/chat/tool-calls/display'
import { currentRun, runPageId } from '@/app/ai/reply/run'
import { aiToolDefinitions } from '@/app/ai/tools/catalog'
import { runEditorTool } from '@/app/ai/tools/runner'
import { auditProductionUIText } from '@/app/ai/uiux-packs/gate'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import type { EditorStore } from '@/app/editor/active-store'
import { addAgent, agentPlacement, localAgentColor } from '@/app/presence/registry'

import {
  isRateLimitError,
  type CanvasWriteMutex,
  type DesignTeamTask,
  type DesignTeamWorkerResult
} from './orchestrator'
import {
  validateScopedToolCall,
  WORKER_ALLOWED_TOOLS,
  type SubtreeOwnershipRegistry
} from './scope'

const DEFAULT_WORKER_MAX_STEPS = 8
const MAX_WORKER_STEPS = 12

export interface DesignTeamWorkerOptions {
  store: EditorStore
  model: LanguageModel
  effectiveModelID: string
  maxOutputTokens: number
  sharedContext: string
  task: DesignTeamTask
  workerId: string
  registry: SubtreeOwnershipRegistry
  writeMutex: CanvasWriteMutex
  encodeModelImage?: AIAdapterOptions['encodeModelImage']
  signal?: AbortSignal
  onTranscript?: (transcript: SubagentTranscript) => void
}

function extractCreatedRootID(result: unknown): string | null {
  if (!isPlainObject(result)) return null
  if (typeof result.id === 'string' && result.id.length > 0) return result.id
  if (typeof result.nodeId === 'string' && result.nodeId.length > 0) return result.nodeId
  return null
}

function buildWorkerInstructions(task: DesignTeamTask, sharedContext: string): string {
  const sections = [
    `You are a focused OpenPencil spatial-partition UI builder ("${task.title}").`,
    `You own ONLY the interior of slot container "${task.slotNodeId}".`,
    'Rules:',
    `- Use \`render\` with \`parent_id: "${task.slotNodeId}"\` to build children inside your slot. NEVER pass \`replace_id: "${task.slotNodeId}"\` or mutate/delete the slot shell itself.`,
    '- Reuse existing document Variables and Components (read-only access via `list_variables` / `list_components`) and follow the exact Shared Design Contract below.',
    '- NEVER invent conflicting palettes, corner radii, or typography outside the shared contract, and NEVER touch sibling sections.',
    '- Finish with a 1-sentence summary of what you built.'
  ]
  if (sharedContext.trim()) {
    sections.push('', 'Shared Design Contract & Context:', sharedContext.trim())
  }
  return sections.join('\n')
}

/**
 * Runs a single spatial-partition worker with its own canvas presence cursor,
 * scoped tool guard, and live `SubagentTranscript` updates for `ChatSubagentCard`.
 */
export async function runDesignTeamWorker(
  options: DesignTeamWorkerOptions
): Promise<DesignTeamWorkerResult> {
  const {
    store,
    model,
    effectiveModelID,
    maxOutputTokens,
    sharedContext,
    task,
    workerId,
    registry,
    writeMutex,
    encodeModelImage,
    signal,
    onTranscript
  } = options

  const pageId = runPageId(store)
  const agentHandle = addAgent(store, 'chat', effectiveModelID)
  const agentColor = colorToSRGBHex(localAgentColor(store, agentHandle.id), 'srgb')
  const session = `${workerId}-${agentHandle.id}`

  let currentRootId = task.slotNodeId
  const parts: ChatMessagePart[] = []

  const emitTranscript = (state: SubagentTranscript['state']) => {
    onTranscript?.({
      session,
      title: task.title,
      description: task.brief,
      state,
      agent: { id: agentHandle.id, name: agentHandle.name, color: agentColor },
      parts: [...parts]
    })
  }

  const updateCursor = (status: 'thinking' | 'editing' | 'idle', nodeIds: string[]) => {
    const placement = agentPlacement(store, nodeIds, pageId)
    if (placement) agentHandle.update({ status, ...placement })
    else agentHandle.update({ status, pageId })
  }

  updateCursor('thinking', [currentRootId])
  emitTranscript('running')

  const workerDefs = aiToolDefinitions.filter((def) => WORKER_ALLOWED_TOOLS.has(def.name))
  const workerTools = toolsToAI(
    workerDefs,
    {
      getFigma: () => makeFigmaFromStore(store, pageId),
      executeTool: async (def, figma, args, { toolCallId }) => {
        const runCall = async () => {
          const check = validateScopedToolCall(store.graph, def.name, args, currentRootId)
          if (!check.allowed) {
            return { error: check.reason ?? 'Tool call outside worker subtree scope.' }
          }
          updateCursor('editing', [currentRootId])
          const result = await runEditorTool({
            store,
            figma,
            def,
            args,
            reply: { run: currentRun(store), toolCallId },
            signal
          })
          if (def.name === 'render' && args.replace_id === currentRootId) {
            const replacedId = extractCreatedRootID(result)
            if (replacedId && replacedId !== currentRootId) {
              registry.rebind(currentRootId, replacedId, workerId)
              currentRootId = replacedId
            }
          }
          updateCursor('thinking', [currentRootId])
          return result
        }
        return def.mutates ? writeMutex.runExclusive(runCall) : runCall()
      },
      onAfterExecute: (def) => {
        if (def.mutates && !isAtomicTool(def)) store.requestRender()
      },
      onFlashNodes: (nodeIds) => {
        if (nodeIds.length > 0) {
          updateCursor('editing', nodeIds)
          store.aiFlashDone(nodeIds)
        }
      },
      encodeModelImage
    },
    { tool }
  )

  const maxSteps = Math.max(
    2,
    Math.min(MAX_WORKER_STEPS, Math.floor(task.maxSteps ?? DEFAULT_WORKER_MAX_STEPS))
  )

  const agent = new ToolLoopAgent({
    model,
    instructions: buildWorkerInstructions(task, sharedContext),
    tools: workerTools,
    maxOutputTokens,
    stopWhen: [stepCountIs(maxSteps)]
  })

  try {
    const result = await agent.generate({
      prompt: `Build section "${task.title}" inside slot "${task.slotNodeId}".\n\nBrief:\n${task.brief}`,
      abortSignal: signal
    })
    const baseSummary = result.text.trim() || `Completed "${task.title}" in node ${currentRootId}.`
    const slotNode = store.graph.getNode(currentRootId)
    const collectedTexts: string[] = []
    const collectSubtreeText = (nodeId: string): void => {
      const node = store.graph.getNode(nodeId)
      if (!node || !node.visible) return
      if (node.type === 'TEXT' && node.text.trim()) collectedTexts.push(node.text)
      for (const childId of node.childIds) collectSubtreeText(childId)
    }
    if (slotNode) collectSubtreeText(slotNode.id)
    const copyViolations = auditProductionUIText(collectedTexts)
    const postCheckWarnings: string[] = []
    if (!slotNode || slotNode.childIds.length === 0) {
      postCheckWarnings.push(`Slot "${currentRootId}" is empty after worker run.`)
    }
    if (copyViolations.length > 0) {
      postCheckWarnings.push(`Copy/placeholder violations detected: ${copyViolations.join('; ')}`)
    }
    const summary =
      postCheckWarnings.length > 0
        ? `${baseSummary}\n[PostCheck Warning] ${postCheckWarnings.join(' | ')}`
        : baseSummary
    parts.push({ type: 'text', text: summary })
    updateCursor('idle', [currentRootId])
    emitTranscript('idle')
    return {
      title: task.title,
      slotNodeId: task.slotNodeId,
      finalRootId: currentRootId,
      status: 'completed',
      summary
    }
  } catch (error) {
    const message = errorMessage(error)
    parts.push({ type: 'text', text: `Error: ${message}` })
    emitTranscript('idle')
    return {
      title: task.title,
      slotNodeId: task.slotNodeId,
      finalRootId: currentRootId,
      status: 'failed',
      summary: '',
      error: message,
      rateLimited: isRateLimitError(error)
    }
  } finally {
    agentHandle.remove()
  }
}
