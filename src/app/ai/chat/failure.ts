import { APICallError, RetryError, StreamProviderError } from 'ai'

import { errorMessage } from '@open-pencil/std/errors'

import { AgentNotInstalledError } from '@/app/ai/agents/setup/readiness'
import { scrubDiagnosticText } from '@/app/diagnostics/scrub'

export type AIChatFailureReason =
  | 'authentication'
  | 'forbidden'
  | 'insufficient-credit'
  | 'cloud-credits-exhausted'
  | 'context-limit'
  | 'model-not-found'
  | 'agent-not-installed'
  | 'network'
  | 'output-limit'
  | 'rate-limit'
  | 'request-failed'
  | 'sign-in-expired'
  | 'plan-forbidden'

export type AIChatFailure = {
  reason: AIChatFailureReason
  detail?: string
  statusCode?: number
  retryable?: boolean
  /** With `cloud-credits-exhausted`: when the workspace's allowance renews, if the service said. */
  resetsAt?: string
}

export type ProviderErrorShape = {
  statusCode?: unknown
  status?: unknown
  responseStatusCode?: unknown
  responseStatus?: unknown
  code?: unknown
  response?: { status?: unknown }
}

function statusNumber(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

/**
 * The failure a retry gave up on. A retry wrapper answers with a bare "failed after N attempts",
 * so what the provider said, and which request failed, is only in its last error.
 */
export function unwrapRetryError(error: unknown): unknown {
  return RetryError.isInstance(error) ? error.lastError : error
}

export function providerErrorStatus(error: unknown): number | null {
  const cause = unwrapRetryError(error)
  if (APICallError.isInstance(cause)) return cause.statusCode ?? null
  if (typeof cause !== 'object' || cause === null) return null
  const value = cause as ProviderErrorShape
  return (
    statusNumber(value.statusCode) ??
    statusNumber(value.status) ??
    statusNumber(value.responseStatusCode) ??
    statusNumber(value.responseStatus) ??
    statusNumber(value.code) ??
    statusNumber(value.response?.status)
  )
}

function normalizedErrorText(error: unknown): string {
  return errorMessage(error).toLowerCase()
}

export function isInsufficientCreditError(error: unknown): boolean {
  if (providerErrorStatus(error) === 402) return true
  const text = normalizedErrorText(error)
  return [
    'insufficient credit',
    'insufficient balance',
    'insufficient quota',
    'credit balance',
    'payment required',
    'quota exceeded',
    'billing quota',
    'top up',
    'top-up'
  ].some((phrase) => text.includes(phrase))
}

/** Errors that mean the machine has no path to the provider at all. */
const UNREACHABLE_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ENETDOWN'
])

function networkCode(error: unknown): string | null {
  let current: unknown = error
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth++) {
    const value = current as { code?: unknown; errno?: unknown; cause?: unknown }
    if (typeof value.code === 'string' && UNREACHABLE_CODES.has(value.code)) return value.code
    if (typeof value.errno === 'string' && UNREACHABLE_CODES.has(value.errno)) return value.errno
    current = value.cause
  }
  return null
}

/**
 * The machine has no network path to the provider: DNS could not resolve it, or there is no
 * route. These tend to outlast a normal retry allowance (a router restart, a VPN switch), so the
 * transport retries them on their own budget instead of failing a long reply.
 */
export function isUnreachableProviderError(error: unknown): boolean {
  if (networkCode(error) !== null) return true
  const text = normalizedErrorText(error)
  return [...UNREACHABLE_CODES].some((code) => text.includes(code.toLowerCase()))
}

/**
 * The request held more than the model reads: HTTP 413, or the code and wording providers give a
 * prompt past the context window (OpenAI `context_length_exceeded`, Anthropic "prompt is too
 * long", Gemini's input token count).
 */
export function isContextLimitError(error: unknown): boolean {
  if (providerErrorStatus(error) === 413) return true
  const body = APICallError.isInstance(error) ? (error.responseBody ?? '') : ''
  const text = `${normalizedErrorText(error)} ${body.toLowerCase()}`
  return [
    'context_length_exceeded',
    'prompt is too long',
    'maximum context length',
    'context window',
    'input token count',
    'too many tokens',
    'request_too_large'
  ].some((phrase) => text.includes(phrase))
}

