<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { summarizeDiagnosticEvent, type DiagnosticCategory } from '@/app/diagnostics'
import {
  useRecentDiagnostics,
  type DiagnosticDisplayRow,
  type DiagnosticsLevelFilter
} from '@/app/diagnostics/settings/recent'
import { useDateFormat } from '@/app/i18n/date'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { collapsibleContentMotion } from '@/theme/collapsible/collapsible'

const { refreshStats } = defineProps<{ refreshStats: () => Promise<void> }>()
const messages = useMessages('diagnostics')
const common = useMessages('common')
const dates = useDateFormat()

const {
  visibleRows,
  visibleLogLines,
  counts,
  total,
  hasMore,
  showMore,
  level,
  category,
  categories,
  query
} = useRecentDiagnostics((event) => summarizeDiagnosticEvent(event, messages.value), refreshStats)

const rawMode = ref(false)
const logStreamText = computed(() => visibleLogLines.value.map((line) => line.text).join('\n'))

const levelTabs = computed<
  { value: DiagnosticsLevelFilter; label: string; count: number; tone: 'neutral' | 'error' | 'warning' }[]
>(() => [
  { value: 'all', label: messages.value.filterAll, count: counts.value.all, tone: 'neutral' },
  { value: 'error', label: messages.value.filterErrors, count: counts.value.error, tone: 'error' },
  {
    value: 'warning',
    label: messages.value.filterWarnings,
    count: counts.value.warning,
    tone: 'warning'
  }
])

const CATEGORY_LABELS: Record<DiagnosticCategory, keyof typeof messages.value> = {
  ai: 'categoryAI',
  document: 'categoryDocument',
  renderer: 'categoryRenderer',
  storage: 'categoryStorage',
  sync: 'categorySync',
  mcp: 'categoryMCP',
  recovery: 'categoryRecovery',
  performance: 'categoryPerformance',
  runtime: 'categoryRuntime',
  prototype: 'categoryRuntime'
}

function categoryLabel(name: DiagnosticCategory): string {
  const label = messages.value[CATEGORY_LABELS[name]]
  return typeof label === 'string' ? label : name
}

const categoryOptions = computed(() => [
  { value: 'all' as const, label: messages.value.allCategories },
  ...categories.value.map((name) => ({ value: name, label: categoryLabel(name) }))
])

function formatSingleEventCopy(row: DiagnosticDisplayRow): string {
  const lines = [row.logLine]
  if (row.summary.stack) lines.push(row.summary.stack)
  return lines.join('\n')
}

function failureMessageOf(row: DiagnosticDisplayRow): string | null {
  const found = row.summary.fields.find(([name]) => name === 'message')?.[1]
  return found ?? (row.summary.level !== 'info' ? row.summary.detail : null)
}

function detailFieldsOf(row: DiagnosticDisplayRow): [string, string][] {
  const failureMsg = failureMessageOf(row)
  return row.summary.fields.filter(([name, value]) => !(name === 'message' && value === failureMsg))
}
</script>

