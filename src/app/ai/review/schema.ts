import * as v from 'valibot'

/**
 * The 12 atomic boolean dimensions evaluated by the visual consistency judge.
 * Ordered from structural layout & readability to brand/reference fidelity.
 */
export const REVIEW_DIMENSIONS = [
  'alignment',
  'spacing_rhythm',
  'hierarchy',
  'contrast_accessibility',
  'clipping_overflow',
  'typography_scale',
  'color_harmony',
  'icon_consistency',
  'touch_targets',
  'component_consistency',
  'content_realism',
  'reference_or_brand_fidelity'
] as const

export type ReviewDimension = (typeof REVIEW_DIMENSIONS)[number]

export const REVIEW_SEVERITIES = ['blocker', 'major', 'minor'] as const
export type ReviewSeverity = (typeof REVIEW_SEVERITIES)[number]

export const reviewDimensionSchema = v.picklist(REVIEW_DIMENSIONS)
export const reviewSeveritySchema = v.picklist(REVIEW_SEVERITIES)

export const reviewChecklistItemSchema = v.object({
  dimension: reviewDimensionSchema,
  passed: v.boolean(),
  severity: reviewSeveritySchema,
  nodeIds: v.array(v.string()),
  observation: v.string(),
  fixAction: v.string()
})

export type ReviewChecklistItem = v.InferOutput<typeof reviewChecklistItemSchema>

export const REVIEW_VERDICTS = ['verified', 'needs_review', 'needs_iteration', 'failed'] as const
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number]

export const reviewChecklistSchema = v.object({
  items: v.array(reviewChecklistItemSchema),
  passedCount: v.number(),
  totalCount: v.number(),
  parityScore: v.optional(v.number()),
  verdict: v.optional(v.picklist(REVIEW_VERDICTS)),
  round: v.optional(v.number()),
  previousPassedCount: v.optional(v.number())
})

export type ReviewChecklist = v.InferOutput<typeof reviewChecklistSchema>
