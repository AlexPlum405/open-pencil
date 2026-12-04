<script setup lang="ts">
import { isReasoningUIPart, isTextUIPart } from 'ai'
import type { UIMessage } from 'ai'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { imageAnalysisForMessage } from '@/app/ai/attachment/image/findings'
import { attachmentsForMessage } from '@/app/ai/attachment/presentation/store'
import type { AttachmentPresentation } from '@/app/ai/attachment/presentation/types'
import { replyCompactions } from '@/app/ai/chat/compaction/marker'
import { undoOf, usageOf, wasStopped } from '@/app/ai/chat/metadata'
import {
  chatProcessCollapse,
  reasoningDisplay as preferredReasoningDisplay,
  tokenUsageDisplay
} from '@/app/ai/chat/preferences'
import { visibleUserMessageText } from '@/app/ai/chat/presentation'
import {
  isProcessGroup,
  resolveEffectiveReasoningDisplay,
  shouldFoldWholeTurn,
  summarizeProcessGroups
} from '@/app/ai/chat/process-trace'
import { SUBAGENT_PART } from '@/app/ai/chat/subagents'
import { groupMessageParts, type MessagePartGroup } from '@/app/ai/chat/tool-calls/display'
import { useCollabIdentity } from '@/app/collab/identity'
import type { ReasoningDisplay } from '@/app/settings/preferences/store'
import ChatAttachmentList from '@/components/chat/attachment/ChatAttachmentList.vue'
import ChatImageAnalysisCard from '@/components/chat/attachment/ChatImageAnalysisCard.vue'
import ChatMarkdown from '@/components/chat/ChatMarkdown.vue'
import ChatReasoning from '@/components/chat/ChatReasoning.vue'
import ChatReferenceText from '@/components/chat/reference/ChatReferenceText.vue'
import ChatSubagentCard from '@/components/chat/subagent/ChatSubagentCard.vue'
import ChatToolCallGroup from '@/components/chat/tool/ChatToolCallGroup.vue'
import ChatCompactionDivider from '@/components/chat/turn/ChatCompactionDivider.vue'
import ChatMessageEditor from '@/components/chat/turn/ChatMessageEditor.vue'
import ChatProcessSummary from '@/components/chat/turn/ChatProcessSummary.vue'
import ChatTurnActions from '@/components/chat/turn/ChatTurnActions.vue'
import PersonAvatar from '@/components/presence/PersonAvatar.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

import { usageParts } from './turn/usage'
import { chatReplyTheme } from './ui'

const {
  message,
  streaming = false,
  presentation,
  canRegenerate = false,
  canRetry = false,
  canEdit = false,
  reasoningDisplay
} = defineProps<{
  message: UIMessage
  streaming?: boolean
  presentation?: { text?: string; attachments?: AttachmentPresentation[] }
  /** The last reply, when the chat is idle. */
  canRegenerate?: boolean
  /** The last message, a request that got no reply, when the chat is idle. */
  canRetry?: boolean
  /** The last user message without attachments, when the chat is idle. */
  canEdit?: boolean
  /** Overrides the reasoning display preference, for a surface that always shows it. */
  reasoningDisplay?: ReasoningDisplay
}>()
const emit = defineEmits<{ regenerate: []; revert: []; restore: []; edit: [text: string] }>()
const editing = ref(false)
const ai = useMessages('ai')
const identity = useCollabIdentity()
const markdownMode = computed(() => (streaming ? 'streaming' : 'static'))
const storedAttachments = attachmentsForMessage(message.id)
const attachments = computed(() => presentation?.attachments ?? storedAttachments.value)
const imageAnalysis = imageAnalysisForMessage(message.id)
const verboseDetails = computed(() => chatProcessCollapse.value === 'verbose')
const effectiveReasoningDisplay = computed(() =>
  resolveEffectiveReasoningDisplay(
    preferredReasoningDisplay.value,
    chatProcessCollapse.value,
    reasoningDisplay
  )
)
const assistantText = computed(() =>
  message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join('')
)
const userText = computed(
  () =>
    presentation?.text ??
    visibleUserMessageText(
      message.id,
      message.parts
        .filter(isTextUIPart)
        .map((p) => p.text)
        .join('')
    )
)

function saveEdit(text: string): void {
  editing.value = false
  emit('edit', text)
}

const lastAssistantTextPartIndex = computed(() =>
  message.parts.findLastIndex((part) => isTextUIPart(part) && part.text.length > 0)
)
const ui = chatReplyTheme()

// The AI SDK updates parts in place and replaces only the message, so copy each part for
// the cards' computed state to see the new values.
const undo = computed(() => undoOf(message))
const usage = computed(() => usageOf(message))
/** With usage shown on hover, the reply's last text shows it on hover, beside the copy button. */
const usageOnHover = computed(() =>
  usage.value && tokenUsageDisplay.value === 'hover' ? usageParts(ai.value, usage.value) : undefined
)
/** Whether the text part at `index` shows the usage in its corner. */
const showsUsage = (index: number) =>
  usageOnHover.value !== undefined && index === lastAssistantTextPartIndex.value
