import { markRaw, type Ref } from 'vue'

import { snapshotNodes } from '@/app/ai/attachment/node/snapshot'
import { setMessageAttachments } from '@/app/ai/attachment/presentation/store'
import { appendSkillContext } from '@/app/ai/chat/context'
import { setVisibleMessageText } from '@/app/ai/chat/presentation'
import { commandsAsText } from '@/app/ai/chat/references/command'
import { mentionedNodes } from '@/app/ai/chat/references/nodes'
import { appendActiveDesignContext } from '@/app/ai/chat/submission/design-context'
import { reportSubmissionError, type SubmissionErrorOptions } from '@/app/ai/chat/submission/errors'
import type { ChatInstance } from '@/app/ai/chat/submission/types'
import { revertTurn } from '@/app/ai/reply/turns'
import { invokedSkill } from '@/app/ai/skills/invoke'
import type { EditorStore } from '@/app/editor/active-store'

interface ResendOptions extends SubmissionErrorOptions {
  chat: Ref<ChatInstance | null>
  ensureChat: () => Promise<ChatInstance | null>
}

export async function prepareResendTurn(
  currentChat: ChatInstance,
  messageId: string,
  trimmed: string,
  editor: EditorStore,
  note: (text: string, messages: ChatInstance['messages']) => { text: string; reports: unknown[] }
) {
  const index = currentChat.messages.findIndex((message) => message.id === messageId)
  const later = currentChat.messages.slice(index + 1)
  if (index === -1 || later.some((message) => message.role === 'user')) return null
  for (const message of later) if (message.role === 'assistant') revertTurn(message.id)
  const noted = note(commandsAsText(trimmed), currentChat.messages.slice(0, index))
  const skill = await invokedSkill(trimmed)
  setVisibleMessageText(messageId, trimmed)
  setMessageAttachments(
    messageId,
    snapshotNodes(editor, messageId, mentionedNodes(editor.graph, trimmed))
  )
  return {
    text: appendActiveDesignContext(appendSkillContext(noted.text, skill), editor),
    reports: noted.reports
  }
}

/**
 * The chat to ask again with. A key or model changed since the chat was made, such as after a
 * failure that sent the user to Settings, makes `ensureChat` rebuild it with the same messages.
 */
export async function chatToResend(
  options: ResendOptions,
  ready: ChatInstance | null
): Promise<ChatInstance | null> {
  if (!ready) return null
  try {
    const current = await options.ensureChat()
    // Another tab or a new message took the chat over while it was being made.
    if (options.chat.value !== ready) return null
    if (current && current !== ready) options.chat.value = markRaw(current)
    return current
  } catch (error) {
    reportSubmissionError(options, error)
    return null
  }
}
