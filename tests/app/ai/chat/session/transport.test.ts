import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import type { ChatTransport, UIMessage, UIMessageChunk } from 'ai'
import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { computed } from 'vue'

import { createChatSessionManager } from '@/app/ai/chat/session'
import { createToolLoopTransport } from '@/app/ai/transports/tool-loop'
import { createEditorStore } from '@/app/editor/session/create'

import { MOCK_USAGE } from '#tests/helpers/chat/usage'

const idleTransport: ChatTransport<UIMessage> = {
  sendMessages: async () => new ReadableStream(),
  reconnectToStream: async () => null
}

/** A chat session on a store of its own, as the app builds one for a conversation. */
function session(store = createEditorStore()) {
  return createChatSessionManager({
    isConfigured: computed(() => true),
    isACPProvider: computed(() => false),
    isHarnessProvider: computed(() => false),
    providerID: computed(() => 'openrouter'),
    credentialsReady: Promise.resolve(),
    getActiveEditorStore: () => store
  })
}

/**
 * A reply that ends on one tool call the stream never answers: this app's own loop runs the
 * first, an agent runs the second and reports it itself.
 */
function unrunCall(providerExecuted: boolean): ChatTransport<UIMessage> {
  return {
    sendMessages: async () =>
      new ReadableStream<UIMessageChunk>({
        start(controller) {
          controller.enqueue({ type: 'start' })
          controller.enqueue({ type: 'start-step' })
          controller.enqueue({
            type: 'tool-input-available',
            toolCallId: 'call-1',
            toolName: 'create_frame',
            input: {},
            providerExecuted
          })
          controller.enqueue({ type: 'finish-step' })
          controller.enqueue({ type: 'finish', finishReason: 'stop' })
          controller.close()
        }
      }),
    reconnectToStream: async () => null
  }
}

/** Sends one message through `transport` and lets the reply end. */
async function send(
  manager: ReturnType<typeof createChatSessionManager>,
  transport: ChatTransport<UIMessage>
): Promise<void> {
  manager.setOverrideTransport(() => transport)
  const chat = await manager.ensureChat()
  if (!chat) throw new Error('The chat did not start.')
  await chat.sendMessage({ text: 'Draw a frame' })
  // The reply's end reaches the chat's own callbacks a turn after its stream closes.
  await new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

describe('chat transport', () => {
  test('a model change while the transport loads rebuilds the chat', async () => {
    const manager = session()
    let builds = 0
    manager.setOverrideTransport(() => {
      builds++
      if (builds === 1) manager.markTransportDirty()
      return idleTransport
    })

    const stale = await manager.ensureChat()
    const rebuilt = await manager.ensureChat()

    expect(rebuilt).not.toBe(stale)
    expect(await manager.ensureChat()).toBe(rebuilt)
    expect(builds).toBe(2)
  })
})

describe('a reply that ends with a tool call that never ran', () => {
  test('is not a finished reply when this app runs the call', async () => {
    const manager = session()
    await send(manager, unrunCall(false))
    expect(manager.failureFor('default')).toMatchObject({ reason: 'output-limit' })
    expect(manager.interrupted('default')).toBe(true)
  })

  test('is an agent’s own business when the agent runs the call', async () => {
    const manager = session()
    await send(manager, unrunCall(true))
    expect(manager.failureFor('default')).toBeNull()
    expect(manager.interrupted('default')).toBe(false)
  })
})

describe('a reply cut off in the middle of a tool call', () => {
  test('is not a finished reply, though the model says it stopped', async () => {
    const store = createEditorStore()
    try {
      const manager = session(store)
      let calls = 0
      const model = new MockLanguageModelV4({
        doStream: async () => {
          calls++
          // The first reply stops part-way through the call's arguments; the continuation the
          // transport asks for answers with text.
          if (calls === 1) {
            return {
              stream: simulateReadableStream({
                initialDelayInMs: null,
                chunkDelayInMs: null,
                chunks: [
                  { type: 'tool-input-start', id: 'call-1', toolName: 'create_frame' },
                  { type: 'tool-input-delta', id: 'call-1', delta: '{"type":"FRAME"' },
                  {
                    type: 'finish',
                    finishReason: { unified: 'length', raw: undefined },
                    usage: MOCK_USAGE
                  }
                ]
              })
            }
          }
          return {
            stream: simulateReadableStream({
              initialDelayInMs: null,
              chunkDelayInMs: null,
              chunks: [
                { type: 'text-start', id: 'reply' },
                { type: 'text-delta', id: 'reply', delta: 'Done' },
                { type: 'text-end', id: 'reply' },
                {
                  type: 'finish',
                  finishReason: { unified: 'stop', raw: undefined },
                  usage: MOCK_USAGE
                }
              ]
            })
          }
        }
      })
      await send(
        manager,
        createToolLoopTransport({
          store,
          providerID: 'openai',
          model,
          effectiveModelID: 'test',
          maxOutputTokens: 100,
          thinkingLevel: () => 'default'
        })
      )
      expect(manager.failureFor('default')).toMatchObject({ reason: 'output-limit' })
      expect(manager.interrupted('default')).toBe(true)
    } finally {
      store.dispose()
    }
  })
})