const undoneCalls = computed(() => new Set(undo.value?.undone))
const reverted = computed(
  () =>
    !!undo.value &&
    undo.value.edits.length > 0 &&
    undoneCalls.value.size === undo.value.edits.length
)
const stopped = computed(() => wasStopped(message))
// A request that failed once its reply had started leaves the reply without content.
const empty = computed(() => message.parts.every((part) => part.type === 'step-start'))
/** Compactions between the reply's steps, which the reply draws where they ran. */
const compactions = computed(() => replyCompactions(message))

// Cache shallow clones by part index + observable signature so completed parts keep a stable
// object identity while only the actively mutating streaming tail gets a fresh clone.
interface CachedPart {
  source: UIMessage['parts'][number]
  signature: string
  cloned: UIMessage['parts'][number]
}
let partCache: CachedPart[] = []

function partSignature(part: UIMessage['parts'][number]): string {
  if ('text' in part && typeof part.text === 'string') {
    const state = 'state' in part ? String(part.state ?? '') : ''
    return `${part.type}:${state}:${part.text.length}:${part.text.slice(-16)}`
  }
  if ('state' in part) {
    const errorText = 'errorText' in part ? String(part.errorText ?? '') : ''
    const hasOutput = 'output' in part && part.output !== undefined ? '1' : '0'
    return `${part.type}:${String(part.state ?? '')}:${hasOutput}:${errorText.length}`
  }
  return part.type
}

const groups = computed(() => {
  const nextCache: CachedPart[] = []
  const stableParts = message.parts.map((part, index) => {
    const signature = partSignature(part)
    const prev = partCache[index]
    if (prev && prev.source === part && prev.signature === signature) {
      nextCache.push(prev)
      return prev.cloned
    }
    const cloned = { ...part }
    nextCache.push({ source: part, signature, cloned })
    return cloned
  })
  partCache = nextCache
  return groupMessageParts(
    stableParts,
    compactions.value.map((compaction) => compaction.step)
  )
})

function groupKey(group: MessagePartGroup): string {
  if (group.kind === 'tools') return `tools-${group.parts[0]?.index}`
  return `${group.kind}-${group.index}`
}

const processSummary = computed(() => summarizeProcessGroups(groups.value))
const foldWholeTurn = computed(() =>
  shouldFoldWholeTurn(chatProcessCollapse.value, streaming, processSummary.value)
)
const foldedProcessGroups = computed(() =>
  foldWholeTurn.value ? groups.value.filter(isProcessGroup) : []
)
const visibleGroups = computed(() =>
  foldWholeTurn.value ? groups.value.filter((group) => !isProcessGroup(group)) : groups.value
)
</script>

