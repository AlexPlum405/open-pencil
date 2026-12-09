import { tool } from 'ai'
import { z } from 'zod'

import { diagnostics, isDiagnosticsEnabled, queryDiagnosticLogs } from '@/app/diagnostics'

export const APP_LOG_TOOL_NAMES: readonly string[] = ['read_app_logs']

const CATEGORIES = [
  'all',
  'ai',
  'document',
  'renderer',
  'storage',
  'sync',
  'mcp',
  'recovery',
  'performance',
  'runtime',
  'prototype'
] as const

const LEVELS = ['all', 'problems', 'error', 'warning', 'info', 'debug'] as const

export function createAppLogTools() {
  return {
    read_app_logs: tool({
      description:
        'Read recent OpenPencil application logs (autosave/save errors, runtime exceptions, HTML Prototype Player console/errors under category="prototype", AI tool outcomes, storage/network failures). Call this whenever the user reports a save error, blank canvas, unclickable prototype, or wants to diagnose what went wrong.',
      inputSchema: z.object({
        level: z
          .enum(LEVELS)
          .optional()
          .describe('Filter by severity: all, problems (warning+error), error, warning, info, debug'),
        category: z
          .enum(CATEGORIES)
          .optional()
          .describe('Filter by subsystem category (e.g. document, ai, runtime, renderer, storage)'),
        query: z
          .string()
          .optional()
          .describe('Case-insensitive keyword filter matched against formatted log lines'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Maximum number of newest matching log lines to return (default 30)')
      }),
      execute: async ({ level = 'all', category = 'all', query, limit = 30 }) => {
        const events = await diagnostics.list()
        const result = queryDiagnosticLogs(events, {
          level,
          category,
          query,
          limit
        })
        return {
          loggingEnabled: isDiagnosticsEnabled(),
          totalStored: events.length,
          totalMatched: result.totalMatched,
          lines: result.lines
        }
      }
    })
  }
}
