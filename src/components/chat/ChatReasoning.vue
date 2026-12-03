<script setup lang="ts">
import { useIntervalFn, useTimeoutFn } from '@vueuse/core'
import { CollapsibleContent, CollapsibleRoot, CollapsibleTrigger } from 'reka-ui'
import { computed, ref, watch } from 'vue'

import type { ReasoningDisplay } from '@/app/settings/preferences/store'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import AppLoader from '@/components/ui/feedback/AppLoader.vue'
import { collapsibleContentMotion } from '@/theme/collapsible/collapsible'

/** Tick cadence for the live reasoning timer while streaming. */
const ELAPSED_TICK_MS = 100
/** Delay before auto-collapsing a `while-thinking` block once reasoning completes. */
const AUTO_COLLAPSE_DELAY_MS = 1_000

const {
  display = 'collapsed',
  text,
  streaming = false,
  thinkingLabel,
  reasoningLabel,
  elapsedLabel,
  durationLabel
} = defineProps<{
  display?: ReasoningDisplay
  text: string
  streaming?: boolean
  thinkingLabel: string
  reasoningLabel: string
  /** Formats live elapsed seconds while streaming (e.g. "Thinking · 2.4s"). */
  elapsedLabel?: (seconds: string) => string
  /** Formats the duration measured while this block streamed; restored history has none. */
  durationLabel?: (seconds: number) => string
}>()

const open = ref(display === 'expanded' || (display === 'while-thinking' && streaming))
const userChangedOpen = ref(false)
const markdownMode = computed(() => (streaming ? 'streaming' : 'static'))
const startedAt = ref<number | null>(streaming ? performance.now() : null)
const liveElapsedMs = ref(0)
const durationSeconds = ref<number | null>(null)

const { pause: pauseTimer, resume: resumeTimer } = useIntervalFn(
  () => {
    if (startedAt.value !== null) {
      liveElapsedMs.value = Math.max(0, performance.now() - startedAt.value)
    }
  },
  ELAPSED_TICK_MS,
  { immediate: streaming }
)

const streamingTitle = computed(() => {
  if (!elapsedLabel || liveElapsedMs.value < ELAPSED_TICK_MS) return thinkingLabel
  return elapsedLabel((liveElapsedMs.value / 1_000).toFixed(1))
})

const finishedLabel = computed(() =>
  durationSeconds.value !== null && durationLabel
    ? durationLabel(durationSeconds.value)
    : reasoningLabel
)

/** Latest non-empty line shown subtly underneath when streaming and collapsed. */
const latestLine = computed(() => {
  if (!streaming || open.value || !text) return ''
  let end = text.length
  while (end > 0) {
    const start = text.lastIndexOf('\n', end - 1)
    const slice = text.slice(start + 1, end)
    const cleaned = slice.replace(/^[#>*\-\s`]+/u, '').trim()
    if (cleaned) return cleaned
    if (start === -1) break
    end = start
  }
  return ''
})

const { start: scheduleClose, stop: cancelClose } = useTimeoutFn(
  () => {
    if (display === 'while-thinking' && !streaming && !userChangedOpen.value) open.value = false
  },
  AUTO_COLLAPSE_DELAY_MS,
  { immediate: false }
)

watch(
  () => streaming,
  (isStreaming, wasStreaming) => {
    if (isStreaming) {
      startedAt.value ??= performance.now()
      resumeTimer()
    } else {
      pauseTimer()
      if (wasStreaming && startedAt.value !== null) {
        durationSeconds.value = Math.max(
          1,
          Math.round((performance.now() - startedAt.value) / 1_000)
        )
      }
    }
    cancelClose()
    if (userChangedOpen.value) return
    if (isStreaming) {
      open.value = display !== 'collapsed'
    } else if (wasStreaming && display === 'while-thinking') {
      scheduleClose()
    }
  }
)

watch(
  () => display,
  () => {
    cancelClose()
    if (!userChangedOpen.value)
      open.value = display === 'expanded' || (display === 'while-thinking' && streaming)
  }
)

function updateOpen(value: boolean): void {
  open.value = value
  userChangedOpen.value = true
  cancelClose()
}
</script>

<template>
  <CollapsibleRoot :open="open" class="min-w-0" @update:open="updateOpen">
    <CollapsibleTrigger
      data-slot="chat-reasoning-trigger"
      :data-streaming="streaming || undefined"
      class="group/reason flex w-full cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-1 text-start text-2xs text-muted transition-colors hover:bg-hover/60 hover:text-surface focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-panel-focus"
    >
      <span class="relative flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
        <AppLoader v-if="streaming" variant="dot-field" size="sm" class="text-primary" />
        <icon-ph-sparkle
          v-else
          class="size-3.5 text-muted transition-colors group-hover/reason:text-surface"
        />
      </span>
      <span class="min-w-0 flex-1 truncate font-medium" :class="streaming && 'chat-shimmer-text'">
        {{ streaming ? streamingTitle : finishedLabel }}
      </span>
      <icon-ph-caret-right
        data-direction="reading"
        class="size-3 shrink-0 text-muted/80 transition-transform duration-150 motion-reduce:transition-none [[data-state=open]>&]:rotate-90"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
    <p
      v-if="latestLine"
      class="ms-2 truncate border-s border-(--chat-timeline-rail) ps-3 py-0.5 text-3xs text-muted/80"
    >
      {{ latestLine }}
    </p>
    <CollapsibleContent data-slot="chat-reasoning-content" :class="collapsibleContentMotion">
      <div
        class="ms-2 mt-1 border-s border-(--chat-timeline-rail) ps-3 py-0.5 text-2xs leading-relaxed text-muted [&_.markdown-content]:text-muted"
      >
        <ChatMarkdown :content="text" :mode="markdownMode" :highlight-code="false" />
      </div>
    </CollapsibleContent>
  </CollapsibleRoot>
</template>
