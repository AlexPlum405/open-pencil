import { uniq } from 'es-toolkit/array'
import * as v from 'valibot'

import {
  REVIEW_DIMENSIONS,
  reviewChecklistItemSchema,
  type ReviewChecklist,
  type ReviewChecklistItem,
  type ReviewDimension,
  type ReviewSeverity
} from './schema'
import { visualParityStatusFromChecks } from './visual-parity'

export {
  REVIEW_DIMENSIONS,
  REVIEW_SEVERITIES,
  type ReviewChecklist,
  type ReviewChecklistItem,
  type ReviewDimension,
  type ReviewSeverity
} from './schema'

export interface LintEvidenceHint {
  dimension: ReviewDimension
  severity: ReviewSeverity
  nodeIds: string[]
  message: string
}

const lintIssueSchema = v.object({
  rule: v.optional(v.string()),
  severity: v.optional(v.string()),
  message: v.optional(v.string()),
  nodeId: v.optional(v.string()),
  nodeIds: v.optional(v.array(v.string())),
  id: v.optional(v.string())
})

type LintIssue = v.InferOutput<typeof lintIssueSchema>

const lintOutputSchema = v.union([
  v.array(lintIssueSchema),
  v.object({
    findings: v.optional(v.array(lintIssueSchema)),
    issues: v.optional(v.array(lintIssueSchema)),
    violations: v.optional(v.array(lintIssueSchema))
  })
])

const SEVERITY_RANK: Record<ReviewSeverity, number> = { blocker: 3, major: 2, minor: 1 }

function inferDimensionFromLintRule(rule: string, message: string): ReviewDimension | null {
  const combined = `${rule} ${message}`.toLowerCase()
  if (/contrast|wcag|legib|readab|aa|aaa/.test(combined)) return 'contrast_accessibility'
  if (/clip|overflow|truncat|out-of-bounds|outside|cut.?off/.test(combined)) {
    return 'clipping_overflow'
  }
  if (/overlap|align|misalign|grid|off.?axis/.test(combined)) return 'alignment'
  if (/spacing|padding|gap|margin|crowded|cramped/.test(combined)) return 'spacing_rhythm'
  if (/font|typo|line.?height|text.?size|heading/.test(combined)) return 'typography_scale'
  if (/touch|target|hit.?area|tap.?size|min.?height/.test(combined)) return 'touch_targets'
  if (/color|palette|token|fill|stroke/.test(combined)) return 'color_harmony'
  if (/icon|svg|vector/.test(combined)) return 'icon_consistency'
  if (/component|instance|variant|detach/.test(combined)) return 'component_consistency'
  if (/lorem|placeholder|dummy|todo/.test(combined)) return 'content_realism'
  return null
}

function inferSeverityFromLint(severity?: string): ReviewSeverity {
  const normalized = (severity ?? '').toLowerCase()
  if (normalized === 'error' || normalized === 'blocker' || normalized === 'critical') {
    return 'blocker'
  }
  if (normalized === 'warning' || normalized === 'major') return 'major'
  return 'minor'
}

function extractLintIssueNodeIds(issue: LintIssue): string[] {
  const raw = [...(issue.nodeIds ?? [])]
  if (issue.nodeId) raw.push(issue.nodeId)
  if (issue.id) raw.push(issue.id)
  return uniq(raw.filter((id) => id.trim().length > 0))
}

function mergeLintIssue(grouped: Map<ReviewDimension, LintEvidenceHint>, issue: LintIssue): void {
  const dimension = inferDimensionFromLintRule(issue.rule ?? '', issue.message ?? '')
  if (!dimension) return

  const severity = inferSeverityFromLint(issue.severity)
  const ids = extractLintIssueNodeIds(issue)
  const existing = grouped.get(dimension)
  if (!existing) {
    grouped.set(dimension, {
      dimension,
      severity,
      nodeIds: ids.slice(0, 6),
      message: issue.message?.trim() || issue.rule?.trim() || dimension
    })
    return
  }

  if (SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity]) {
    existing.severity = severity
  }
  existing.nodeIds = uniq([...existing.nodeIds, ...ids]).slice(0, 6)
  if (issue.message && !existing.message.includes(issue.message)) {
    existing.message = `${existing.message}; ${issue.message.trim()}`.slice(0, 260)
  }
}

/**
 * Extracts deterministic pre-check evidence from the `lint` tool output so the vision judge
 * never misses objective WCAG, clipping, overlap, or touch-target failures.
 */
export function prefillLintEvidence(lintResult: unknown): LintEvidenceHint[] {
  const parsed = v.safeParse(lintOutputSchema, lintResult)
  if (!parsed.success) return []

  const issues = Array.isArray(parsed.output)
    ? parsed.output
    : (parsed.output.findings ?? parsed.output.issues ?? parsed.output.violations ?? [])

  const grouped = new Map<ReviewDimension, LintEvidenceHint>()
  for (const issue of issues) {
    mergeLintIssue(grouped, issue)
  }
  return [...grouped.values()]
}

