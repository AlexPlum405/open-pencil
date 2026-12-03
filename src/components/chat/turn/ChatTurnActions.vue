<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ReplyUsage } from '@/app/ai/chat/metadata'
import { tokenUsageDisplay } from '@/app/ai/chat/preferences'
import { turnEdits } from '@/app/ai/reply/turns'
import AppButton from '@/components/ui/button/AppButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

import { chatReplyTheme } from '../ui'
import { usageParts } from './usage'

const {
  messageId,
  canRegenerate = false,
  empty = false,
  reverted = false,
  stopped = false,
  undone = 0,
  edits = 0,
  usage = null
} = defineProps<{
  messageId: string
  canRegenerate?: boolean
  /** The reply failed before any content, so asking again is a retry. */
  empty?: boolean
  /** Every edit of the reply was undone, by Undo or Revert; it stays in the chat, marked. */
  reverted?: boolean
  /** How many of the reply's edits are undone, and how many it made. */
  undone?: number
  edits?: number
  /** The user stopped the reply before it finished. */
  stopped?: boolean
  /** The tokens the reply used, when its backend reported them. */
  usage?: ReplyUsage | null
}>()
const emit = defineEmits<{ regenerate: []; revert: []; restore: [] }>()
const ai = useMessages('ai')

const turn = computed(() => turnEdits(messageId))
const revertable = computed(() => turn.value?.revertable === true)
const restorable = computed(() => turn.value?.restorable === true)
const partlyUndone = computed(() => undone > 0 && undone < edits)
const ui = chatReplyTheme()
/** On hover the usage sits beside the copy button, so a reply with nothing else here leaves no row. */
const inlineUsage = computed(() =>
  usage && tokenUsageDisplay.value === 'always' ? usageParts(ai.value, usage) : null
)
const inlineUsageSummary = computed(() => inlineUsage.value?.join(' · ') ?? '')
</script>

<template>
  <div
    v-if="stopped || partlyUndone || revertable || reverted || canRegenerate || inlineUsage"
    class="flex min-w-0 flex-1 items-center gap-1"
    data-slot="chat-turn-actions"
  >
    <div class="flex shrink-0 items-center gap-0.5">
      <span
        v-if="stopped"
        class="inline-flex items-center gap-1 px-1.5 text-2xs text-muted"
        data-slot="chat-turn-stopped"
      >
        <icon-ph-stop-circle class="size-3" aria-hidden="true" />
        {{ ai.turnStopped }}
      </span>
      <!-- What is undone shows whether or not Redo can still bring it back. -->
      <span
        v-if="partlyUndone"
        class="inline-flex items-center gap-1 px-1.5 text-2xs text-muted"
        data-slot="chat-turn-undone"
      >
        <icon-ph-arrow-u-up-left class="size-3" aria-hidden="true" />
        {{ ai.turnPartlyUndone({ undone, total: edits }) }}
      </span>
      <span
        v-else-if="reverted"
        class="inline-flex items-center gap-1 px-1.5 text-2xs text-muted"
        data-slot="chat-turn-reverted"
      >
        <icon-ph-arrow-u-up-left class="size-3" aria-hidden="true" />
        {{ ai.turnReverted }}
      </span>
      <AppButton
        v-if="restorable"
        size="xs"
        variant="ghost"
        data-test-id="chat-restore-turn"
        @click="emit('restore')"
      >
        <template #leading><icon-ph-arrow-u-up-right aria-hidden="true" /></template>
        {{ ai.restoreTurn }}
      </AppButton>
      <AppButton
        v-if="revertable"
        size="xs"
        variant="ghost"
        data-test-id="chat-revert-turn"
        @click="emit('revert')"
      >
        <template #leading><icon-ph-arrow-u-up-left aria-hidden="true" /></template>
        {{ ai.revertTurn }}
      </AppButton>
      <AppButton
        v-if="canRegenerate"
        size="xs"
        variant="ghost"
        data-test-id="chat-regenerate"
        @click="emit('regenerate')"
      >
        <template #leading><icon-ph-arrow-clockwise aria-hidden="true" /></template>
        {{ empty ? ai.retryRequest : revertable ? ai.revertAndRegenerate : ai.regenerate }}
      </AppButton>
    </div>
    <Tip v-if="inlineUsage" :label="inlineUsageSummary">
      <span :class="ui.usage()" data-slot="chat-turn-usage">
        <span class="truncate">{{ inlineUsageSummary }}</span>
      </span>
    </Tip>
  </div>
</template>
