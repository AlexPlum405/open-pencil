import type { UIMessage } from 'ai'
import { ref, type Ref } from 'vue'

import { fallbackTitle, snapshotMessages } from './messages'
import type { Conversation, ConversationStore } from './types'

interface PersistenceOptions {
  store: ConversationStore
  current: Ref<Conversation | null>
  messages: Ref<UIMessage[]>
  readOnly: Ref<boolean>
  content(): { messages: UIMessage[]; interrupted: boolean }
  refresh(): Promise<void>
}

/** Captures snapshots before queuing writes; failures remain visible and retryable. */
export function createHistoryPersistence(options: PersistenceOptions) {
  const storageError = ref(false)
  let writes: Promise<void> = Promise.resolve()

  function snapshot(
    conversation: Conversation,
    content: { messages: UIMessage[]; interrupted: boolean }
  ): Conversation | null {
    if (!content.messages.length && conversation.titleSource === 'fallback') return null
    return {
      ...conversation,
      title:
        conversation.titleSource === 'fallback'
          ? fallbackTitle(content.messages)
          : conversation.title,
      updatedAt: new Date().toISOString(),
      interrupted: content.interrupted,
      messages: snapshotMessages(content.messages)
    }
  }

  function enqueue(snapshot: Conversation, select: boolean): Promise<void> {
    writes = writes
      .catch(() => undefined)
      .then(async () => {
        await options.store.write(snapshot)
        if (select) await options.store.select(snapshot.documentId, snapshot.id)
        storageError.value = false
        await options.refresh()
        return undefined
      })
      .catch((error) => {
        storageError.value = true
        throw error
      })
    return writes
  }

  function flush(): Promise<void> {
    const conversation = options.current.value
    if (!conversation || options.readOnly.value) return writes
    const content = options.content()
    const next = snapshot(conversation, content)
    if (!next) return writes
    options.current.value = next
    options.messages.value = content.messages
    return enqueue(next, true)
  }

  /**
   * Saves a conversation that is not on screen, such as a reply still running in another tab.
   * The stored copy is the base, so a title renamed meanwhile is kept.
   */
  async function saveInBackground(
    conversationId: string,
    content: { messages: UIMessage[]; interrupted: boolean },
    fallback?: Conversation,
    select = false
  ): Promise<void> {
    // A conversation that was never written yet is saved from the copy that is open.
    const base = (await options.store.read(conversationId)) ?? fallback
    if (!base) return
    const next = snapshot(base, content)
    if (!next) return
    await enqueue(next, select)
  }

  return { flush, saveInBackground, storageError }
}
