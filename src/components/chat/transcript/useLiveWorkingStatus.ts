import { useIntervalFn } from '@vueuse/core'
import { isReasoningUIPart, isTextUIPart, isToolUIPart } from 'ai'
import type { UIMessage } from 'ai'
import { computed, ref, watch, type Ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { imageAnalysisProgress } from '@/app/ai/attachment/image/progress'
import { toolDisplayName } from '@/app/ai/chat/tool-calls/display'
import { designModelProfile } from '@/app/ai/models/store'

const TICK_MS = 1000

export type LiveWorkingPhase =
  | { kind: 'waiting'; key: 'waiting' }
  | { kind: 'thinking'; key: 'thinking' }
  | { kind: 'writing'; key: 'writing' }
  | { kind: 'tool'; key: string; tool: string }

/**
 * Infers the active work phase from the latest assistant turn so the status indicator reports
 * what the agent is actually doing instead of a generic "Working…" placeholder.
 */
export function detectWorkingPhase(messages: readonly UIMessage[]): LiveWorkingPhase {
  const latest = messages.at(-1)
  if (latest?.role !== 'assistant') return { kind: 'waiting', key: 'waiting' }

  for (let index = latest.parts.length - 1; index >= 0; index -= 1) {
    const part = latest.parts[index]
    if (
      isToolUIPart(part) &&
      (part.state === 'input-streaming' || part.state === 'input-available')
    ) {
      return {
        kind: 'tool',
        key: `tool:${part.toolCallId}`,
        tool: toolDisplayName(part)
      }
    }
  }

  for (let index = latest.parts.length - 1; index >= 0; index -= 1) {
    const part = latest.parts[index]
    if (part.type === 'step-start') continue
    if (isReasoningUIPart(part) && part.state === 'streaming') {
      return { kind: 'thinking', key: 'thinking' }
    }
    if (isTextUIPart(part) && part.state === 'streaming' && part.text.trim().length > 0) {
      return { kind: 'writing', key: 'writing' }
    }
    break
  }

  return { kind: 'waiting', key: 'waiting' }
}

function activeDesignModelLabel(): string {
  const profile = designModelProfile.value
  if (!profile) return ''
  return profile.name.trim() || profile.customModelID.trim() || profile.modelID.trim()
}

export function useLiveWorkingStatus(
  messages: Ref<readonly UIMessage[]>,
  active: Ref<boolean>
): Ref<string> {
  const ai = useMessages('ai')
  const phase = computed(() => detectWorkingPhase(messages.value))
  const startedAt = ref(Date.now())
  const elapsedSeconds = ref(0)

  const syncElapsed = () => {
    elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - startedAt.value) / 1000))
  }

  const { pause, resume } = useIntervalFn(syncElapsed, TICK_MS, { immediate: false })

  watch(
    [active, () => phase.value.key],
    ([isActive]) => {
      if (!isActive) {
        pause()
        elapsedSeconds.value = 0
        return
      }
      startedAt.value = Date.now()
      elapsedSeconds.value = 0
      resume()
    },
    { immediate: true }
  )

  return computed(() => {
    if (imageAnalysisProgress.value) return imageAnalysisProgress.value

    const seconds = elapsedSeconds.value
    const current = phase.value
    if (current.kind === 'tool') {
      return ai.value.chatRunningTool({ tool: current.tool, seconds })
    }
    if (current.kind === 'thinking') {
      return ai.value.chatThinkingPhase({ seconds })
    }
    if (current.kind === 'writing') {
      return ai.value.chatWritingReply({ seconds })
    }
    const model = activeDesignModelLabel()
    if (model) {
      return ai.value.chatWaitingModel({ model, seconds })
    }
    return seconds > 0 ? ai.value.chatWorkingElapsed({ seconds }) : ai.value.chatWorking
  })
}
