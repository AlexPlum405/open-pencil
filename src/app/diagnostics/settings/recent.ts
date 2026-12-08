import { tryOnScopeDispose } from '@vueuse/core'
import { uniq } from 'es-toolkit/array'
import { computed, ref, shallowRef, watch } from 'vue'

import {
  diagnostics,
  formatDiagnosticLogLine,
  type DiagnosticCategory,
  type DiagnosticEvent,
  type DiagnosticEventSummary
} from '@/app/diagnostics'

/** Rows shown at first and added by each "Show more". */
export const DIAGNOSTICS_PAGE_SIZE = 20

/** Level filter tabs shown in Diagnostics settings. */
export type DiagnosticsLevelFilter = 'all' | 'error' | 'warning' | 'problems'

export interface DiagnosticDisplayRow {
  summary: DiagnosticEventSummary
  category: DiagnosticCategory
  logLine: string
}

/**
 * Recently recorded events, newest first, filtered by level and category and shown a page at
 * a time. Only the shown page is summarized, since retention allows thousands of events.
 */
export function useRecentDiagnostics(
  summarize: (event: DiagnosticEvent) => DiagnosticEventSummary,
  refreshStats: () => Promise<void>
) {
  const events = shallowRef<DiagnosticEvent[]>([])
  const level = ref<DiagnosticsLevelFilter>('all')
  const category = ref<DiagnosticCategory | 'all'>('all')
  const query = ref('')
  const limit = ref(DIAGNOSTICS_PAGE_SIZE)

  let version = 0
  let disposed = false

  async function refresh() {
    const request = ++version
    const listed = await diagnostics.list()
    if (!disposed && request === version) events.value = listed
  }

  const categories = computed(() => uniq(events.value.map((event) => event.category)))
  const counts = computed(() => {
    let error = 0
    let warning = 0
    for (const event of events.value) {
      if (event.level === 'error') error++
      else if (event.level === 'warning') warning++
    }
    return { all: events.value.length, error, warning }
  })
  const matching = computed(() => {
    const needle = query.value.trim().toLowerCase()
    return events.value.filter((event) => {
      if (level.value === 'error' && event.level !== 'error') return false
      if (level.value === 'warning' && event.level !== 'warning') return false
      if (level.value === 'problems' && event.level !== 'warning' && event.level !== 'error') {
        return false
      }
      if (category.value !== 'all' && event.category !== category.value) return false
      if (needle) {
        const line = formatDiagnosticLogLine(event).toLowerCase()
        const stack =
          typeof event.attributes.stack === 'string' ? event.attributes.stack.toLowerCase() : ''
        if (!line.includes(needle) && !stack.includes(needle)) return false
      }
      return true
    })
  })
  const visibleRows = computed<DiagnosticDisplayRow[]>(() =>
    matching.value.slice(0, limit.value).map((event) => ({
      summary: summarize(event),
      category: event.category,
      logLine: formatDiagnosticLogLine(event)
    }))
  )
  const visible = computed(() => visibleRows.value.map((row) => row.summary))
  const visibleLogLines = computed(() =>
    visibleRows.value.map((row) => ({
      id: row.summary.id,
      level: row.summary.level,
      text: row.logLine
    }))
  )
  const hasMore = computed(() => matching.value.length > limit.value)

  function showMore(): void {
    limit.value += DIAGNOSTICS_PAGE_SIZE
  }

  // A new filter starts from the first page.
  watch([level, category, query], () => {
    limit.value = DIAGNOSTICS_PAGE_SIZE
  })

  const unsubscribe = diagnostics.subscribe(() => {
    void refresh()
    void refreshStats()
  })

  tryOnScopeDispose(() => {
    disposed = true
    unsubscribe()
  })

  // Events recorded before the panel opened count too.
  void refresh()
  void refreshStats()

  return {
    visible,
    visibleRows,
    visibleLogLines,
    counts,
    total: computed(() => matching.value.length),
    hasMore,
    showMore,
    level,
    category,
    categories,
    query
  }
}
