import { describe, expect, test } from 'bun:test'

import {
  evaluateAutoFixProgress,
  MAX_AUTOFIX_ROUNDS,
  useReviewAutoFix
} from '@/app/ai/review/autofix'
import {
  buildChecklistFixPrompt,
  normalizeReviewChecklist,
  parseChecklistFromText,
  prefillLintEvidence,
  REVIEW_DIMENSIONS,
  type ReviewChecklistItem
} from '@/app/ai/review/checklist'
import type { DesignReview } from '@/app/ai/review/message'

describe('12-dimension boolean visual consistency checklist', () => {
  test('prefills deterministic lint evidence into matching visual dimensions', () => {
    const hints = prefillLintEvidence({
      findings: [
        {
          rule: 'wcag-contrast',
          severity: 'error',
          message: 'Text contrast 2.1:1 is below AA threshold',
          nodeId: '1:10'
        },
        {
          rule: 'text-clipping',
          severity: 'warning',
          message: 'Label overflows container bounds',
          nodeIds: ['1:12']
        },
        {
          rule: 'element-overlap',
          severity: 'warning',
          message: 'Button overlaps header badge',
          nodeId: '1:14'
        }
      ]
    })

    expect(hints.map((h) => h.dimension)).toEqual([
      'contrast_accessibility',
      'clipping_overflow',
      'alignment'
    ])
    expect(hints[0]?.severity).toBe('blocker')
    expect(hints[0]?.nodeIds).toEqual(['1:10'])
  })

  test('normalizes partial model checklist to all 12 dimensions and preserves blocker lint hints', () => {
    const partial: ReviewChecklistItem[] = [
      {
        dimension: 'clipping_overflow',
        passed: false,
        severity: 'major',
        nodeIds: ['2:1'],
        observation: 'Card title is truncated.',
        fixAction: 'Increase frame width or allow wrapping.'
      }
    ]
    const lintEvidence = prefillLintEvidence([
      {
        rule: 'wcag-contrast',
        severity: 'error',
        message: 'Low contrast text',
        nodeId: '2:2'
      }
    ])

    const normalized = normalizeReviewChecklist(partial, {
      lintEvidence,
      round: 1,
      previousPassedCount: 9
    })

    expect(normalized.items).toHaveLength(REVIEW_DIMENSIONS.length)
    expect(normalized.totalCount).toBe(12)
    expect(normalized.passedCount).toBe(10)
    expect(normalized.round).toBe(1)
    expect(normalized.previousPassedCount).toBe(9)

    const contrast = normalized.items.find((i) => i.dimension === 'contrast_accessibility')
    expect(contrast?.passed).toBe(false)
    expect(contrast?.severity).toBe('blocker')
    expect(contrast?.nodeIds).toEqual(['2:2'])
  })

  test('parses fenced JSON checklist fallback from plain text answers', () => {
    const text = [
      '- Fix button alignment.',
      '```json',
      JSON.stringify({
        checklist: [
          {
            dimension: 'alignment',
            passed: false,
            severity: 'major',
            nodeIds: ['3:1'],
            observation: 'Buttons are misaligned by 4px.',
            fixAction: 'Align both buttons to the 16px left grid.'
          }
        ]
      }),
      '```'
    ].join('\n')

    const parsed = parseChecklistFromText(text)
    expect(parsed).toHaveLength(1)
    expect(parsed?.[0]?.dimension).toBe('alignment')
  })

  test('builds surgical fix prompt excluding minor issues by default', () => {
    const checklist = normalizeReviewChecklist([
      {
        dimension: 'contrast_accessibility',
        passed: false,
        severity: 'blocker',
        nodeIds: ['4:1'],
        observation: 'Too light.',
        fixAction: 'Darken text fill to #111827.'
      },
      {
        dimension: 'icon_consistency',
        passed: false,
        severity: 'minor',
        nodeIds: ['4:2'],
        observation: 'Slightly thicker stroke.',
        fixAction: 'Use 1.5px stroke.'
      }
    ])

    const prompt = buildChecklistFixPrompt(checklist, { round: 1, maxRounds: 2 })
    expect(prompt).toContain('contrast_accessibility')
    expect(prompt).toContain('openpencil://node/4:1')
    expect(prompt).not.toContain('icon_consistency')
  })
})