<template>
  <div class="space-y-2.5" data-slot="diagnostics-events">
    <!-- Top filter bar: level pills with live counts + category + raw toggle -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1" role="tablist" :aria-label="messages.filterLevel">
        <button
          v-for="tab in levelTabs"
          :key="tab.value"
          type="button"
          role="tab"
          :aria-selected="level === tab.value"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-2xs font-medium transition-colors"
          :class="
            level === tab.value
              ? tab.tone === 'error'
                ? 'border-error/40 bg-error/10 text-error'
                : tab.tone === 'warning'
                  ? 'border-warning/40 bg-warning/10 text-warning'
                  : 'border-border bg-panel-secondary text-surface'
              : 'border-border/70 bg-canvas/50 text-muted hover:bg-hover hover:text-surface'
          "
          @click="level = tab.value"
        >
          <span>{{ tab.label }}</span>
          <span
            class="rounded-full px-1.5 py-0.25 font-mono text-3xs"
            :class="
              tab.tone === 'error' && tab.count > 0
                ? 'bg-error/15 text-error'
                : tab.tone === 'warning' && tab.count > 0
                  ? 'bg-warning/15 text-warning'
                  : 'bg-hover text-muted'
            "
          >
            {{ tab.count }}
          </span>
        </button>
      </div>

      <div class="flex items-center gap-1.5">
        <AppSelect
          v-model="category"
          :options="categoryOptions"
          :label="messages.filterCategory"
          :ui="{ trigger: 'w-32' }"
        />
        <AppButton
          size="xs"
          :variant="rawMode ? 'soft' : 'outline'"
          color="neutral"
          @click="rawMode = !rawMode"
        >
          {{ rawMode ? messages.viewCards : messages.viewLogStream }}
        </AppButton>
      </div>
    </div>

    <!-- Search + quick copy -->
    <div class="flex items-center gap-2">
      <input
        v-model="query"
        type="search"
        :placeholder="messages.searchLogsPlaceholder"
        class="h-7 min-w-0 flex-1 rounded-md border border-border bg-input px-2.5 text-2xs text-surface placeholder:text-muted/70 focus:border-accent focus:outline-none"
      />
      <AppCopyButton
        v-if="visibleLogLines.length"
        size="xs"
        variant="outline"
        :value="logStreamText"
        :label="messages.copyLogLines"
        :copied-label="common.copied"
      />
    </div>

    <!-- Raw app.log text stream -->
    <div
      v-if="rawMode && visibleLogLines.length"
      data-slot="diagnostics-log-stream"
      class="max-h-80 overflow-auto rounded-lg border border-border bg-input p-2.5 font-mono text-3xs leading-relaxed select-text"
    >
      <div
        v-for="line in visibleLogLines"
        :key="line.id"
        class="whitespace-pre-wrap break-all"
        :class="
          line.level === 'error'
            ? 'text-error'
            : line.level === 'warning'
              ? 'text-warning'
              : 'text-surface/90'
        "
      >
        {{ line.text }}
      </div>
    </div>

    <!-- Unified expandable event list (default) -->
    <template v-else-if="visibleRows.length">
      <p class="px-0.5 text-3xs text-muted">{{ messages.clickToInspect }}</p>
      <SettingsGroup>
        <CollapsibleRoot
          v-for="row in visibleRows"
          :key="row.summary.id"
          data-slot="diagnostics-event"
          class="group"
        >
          <CollapsibleTrigger
            class="flex w-full cursor-pointer items-start justify-between gap-2.5 px-3 py-2 text-start text-2xs transition-colors hover:bg-hover"
          >
            <span class="flex min-w-0 flex-1 items-start gap-2">
              <icon-lucide-circle-alert
                v-if="row.summary.level === 'error'"
                class="mt-0.5 size-3.5 shrink-0 text-error"
              />
              <icon-lucide-triangle-alert
                v-else-if="row.summary.level === 'warning'"
                class="mt-0.5 size-3.5 shrink-0 text-warning"
              />
              <icon-lucide-info v-else class="mt-0.5 size-3.5 shrink-0 text-muted" />

              <span class="min-w-0 flex-1 space-y-0.5">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span class="truncate font-medium text-surface">{{ row.summary.label }}</span>
                  <span
                    class="rounded border border-border/80 bg-canvas px-1.5 py-0.25 text-4xs text-muted"
                  >
                    {{ categoryLabel(row.category) }}
                  </span>
                </span>
                <span
                  v-if="row.summary.detail"
                  class="line-clamp-2 block break-words text-2xs"
                  :class="
                    row.summary.level === 'error'
                      ? 'text-error'
                      : row.summary.level === 'warning'
                        ? 'text-warning'
                        : 'text-muted'
                  "
                >
                  {{ row.summary.detail }}
                </span>
              </span>
            </span>

            <span class="flex shrink-0 items-center gap-1.5 pt-0.5 text-3xs text-muted">
              <span class="font-mono">{{ dates.format(row.summary.timestamp, 'clock') }}</span>
              <icon-lucide-chevron-down
                class="size-3.5 transition-transform group-data-[state=open]:rotate-180"
              />
            </span>
          </CollapsibleTrigger>

          <CollapsibleContent :class="collapsibleContentMotion">
            <div class="space-y-2 border-t border-border/50 bg-canvas/40 px-3 py-2.5 ps-8.5 text-2xs">
              <div class="flex items-center justify-between gap-2">
                <span class="text-3xs font-medium text-muted">{{ messages.eventDetails }}</span>
                <AppCopyButton
                  size="xs"
                  variant="ghost"
                  color="neutral"
                  :value="formatSingleEventCopy(row)"
                  :label="messages.copyEvent"
                  :copied-label="common.copied"
                />
              </div>

              <div
                v-if="failureMessageOf(row)"
                class="rounded-md border px-2.5 py-2 font-mono text-2xs whitespace-pre-wrap break-words select-text"
                :class="
                  row.summary.level === 'error'
                    ? 'border-error/35 bg-error/8 text-error'
                    : 'border-warning/35 bg-warning/8 text-warning'
                "
              >
                <div class="mb-0.5 font-sans text-3xs font-medium opacity-80">
                  {{ messages.errorReason }}
                </div>
                {{ failureMessageOf(row) }}
              </div>

              <dl
                v-if="detailFieldsOf(row).length"
                class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-3xs text-muted select-text"
              >
                <template v-for="[name, value] in detailFieldsOf(row)" :key="name">
                  <dt class="text-muted">{{ name }}</dt>
                  <dd class="min-w-0 break-words text-surface">{{ value }}</dd>
                </template>
              </dl>

              <div v-if="row.summary.stack" class="space-y-1">
                <div class="text-3xs font-medium text-muted">{{ messages.stackTrace }}</div>
                <pre
                  class="max-h-48 overflow-auto rounded-md border border-border bg-input p-2 font-mono text-3xs leading-relaxed whitespace-pre select-text text-surface/90"
                  >{{ row.summary.stack }}</pre
                >
              </div>
            </div>
          </CollapsibleContent>
        </CollapsibleRoot>
      </SettingsGroup>
    </template>

    <p v-else class="px-1 text-2xs text-muted">{{ messages.noMatchingEvents }}</p>

    <div v-if="hasMore" class="flex items-center justify-between text-2xs text-muted">
      <span>{{ messages.showingEvents({ shown: visibleRows.length, total }) }}</span>
      <AppButton size="xs" color="neutral" variant="ghost" @click="showMore">{{
        messages.showMore
      }}</AppButton>
    </div>
  </div>
</template>
