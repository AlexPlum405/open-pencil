import 'fake-indexeddb/auto'
import { expect, test } from 'bun:test'

import type { ChatStatus, UIMessage } from 'ai'
import { reactive } from 'vue'

import { expectDefined } from '@open-pencil/test-support/assert'

import { createConversationHistory } from '@/app/ai/chat/history/controller'
import type { ChatDocumentEditor } from '@/app/ai/chat/history/document'
import { createConversationStore } from '@/app/ai/chat/history/idb'

function editor(): ChatDocumentEditor {
  const id = crypto.randomUUID()
  return {
    state: { documentName: 'Test document' },
    getRecoveryId: () => id,
    getSourceIdentity: () => ({ path: null, handle: null }),
    getDocumentFilePath: () => null,
    getStorageBinding: () => null
  }
}

const savedMessage: UIMessage = {
  id: 'saved',
  role: 'user',
  parts: [{ type: 'text', text: 'Make the hero bigger' }]
}

test('a reply keeps running and saves while another document is on screen', async () => {
  const firstEditor = editor()
  const secondEditor = editor()
  let activeEditor = firstEditor
  const store = createConversationStore()
  const stopped: string[] = []
  const firstChat = reactive({
    messages: [savedMessage],
    status: 'streaming' as ChatStatus,
    stop: async () => {
      stopped.push('first')
    }
  })
  const secondChat = reactive({
    messages: [] as UIMessage[],
    status: 'ready' as ChatStatus,
    stop: async () => {
      stopped.push('second')
    }
  })
  const history = createConversationHistory(
    {
      getEditor: () => activeEditor,
      ensureChat: async () => (activeEditor === firstEditor ? firstChat : secondChat),
      resetChat: async () => undefined,
      profileId: () => null,
      backend: () => 'direct',
      resumingAgent: () => null
    },
    store
  )
  await history.ensureChat()
  const first = expectDefined(history.current.value, 'first conversation')
  expect(history.attachedChat()).toBe(firstChat)

  // Switching documents parks the first conversation instead of stopping it.
  activeEditor = secondEditor
  await history.initialize()
  expect(stopped).toEqual([])

  // Its reply finishes while the other document is on screen, and saves there.
  firstChat.messages = [
    ...firstChat.messages,
    { id: 'answer', role: 'assistant', parts: [{ type: 'text', text: 'Done' }] }
  ]
  firstChat.status = 'ready'
  const saved = async () => (await store.read(first.id))?.messages ?? []
  for (let attempt = 0; attempt < 50 && (await saved()).length < 2; attempt++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })
  }
  expect((await saved()).map((row) => row.message.id)).toEqual(['saved', 'answer'])

  // Coming back shows the same chat, with what it wrote while away.
  activeEditor = firstEditor
  await history.initialize()
  expect(history.current.value?.id).toBe(first.id)
  expect(history.attachedChat()).toBe(firstChat)
  expect(history.messages.value.map((message) => message.id)).toEqual(['saved', 'answer'])
})
