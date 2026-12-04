import { beforeEach, describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { createAppLogTools } from '@/app/ai/diagnostics/logs-tool'
import {
  diagnostics,
  formatDiagnosticLogLine,
  queryDiagnosticLogs,
  recordDocumentFailure
} from '@/app/diagnostics'

describe('application log formatting and AI read_app_logs tool', () => {
  beforeEach(async () => {
    await diagnostics.clear()
  })

  test('formats autosave failure into backend-style log line and exposes it to read_app_logs', async () => {
    recordDocumentFailure({
      operation: 'autosave',
      format: 'fig',
      documentName: 'Linear',
      errorName: 'Error',
      errorCode: null,
      errorMessage: 'Missing instance geometry address for 2102584127:781 under 2102584127:771',
      retryable: true
    })

    const stored = await diagnostics.list()
    expect(stored.length).toBe(1)
    const formatted = formatDiagnosticLogLine(stored[0])
    expect(formatted).toContain('[ERROR]')
    expect(formatted).toContain('[document]')
    expect(formatted).toContain('operation=autosave')
    expect(formatted).toContain('documentName=Linear')
    expect(formatted).toContain('Missing instance geometry address')

    const tools = createAppLogTools()
    const execute = expectDefined(tools.read_app_logs.execute, 'read_app_logs.execute')
    const result = await execute(
      { level: 'error', category: 'document', query: 'Linear', limit: 10 },
      { toolCallId: 'log-1', messages: [] }
    )
    expect(result.totalMatched).toBe(1)
    expect(result.lines[0]).toContain('Missing instance geometry address')
  })

  test('filters logs by level, category, and keyword', async () => {
    recordDocumentFailure({
      operation: 'save',
      format: 'fig',
      documentName: 'Dashboard',
      errorName: 'Error',
      errorCode: null,
      errorMessage: 'Disk full',
      retryable: false
    })

    const events = await diagnostics.list()
    expect(queryDiagnosticLogs(events, { query: 'disk full' }).totalMatched).toBe(1)
    expect(queryDiagnosticLogs(events, { query: 'nonexistent' }).totalMatched).toBe(0)
    expect(queryDiagnosticLogs(events, { category: 'ai' }).totalMatched).toBe(0)
  })
})
