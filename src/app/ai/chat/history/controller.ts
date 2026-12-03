import type { UIMessage } from 'ai'
import { omit } from 'es-toolkit'
import { computed, ref, shallowRef } from 'vue'

import { createMutex } from '@open-pencil/std/async'

import { chatDocumentId, resolveChatDocumentId, type ChatDocumentEditor } from './document'
import { createConversationStore } from './idb'
import { restoreMessages } from './messages'
import { createHistoryPersistence } from './persistence'
import { createHistorySession } from './session'
import type {
  AgentSessionRef,
  Conversation,
  ConversationMeta,
  ConversationStore,
  HistoryChat,
  HistoryRuntime
} from './types'

/** Coordinates document ownership and serialized public conversation actions. */
export function createConversationHistory<TChat extends HistoryChat>(
  runtime: HistoryRuntime<TChat>,
  store: ConversationStore = createConversationStore()
) {
  const current = shallowRef<Conversation | null>(null)
  const messages = shallowRef<UIMessage[]>([])
  const conversations = ref<ConversationMeta[]>([])
  const readOnly = ref(false)
  /** The live chat's agent could not continue the saved session, so that chat takes no more. */
  const chatEnded = ref(false)
  const busy = ref(false)
  let ownerRecoveryId: string | null = null
  // Weak, so the history does not keep a closed document's editor alive.
  let owner: WeakRef<ChatDocumentEditor> | null = null
  const operations = createMutex()
  let disposed = false
  let disposal: Promise<void> | null = null
  /** Replies that keep running while another conversation is on screen. */
  const parked = new Map<string, { chat: TChat; editor: ChatDocumentEditor }>()
  const session = createHistorySession<TChat>((id) => runtime.resetChat(id))
  const { flush, saveInBackground, storageError } = createHistoryPersistence({
    store,
    current,
    messages,
    readOnly,
    refresh,
    content: () => {
      const id = current.value?.id
      return {
        messages: session.chat?.messages ?? messages.value,
        interrupted:
          Boolean(id && runtime.interrupted?.(id)) ||
          session.chat?.status === 'submitted' ||
          session.chat?.status === 'streaming'
      }
    }
  })

  function serialize<T>(run: () => Promise<T>): Promise<T> {
    return operations.run(async () => {
      busy.value = true
      try {
        return await run()
      } finally {
        busy.value = false
      }
    })
  }

  async function refresh() {
    conversations.value = await store.list()
  }
  function detach() {
    chatEnded.value = false
    // The conversation on screen keeps what its chat wrote, even if saving it fails.
    const chat = session.chat
    if (chat && !readOnly.value) messages.value = chat.messages
    return session.detach()
  }

  /** Saves a conversation as it runs, whether or not it is the one on screen. */
  function saveFor(
    chat: TChat,
    conversation: Conversation
  ): (wasInterrupted?: boolean) => Promise<void> {
    return async (wasInterrupted?: boolean) => {
      const id = conversation.id
      const interrupted =
        wasInterrupted === true ||
        Boolean(runtime.interrupted?.(id)) ||
        chat.status === 'submitted' ||
        chat.status === 'streaming'
      if (current.value?.id === id && current.value.interrupted !== interrupted) {
        current.value = { ...current.value, interrupted }
        session.restoreInterrupted(interrupted)
      }
      // The open copy carries changes made since attaching, such as its agent session.
      const active = current.value?.id === id
      const base = (active ? current.value : null) ?? conversation
      await saveInBackground(id, { messages: chat.messages, interrupted }, base, active)
    }
  }

  /**
   * Keeps the chat on screen running after another conversation replaces it, so a long reply
   * survives switching tabs or opening another conversation.
   */
  async function parkCurrent(): Promise<void> {
    // An agent chat owns a process and its document's tools; only a direct chat runs in the
    // background safely, while another document is on screen.
    if (runtime.backend() !== 'direct') {
      await detach()
      return
    }
    const chat = session.chat
    const conversation = current.value
    if (chat && conversation && !readOnly.value) {
      // The editor that owns the conversation, not the one that replaced it a moment ago.
      parked.set(conversation.id, { chat, editor: owner?.deref() ?? runtime.getEditor() })
      // The draft stays on screen if saving it fails, with what the chat already wrote.
      messages.value = chat.messages
    }
    await session.park()
  }

  /** A parked chat this editor still owns, ready to show again; one from a closed tab is stopped. */
  async function takeParked(conversationId: string): Promise<TChat | null> {
    const entry = parked.get(conversationId)
    if (!entry) return null
    parked.delete(conversationId)
    if (entry.editor === runtime.getEditor()) return entry.chat
    await session.release(entry.chat)
    return null
  }

  /** Watches a chat for the conversation it runs, so every change of it is saved. */
  function watchChat(chat: TChat, conversation: Conversation): void {
    session.attach(
      chat,
      conversation.id,
      saveFor(chat, conversation),
      () => void nameConversation()
    )
  }

  async function activate(conversation: Conversation, liveChat?: TChat | null) {
    const editor = runtime.getEditor()
    owner = new WeakRef(editor)
    ownerRecoveryId = editor.getRecoveryId()
    readOnly.value = conversation.documentId !== chatDocumentId(editor)
    current.value = conversation
    messages.value = restoreMessages(conversation.messages)
    if (conversation.messages.length || conversation.titleSource !== 'fallback') {
      await store.select(conversation.documentId, conversation.id)
    }
    if (liveChat) {
      // The reply kept running while this conversation was away: show it as it is now.
      const interrupted =
        Boolean(runtime.interrupted?.(conversation.id)) ||
        liveChat.status === 'submitted' ||
        liveChat.status === 'streaming'
      if (conversation.interrupted !== interrupted) {
        current.value = { ...conversation, interrupted }
      }
      session.restoreInterrupted(interrupted)
      watchChat(liveChat, conversation)
    }
  }

  async function createDraft() {
    const editor = runtime.getEditor()
    const now = new Date().toISOString()
    await activate({
      id: crypto.randomUUID(),
      documentId: await resolveChatDocumentId(editor, store),
      documentName: editor.state.documentName,
      title: '',
      titleSource: 'fallback',
      createdAt: now,
      updatedAt: now,
      profileId: runtime.profileId(),
      backend: runtime.backend(),
      interrupted: false,
      messages: []
    })
    await refresh()
  }

  function hasConversationContent(conversation: Conversation): boolean {
    return (
      (session.chat?.messages.length ?? 0) > 0 ||
      conversation.messages.length > 0 ||
      conversation.titleSource !== 'fallback'
    )
  }

  function isIdentityChange(editor: ChatDocumentEditor, documentId: string) {
    return (
      owner?.deref() === editor &&
      ownerRecoveryId === editor.getRecoveryId() &&
      current.value !== null &&
      !readOnly.value &&
      current.value.documentId !== documentId &&
      hasConversationContent(current.value)
    )
  }

  async function reassignDocument(editor: ChatDocumentEditor, documentId: string) {
    if (!current.value) return
    await flush()
    await store.reassignDocument(current.value.documentId, documentId, editor.state.documentName)
    current.value = { ...current.value, documentId, documentName: editor.state.documentName }
    await refresh()
  }

  async function loadDocument() {
    const editor = runtime.getEditor()
    const documentId = await resolveChatDocumentId(editor, store)
    if (isIdentityChange(editor, documentId)) await reassignDocument(editor, documentId)
    if (current.value?.documentId === documentId) {
      readOnly.value = false
      owner = new WeakRef(editor)
      ownerRecoveryId = editor.getRecoveryId()
      return
    }
    await parkCurrent()
    const id = await store.getSelected(documentId)
    let conversation = id ? await store.read(id) : null
    if (!conversation || conversation.documentId !== documentId) {
      const latest = (await store.list(documentId)).at(0)
      conversation = latest ? await store.read(latest.id) : null
    }
    if (conversation?.documentId === documentId) {
      await activate(conversation, await takeParked(conversation.id))
    } else await createDraft()
    await refresh()
  }

  /** The saved agent session the chat's agent continues, when it is that agent's. */
  function resumableSession(conversation: Conversation | null): string | null {
    const saved = conversation?.agentSession
    return saved && saved.agent === runtime.resumingAgent() ? saved.id : null
  }
  const continuesAgentSession = computed(() => resumableSession(current.value) !== null)
  /**
   * A saved transcript no chat can continue: it ran on an external agent, or the chat now runs on
   * one, and that agent does not continue its saved session.
   */
  const agentReadOnly = computed(() => {
    const conversation = current.value
    if (!conversation?.messages.length || continuesAgentSession.value) return false
    return runtime.backend() !== 'direct' || conversation.backend !== 'direct'
  })

  /** Saves or forgets the session a conversation's agent runs in, while it is current. */
  function recordAgentSession(conversationId: string, agentSession: AgentSessionRef | null) {
    const conversation = current.value
    if (!conversation || conversation.id !== conversationId) return
    const saved = conversation.agentSession
    if (saved?.agent === agentSession?.agent && saved?.id === agentSession?.id) return
    current.value = agentSession
      ? { ...conversation, agentSession }
      : omit(conversation, ['agentSession'])
    void flush().catch(() => undefined)
  }

  /** The conversations a title was asked for, so each is named at most once. */
  const named = new Set<string>()

  /**
   * Names the conversation after its first reply, unless it has a title of its own already. The
   * title is asked for outside the serialized actions, so a slow answer holds nothing up, and is
   * dropped when the conversation changed or was renamed meanwhile.
   */
  async function nameConversation(): Promise<void> {
    const conversation = current.value
    const chat = session.chat
    if (!runtime.title || !conversation || !chat || readOnly.value) return
    if (conversation.titleSource !== 'fallback' || named.has(conversation.id)) return
    named.add(conversation.id)
    const title = await runtime.title(chat.messages).catch(() => null)
    if (!title) return
    await serialize(async () => {
      const latest = current.value
      if (latest?.id !== conversation.id || latest.titleSource !== 'fallback') return
      current.value = { ...latest, title, titleSource: 'generated' }
      await flush()
    })
  }

  /** Shows and watches the chat that continues a conversation, replacing a spent parked one. */
  async function adoptChat(next: TChat, conversation: Conversation, resume: string | null) {
    const entry = parked.get(conversation.id)
    parked.delete(conversation.id)
    // The transport changed while this conversation was parked; its old chat is spent.
    if (entry && entry.chat !== next) await session.release(entry.chat)
    watchChat(next, conversation)
    // A session that missed what this chat adds must not be continued; kept until the chat starts.
    if (conversation.agentSession && resume === null) recordAgentSession(conversation.id, null)
  }

  /** The editor changed while the chat was starting: it belongs to a document no longer open. */
  async function stopForMovedEditor(
    next: TChat | null,
    conversation: Conversation | null,
    editor: ChatDocumentEditor
  ): Promise<boolean> {
    if (runtime.getEditor() === editor) return false
    await next?.stop()
    if (conversation) await runtime.resetChat(conversation.id)
    return true
  }

  function ensureChat() {
    return serialize(async () => {
      if (disposed) return null
      if (readOnly.value && owner?.deref() === runtime.getEditor()) return null
      await loadDocument()
      const resume = resumableSession(current.value)
      if (chatEnded.value) await detach()
      if (!session.chat && agentReadOnly.value) return null
      const editor = runtime.getEditor()
      const conversation = current.value
      // Only a session that sees the whole conversation is saved to continue it.
      const recordsFor =
        conversation && (resume !== null || !messages.value.length) ? conversation.id : null
      const next = await runtime.ensureChat(messages.value, conversation?.id, {
        resume,
        record: (agentSession) => {
          if (recordsFor !== null) recordAgentSession(recordsFor, agentSession)
          // The resume failed; the conversation turns read-only once its failure is shown.
          if (agentSession === null && conversation?.id === current.value?.id)
            chatEnded.value = true
        }
      })
      if (await stopForMovedEditor(next, conversation, editor)) return null
      if (!next) return null
      if (conversation) await adoptChat(next, conversation, resume)
      return next
    })
  }

  function initialize() {
    return serialize(loadDocument)
  }
  /**
   * Saves the conversation and releases its agent before this runtime is replaced. No chat starts
   * afterwards; a save that failed is tried again by the next call.
   */
  function dispose(): Promise<void> {
    disposed = true
    return (disposal ??= serialize(async () => {
      parked.clear()
      try {
        await session.detachAll()
      } finally {
        await runtime.resetAllChats?.()
      }
    }).catch((error: unknown) => {
      disposal = null
      throw error
    }))
  }
  function newChat() {
    return serialize(async () => {
      // A new chat in the same document takes this document's run; the old one stops.
      await detach()
      await createDraft()
    })
  }
  function open(id: string) {
    return serialize(async () => {
      if (current.value?.id === id) return
      const conversation = await store.read(id)
      if (!conversation) return
      // Another document's conversation lets this one keep running; the same document's does not.
      const sameDocument = conversation.documentId === current.value?.documentId
      if (sameDocument) await detach()
      else await parkCurrent()
      // A conversation from another document is read-only here; its own tab keeps its chat.
      const ownDocument = conversation.documentId === chatDocumentId(runtime.getEditor())
      await activate(conversation, ownDocument ? await takeParked(conversation.id) : null)
    })
  }
  function rename(id: string, title: string) {
    return serialize(async () => {
      if (current.value?.id === id && current.value.messages.length === 0 && title.trim()) {
        current.value = { ...current.value, title: title.trim(), titleSource: 'manual' }
        await flush()
      }
      await store.rename(id, title)
      if (current.value?.id === id && title.trim())
        current.value = { ...current.value, title: title.trim(), titleSource: 'manual' }
      await refresh()
    })
  }
  function remove(id: string) {
    return serialize(async () => {
      if (current.value?.id === id) {
        await detach()
        current.value = null
        messages.value = []
      } else if (parked.has(id)) {
        parked.delete(id)
        await session.discard(id)
      }
      await store.remove(id)
      if (!current.value) await createDraft()
      await refresh()
    })
  }

  /** Clears ownership when an untouched tab is reused to open a different document. */
  function forgetEditor(editor: ChatDocumentEditor): void {
    if (owner?.deref() === editor) {
      owner = null
      ownerRecoveryId = null
    }
  }

  /** Flushes and detaches conversations owned by a tab that is about to close. */
  function closeEditor(editor: ChatDocumentEditor): Promise<void> {
    return serialize(async () => {
      if (owner?.deref() === editor) {
        await flush().catch(() => undefined)
        await detach().catch(() => undefined)
        owner = null
        ownerRecoveryId = null
        current.value = null
        messages.value = []
      }
      for (const [conversationId, entry] of parked) {
        if (entry.editor !== editor) continue
        parked.delete(conversationId)
        await session.discard(conversationId).catch(() => undefined)
      }
    })
  }

  return {
    current,
    messages,
    conversations,
    readOnly,
    continuesAgentSession,
    agentReadOnly,
    chatEnded,
    busy,
    storageError,
    initialize,
    forgetEditor,
    closeEditor,
    dispose,
    ensureChat,
    /** The chat showing the current conversation, including one that kept running away from it. */
    attachedChat: () => session.chat,
    flush,
    newChat,
    open,
    rename,
    remove
  }
}
