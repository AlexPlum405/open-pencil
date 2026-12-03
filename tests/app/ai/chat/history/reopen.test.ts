import 'fake-indexeddb/auto'
import { expect, test } from 'bun:test'

import type { ChatStatus, UIMessage } from 'ai'
import { reactive } from 'vue'

import { expectDefined } from '@open-pencil/test-support/assert'

import { createConversationHistory } from '@/app/ai/chat/history/controller'
import type { ChatDocumentEditor } from '@/app/ai/chat/history/document'
import { createConversationStore } from '@/app/ai/chat/history/idb'

function createTestEditor(): ChatDocumentEditor {
  const id = crypto.randomUUID()
  return {
    state: { documentName: 'Workspace design' },
    getRecoveryId: () => id,
    getSourceIdentity: () => ({ path: null, handle: null }),
    getDocumentFilePath: () => null,
    getStorageBinding: () => null
  }
}

const sampleExchange: UIMessage[] = [
  { id: 'reopen-ask', role: 'user', parts: [{ type: 'text', text: 'Polish the hero spacing' }] },
  { id: 'reopen-reply', role: 'assistant', parts: [{ type: 'text', text: 'Updated the hero.' }] }
]

test('binding a storage document onto a fresh tab restores saved history instead of overwriting with an empty draft', async () => {
  const store = createConversationStore()
  const storageBinding = { providerId: 'cloud', documentId: 'doc-workspace-1' } as const
  const storageDocId = `storage:${JSON.stringify([storageBinding.providerId, storageBinding.documentId])}`

  let active = createTestEditor()
  active.getStorageBinding = () => storageBinding
  const firstChat = reactive({
    messages: [] as UIMessage[],
    status: 'ready' as ChatStatus,
    stop: async () => undefined
  })
  const history = createConversationHistory(
    {
      getEditor: () => active,
      ensureChat: async () => firstChat,
      profileId: () => null,
      resetChat: async () => undefined,
      backend: () => 'direct',
      resumingAgent: () => null
    },
    store
  )
  await history.ensureChat()
  const savedId = expectDefined(history.current.value?.id, 'saved conversation')
  firstChat.messages = sampleExchange
  await history.closeEditor(active)
  expect((await store.read(savedId))?.messages).toHaveLength(2)

  // Reopen from Workspace into a fresh tab that starts unbound, then binds to the storage document.
  active = createTestEditor()
  await history.initialize()
  expect(history.current.value?.messages).toEqual([])
  active.getStorageBinding = () => storageBinding
  await history.initialize()

  expect(history.current.value?.id).toBe(savedId)
  expect(history.current.value?.documentId).toBe(storageDocId)
  expect(history.messages.value.map((m) => m.id)).toEqual(['reopen-ask', 'reopen-reply'])
})

test('saving an untitled document with chat messages still reassigns its conversation to the saved document', async () => {
  const store = createConversationStore()
  const active = createTestEditor()
  const chat = reactive({
    messages: [] as UIMessage[],
    status: 'ready' as ChatStatus,
    stop: async () => undefined
  })
  const history = createConversationHistory(
    {
      getEditor: () => active,
      ensureChat: async () => chat,
      profileId: () => null,
      resetChat: async () => undefined,
      backend: () => 'direct',
      resumingAgent: () => null
    },
    store
  )
  await history.ensureChat()
  const id = expectDefined(history.current.value?.id, 'draft conversation')
  chat.messages = sampleExchange
  await history.flush()

  active.getDocumentFilePath = () => '/tmp/saved-design.fig'
  await history.initialize()

  expect(history.current.value?.id).toBe(id)
  expect(history.current.value?.documentId).toBe('file:/tmp/saved-design.fig')
  expect((await store.read(id))?.documentId).toBe('file:/tmp/saved-design.fig')
})
