import { watchThrottled } from '@vueuse/core'
import { watch } from 'vue'

import { toolChangesVersion } from '@/app/ai/tools/changes/store'

import type { HistoryChat } from './types'

type Attachment<TChat extends HistoryChat> = {
  chat: TChat
  conversationId: string
  /** Saves this conversation, whether or not it is the one on screen. */
  save: (wasInterrupted?: boolean) => Promise<void> | void
  replied?: () => void
  stopWatch: () => void
}

/**
 * Owns live subscriptions. A conversation that is not on screen is parked: its reply keeps
 * running and its saves continue, so switching tabs does not end a long task.
 */
export function createHistorySession<TChat extends HistoryChat>(
  reset: (conversationId: string) => Promise<void>
) {
  const attachments = new Map<TChat, Attachment<TChat>>()
  let live: Attachment<TChat> | null = null
  let interrupted = false

  function attach(
    next: TChat,
    conversationId: string,
    save: () => Promise<void> | void,
    replied?: () => void
  ): void {
    const existing = attachments.get(next)
    if (existing) {
      existing.conversationId = conversationId
      existing.save = save
      existing.replied = replied
      live = existing
      return
    }
    const attachment: Attachment<TChat> = {
      chat: next,
      conversationId,
      save,
      replied,
      stopWatch: () => undefined
    }
    const changed = () => {
      void Promise.resolve(attachment.save()).catch(() => undefined)
    }
    const stopMessages = watchThrottled(() => next.messages, changed, {
      deep: true,
      throttle: 500,
      trailing: true
    })
    const stopStatus = watch(
      () => next.status,
      (status, before) => {
        if (next.status === 'submitted' && live?.chat === next) interrupted = false
        changed()
        // A reply stopped by closing the conversation is not one to name it from.
        if (status === 'ready' && before === 'streaming' && live?.chat === next && !interrupted)
          attachment.replied?.()
      }
    )
    // Change previews render after their message settles; save them when they arrive.
    const stopChanges = watchThrottled(toolChangesVersion, changed, {
      throttle: 500,
      trailing: true
    })
    attachment.stopWatch = () => {
      stopMessages()
      stopStatus()
      stopChanges()
    }
    attachments.set(next, attachment)
    live = attachment
  }

  /** Saves the conversation on screen and stops watching it as the active one; it keeps running. */
  async function park(): Promise<void> {
    const current = live
    if (!current) return
    live = null
    try {
      await current.save()
    } catch (error) {
      // A parked conversation that could not save stays the live one, so the next switch retries.
      live = current
      throw error
    }
  }

  /** Stops a conversation's chat and forgets it: another conversation takes its place. */
  async function discard(conversationId: string): Promise<void> {
    const found = [...attachments.values()].filter(
      (attachment) => attachment.conversationId === conversationId
    )
    for (const attachment of found) {
      const wasLive = live === attachment
      if (wasLive) live = null
      const wasRunning =
        attachment.chat.status === 'submitted' || attachment.chat.status === 'streaming'
      interrupted ||= wasRunning
      await attachment.chat.stop()
      // A failed save leaves the conversation attached, so a retry still has its transcript.
      try {
        await attachment.save(wasRunning)
      } catch (error) {
        if (wasLive) live = attachment
        throw error
      }
      attachment.stopWatch()
      attachments.delete(attachment.chat)
      await reset(conversationId)
    }
  }

  /** Stops the conversation on screen; other conversations keep running in their tabs. */
  async function detach(): Promise<void> {
    if (live) await discard(live.conversationId)
  }

  /** Stops one chat the runtime has already replaced, without resetting its conversation. */
  async function release(chat: TChat): Promise<void> {
    const attachment = attachments.get(chat)
    if (!attachment) return
    if (live === attachment) live = null
    await chat.stop().catch(() => undefined)
    attachment.stopWatch()
    attachments.delete(chat)
  }

  /** Stops every reply, for a runtime that is going away. */
  async function detachAll(): Promise<void> {
    const failures: unknown[] = []
    for (const attachment of attachments.values()) {
      const wasLive = live === attachment
      if (wasLive) live = null
      const wasRunning =
        attachment.chat.status === 'submitted' || attachment.chat.status === 'streaming'
      interrupted ||= wasRunning
      await attachment.chat.stop().catch(() => undefined)
      try {
        await attachment.save(wasRunning)
      } catch (error) {
        // The transcript is still only in this chat; a later call tries to save it again.
        if (wasLive) live = attachment
        failures.push(error)
        continue
      }
      attachment.stopWatch()
      attachments.delete(attachment.chat)
      await reset(attachment.conversationId)
    }
    if (failures.length > 0) throw failures[0]
  }

  return {
    attach,
    park,
    discard,
    detach,
    release,
    detachAll,
    get chat() {
      return live?.chat ?? null
    },
    get interrupted() {
      return interrupted || live?.chat.status === 'submitted' || live?.chat.status === 'streaming'
    },
    restoreInterrupted(value: boolean) {
      interrupted = value
    }
  }
}
