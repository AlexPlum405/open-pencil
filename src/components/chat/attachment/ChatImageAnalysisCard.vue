<script setup lang="ts">
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ImageAnalysisRecord } from '@/app/ai/attachment/image/findings'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import { collapsibleContentMotion } from '@/theme/collapsible/collapsible'

const { record, defaultOpen = false } = defineProps<{
  record: ImageAnalysisRecord
  defaultOpen?: boolean
}>()

const ai = useMessages('ai')
const open = ref(defaultOpen)
const userToggled = ref(false)

watch(
  () => defaultOpen,
  (next) => {
    if (!userToggled.value) open.value = next
  }
)

function onOpenChange(value: boolean): void {
  open.value = value
  userToggled.value = true
}
</script>

<template>
  <CollapsibleRoot
    :open="open"
    data-slot="chat-image-analysis"
    class="w-full min-w-0 rounded-xl border border-(--chat-chip-border) bg-(--chat-chip-bg)/70"
    @update:open="onOpenChange"
  >
    <CollapsibleTrigger
      class="group/analysis flex w-full cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-start text-2xs text-muted transition-colors hover:bg-hover/60 hover:text-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-panel-focus"
    >
      <icon-ph-eye class="size-3.5 shrink-0 text-primary/80" aria-hidden="true" />
      <span class="font-medium text-surface/90">{{ ai.imageAnalysisHeading }}</span>
      <span class="min-w-0 flex-1 truncate text-3xs text-muted">
        {{ ai.imageAnalysisSummary({ model: record.model, seconds: record.durationSeconds }) }}
      </span>
      <icon-ph-caret-down
        class="size-3 shrink-0 text-muted/80 transition-transform duration-150 motion-reduce:transition-none [[data-state=open]>&]:rotate-180"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
    <CollapsibleContent :class="collapsibleContentMotion">
      <div
        class="border-t border-(--chat-chip-border)/70 px-3 py-2 text-2xs leading-relaxed text-muted [&_.markdown-content]:text-muted"
      >
        <ChatMarkdown :content="record.findings" mode="static" />
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
