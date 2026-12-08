export const REQUEST_RETRY_LIMIT_MIN = 0
export const REQUEST_RETRY_LIMIT_MAX = 10
export const DEFAULT_REQUEST_RETRIES = 3

/** Normalizes the persisted AI request retry limit to an integer in [0, 10]. */
export function resolveRequestRetryLimit(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return DEFAULT_REQUEST_RETRIES
  return Math.min(REQUEST_RETRY_LIMIT_MAX, Math.max(REQUEST_RETRY_LIMIT_MIN, Math.round(num)))
}
