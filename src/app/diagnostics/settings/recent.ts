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

/** `problems` keeps warnings and errors. */
export type DiagnosticsLevelFilter = 'all' | 'problems'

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
  const matching = computed(() => {
    const needle = query.value.trim().toLowerCase()
    return events.value.filter((event) => {
      if (level.value !== 'all' && event.level !== 'warning' && event.level !== 'error') {
        return false
      }
      if (category.value !== 'all' && event.category !== category.value) return false
      if (needle && !formatDiagnosticLogLine(event).toLowerCase().includes(needle)) return false
      return true
    })
  })
  const visible = computed(() => matching.value.slice(0, limit.value).map(summarize))
  const visibleLogLines = computed(() =>
    matching.value.slice(0, limit.value).map((event) => ({
      id: event.id,
      level: event.level,
      text: formatDiagnosticLogLine(event)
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
    visibleLogLines,
    total: computed(() => matching.value.length),
    hasMore,
    showMore,
    level,
    category,
    categories,
    query
  }
}
