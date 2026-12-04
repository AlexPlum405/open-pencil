import { describe, expect, test } from 'bun:test'

import type { LanguageModel } from 'ai'

import { asDouble } from '@open-pencil/test-support/doubles'

import type { AIModelRuntime } from '@/app/ai/models/runtime'
import {
  judgeVisualParity,
  normalizeVisualParityChecks,
  STANDARD_VISUAL_PARITY_CHECKS,
  visualParityStatusFromChecks
} from '@/app/ai/review/visual-parity'

const sampleImg = { mediaType: 'image/png', data: new Uint8Array([1, 2, 3]) }

function visionRuntime(role: 'review' | 'vision' | 'design'): AIModelRuntime {
  return asDouble<AIModelRuntime>({
    kind: 'direct',
    model: {} as LanguageModel,
    role: {
      requestedRole: role,
      profile: {
        id: 'p1',
        name: 'Vision',
        modelID: 'anthropic/claude-sonnet-4.6',
        customModelID: '',
        capabilities: ['tools', 'vision'],
        maxOutputTokens: 8000,
        thinkingLevel: ''
      },
      connection: { id: 'c1', name: 'OpenRouter', providerID: 'openrouter' }
    }
  })
}

describe('visual parity judge', () => {
  test('maps pass counts to bounded enum verdicts deterministically', () => {
    expect(visualParityStatusFromChecks(12, 12)).toBe('verified')
    expect(visualParityStatusFromChecks(11, 12)).toBe('needs_review')
    expect(visualParityStatusFromChecks(8, 12)).toBe('needs_iteration')
    expect(visualParityStatusFromChecks(6, 12)).toBe('failed')
    expect(visualParityStatusFromChecks(0, 0)).toBe('failed')
  })

  test('defaults omitted checks to passed: false (HONEST_SCORES)', () => {
    const checks = normalizeVisualParityChecks([
      { id: 'layout.column_count_match', passed: true, reason: 'Matches 3 columns.' }
    ])
    expect(checks).toHaveLength(12)
    expect(checks[0]?.passed).toBe(true)
    expect(checks.filter((c) => c.passed)).toHaveLength(1)
    expect(checks[1]?.passed).toBe(false)
    expect(checks[1]?.reason).toContain('did not answer')
  })

  test('falls back to vision-capable design model and parses fenced JSON response', async () => {
    const askedRoles: string[] = []
    const allTrue = STANDARD_VISUAL_PARITY_CHECKS.map((c, idx) => ({
      id: c.id,
      passed: idx !== 3,
      reason: idx !== 3 ? 'Matches source.' : 'Accent hue is cooler than source.'
    }))

    const report = await judgeVisualParity(sampleImg, sampleImg, {
      dependencies: {
        createRuntime: async (role) => {
          askedRoles.push(role)
          return role === 'design' ? visionRuntime('design') : null
        },
        ask: async (_runtime, question) => {
          expect(question.images).toHaveLength(2)
          return `\`\`\`json\n${JSON.stringify({
            reasoning: 'Close match except primary accent hue.',
            checks: allTrue,
            summary: '11/12 checks passed; adjust accent color.',
            gaps: [
              {
                kind: 'color',
                severity: 'medium',
                description: 'Accent button is blue instead of indigo.',
                suggestion: 'Update UIKit accent/primary token.'
              }
            ]
          })}\n\`\`\``
        }
      }
    })

    expect(askedRoles).toEqual(['review', 'vision', 'design'])
    expect(report.status).toBe('needs_review')
    expect(report.passCount).toBe(11)
    expect(report.failCount).toBe(1)
    expect(report.parityScore).toBe(0.917)
    expect(report.gaps).toHaveLength(1)
  })

  test('degrades cleanly to unavailable when no vision model is configured', async () => {
    const report = await judgeVisualParity(sampleImg, sampleImg, {
      dependencies: {
        createRuntime: async () => null,
        ask: async () => ''
      }
    })
    expect(report.status).toBe('unavailable')
    expect(report.parityScore).toBe(0)
  })
})
