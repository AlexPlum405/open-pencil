import { describe, expect, test } from 'bun:test'

import type { UIMessage } from 'ai'

import {
  resolveEffectiveReasoningDisplay,
  shouldFoldWholeTurn,
  summarizeProcessGroups
} from '@/app/ai/chat/process-trace'
import { groupMessageParts } from '@/app/ai/chat/tool-calls/display'
import { detectWorkingPhase } from '@/components/chat/transcript/useLiveWorkingStatus'

describe('process trace folding and live working phase', () => {
  test('summarizes thoughts, tools, failed tools, and final text accurately', () => {
    const parts: UIMessage['parts'] = [
      { type: 'reasoning', text: 'Plan layout hierarchy', state: 'done' },
      {
        type: 'dynamic-tool',
        toolName: 'jsx_create',
        toolCallId: 'c1',
        state: 'output-available',
        input: {},
        output: { ok: true }
      },
      {
        type: 'dynamic-tool',
        toolName: 'verify_uikit_parity',
        toolCallId: 'c2',
        state: 'output-error',
        input: {},
        errorText: 'Missing bindings'
      },
      { type: 'text', text: 'Created the component kit.', state: 'done' }
    ]

    const summary = summarizeProcessGroups(groupMessageParts(parts))
    expect(summary).toEqual({
      thoughts: 1,
      tools: 2,
      failedTools: 1,
      subagents: 0,
      hasProcess: true,
      hasFinalText: true
    })

    expect(shouldFoldWholeTurn('compact', false, summary)).toBe(true)
    expect(shouldFoldWholeTurn('compact', true, summary)).toBe(false)
    expect(shouldFoldWholeTurn('balanced', false, summary)).toBe(false)
    expect(shouldFoldWholeTurn('verbose', false, summary)).toBe(false)
  })

  test('resolves effective reasoning display from collapse level and overrides', () => {
    expect(resolveEffectiveReasoningDisplay('collapsed', 'verbose')).toBe('expanded')
    expect(resolveEffectiveReasoningDisplay('expanded', 'compact')).toBe('collapsed')
    expect(resolveEffectiveReasoningDisplay('while-thinking', 'balanced')).toBe('while-thinking')
    expect(resolveEffectiveReasoningDisplay('collapsed', 'verbose', 'while-thinking')).toBe(
      'while-thinking'
    )
  })

  test('detects active live working phases from latest assistant message', () => {
    expect(detectWorkingPhase([])).toEqual({ kind: 'waiting', key: 'waiting' })

    const runningTool: UIMessage = {
      id: 'a1',
      role: 'assistant',
      parts: [
        {
          type: 'dynamic-tool',
          toolName: 'export_image',
          toolCallId: 'call-9',
          state: 'input-available',
          input: {}
        }
      ]
    }
    expect(detectWorkingPhase([runningTool])).toEqual({
      kind: 'tool',
      key: 'tool:call-9',
      tool: 'Export Image'
    })

    const thinking: UIMessage = {
      id: 'a2',
      role: 'assistant',
      parts: [{ type: 'reasoning', text: 'Checking contrast...', state: 'streaming' }]
    }
    expect(detectWorkingPhase([thinking])).toEqual({ kind: 'thinking', key: 'thinking' })

    const writing: UIMessage = {
      id: 'a3',
      role: 'assistant',
      parts: [{ type: 'text', text: 'Here is the updated layout.', state: 'streaming' }]
    }
    expect(detectWorkingPhase([writing])).toEqual({ kind: 'writing', key: 'writing' })
  })
})
