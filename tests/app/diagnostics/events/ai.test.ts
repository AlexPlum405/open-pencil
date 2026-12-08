import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'bun:test'

import { diagnostics } from '@/app/diagnostics'
import { recordChatFailed, recordToolCompleted } from '@/app/diagnostics/events/ai'

const run = { tool: 'render', durationMs: 12, mutates: true }

beforeEach(async () => {
  await diagnostics.clear()
})

test('a tool that broke inside the engine is an error with its message and stack', async () => {
  recordToolCompleted({ ...run, failed: true }, {}, new TypeError('stops.map is not a function'))

  const [event] = await diagnostics.list()
  expect(event.level).toBe('error')
  expect(event.attributes).toMatchObject({
    errorName: 'TypeError',
    message: 'stops.map is not a function'
  })
  expect(String(event.attributes.stack)).toContain('TypeError')
})

test('a tool the model called wrongly is a warning that keeps the scrubbed failure message', async () => {
  recordToolCompleted({ ...run, failed: true }, {}, new Error('Node "Pricing card" not found'))

  const [event] = await diagnostics.list()
  expect(event.level).toBe('warning')
  expect(event.attributes.errorName).toBe('Error')
  expect(event.attributes.message).toBe('Node "Pricing card" not found')
})

test('a tool that returned an error string without throwing records its failure reason', async () => {
  recordToolCompleted({ ...run, failed: true }, {}, undefined, 'Missing target node id')

  const [event] = await diagnostics.list()
  expect(event.level).toBe('warning')
  expect(event.attributes.message).toBe('Missing target node id')
})

test('a tool that succeeded is info', async () => {
  recordToolCompleted({ ...run, failed: false })

  const [event] = await diagnostics.list()
  expect(event.level).toBe('info')
  expect(event.attributes.errorName).toBeUndefined()
})

test('a failed chat keeps what the provider answered with, which its name cannot tell', async () => {
  recordChatFailed(
    { errorName: 'AI_APICallError', statusCode: 429, retryable: true, message: null },
    {}
  )

  const [event] = await diagnostics.list()
  expect(event.level).toBe('error')
  expect(event.attributes).toMatchObject({
    errorName: 'AI_APICallError',
    statusCode: 429,
    retryable: true
  })
})
