import * as v from 'valibot'

import { recordDiagnostic } from '../recorder'
import { scrubDiagnosticText } from '../scrub'
import type { DiagnosticAttributes, DiagnosticEventInput, DiagnosticValue } from '../types'

const MAX_ERROR_MESSAGE_LENGTH = 500

const documentFailureSchema = v.object({
  operation: v.picklist(['open', 'save', 'autosave', 'import', 'export']),
  format: v.picklist(['fig', 'pen', 'svg', 'dom-css', 'unknown']),
  errorName: v.string(),
  errorCode: v.nullable(v.string()),
  retryable: v.nullable(v.boolean()),
  documentName: v.optional(v.string()),
  errorMessage: v.optional(v.string())
})

export function recordDocumentFailure(input: v.InferInput<typeof documentFailureSchema>): void {
  const parsed = v.safeParse(documentFailureSchema, input)
  if (!parsed.success) return
  const attributes: Record<string, DiagnosticValue> = {
    operation: parsed.output.operation,
    format: parsed.output.format,
    errorName: parsed.output.errorName,
    errorCode: parsed.output.errorCode,
    retryable: parsed.output.retryable
  }
  if (parsed.output.documentName) {
    attributes.documentName = scrubDiagnosticText(parsed.output.documentName).slice(0, 120)
  }
  if (parsed.output.errorMessage) {
    attributes.errorMessage = scrubDiagnosticText(parsed.output.errorMessage).slice(
      0,
      MAX_ERROR_MESSAGE_LENGTH
    )
  }
  recordDiagnostic({
    category: 'document',
    level: 'error',
    name: 'document.operation.failed',
    attributes: attributes as DiagnosticAttributes
  } satisfies DiagnosticEventInput)
}
