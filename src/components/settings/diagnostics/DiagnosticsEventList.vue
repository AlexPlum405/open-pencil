<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { summarizeDiagnosticEvent, type DiagnosticCategory } from '@/app/diagnostics'
import { useRecentDiagnostics } from '@/app/diagnostics/settings/recent'
import { useDateFormat } from '@/app/i18n/date'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import { collapsibleContentMotion } from '@/theme/collapsible/collapsible'

const { refreshStats } = defineProps<{ refreshStats: () => Promise<void> }>()
const messages = useMessages('diagnostics')
const common = useMessages('common')
const dates = useDateFormat()

const { visible, visibleLogLines, total, hasMore, showMore, level, category, categories, query } =
  useRecentDiagnostics(
    (event) => summarizeDiagnosticEvent(event, messages.value),
    refreshStats
  )

const viewMode = ref<'cards' | 'stream'>('stream')
const viewModeOptions = computed(() => [
  { value: 'stream', label: messages.value.viewLogStream },
  { value: 'cards', label: messages.value.viewCards }
])
const viewModeModel = computed({
  get: () => viewMode.value,
  set: (value: string) => {
    viewMode.value = value === 'cards' ? 'cards' : 'stream'
  }
})
const logStreamText = computed(() => visibleLogLines.value.map((line) => line.text).join('\n'))

const levelOptions = computed(() => [
  { value: 'all', label: messages.value.filterAll },
  { value: 'problems', label: messages.value.filterProblems }
])
const levelModel = computed({
  get: () => level.value,
  set: (value: string) => {
    level.value = value === 'problems' ? 'problems' : 'all'
  }
})

const CATEGORY_LABELS: Record<DiagnosticCategory, keyof typeof messages.value> = {
  ai: 'categoryAI',
  document: 'categoryDocument',
  renderer: 'categoryRenderer',
  storage: 'categoryStorage',
  sync: 'categorySync',
  mcp: 'categoryMCP',
  recovery: 'categoryRecovery',
  performance: 'categoryPerformance',
  runtime: 'categoryRuntime'
}

function categoryLabel(name: DiagnosticCategory): string {
  const label = messages.value[CATEGORY_LABELS[name]]
  return typeof label === 'string' ? label : name
}

const categoryOptions = computed(() => [
  { value: 'all' as const, label: messages.value.allCategories },
  ...categories.value.map((name) => ({ value: name, label: categoryLabel(name) }))
])
</script>

<template>
  <div class="space-y-2" data-slot="diagnostics-events">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <SegmentedControl
          v-model="levelModel"
          :options="levelOptions"
          :label="messages.filterLevel"
          size="sm"
        />
        <SegmentedControl
          v-model="viewModeModel"
          :options="viewModeOptions"
          :label="messages.viewLogStream"
          size="sm"
        />
      </div>
      <AppSelect
        v-model="category"
        :options="categoryOptions"
        :label="messages.filterCategory"
        :ui="{ trigger: 'w-40' }"
      />
    </div>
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
    <div
      v-if="viewMode === 'stream' && visibleLogLines.length"
      data-slot="diagnostics-log-stream"
      class="max-h-72 overflow-auto rounded-lg border border-border bg-input p-2.5 font-mono text-3xs leading-relaxed select-text"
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
    <SettingsGroup v-else-if="visible.length">
      <CollapsibleRoot v-for="event in visible" :key="event.id" data-slot="diagnostics-event">
        <CollapsibleTrigger
          class="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-start text-2xs hover:bg-hover"
        >
          <span class="flex min-w-0 items-center gap-2">
            <icon-lucide-circle-alert
              v-if="event.level === 'error'"
              class="size-3.5 shrink-0 text-error"
            />
            <icon-lucide-triangle-alert
              v-else-if="event.level === 'warning'"
              class="size-3.5 shrink-0 text-warning"
            />
            <icon-lucide-info v-else class="size-3.5 shrink-0 text-muted" />
            <span class="min-w-0">
              <span class="block truncate text-surface">{{ event.label }}</span>
              <span v-if="event.detail" class="block truncate text-2xs text-muted">{{
                event.detail
              }}</span>
            </span>
          </span>
          <span class="shrink-0 text-muted">{{ dates.format(event.timestamp, 'clock') }}</span>
        </CollapsibleTrigger>
        <CollapsibleContent :class="collapsibleContentMotion">
          <div class="space-y-1.5 px-3 pb-2.5 ps-8.5 font-mono text-2xs text-muted">
            <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              <template v-for="[name, value] in event.fields" :key="name">
                <dt>{{ name }}</dt>
                <dd class="min-w-0 break-words text-surface">{{ value }}</dd>
              </template>
            </dl>
            <pre
              v-if="event.stack"
              class="max-h-48 overflow-auto rounded border border-border bg-input p-2 whitespace-pre"
              >{{ event.stack }}</pre>
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>
    </SettingsGroup>
    <p v-else class="px-1 text-2xs text-muted">{{ messages.noMatchingEvents }}</p>
    <div v-if="hasMore" class="flex items-center justify-between text-2xs text-muted">
      <span>{{ messages.showingEvents({ shown: visible.length, total }) }}</span>
      <AppButton size="xs" color="neutral" variant="ghost" @click="showMore">{{
        messages.showMore
      }}</AppButton>
    </div>
  </div>
</template>
