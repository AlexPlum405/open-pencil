/**
 * Dual-image 12-check boolean visual parity judge ported from OpenCoworkAI/open-codesign
 * (`packages/core/src/tools/verify-ui-kit-visual-parity.ts` and
 * `apps/desktop/src/main/judge-visual-parity.ts`).
 *
 * Methodology:
 *   - Compares Image 1 (SOURCE reference) vs Image 2 (CANDIDATE rendered canvas)
 *   - Same 12 canonical boolean checks across layout / color / typography / content / components
 *   - Missing checks default to `passed: false` (HONEST_SCORES — failure-of-judge counts as fail)
 *   - `parityScore` is deterministically derived as `passCount / totalChecks`, never LLM-arbitrary
 *   - `status` is a bounded enum thresholded from `passCount / totalChecks`
 *   - Reuses the active vision-capable Review or Design model; degrades cleanly to `unavailable`
 */

import * as v from 'valibot'

import { errorMessage } from '@open-pencil/std/errors'

import { answersQuestions, askModel, type ModelQuestion } from '@/app/ai/models/ask'
import { createAIModelRuntime, type AIModelRuntime } from '@/app/ai/models/runtime'

import visualParityPromptTemplate from './visual-parity-prompt.md?raw'

export type VisualParityDimension = 'layout' | 'color' | 'typography' | 'content' | 'components'

export interface VisualParityGap {
  kind: 'layout' | 'color' | 'typography' | 'spacing' | 'content' | 'component' | 'other'
  severity: 'high' | 'medium' | 'low'
  description: string
  suggestion: string
}

export interface VisualParityCheck {
  id: string
  dimension: VisualParityDimension
  question: string
  passed: boolean
  reason: string
}

export type VisualParityStatus =
  | 'verified'
  | 'needs_review'
  | 'needs_iteration'
  | 'failed'
  | 'unavailable'

export interface VisualParityReport {
  parityScore: number
  status: VisualParityStatus
  summary: string
  checks: VisualParityCheck[]
  passCount: number
  failCount: number
  totalChecks: number
  reasoning?: string
  gaps: VisualParityGap[]
  judgeLatencyMs?: number
}

export type VisualParityImage = NonNullable<ModelQuestion['images']>[number]

/** The 12 canonical boolean checks from OpenCoworkAI/open-codesign. */
export const STANDARD_VISUAL_PARITY_CHECKS: ReadonlyArray<{
  id: string
  dimension: VisualParityDimension
  question: string
}> = [
  {
    id: 'layout.column_count_match',
    dimension: 'layout',
    question: 'Does the candidate have the same number of major columns / regions as the source?'
  },
  {
    id: 'layout.region_positions_match',
    dimension: 'layout',
    question:
      'Are major regions (header / sidebar / main / right rail / footer) in the same positions as the source?'
  },
  {
    id: 'layout.hierarchy_preserved',
    dimension: 'layout',
    question: 'Is the visual hierarchy (heading > subhead > body > footer) preserved?'
  },
  {
    id: 'color.accent_color_match',
    dimension: 'color',
    question:
      'Is the primary accent color visually equivalent to the source (same hue family, similar saturation)?'
  },
  {
    id: 'color.palette_consistency_match',
    dimension: 'color',
    question:
      'Does the overall palette feel match the source (warm/cool, saturated/muted, contrast level)?'
  },
  {
    id: 'typography.font_family_match',
    dimension: 'typography',
    question:
      'Does the font family character (serif / sans / mono) match the source for each text role?'
  },
  {
    id: 'typography.heading_hierarchy_match',
    dimension: 'typography',
    question: 'Are heading weights and sizes stepped similarly (H1 vs body vs caption)?'
  },
  {
    id: 'content.text_labels_present',
    dimension: 'content',
    question:
      'Are all visible text labels from the source present in the candidate (nav items, headings, button text)?'
  },
  {
    id: 'content.all_sections_present',
    dimension: 'content',
    question:
      'Are all distinct sections from the source present in the candidate (not just one missing region)?'
  },
  {
    id: 'components.repeated_pattern_count_match',
    dimension: 'components',
    question:
      'Does the candidate have approximately the same count of repeated patterns (cards / list items / nav links) as the source?'
  },
  {
    id: 'components.component_structure_match',
    dimension: 'components',
    question:
      'Do repeated components have the same internal anatomy (header + body + footer pieces)?'
  },
  {
    id: 'components.icon_motif_match',
    dimension: 'components',
    question: 'Are icons / glyphs in the same style (line vs filled, monochrome vs colored)?'
  }
]