function statusFailureReason(status: number | null): AIChatFailureReason | null {
  if (status === 401) return 'authentication'
  if (status === 402) return 'insufficient-credit'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'model-not-found'
  if (status === 408) return 'network'
  if (status === 429) return 'rate-limit'
  return null
}

function failureReason(error: unknown): AIChatFailureReason {
  const cause = unwrapRetryError(error)
  if (isContextLimitError(cause)) return 'context-limit'
  const statusReason = statusFailureReason(providerErrorStatus(cause))
  if (statusReason) return statusReason
  if (isInsufficientCreditError(cause)) return 'insufficient-credit'
  const text = normalizedErrorText(cause)
  if (
    (text.includes('expired') || text.includes('invalid') || text.includes('authentication')) &&
    (text.includes('key') || text.includes('token') || text.includes('credential'))
  ) {
    return 'authentication'
  }
  if (text.includes('rate limit') || text.includes('too many requests')) return 'rate-limit'
  if (text.includes('model not found') || text.includes('unknown model')) return 'model-not-found'
  if (
    text.includes('failed to fetch') ||
    text.includes('network') ||
    text.includes('cors') ||
    text.includes('connection')
  ) {
    return 'network'
  }
  return 'request-failed'
}

export function classifyAIChatFinish(finishReason?: string): AIChatFailure | null {
  return finishReason === 'length' ? { reason: 'output-limit' } : null
}

/** A provider signed in to has no key, so a refused credential is its sign-in or its plan. */
function signInFailureReason(reason: AIChatFailureReason): AIChatFailureReason {
  if (reason === 'authentication') return 'sign-in-expired'
  if (reason === 'forbidden') return 'plan-forbidden'
  return reason
}

/** The longest provider answer kept beside a failure, so the person can read what it said. */
const MAX_PROVIDER_DETAIL = 300

/**
 * What the provider answered, scrubbed of what must not be shown and bounded. A gateway can
 * refuse a request with a 200, and its body is then the only thing that says why.
 */
function providerAnswer(error: unknown): string | null {
  if (!APICallError.isInstance(error) || !error.responseBody) return null
  const text = scrubDiagnosticText(error.responseBody).trim()
  // An empty body, or one that holds nothing but punctuation, says no more than the message.
  return /[\p{L}\p{N}]/u.test(text) ? text.slice(0, MAX_PROVIDER_DETAIL) : null
}

export function isRetryableStreamFailure(error: unknown): boolean {
  const cause = unwrapRetryError(error)
  if (!APICallError.isInstance(cause) || cause.statusCode !== 200) return false
  if (isContextLimitError(cause) || isInsufficientCreditError(cause)) return false
  const text = `${normalizedErrorText(cause)} ${(cause.responseBody ?? '').toLowerCase()}`
  if (
    text.includes('invalid api key') ||
    text.includes('unauthorized') ||
    text.includes('authentication') ||
    text.includes('model not found') ||
    text.includes('unknown model')
  ) {
    return false
  }
  return true
}

function resolveRetryable(cause: unknown): boolean | undefined {
  if (isRetryableStreamFailure(cause)) return true
  if (APICallError.isInstance(cause) || StreamProviderError.isInstance(cause)) {
    return cause.isRetryable
  }
  return undefined
}

export function classifyAIChatError(
  error: unknown,
  { signInOnly = false }: { signInOnly?: boolean } = {}
): AIChatFailure {
  if (error instanceof AgentNotInstalledError) {
    return { reason: 'agent-not-installed', detail: errorMessage(error) }
  }
  const cause = unwrapRetryError(error)
  const reason = failureReason(cause)
  return {
    reason: signInOnly ? signInFailureReason(reason) : reason,
    detail: providerAnswer(cause) ?? errorMessage(cause),
    statusCode: providerErrorStatus(cause) ?? undefined,
    // A provider error after the stream starts arrives as StreamProviderError, not APICallError.
    retryable: resolveRetryable(cause)
  }
}
