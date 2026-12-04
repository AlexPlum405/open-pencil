<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ProcessTraceSummary } from '@/app/ai/chat/process-trace'
import { chatToolGroupTheme } from '@/components/chat/tool/ui'
import AppBadge from '@/components/ui/feedback/AppBadge.vue'
import { collapsibleContentMotion } from '@/theme/collapsible/collapsible'

const { summary } = defineProps<{
  summary: ProcessTraceSummary
}>()

const ai = useMessages('ai')
const toolGroupUI = chatToolGroupTheme()
const open = ref(false)

const detailParts = computed(() => {
  const items: string[] = []
  if (summary.thoughts > 0) {
    items.push(ai.value.processSummaryThoughts({ count: summary.thoughts }))
  }
  if (summary.tools > 0) {
    items.push(ai.value.processSummaryTools({ count: summary.tools }))
  }
  if (summary.subagents > 0) {
    items.push(ai.value.processSummarySubagents({ count: summary.subagents }))
  }
  return items.join(' · ')
})
</script>

<template>
  <CollapsibleRoot
    v-model:open="open"
    data-slot="chat-process-summary"
    class="min-w-0 rounded-xl border border-(--chat-chip-border) bg-(--chat-chip-bg)/60"
  >
    <CollapsibleTrigger
      class="flex w-full cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-start text-2xs text-muted transition-colors hover:bg-hover/60 hover:text-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-panel-focus"
    >
      <icon-ph-list-checks class="size-3.5 shrink-0 text-muted/90" aria-hidden="true" />
      <span class="font-medium text-surface/90">{{ ai.processSummaryTitle }}</span>
      <span v-if="detailParts" class="min-w-0 flex-1 truncate text-3xs text-muted">
        {{ detailParts }}
      </span>
      <AppBadge
        v-if="summary.failedTools > 0"
        :ui="{ base: toolGroupUI.failed() }"
        aria-hidden="true"
      >
        {{ ai.toolStepsFailed({ count: summary.failedTools }) }}
      </AppBadge>
      <icon-ph-caret-down
        class="size-3 shrink-0 text-muted/80 transition-transform duration-150 motion-reduce:transition-none [[data-state=open]>&]:rotate-180"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
    <CollapsibleContent :class="collapsibleContentMotion">
      <div class="space-y-2 border-t border-(--chat-chip-border)/70 px-2.5 py-2">
        <slot />
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