/** Deterministic bounded enum status derived solely from `passCount / totalChecks`. */
export function visualParityStatusFromChecks(
  passCount: number,
  totalChecks: number
): Exclude<VisualParityStatus, 'unavailable'> {
  if (totalChecks <= 0) return 'failed'
  const ratio = passCount / totalChecks
  if (ratio === 1) return 'verified'
  if (ratio >= 0.85) return 'needs_review'
  if (ratio >= 0.6) return 'needs_iteration'
  return 'failed'
}

/**
 * Emits all 12 standard checks in canonical order.
 * Any check omitted by the model defaults to `passed: false` (HONEST_SCORES rule).
 */
export function normalizeVisualParityChecks(
  reported: ReadonlyArray<{ id?: string; passed?: unknown; reason?: string }>
): VisualParityCheck[] {
  const byId = new Map<string, { passed: boolean; reason: string }>()
  for (const item of reported) {
    if (typeof item.id === 'string' && item.id.trim().length > 0) {
      byId.set(item.id, {
        passed: item.passed === true || item.passed === 'true',
        reason: typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim() : '(no reason)'
      })
    }
  }
  return STANDARD_VISUAL_PARITY_CHECKS.map((std) => {
    const found = byId.get(std.id)
    return {
      id: std.id,
      dimension: std.dimension,
      question: std.question,
      passed: found?.passed ?? false,
      reason: found?.reason ?? '(judge did not answer this check)'
    }
  })
}

export function buildVisualParityPrompt(): string {
  const checksList = STANDARD_VISUAL_PARITY_CHECKS.map(
    (c, i) => `  ${i + 1}. id="${c.id}": ${c.question}`
  ).join('\n')
  return visualParityPromptTemplate
    .replace('{{COUNT}}', String(STANDARD_VISUAL_PARITY_CHECKS.length))
    .replace('{{CHECKS}}', checksList)
    .trim()
}

function stripCodeFences(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim()
}

function extractFirstJSONObject(text: string): string {
  const start = text.indexOf('{')
  if (start === -1) return text
  let depth = 0
  let inString = false
  let escapeNext = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escapeNext) {
        escapeNext = false
        continue
      }
      if (ch === '\\') {
        escapeNext = true
        continue
      }
      if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return text.slice(start)
}

const VALID_GAP_KINDS = new Set<VisualParityGap['kind']>([
  'layout',
  'color',
  'typography',
  'spacing',
  'content',
  'component',
  'other'
])

const VALID_GAP_SEVERITIES = new Set<VisualParityGap['severity']>(['high', 'medium', 'low'])

function normalizeGaps(
  raw: ReadonlyArray<{
    kind?: string
    severity?: string
    description?: string
    suggestion?: string
  }>
): VisualParityGap[] {
  return raw.slice(0, 8).map((g) => ({
    kind: VALID_GAP_KINDS.has(g.kind as VisualParityGap['kind'])
      ? (g.kind as VisualParityGap['kind'])
      : 'other',
    severity: VALID_GAP_SEVERITIES.has(g.severity as VisualParityGap['severity'])
      ? (g.severity as VisualParityGap['severity'])
      : 'medium',
    description: typeof g.description === 'string' ? g.description.trim() : '',
    suggestion: typeof g.suggestion === 'string' ? g.suggestion.trim() : ''
  }))
}

