import { describe, expect, test } from 'bun:test'

import { InvalidToolInputError, type JSONSchema7, NoSuchToolError } from 'ai'

import { repairInvalidToolCall, repairToolInput } from '@/app/ai/transports/tool-input-repair'

const closedObject: JSONSchema7 = {
  type: 'object',
  properties: { query: { type: 'string' } },
  required: ['query'],
  additionalProperties: false
}

describe('tool input repair', () => {
  test('drops a key a closed object does not declare', () => {
    expect(repairToolInput({ query: 'logo', limit: 10 }, closedObject)).toEqual({ query: 'logo' })
  })

  test('keeps the input when a required key is missing, so a typo cannot become valid', () => {
    const input = { limit: 10 }
    expect(repairToolInput(input, closedObject)).toBe(input)
  })

  test('coerces numeric and boolean strings the schema expects', () => {
    const schema: JSONSchema7 = {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        scale: { type: 'number' },
        locked: { type: 'boolean' }
      },
      required: ['count', 'scale', 'locked']
    }
    expect(repairToolInput({ count: '3', scale: '1.5', locked: 'true' }, schema)).toEqual({
      count: 3,
      scale: 1.5,
      locked: true
    })
    // An integer stays a string when the number is not one.
    expect(
      repairToolInput(
        { count: '3.5' },
        { type: 'object', properties: { count: { type: 'integer' } } }
      )
    ).toEqual({ count: '3.5' })
  })

  test('parses an object sent as JSON text', () => {
    const schema: JSONSchema7 = {
      type: 'object',
      properties: {
        filter: {
          type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name']
        }
      },
      required: ['filter']
    }
    expect(repairToolInput({ filter: '{"name":"button"}' }, schema)).toEqual({
      filter: { name: 'button' }
    })
  })

  test('removes a null placeholder only from an optional plain property', () => {
    const schema: JSONSchema7 = {
      type: 'object',
      properties: { name: { type: 'string' }, note: { type: ['string', 'null'] } }
    }
    expect(repairToolInput({ name: null }, schema)).toEqual({})
    // A required property and one that may be null are left as the model sent them.
    expect(repairToolInput({ name: null }, { ...schema, required: ['name'] })).toEqual({
      name: null
    })
    expect(repairToolInput({ note: null }, schema)).toEqual({ note: null })
  })

  test('follows a local definition', () => {
    const schema: JSONSchema7 = {
      type: 'object',
      properties: { point: { $ref: '#/$defs/point' } },
      required: ['point'],
      $defs: {
        point: {
          type: 'object',
          properties: { x: { type: 'number' } },
          required: ['x']
        }
      }
    } as JSONSchema7
    expect(repairToolInput({ point: { x: '4' } }, schema)).toEqual({ point: { x: 4 } })
  })

  test('repairs array items and wraps a single item the schema expects as a list', () => {
    const schema: JSONSchema7 = {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: { id: { type: 'string' } },
            required: ['id']
          }
        }
      }
    }
    expect(repairToolInput({ ids: ['a', 'b'] }, schema)).toEqual({ ids: ['a', 'b'] })
    expect(repairToolInput({ nodes: { id: '7' } }, schema)).toEqual({ nodes: [{ id: '7' }] })
  })

  test('leaves a composed or ambiguous value alone', () => {
    const input = { value: '5' }
    const composed: JSONSchema7 = {
      type: 'object',
      properties: {
        value: { allOf: [{ type: 'number' }] }
      }
    }
    expect(repairToolInput(input, composed)).toBe(input)
    const ambiguous: JSONSchema7 = {
      type: 'object',
      properties: { value: { anyOf: [{ type: 'number' }, { type: 'boolean' }] } }
    }
    expect(repairToolInput(input, ambiguous)).toBe(input)
  })
})

describe('repairInvalidToolCall', () => {
  const toolCall = (input: string) => ({
    type: 'tool-call' as const,
    toolCallId: 'call-1',
    toolName: 'search',
    input
  })
  const context = {
    instructions: undefined,
    system: undefined,
    messages: [],
    tools: {},
    inputSchema: async () => closedObject
  }

  test('returns the repaired call when the schema proves the change is safe', async () => {
    const input = '{"query":"logo","extra":true}'
    const repaired = await repairInvalidToolCall({
      ...context,
      toolCall: toolCall(input),
      error: new InvalidToolInputError({
        toolInput: input,
        toolName: 'search',
        cause: new Error('invalid input')
      })
    })
    expect(repaired?.input).toBe('{"query":"logo"}')
  })

  test('keeps the original error when nothing can be repaired', async () => {
    const input = '{"limit":10}'
    expect(
      await repairInvalidToolCall({
        ...context,
        toolCall: toolCall(input),
        error: new InvalidToolInputError({
          toolInput: input,
          toolName: 'search',
          cause: new Error('invalid input')
        })
      })
    ).toBeNull()
  })

  test('does not handle an unknown tool', async () => {
    expect(
      await repairInvalidToolCall({
        ...context,
        toolCall: toolCall('{}'),
        error: new NoSuchToolError({ toolName: 'missing' })
      })
    ).toBeNull()
  })
})
