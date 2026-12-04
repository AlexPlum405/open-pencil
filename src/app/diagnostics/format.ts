import type { DiagnosticCategory, DiagnosticEvent, DiagnosticLevel } from './types'

export interface DiagnosticLogQuery {
  level?: DiagnosticLevel | 'all' | 'problems'
  category?: DiagnosticCategory | 'all'
  query?: string
  limit?: number
}

const DEFAULT_LOG_LIMIT = 50
const MAX_LOG_LIMIT = 200

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0')
}

export function formatLogTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  const y = date.getFullYear()
  const m = pad(date.getMonth() + 1)
  const d = pad(date.getDate())
  const hh = pad(date.getHours())
  const mm = pad(date.getMinutes())
  const ss = pad(date.getSeconds())
  const ms = pad(date.getMilliseconds(), 3)
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}.${ms}`
}

function formatAttrValue(value: string | number | boolean | null): string {
  if (value === null) return 'null'
  if (typeof value === 'string') {
    const compact = value.replace(/\s+/g, ' ').trim()
    return compact.includes(' ') ? `"${compact}"` : compact
  }
  return String(value)
}

/** Formats a diagnostic event as a single backend-style application log line. */
export function formatDiagnosticLogLine(event: DiagnosticEvent): string {
  const ts = formatLogTimestamp(event.timestamp)
  const level = event.level.toUpperCase().padEnd(5, ' ')
  const parts: string[] = []
  if (event.durationMs !== undefined) parts.push(`duration=${event.durationMs}ms`)
  for (const [key, value] of Object.entries(event.attributes)) {
    if (key === 'stack' || value === null || value === '') continue
    parts.push(`${key}=${formatAttrValue(value)}`)
  }
  const suffix = parts.length > 0 ? ` — ${parts.join(' ')}` : ''
  return `[${ts}] [${level}] [${event.category}] ${event.name}${suffix}`
}

function matchesLevel(
  eventLevel: DiagnosticLevel,
  filter: DiagnosticLogQuery['level']
): boolean {
  if (!filter || filter === 'all') return true
  if (filter === 'problems') return eventLevel === 'warning' || eventLevel === 'error'
  return eventLevel === filter
}

export function queryDiagnosticLogs(
  events: readonly DiagnosticEvent[],
  filter: DiagnosticLogQuery = {}
): { totalMatched: number; events: DiagnosticEvent[]; lines: string[] } {
  const needle = filter.query?.trim().toLowerCase() ?? ''
  const limit = Math.min(
    MAX_LOG_LIMIT,
    Math.max(1, Math.round(filter.limit ?? DEFAULT_LOG_LIMIT))
  )

  const matched: DiagnosticEvent[] = []
  const lines: string[] = []

  for (const event of events) {
    if (!matchesLevel(event.level, filter.level)) continue
    if (filter.category && filter.category !== 'all' && event.category !== filter.category) {
      continue
    }
    const line = formatDiagnosticLogLine(event)
    if (needle && !line.toLowerCase().includes(needle)) continue
    matched.push(event)
    if (lines.length < limit) lines.push(line)
  }

  return {
    totalMatched: matched.length,
    events: matched.slice(0, limit),
    lines
  }
}
