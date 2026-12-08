import * as v from 'valibot'

import { recordDiagnostic } from '../recorder'
import type { DiagnosticEventInput } from '../types'

const mcpFailureSchema = v.object({
  operation: v.picklist(['connect', 'request', 'disconnect']),
  errorName: v.string(),
  errorCode: v.nullable(v.string()),
  retryable: v.nullable(v.boolean()),
  message: v.optional(v.nullable(v.string())),
  stack: v.optional(v.nullable(v.string()))
})

const acpFailureSchema = v.object({
  operation: v.picklist(['start', 'message', 'stop']),
  errorName: v.string(),
  errorCode: v.nullable(v.string()),
  retryable: v.nullable(v.boolean()),
  message: v.optional(v.nullable(v.string())),
  stack: v.optional(v.nullable(v.string()))
})

export function recordMCPConnectionFailure(input: v.InferInput<typeof mcpFailureSchema>): void {
  const parsed = v.safeParse(mcpFailureSchema, input)
  if (!parsed.success) return
  recordDiagnostic({
    category: 'mcp',
    level: 'error',
    name: 'mcp.connection.failed',
    attributes: parsed.output
  } satisfies DiagnosticEventInput)
}

export function recordACPTransportFailure(input: v.InferInput<typeof acpFailureSchema>): void {
  const parsed = v.safeParse(acpFailureSchema, input)
  if (!parsed.success) return
  recordDiagnostic({
    category: 'mcp',
    level: 'error',
    name: 'acp.transport.failed',
    attributes: parsed.output
  } satisfies DiagnosticEventInput)
}