describe('bounded auto-fix loop controller', () => {
  test('stops on all-passed, no-improvement circuit breaker, or max rounds', () => {
    const allPassed = normalizeReviewChecklist([])
    expect(
      evaluateAutoFixProgress({ round: 1, previousPassedCount: 10, nextChecklist: allPassed })
    ).toEqual({ shouldContinue: false, reason: 'all-passed' })

    const unchanged = normalizeReviewChecklist([
      {
        dimension: 'alignment',
        passed: false,
        severity: 'major',
        nodeIds: ['1:1'],
        observation: 'Still misaligned',
        fixAction: 'Align'
      },
      {
        dimension: 'clipping_overflow',
        passed: false,
        severity: 'blocker',
        nodeIds: ['1:2'],
        observation: 'Still clipped',
        fixAction: 'Widen'
      }
    ])
    expect(
      evaluateAutoFixProgress({ round: 1, previousPassedCount: 10, nextChecklist: unchanged })
    ).toEqual({ shouldContinue: false, reason: 'no-improvement' })

    const improved = normalizeReviewChecklist([
      {
        dimension: 'alignment',
        passed: false,
        severity: 'major',
        nodeIds: ['1:1'],
        observation: 'Minor shift',
        fixAction: 'Align'
      }
    ])
    expect(
      evaluateAutoFixProgress({ round: 1, previousPassedCount: 10, nextChecklist: improved })
    ).toEqual({ shouldContinue: true })
    expect(
      evaluateAutoFixProgress({
        round: MAX_AUTOFIX_ROUNDS,
        previousPassedCount: 10,
        nextChecklist: improved
      })
    ).toEqual({ shouldContinue: false, reason: 'max-rounds' })
  })

  test('runs fix -> re-check -> second fix -> all-passed within 2 rounds', async () => {
    const prompts: string[] = []
    const completions: string[] = []
    const round1Review: DesignReview = {
      findings: '- Still misaligned.',
      nodeIds: ['1:1'],
      checklist: normalizeReviewChecklist([
        {
          dimension: 'alignment',
          passed: false,
          severity: 'major',
          nodeIds: ['1:1'],
          observation: 'Misaligned',
          fixAction: 'Align left'
        }
      ])
    }
    const round2Review: DesignReview = {
      findings: 'All clean.',
      nodeIds: ['1:1'],
      checklist: normalizeReviewChecklist([])
    }
    const queue = [round1Review, round2Review]

    const controller = useReviewAutoFix({
      submitFix: (prompt) => {
        prompts.push(prompt)
      },
      runRecheck: async () => queue.shift() ?? null,
      onComplete: ({ reason }) => {
        completions.push(reason)
      }
    })

    const initialReview: DesignReview = {
      findings: '- Contrast + alignment.',
      nodeIds: ['1:1'],
      checklist: normalizeReviewChecklist([
        {
          dimension: 'contrast_accessibility',
          passed: false,
          severity: 'blocker',
          nodeIds: ['1:1'],
          observation: 'Low contrast',
          fixAction: 'Darken text'
        },
        {
          dimension: 'alignment',
          passed: false,
          severity: 'major',
          nodeIds: ['1:1'],
          observation: 'Misaligned',
          fixAction: 'Align left'
        }
      ])
    }

    controller.start(initialReview)
    expect(controller.phase.value).toBe('fixing')
    expect(controller.round.value).toBe(1)
    expect(prompts).toHaveLength(1)

    await controller.onDesignTurnFinished()
    expect(controller.phase.value).toBe('fixing')
    expect(controller.round.value).toBe(2)
    expect(prompts).toHaveLength(2)

    await controller.onDesignTurnFinished()
    expect(controller.phase.value).toBe('idle')
    expect(completions).toEqual(['all-passed'])
  })
})
