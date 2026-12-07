import * as v from 'valibot'

export const DEFAULT_MAX_OUTPUT_TOKENS = 128_000
export const MAX_OUTPUT_TOKENS_MIN = 1_024
export const MAX_OUTPUT_TOKENS_MAX = 128_000
/** The smallest window a model can hold a reply in, and the largest worth believing. */
export const CONTEXT_WINDOW_MIN = 1_024
export const CONTEXT_WINDOW_MAX = 10_000_000

export const maxOutputTokensSchema = v.fallback(
  v.pipe(
    v.number(),
    v.finite(),
    v.transform((tokens) =>
      Math.min(MAX_OUTPUT_TOKENS_MAX, Math.max(MAX_OUTPUT_TOKENS_MIN, Math.round(tokens)))
    )
  ),
  DEFAULT_MAX_OUTPUT_TOKENS
)

/** A window the person sets; the editor requires one to save a model. */
export const contextWindowSchema = v.pipe(
  v.number(),
  v.finite(),
  v.transform((tokens) =>
    Math.min(CONTEXT_WINDOW_MAX, Math.max(CONTEXT_WINDOW_MIN, Math.round(tokens)))
  )
)

export function normalizedMaxOutputTokens(value: unknown): number {
  return v.parse(maxOutputTokensSchema, value)
}

/** What a draft's window saves as: the number it holds, or none when it holds nothing usable. */
export function normalizedContextWindow(value: number | undefined): number | undefined {
  if (value === undefined) return undefined
  const parsed = v.safeParse(contextWindowSchema, value)
  return parsed.success ? parsed.output : undefined
}