<template>
  <div
    v-test-id="`chat-message-${message.role}`"
    class="chat-enter group/reply [contain:layout_style]"
    :class="message.role === 'user' ? 'flex justify-end' : ''"
  >
    <div
      class="min-w-0 space-y-2 select-text"
      :class="message.role === 'user' ? 'max-w-[92%]' : 'w-full'"
    >
      <template v-if="message.role === 'assistant'">
        <!-- Editorial full-width reply stream (OpenCode / ZCode style). Reverted replies dim to
             the muted token rather than opacity so text keeps >= 4.5:1 contrast. -->
        <div
          class="@container/reply space-y-2.5 data-[reverted=true]:**:text-muted data-[reverted=true]:[&_img]:opacity-50"
          data-slot="chat-reply-content"
          :data-reverted="reverted"
        >
          <ChatProcessSummary v-if="foldWholeTurn" :summary="processSummary">
            <template v-for="group in foldedProcessGroups" :key="groupKey(group)">
              <ChatToolCallGroup
                v-if="group.kind === 'tools'"
                :parts="group.parts.map(({ part }) => part)"
                :undone="undoneCalls"
              />
              <ChatReasoning
                v-else-if="group.kind === 'part' && isReasoningUIPart(group.part) && group.part.text"
                :text="group.part.text"
                :display="effectiveReasoningDisplay"
                :streaming="false"
                :thinking-label="ai.thinking"
                :reasoning-label="ai.reasoning"
                :elapsed-label="(seconds) => ai.thinkingElapsed({ seconds })"
                :duration-label="(seconds) => ai.thoughtFor({ seconds })"
              />
              <ChatSubagentCard
                v-else-if="group.kind === 'part' && group.part.type === SUBAGENT_PART"
                :part="group.part"
              />
            </template>
          </ChatProcessSummary>
          <template v-for="group in visibleGroups" :key="groupKey(group)">
            <template v-if="group.kind === 'compaction'">
              <!-- Only the latest compaction's request is the one the reply's usage ends on. -->
              <ChatCompactionDivider
                v-if="compactions[group.compaction]"
                :compaction="compactions[group.compaction]"
                :tokens-after="
                  streaming || group.compaction < compactions.length - 1
                    ? null
                    : (usage?.contextTokens ?? null)
                "
              />
            </template>
            <ChatToolCallGroup
              v-else-if="group.kind === 'tools'"
              :parts="group.parts.map(({ part }) => part)"
              :undone="undoneCalls"
              :default-expanded="verboseDetails"
            />

            <!-- Reasoning -->
            <ChatReasoning
              v-else-if="isReasoningUIPart(group.part) && group.part.text"
              :text="group.part.text"
              :display="effectiveReasoningDisplay"
              :streaming="streaming && group.part.state === 'streaming'"
              :thinking-label="ai.thinking"
              :reasoning-label="ai.reasoning"
              :elapsed-label="(seconds) => ai.thinkingElapsed({ seconds })"
              :duration-label="(seconds) => ai.thoughtFor({ seconds })"
            />

            <!-- A subagent the agent started -->
            <ChatSubagentCard v-else-if="group.part.type === SUBAGENT_PART" :part="group.part" />

            <!-- Text (full-width editorial prose stream) -->
            <div
              v-else-if="isTextUIPart(group.part) && group.part.text"
              data-test-id="chat-text-bubble"
              :class="ui.bubble()"
            >
              <ChatMarkdown :content="group.part.text" :mode="markdownMode" />
              <!-- Hover/focus-revealed usage pill at the bottom-end corner. -->
              <div v-if="usageOnHover && showsUsage(group.index)" :class="ui.corner()">
                <span :class="ui.parts()" data-slot="chat-reply-usage">
                  <span class="h-6" aria-hidden="true" />
                  <span
                    v-for="(part, index) in usageOnHover"
                    :key="index"
                    :class="ui.part({ lead: index === 0 })"
                    data-slot="chat-reply-usage-part"
                  >
                    {{ index === 0 ? part : `· ${part}` }}
                  </span>
                </span>
              </div>
            </div>
          </template>
        </div>
        <div v-if="!streaming || assistantText" class="flex min-w-0 items-center gap-1 pt-1">
          <AppCopyButton
            v-if="assistantText"
            :class="ui.copy()"
            class="shrink-0"
            icon
            :value="assistantText"
            :label="ai.copyResponse"
            :copied-label="ai.responseCopied"
          />
          <ChatTurnActions
            v-if="!streaming"
            :message-id="message.id"
            :can-regenerate="canRegenerate"
            :empty="empty"
            :reverted="reverted"
            :stopped="stopped"
            :undone="undoneCalls.size"
            :edits="undo?.edits.length ?? 0"
            :usage="usage"
            @regenerate="emit('regenerate')"
            @revert="emit('revert')"
            @restore="emit('restore')"
          />
        </div>
      </template>

      <!-- User message: refined neutral surface card paired with the user's custom avatar -->
      <template v-else-if="message.role === 'user'">
        <ChatAttachmentList v-if="attachments.length" :attachments="attachments" />
        <ChatMessageEditor
          v-if="editing"
          :text="userText"
          @save="saveEdit"
          @cancel="editing = false"
        />
        <div v-else class="group/request relative flex items-start justify-end gap-2">
          <IconButton
            v-if="canEdit"
            :label="ai.editMessage"
            size="xs"
            class="chat-reveal-on-touch mt-1 shrink-0 opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-hover/request:opacity-100"
            @click="editing = true"
          >
            <icon-ph-pencil-simple class="size-3" />
          </IconButton>
          <div
            data-test-id="chat-text-bubble"
            class="min-w-0 rounded-2xl rounded-ee-md border border-(--chat-user-border) bg-(--chat-user-bg) px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-surface shadow-(--chat-user-shadow)"
          >
            <ChatReferenceText :text="userText" />
          </div>
          <PersonAvatar
            :name="identity.name.value"
            :color="identity.color"
            :image="identity.avatar.value"
            size="sm"
            :bordered="false"
            class="mt-0.5 shrink-0"
          />
        </div>
        <ChatImageAnalysisCard
          v-if="imageAnalysis"
          :record="imageAnalysis"
          :default-open="verboseDetails"
        />
        <div v-if="canRetry && !editing" class="flex justify-end pe-8">
          <AppButton
            size="xs"
            variant="ghost"
            data-test-id="chat-retry"
            @click="emit('regenerate')"
          >
            <template #leading><icon-ph-arrow-clockwise aria-hidden="true" /></template>
            {{ ai.retryRequest }}
          </AppButton>
        </div>
      </template>
    </div>
  </div>
</template>
