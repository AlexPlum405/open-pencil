import type { SceneGraph } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'

import { SubtreeOwnershipRegistry } from './scope'

export const DEFAULT_TEAM_CONCURRENCY = 3
export const MAX_TEAM_CONCURRENCY = 4
export const RATE_LIMIT_DEGRADED_CONCURRENCY = 2
export const MAX_TEAM_TASKS = 6

export interface DesignTeamTask {
  title: string
  slotNodeId: string
  brief: string
  maxSteps?: number
}

export interface DesignTeamWorkerResult {
  title: string
  slotNodeId: string
  finalRootId: string
  status: 'completed' | 'failed'
  summary: string
  error?: string
  rateLimited?: boolean
}

export interface DesignTeamRunResult {
  results: DesignTeamWorkerResult[]
  succeeded: number
  failed: number
  concurrencyUsed: number
  degradedForRateLimit: boolean
}

export function isRateLimitError(error: unknown): boolean {
  const text = errorMessage(error)
  return /\b429\b|rate.?limit|too many requests|quota|throttl/i.test(text)
}

function clampConcurrency(requested?: number): number {
  if (!requested || !Number.isFinite(requested)) return DEFAULT_TEAM_CONCURRENCY
  return Math.max(1, Math.min(MAX_TEAM_CONCURRENCY, Math.floor(requested)))
}

export interface DesignTeamOrchestratorOptions {
  graph: SceneGraph
  tasks: readonly DesignTeamTask[]
  concurrency?: number
  retryDelayMs?: number
  signal?: AbortSignal
  runWorker: (
    task: DesignTeamTask,
    context: { workerId: string; registry: SubtreeOwnershipRegistry }
  ) => Promise<DesignTeamWorkerResult>
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Runs spatial-partition design workers in a bounded concurrent pool (default 3, hard max 4).
 * Enforces non-overlapping subtree claims via `SubtreeOwnershipRegistry`, isolates per-worker
 * failures so sibling slots survive, and automatically degrades concurrency to 2 on 429 rate limits.
 */
export async function runDesignTeam(
  options: DesignTeamOrchestratorOptions
): Promise<DesignTeamRunResult> {
  const { graph, signal, runWorker } = options
  const retryDelayMs = options.retryDelayMs ?? 1_500
  const tasks = options.tasks.slice(0, MAX_TEAM_TASKS)
  const registry = new SubtreeOwnershipRegistry()

  let maxConcurrency = clampConcurrency(options.concurrency)
  let degradedForRateLimit = false

  const results = Array.from<DesignTeamWorkerResult | undefined>({ length: tasks.length })
  const validIndices: number[] = []

  // Pre-validate non-overlapping subtree claims before spawning any parallel workers.
  for (let index = 0; index < tasks.length; index++) {
    const task = tasks[index]
    const workerId = `team-worker-${index + 1}`
    const claim = registry.claim(graph, task.slotNodeId, workerId)
    if (!claim.allowed) {
      results[index] = {
        title: task.title,
        slotNodeId: task.slotNodeId,
        finalRootId: task.slotNodeId,
        status: 'failed',
        summary: '',
        error: claim.reason ?? 'Subtree claim rejected.'
      }
      continue
    }
    validIndices.push(index)
  }

  let cursor = 0
  let inFlight = 0

  async function executeSingle(taskIndex: number): Promise<void> {
    const task = tasks[taskIndex]
    const workerId = `team-worker-${taskIndex + 1}`
    try {
      let attemptResult = await runWorker(task, { workerId, registry })
      if (attemptResult.status === 'failed' && attemptResult.rateLimited && !signal?.aborted) {
        degradedForRateLimit = true
        maxConcurrency = Math.min(maxConcurrency, RATE_LIMIT_DEGRADED_CONCURRENCY)
        await delay(retryDelayMs, signal)
        if (!signal?.aborted) {
          attemptResult = await runWorker(task, { workerId, registry })
        }
      }
      results[taskIndex] = attemptResult
    } catch (error) {
      const rateLimited = isRateLimitError(error)
      if (rateLimited) {
        degradedForRateLimit = true
        maxConcurrency = Math.min(maxConcurrency, RATE_LIMIT_DEGRADED_CONCURRENCY)
      }
      results[taskIndex] = {
        title: task.title,
        slotNodeId: task.slotNodeId,
        finalRootId: task.slotNodeId,
        status: 'failed',
        summary: '',
        error: errorMessage(error),
        rateLimited
      }
    } finally {
      registry.release(workerId)
    }
  }

  await new Promise<void>((resolve) => {
    if (validIndices.length === 0) {
      resolve()
      return
    }

    const onWorkerDone = () => {
      inFlight -= 1
      if (cursor >= validIndices.length && inFlight === 0) {
        resolve()
      } else {
        pump()
      }
    }

    const pump = () => {
      if (signal?.aborted) {
        if (inFlight === 0) resolve()
        return
      }
      while (inFlight < maxConcurrency && cursor < validIndices.length) {
        if (signal?.aborted) break
        const nextIndex = validIndices[cursor]
        cursor += 1
        inFlight += 1
        void executeSingle(nextIndex).finally(onWorkerDone)
      }
      if ((cursor >= validIndices.length || signal?.aborted) && inFlight === 0) {
        resolve()
      }
    }

    pump()
  })

  // Fill any tasks skipped due to abort.
  const finalResults: DesignTeamWorkerResult[] = tasks.map((task, index) => {
    const existing = results[index]
    if (existing) return existing
    return {
      title: task.title,
      slotNodeId: task.slotNodeId,
      finalRootId: task.slotNodeId,
      status: 'failed',
      summary: '',
      error: 'Cancelled before starting.'
    }
  })

  const succeeded = finalResults.filter((item) => item.status === 'completed').length
  return {
    results: finalResults,
    succeeded,
    failed: finalResults.length - succeeded,
    concurrencyUsed: maxConcurrency,
    degradedForRateLimit
  }
}
