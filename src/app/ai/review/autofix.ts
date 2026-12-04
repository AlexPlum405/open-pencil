import { ref, type Ref } from 'vue'

import { buildChecklistFixPrompt, type ReviewChecklist, type ReviewDimension } from './checklist'
import type { DesignReview } from './message'

export const MAX_AUTOFIX_ROUNDS = 2

export type AutoFixStopReason =
  | 'all-passed'
  | 'no-improvement'
  | 'max-rounds'
  | 'cancelled'
  | 'review-failed'

export type AutoFixPhase = 'idle' | 'fixing' | 'rechecking'

export interface AutoFixProgressDecision {
  shouldContinue: boolean
  reason?: AutoFixStopReason
}

/**
 * Pure convergence and circuit-breaker rule for the review → fix → re-check loop.
 * Stops immediately when all blocking/major issues pass, when a round fails to improve
 * the score, or when `maxRounds` is reached.
 */
export function evaluateAutoFixProgress(params: {
  round: number
  maxRounds?: number
  previousPassedCount: number
  nextChecklist?: ReviewChecklist | null
}): AutoFixProgressDecision {
  const maxRounds = params.maxRounds ?? MAX_AUTOFIX_ROUNDS
  const next = params.nextChecklist
  if (!next) return { shouldContinue: false, reason: 'review-failed' }

  const remainingSerious = next.items.filter((item) => !item.passed && item.severity !== 'minor')
  if (next.passedCount >= next.totalCount || remainingSerious.length === 0) {
    return { shouldContinue: false, reason: 'all-passed' }
  }
  if (next.passedCount <= params.previousPassedCount) {
    return { shouldContinue: false, reason: 'no-improvement' }
  }
  if (params.round >= maxRounds) {
    return { shouldContinue: false, reason: 'max-rounds' }
  }
  return { shouldContinue: true }
}

export interface ReviewAutoFixOptions {
  submitFix: (prompt: string) => Promise<void> | void
  runRecheck: (params: {
    nodeIds: string[]
    round: number
    previousPassedCount: number
  }) => Promise<DesignReview | null>
  onComplete?: (summary: {
    reason: AutoFixStopReason
    initialPassed: number
    finalPassed: number
    total: number
  }) => void
}

export interface ReviewAutoFixController {
  phase: Ref<AutoFixPhase>
  round: Ref<number>
  maxRounds: number
  start: (review: DesignReview, dimensions?: readonly ReviewDimension[]) => void
  onDesignTurnFinished: () => Promise<void>
  stop: () => void
}

/**
 * Coordinates a bounded (<= 2 rounds) Review → Targeted Fix → Visual Re-check loop
 * with immediate stop on convergence or score plateau/regression.
 */
export function useReviewAutoFix(options: ReviewAutoFixOptions): ReviewAutoFixController {
  const phase = ref<AutoFixPhase>('idle')
  const round = ref(0)

  let targetNodeIds: string[] = []
  let initialPassed = 0
  let lastPassed = 0
  let totalCount = 12
  let generation = 0

  function reset(): void {
    phase.value = 'idle'
    round.value = 0
    targetNodeIds = []
  }

  function finish(reason: AutoFixStopReason, finalPassed: number): void {
    const startScore = initialPassed
    const total = totalCount
    reset()
    options.onComplete?.({
      reason,
      initialPassed: startScore,
      finalPassed,
      total
    })
  }

  function start(review: DesignReview, dimensions?: readonly ReviewDimension[]): void {
    if (phase.value !== 'idle' || !review.checklist) return
    const prompt = buildChecklistFixPrompt(review.checklist, {
      dimensions,
      round: 1,
      maxRounds: MAX_AUTOFIX_ROUNDS
    })
    if (!prompt) return

    generation += 1
    targetNodeIds = [...review.nodeIds]
    initialPassed = review.checklist.passedCount
    lastPassed = review.checklist.passedCount
    totalCount = review.checklist.totalCount
    round.value = 1
    phase.value = 'fixing'
    void options.submitFix(prompt)
  }

  async function onDesignTurnFinished(): Promise<void> {
    if (phase.value !== 'fixing') return
    const runGeneration = generation
    const currentRound = round.value
    phase.value = 'rechecking'

    const nextReview = await options.runRecheck({
      nodeIds: targetNodeIds,
      round: currentRound,
      previousPassedCount: lastPassed
    })
    if (runGeneration !== generation) return

    const decision = evaluateAutoFixProgress({
      round: currentRound,
      maxRounds: MAX_AUTOFIX_ROUNDS,
      previousPassedCount: lastPassed,
      nextChecklist: nextReview?.checklist
    })

    const nextPassed = nextReview?.checklist?.passedCount ?? lastPassed
    if (!decision.shouldContinue) {
      finish(decision.reason ?? 'max-rounds', nextPassed)
      return
    }

    const nextChecklist = nextReview?.checklist
    if (!nextChecklist) {
      finish('review-failed', lastPassed)
      return
    }

    lastPassed = nextPassed
    round.value = currentRound + 1
    const nextPrompt = buildChecklistFixPrompt(nextChecklist, {
      round: round.value,
      maxRounds: MAX_AUTOFIX_ROUNDS
    })
    if (!nextPrompt) {
      finish('all-passed', nextPassed)
      return
    }
    phase.value = 'fixing'
    void options.submitFix(nextPrompt)
  }

  function stop(): void {
    if (phase.value === 'idle') return
    generation += 1
    finish('cancelled', lastPassed)
  }

  return {
    phase,
    round,
    maxRounds: MAX_AUTOFIX_ROUNDS,
    start,
    onDesignTurnFinished,
    stop
  }
}
