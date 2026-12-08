import { RequestError } from '@agentclientprotocol/sdk/unstable'
import { APICallError, RetryError } from 'ai'

import { isAbortError } from '@open-pencil/std/errors'

import { REDACTED, scrubDiagnosticText } from './scrub'

export type DiagnosticErrorInfo = {
  errorName: string
  errorCode: string | null
  retryable: boolean | null
}

function isRetryableError(error: unknown): boolean | null {
  if (!(error instanceof Error)) return null
  if (isAbortError(error)) return false
  // A provider error says itself whether asking again may work.
  if (APICallError.isInstance(error)) return error.isRetryable
  if ('status' in error && typeof error.status === 'number') {
    return error.status === 408 || error.status === 429 || error.status >= 500
  }
  return null
}

export function describeDiagnosticError(error: unknown): DiagnosticErrorInfo {
  // A retry wrapper answers with its own name and no status; its last error has both.
  const cause = RetryError.isInstance(error) ? error.lastError : error
  if (typeof cause !== 'object' || cause === null) {
    return { errorName: 'UnknownError', errorCode: null, retryable: null }
  }
  const value = 'code' in cause ? cause.code : null
  const code =
    typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
      ? String(value)
      : null
  return {
    errorName: cause instanceof Error ? cause.name || 'Error' : 'UnknownError',
    errorCode: code,
    retryable: isRetryableError(cause)
  }
}

export type DiagnosticErrorDetails = DiagnosticErrorInfo & {
  message: string | null
  stack: string | null
}

const MAX_MESSAGE_LENGTH = 500
const MAX_RESPONSE_BODY_LENGTH = 200
const MAX_CAUSE_DEPTH = 4
const MAX_STACK_LINES = 25
const MAX_STACK_LENGTH = 4000

/**
 * AI SDK prompt/input validation errors can quote user prompts or design content verbatim.
 * Keep API/provider transport errors (`AI_APICallError`, network failures) scrubbed instead of
 * dropping their message completely, so users can still see why a request failed.
 */
export function mayQuoteContent(error: Error): boolean {
  if (error.name === 'AI_APICallError') return false
  return error.name.startsWith('AI_') || 'requestBodyValues' in error
}

/**
 * Errors the engine raises on its own bugs, such as `x.map is not a function`. Their messages
 * name code, not content, unlike the errors a tool throws on purpose, which quote its input.
 */
export function isInternalError(error: unknown): error is Error {
  return (
    error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError
  )
}

function extractPlainMessage(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (typeof value !== 'object' || value === null) return null
  const record = value as { message?: unknown; error?: unknown; statusText?: unknown }
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim()
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim()
  if (typeof record.statusText === 'string' && record.statusText.trim()) {
    return record.statusText.trim()
  }
  return null
}

function collectCauseChain(error: Error): string[] {
  const causes: string[] = []
  let current: unknown = error.cause
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current !== undefined && current !== null; depth++) {
    if (current instanceof Error) {
      if (mayQuoteContent(current)) {
        causes.push(current.name || 'Error')
      } else {
        const msg = current.message.trim()
        causes.push(msg ? `${current.name || 'Error'}: ${msg}` : current.name || 'Error')
      }
      current = current.cause
    } else {
      const text = extractPlainMessage(current)
      if (text) causes.push(text)
      break
    }
  }
  return causes
}

function extractResponseSnippet(error: Error): string | null {
  if (!APICallError.isInstance(error) || !error.responseBody) return null
  const scrubbed = scrubDiagnosticText(error.responseBody).replace(/\s+/g, ' ').trim()
  if (!scrubbed || !/[\p{L}\p{N}]/u.test(scrubbed)) return null
  return scrubbed.slice(0, MAX_RESPONSE_BODY_LENGTH)
}

function buildDetailedMessage(error: Error): string | null {
  const parts: string[] = []
  const base = error.message.trim()
  if (base) parts.push(base)
  const causes = collectCauseChain(error)
  if (causes.length > 0) parts.push(`cause: ${causes.join(' -> ')}`)
  const response = extractResponseSnippet(error)
  if (response) parts.push(`response: ${response}`)
  return parts.length > 0 ? storedMessage(parts.join(' | ')) : null
}

/**
 * The metadata of `describeDiagnosticError`, plus the scrubbed message (including cause chain
 * and provider response snippet) and stack of a failure, bounded in length.
 */
export function diagnosticErrorDetails(error: unknown): DiagnosticErrorDetails {
  const cause = RetryError.isInstance(error) ? error.lastError : error
  const info = describeDiagnosticError(cause)
  if (!(cause instanceof Error) || cause instanceof RequestError) {
    const plain = extractPlainMessage(cause)
    return {
      ...info,
      message: plain ? storedMessage(plain) : null,
      stack: null
    }
  }
  if (!mayQuoteContent(cause)) {
    return {
      ...info,
      message: buildDetailedMessage(cause),
      stack: cause.stack ? storedStack(cause.stack) : null
    }
  }
  const stack = cause.message ? cause.stack?.replaceAll(cause.message, REDACTED) : cause.stack
  return { ...info, message: null, stack: stack ? storedStack(stack) : null }
}

function storedMessage(message: string): string | null {
  return scrubDiagnosticText(message).slice(0, MAX_MESSAGE_LENGTH) || null
}

function storedStack(stack: string): string {
  const lines = scrubDiagnosticText(stack).split('\n').slice(0, MAX_STACK_LINES)
  return lines.join('\n').slice(0, MAX_STACK_LENGTH)
}
