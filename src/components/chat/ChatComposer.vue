<script setup lang="ts">
import type { CompletionSource } from '@codemirror/autocomplete'
import { refAutoReset } from '@vueuse/core'
import type { ChatStatus } from 'ai'
import { TooltipProvider } from 'reka-ui'
import { computed, useTemplateRef } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { CHAT_COMPOSER_KEYS } from '@/components/chat/composer/keys'
import { useChatEditor } from '@/components/chat/composer/useChatEditor'
import IconButton from '@/components/ui/button/IconButton.vue'
import InputGroup from '@/components/ui/input/InputGroup.vue'

const {
  status,
  disabled = false,
  completions = [],
  takeBack
} = defineProps<{
  status: ChatStatus
  disabled?: boolean
  /** What `@` and `/` offer; read once, when the field mounts. */
  completions?: CompletionSource[]
  /** Messages waiting to be sent, taken back into the field by Up on its first line. */
  takeBack?: () => string | null
}>()
const emit = defineEmits<{
  /** `afterWork` asks, while the agent works, to wait until it has finished (Alt+Enter). */
  submit: [text: string, afterWork: boolean]
  stop: []
  /** Escape while the agent works: stop it and send what is waiting. */
  interrupt: []
  paste: [event: ClipboardEvent]
}>()
const ai = useMessages('ai')
/** The agent is replying; messages written now wait for it, so the field stays open. */
const working = computed(() => status === 'streaming' || status === 'submitted')
const host = useTemplateRef<HTMLDivElement>('host')
const editor = useChatEditor(host, {
  label: () => ai.value.describeChange,
  placeholder: () =>
    working.value
      ? ai.value.queueMessage({ shortcut: formatShortcut(CHAT_COMPOSER_KEYS.followUp) ?? '' })
      : ai.value.describeChange,
  editable: () => !disabled,
  attributes: { 'data-test-id': 'chat-input' },
  completions,
  onSubmit: submit,
  onCancel: () => {
    if (!working.value) return false
    emit('interrupt')
    return true
  },
  onTakeBack: () => takeBack?.() ?? null
})
const { text } = editor
/** Stop while the agent works; once something is typed, Send queues it instead. */
const showStop = computed(() => disabled || (working.value && !text.value.trim()))
const sendLaunched = refAutoReset(false, 380)

function submit(afterWork = false) {
  if (disabled) return
  const message = text.value.trim()
  if (!message) return
  sendLaunched.value = true
  emit('submit', message, afterWork)
  editor.setText('')
}

function handleSubmit(event: Event) {
  event.preventDefault()
  submit()
}

/**
 * Puts back a message that could not be sent, unless something new was typed meanwhile.
 * Returns whether it did.
 */
function restoreDraft(draft: string): boolean {
  if (text.value.trim()) return false
  editor.setText(draft)
  return true
}
defineExpose({
  restoreDraft,
  insert: editor.insert,
  focus: editor.focus
})
</script>
<template>
  <TooltipProvider>
    <!-- The message box rests on the panel as a card, its shadow parting it from the messages. -->
    <div class="shrink-0 px-3 pt-1 pb-3">
      <form class="relative" @submit="handleSubmit" @paste.stop="emit('paste', $event)">
        <InputGroup
          :disabled="disabled"
          :data-working="working || undefined"
          :ui="{ root: 'chat-composer-shell' }"
        >
          <template #edge>
            <div
              v-if="working"
              class="chat-composer-edge pointer-events-none absolute top-0 inset-x-0 h-0.5 w-2/5 rounded-full"
              aria-hidden="true"
            />
          </template>
          <template v-if="$slots.attachment" #attachment><slot name="attachment" /></template>

          <div ref="host" class="min-w-0" @copy.stop @cut.stop />

          <template #leading><slot name="leading" /></template>

          <template #model><slot name="model" /></template>

          <template #actions>
            <IconButton
              v-if="showStop"
              :label="ai.stopGenerating"
              size="sm"
              data-test-id="chat-stop-button"
              class="rounded-lg border border-border/80 bg-panel-secondary text-surface transition-[background-color,transform] duration-150 hover:bg-hover active:scale-[0.94]"
              @click="emit('stop')"
            >
              <icon-ph-stop-fill class="size-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              v-else
              :label="ai.sendMessage"
              size="sm"
              type="submit"
              data-test-id="chat-send-button"
              class="overflow-hidden rounded-lg bg-(--chat-send-bg) text-(--chat-send-fg) transition-[background-color,transform,opacity] duration-150 hover:bg-(--chat-send-hover-bg) hover:text-(--chat-send-fg) active:scale-[0.94] disabled:opacity-35"
              :disabled="!text.trim()"
            >
              <span
                class="um-send-icon"
                :data-launched="sendLaunched || undefined"
                aria-hidden="true"
              >
                <icon-ph-paper-plane-tilt class="size-3.5" />
              </span>
            </IconButton>
          </template>
        </InputGroup>
        <!-- Over the input while files are dragged onto the chat. -->
        <slot name="overlay" />
      </form>
    </div>
  </TooltipProvider>
</template>
