import { describe, expect, test } from 'bun:test'

import { reasoningCallSettings } from '@/app/ai/models/reasoning/settings'
import {
  parseThinkingLevelKeys,
  resolveModelThinkingLevels,
  THINKING_LEVEL_PRESETS,
  thinkingLevelLabel,
  thinkingLevelOptions
} from '@/app/ai/models/thinking'
import { THINKING_LEVELS } from '@/app/ai/models/types'

const LABELS = {
  thinkingDefault: 'Default',
  thinkingOff: 'Off',
  thinkingMinimal: 'Minimal',
  thinkingLow: 'Low',
  thinkingMedium: 'Medium',
  thinkingHigh: 'High',
  thinkingExtraHigh: 'Extra high',
  thinkingMax: 'Max'
}

describe('custom per-model thinking levels', () => {
  test('includes max in THINKING_LEVELS', () => {
    expect(THINKING_LEVELS).toContain('max')
  })

  test('returns all levels when custom levels are omitted or empty', () => {
    expect(resolveModelThinkingLevels()).toEqual(THINKING_LEVELS)
    expect(resolveModelThinkingLevels([])).toEqual(THINKING_LEVELS)
  })

  test('preserves custom order, deduplicates, and supports arbitrary custom keys', () => {
    const resolved = resolveModelThinkingLevels([
      'off',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
      'ultra',
      ' low ',
      ''
    ])
    expect(resolved).toEqual(['off', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'])

    const options = thinkingLevelOptions(LABELS, resolved)
    expect(options.map((item) => item.value)).toEqual([
      'off',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
      'ultra'
    ])
    expect(thinkingLevelLabel('max', LABELS)).toBe('Max')
    expect(thinkingLevelLabel('ultra', LABELS)).toBe('ultra')
  })

  test('maps max and arbitrary custom thinking keys cleanly across providers', () => {
    expect(reasoningCallSettings('openrouter', 'max')).toEqual({
      providerOptions: { openrouter: { reasoning: { effort: 'max' } } }
    })
    expect(reasoningCallSettings('anthropic', 'max')).toEqual({
      reasoning: 'xhigh',
      providerOptions: { anthropic: { effort: 'max' } }
    })
    expect(reasoningCallSettings('openai-compatible', 'max')).toEqual({
      reasoning: 'xhigh'
    })
    expect(reasoningCallSettings('openai-compatible', 'ultra')).toEqual({
      providerOptions: { 'openai-compatible': { reasoningEffort: 'ultra' } }
    })
    expect(reasoningCallSettings('openrouter', 'disabled')).toEqual({
      providerOptions: { openrouter: { reasoning: { effort: 'disabled' } } }
    })
    expect(reasoningCallSettings('openai', 'default')).toEqual({})
  })

  test('parses pasted pipe/quote/comma thinking level lists and exposes provider presets', () => {
    expect(parseThinkingLevelKeys('"off"|"low"|"medium"|"high"|"xhigh"|"max"')).toEqual([
      'off',
      'low',
      'medium',
      'high',
      'xhigh',
      'max'
    ])
    expect(parseThinkingLevelKeys('off, low，high  ultra')).toEqual(['off', 'low', 'high', 'ultra'])
    expect(THINKING_LEVEL_PRESETS.find((p) => p.id === 'claude-max')?.levels).toEqual([
      'off',
      'low',
      'medium',
      'high',
      'xhigh',
      'max'
    ])
  })

  test('supports custom display labels (key + value) in thinkingLevelLabel and thinkingLevelOptions', () => {
    const customLabels = { max: '极限思考', ultra: '超强推理' }
    expect(thinkingLevelLabel('max', LABELS, customLabels)).toBe('极限思考')
    expect(thinkingLevelLabel('ultra', LABELS, customLabels)).toBe('超强推理')
    expect(thinkingLevelLabel('low', LABELS, customLabels)).toBe('Low')

    const options = thinkingLevelOptions(LABELS, ['off', 'low', 'max', 'ultra'], customLabels)
    expect(options).toEqual([
      { value: 'off', label: 'Off' },
      { value: 'low', label: 'Low' },
      { value: 'max', label: '极限思考' },
      { value: 'ultra', label: '超强推理' }
    ])
  })
})