export function formatLintEvidenceForPrompt(hints: readonly LintEvidenceHint[]): string {
  if (hints.length === 0) return ''
  const lines = hints.map((hint) => {
    const ids = hint.nodeIds.length > 0 ? ` [nodes: ${hint.nodeIds.join(', ')}]` : ''
    return `- ${hint.dimension} (${hint.severity})${ids}: ${hint.message}`
  })
  return ['Deterministic lint pre-check hints (verify visually before grading):', ...lines].join(
    '\n'
  )
}

/**
 * Normalizes a partial or unordered checklist into the canonical 12-dimension report,
 * preserving deterministic blocker lint evidence when the model omitted that dimension.
 */
export function normalizeReviewChecklist(
  rawItems: readonly ReviewChecklistItem[],
  options: {
    lintEvidence?: readonly LintEvidenceHint[]
    round?: number
    previousPassedCount?: number
  } = {}
): ReviewChecklist {
  const byDimension = new Map<ReviewDimension, ReviewChecklistItem>()
  for (const item of rawItems) {
    byDimension.set(item.dimension, {
      dimension: item.dimension,
      passed: item.passed,
      severity: item.severity,
      nodeIds: uniq(item.nodeIds.filter((id) => id.trim().length > 0)).slice(0, 8),
      observation: item.observation.trim(),
      fixAction: item.fixAction.trim()
    })
  }

  const lintByDimension = new Map<ReviewDimension, LintEvidenceHint>()
  for (const hint of options.lintEvidence ?? []) {
    lintByDimension.set(hint.dimension, hint)
  }

  const items: ReviewChecklistItem[] = REVIEW_DIMENSIONS.map((dimension) => {
    const existing = byDimension.get(dimension)
    if (existing) return existing

    const lintHint = lintByDimension.get(dimension)
    if (lintHint?.severity === 'blocker') {
      return {
        dimension,
        passed: false,
        severity: 'blocker',
        nodeIds: lintHint.nodeIds,
        observation: lintHint.message,
        fixAction: `Resolve the ${dimension.replaceAll('_', ' ')} lint issue on the flagged layer(s).`
      }
    }

    return {
      dimension,
      passed: true,
      severity: 'minor',
      nodeIds: [],
      observation: '',
      fixAction: ''
    }
  })

  const passedCount = items.filter((item) => item.passed).length
  const totalCount = REVIEW_DIMENSIONS.length
  const checklist: ReviewChecklist = {
    items,
    passedCount,
    totalCount,
    parityScore: Number((passedCount / totalCount).toFixed(3)),
    verdict: visualParityStatusFromChecks(passedCount, totalCount)
  }
  if (options.round !== undefined) checklist.round = options.round
  if (options.previousPassedCount !== undefined) {
    checklist.previousPassedCount = options.previousPassedCount
  }
  return checklist
}

const checklistJSONBlockSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.union([
    v.array(reviewChecklistItemSchema),
    v.object({ checklist: v.array(reviewChecklistItemSchema) })
  ])
)

/**
 * Fallback parser for models that do not support structured outputs and emit a fenced JSON
 * checklist block inside plain text.
 */
export function parseChecklistFromText(text: string): ReviewChecklistItem[] | null {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (!match?.[1]) return null
  const parsed = v.safeParse(checklistJSONBlockSchema, match[1].trim())
  if (!parsed.success) return null
  return Array.isArray(parsed.output) ? parsed.output : parsed.output.checklist
}

/**
 * Builds a concise, surgical fix prompt targeting only the failed checklist dimensions
 * (by default blockers + majors, or explicitly chosen dimensions).
 */
export function buildChecklistFixPrompt(
  checklist: ReviewChecklist,
  options: {
    dimensions?: readonly ReviewDimension[]
    includeMinor?: boolean
    round?: number
    maxRounds?: number
  } = {}
): string {
  const selectedSet = options.dimensions ? new Set(options.dimensions) : null
  const failed = checklist.items.filter((item) => {
    if (item.passed) return false
    if (selectedSet) return selectedSet.has(item.dimension)
    return options.includeMinor ? true : item.severity !== 'minor'
  })

  const targets = failed.length > 0 ? failed : checklist.items.filter((item) => !item.passed)
  if (targets.length === 0) return ''

  const roundLabel =
    options.round && options.maxRounds
      ? ` (Auto-fix round ${options.round}/${options.maxRounds})`
      : ''

  const lines = targets.map((item) => {
    const refs =
      item.nodeIds.length > 0
        ? ` [${item.nodeIds.map((id) => `openpencil://node/${id}`).join(', ')}]`
        : ''
    const detail =
      item.fixAction || item.observation || `Fix ${item.dimension.replaceAll('_', ' ')}`
    return `- [${item.severity.toUpperCase()} · ${item.dimension}]${refs}: ${detail}`
  })

  return [
    `Fix only the following failed visual review items${roundLabel} (current score: ${checklist.passedCount}/${checklist.totalCount}). Preserve all passing areas and unrelated layers:`,
    ...lines
  ].join('\n')
}