function unavailableReport(reason: string): VisualParityReport {
  return {
    parityScore: 0,
    status: 'unavailable',
    summary: `Visual parity judge unavailable: ${reason}. Fall back to deterministic verify_uikit_parity.`,
    checks: [],
    passCount: 0,
    failCount: 0,
    totalChecks: 0,
    gaps: [
      {
        kind: 'other',
        severity: 'low',
        description: reason,
        suggestion: 'Assign a vision-capable model to Review, Vision, or Design in Settings.'
      }
    ]
  }
}

export interface VisualParityDependencies {
  createRuntime: typeof createAIModelRuntime
  ask: typeof askModel
}

async function resolveJudgeRuntime(
  createRuntime: typeof createAIModelRuntime
): Promise<AIModelRuntime | null> {
  for (const role of ['review', 'vision', 'design'] as const) {
    const runtime = await createRuntime(role).catch(() => null)
    if (
      runtime &&
      answersQuestions(runtime) &&
      runtime.role.profile.capabilities.includes('vision')
    ) {
      return runtime
    }
  }
  return null
}

const visualParityResponseSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    reasoning: v.optional(v.string()),
    checks: v.optional(
      v.array(
        v.object({
          id: v.optional(v.string()),
          passed: v.optional(v.unknown()),
          reason: v.optional(v.string())
        })
      )
    ),
    summary: v.optional(v.string()),
    gaps: v.optional(
      v.array(
        v.object({
          kind: v.optional(v.string()),
          severity: v.optional(v.string()),
          description: v.optional(v.string()),
          suggestion: v.optional(v.string())
        })
      )
    )
  })
)

/**
 * Runs the 12-check dual-image visual parity judge comparing `source` (reference image)
 * against `candidate` (rendered canvas PNG). Degrades cleanly to `status: 'unavailable'`
 * if no vision-capable model is configured or if the judge call fails.
 */
export async function judgeVisualParity(
  source: VisualParityImage,
  candidate: VisualParityImage,
  options: {
    signal?: AbortSignal
    dependencies?: VisualParityDependencies
  } = {}
): Promise<VisualParityReport> {
  const startedAt = Date.now()
  const deps: VisualParityDependencies = options.dependencies ?? {
    createRuntime: createAIModelRuntime,
    ask: askModel
  }
  const runtime = await resolveJudgeRuntime(deps.createRuntime)
  if (!runtime) {
    return unavailableReport('No vision-capable model is configured for Review, Vision, or Design')
  }

  let rawText: string
  try {
    rawText = await deps.ask(runtime, {
      text: buildVisualParityPrompt(),
      images: [source, candidate],
      maxOutputTokens: 4096,
      signal: options.signal
    })
  } catch (error) {
    return unavailableReport(errorMessage(error))
  }

  const cleaned = stripCodeFences(rawText)
  if (!cleaned) return unavailableReport('Vision judge returned empty content')

  const parsedResult = v.safeParse(visualParityResponseSchema, extractFirstJSONObject(cleaned))
  if (!parsedResult.success) {
    return unavailableReport('Vision judge returned malformed JSON response')
  }
  const parsed = parsedResult.output

  const checks = normalizeVisualParityChecks(parsed.checks ?? [])
  const passCount = checks.filter((c) => c.passed).length
  const totalChecks = checks.length
  const failCount = totalChecks - passCount
  const parityScore = totalChecks === 0 ? 0 : Number((passCount / totalChecks).toFixed(3))
  const status = visualParityStatusFromChecks(passCount, totalChecks)

  return {
    parityScore,
    status,
    summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : 'No summary provided.',
    checks,
    passCount,
    failCount,
    totalChecks,
    ...(typeof parsed.reasoning === 'string' && parsed.reasoning.trim()
      ? { reasoning: parsed.reasoning.trim() }
      : {}),
    gaps: normalizeGaps(parsed.gaps ?? []),
    judgeLatencyMs: Date.now() - startedAt
  }
}
