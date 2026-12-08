import { pick } from 'es-toolkit'
import * as v from 'valibot'

import { diagnosticErrorDetails, isInternalError } from '../error'
import { recordDiagnostic } from '../recorder'
import { scrubDiagnosticText } from '../scrub'
import { isUsageEnabled } from '../settings'
import type {
  DiagnosticEvent,
  DiagnosticEventInput,
  DiagnosticLevel,
  DiagnosticValue
} from '../types'
import { tokenUsageSchema } from './schema'

const modelStepSchema = v.object({
  provider: v.string(),
  model: v.string(),
  ...tokenUsageSchema.entries
})

const chatCompletedSchema = v.object({ finishReason: v.nullable(v.string()) })
const chatStoppedSchema = v.object({})
const chatFailedSchema = v.object({
  errorName: v.string(),
  errorCode: v.optional(v.nullable(v.string())),
  /** What the provider answered with, which tells a quota from a window or a key. */
  statusCode: v.optional(v.nullable(v.number())),
  /** Whether the provider said the same request may succeed later. */
  retryable: v.optional(v.nullable(v.boolean())),
  message: v.optional(v.nullable(v.string())),
  stack: v.optional(v.nullable(v.string()))
})
const toolCompletedSchema = v.object({
  tool: v.string(),
  durationMs: v.number(),
  mutates: v.boolean(),
  failed: v.boolean(),
  errorName: v.optional(v.string()),
  message: v.optional(v.nullable(v.string())),
  stack: v.optional(v.nullable(v.string()))
})

export type AIDiagnosticContext = Pick<DiagnosticEvent, 'sessionId' | 'runId'>

function recordAIEvent(
  name:
    | 'model.step.completed'
    | 'chat.completed'
    | 'chat.stopped'
    | 'chat.failed'
    | 'tool.completed',
  attributes: Record<string, DiagnosticValue>,
  schema: v.GenericSchema,
  context: AIDiagnosticContext = {},
  level: DiagnosticLevel = name === 'chat.failed' ? 'error' : 'info'
): void {
  const parsed = v.safeParse(schema, attributes)
  if (!parsed.success) {
    console.warn(`[Diagnostics] Invalid AI event: ${name}`)
    return
  }
  if (name === 'model.step.completed' && !isUsageEnabled()) return
  const output = parsed.output as Record<string, DiagnosticValue>
  recordDiagnostic({
    ...context,
    category: 'ai',
    level,
    name,
    attributes: output
  } satisfies DiagnosticEventInput)
}

export function recordModelStepCompleted(
  input: v.InferOutput<typeof modelStepSchema>,
  context?: AIDiagnosticContext
): void {
  recordAIEvent('model.step.completed', input, modelStepSchema, context)
}

export function recordChatCompleted(
  input: v.InferOutput<typeof chatCompletedSchema>,
  context?: AIDiagnosticContext
): void {
  recordAIEvent('chat.completed', input, chatCompletedSchema, context)
}

/** The person stopped the reply before it finished. */
export function recordChatStopped(context?: AIDiagnosticContext): void {
  recordAIEvent('chat.stopped', {}, chatStoppedSchema, context)
}

export function recordChatFailed(
  input: v.InferOutput<typeof chatFailedSchema>,
  context?: AIDiagnosticContext
): void {
  recordAIEvent('chat.failed', input, chatFailedSchema, context)
}

type ToolOutcome = { level: DiagnosticLevel; details: Record<string, DiagnosticValue> }

const MAX_TOOL_ERROR_MESSAGE_LENGTH = 500

function scrubToolMessage(value: string | null | undefined): string | null {
  if (!value) return null
  const scrubbed = scrubDiagnosticText(value).trim()
  return scrubbed ? scrubbed.slice(0, MAX_TOOL_ERROR_MESSAGE_LENGTH) : null
}

/**
 * A failed call is a warning for recoverable tool/model errors, and an error for internal engine
 * bugs (`TypeError`, `ReferenceError`, `RangeError`). Both keep a scrubbed error message so
 * local diagnostics always show why a tool failed.
 */
function toolOutcome(
  failed: boolean,
  cause: unknown,
  errorMessage?: string | null
): ToolOutcome {
  if (!failed) return { level: 'info', details: {} }
  if (isInternalError(cause)) {
    const details = pick(diagnosticErrorDetails(cause), ['errorName', 'message', 'stack'])
    return {
      level: 'error',
      details: {
        ...details,
        message: details.message ?? scrubToolMessage(errorMessage)
      }
    }
  }
  const causeDetails = cause === undefined ? null : diagnosticErrorDetails(cause)
  const message = scrubToolMessage(errorMessage) ?? causeDetails?.message ?? null
  const details: Record<string, DiagnosticValue> = {}
  if (causeDetails?.errorName) details.errorName = causeDetails.errorName
  if (message) details.message = message
  if (causeDetails?.stack) details.stack = causeDetails.stack
  return { level: 'warning', details }
}

export function recordToolCompleted(
  input: Omit<v.InferOutput<typeof toolCompletedSchema>, 'errorName' | 'message' | 'stack'>,
  context?: AIDiagnosticContext,
  cause?: unknown,
  errorMessage?: string | null
): void {
  const { level, details } = toolOutcome(input.failed, cause, errorMessage)
  recordAIEvent('tool.completed', { ...input, ...details }, toolCompletedSchema, context, level)
}
