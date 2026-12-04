import type { LanguageModelCallOptions } from 'ai'

import { REASONING_EFFORTS } from '@open-pencil/core/constants'
import type { AIProviderID, ReasoningEffort } from '@open-pencil/core/constants'

import type { DirectAIModelRuntime } from '@/app/ai/models/runtime'
import type { ThinkingLevel } from '@/app/ai/models/types'

type JSONValue = null | boolean | number | string | JSONValue[] | { [key: string]: JSONValue }
export type AIProviderOptions = Record<string, { [key: string]: JSONValue }>

export type ReasoningCallSettings = {
  reasoning?: LanguageModelCallOptions['reasoning']
  providerOptions?: AIProviderOptions
}

function isStandardEffort(value: string): value is ReasoningEffort {
  return (REASONING_EFFORTS as readonly string[]).includes(value)
}

function raisedLevel(level: ThinkingLevel, minEffort: ReasoningEffort | undefined): ThinkingLevel {
  if (!minEffort || level === 'default' || level === 'max') return level
  if (level === 'off') return minEffort
  if (!isStandardEffort(level)) return level
  return REASONING_EFFORTS.indexOf(level) < REASONING_EFFORTS.indexOf(minEffort) ? minEffort : level
}

function customKeyProviderOptions(
  providerID: AIProviderID,
  effort: string
): ReasoningCallSettings {
  if (providerID === 'openrouter') {
    return { providerOptions: { openrouter: { reasoning: { effort } } } }
  }
  if (providerID === 'anthropic') {
    return { providerOptions: { anthropic: { effort } } }
  }
  if (providerID === 'openai' || providerID === 'chatgpt') {
    return { providerOptions: { openai: { reasoningEffort: effort } } }
  }
  if (providerID === 'openai-compatible') {
    return { providerOptions: { 'openai-compatible': { reasoningEffort: effort } } }
  }
  return { providerOptions: { [providerID]: { reasoningEffort: effort } } }
}

/**
 * AI SDK providers map the standard `reasoning` level to their own thinking options.
 * OpenRouter's provider ignores it, so it receives the equivalent provider option.
 * Custom user-entered thinking keys are forwarded through providerOptions.
 * Models that always reason raise lower levels to the lowest effort they accept.
 */
export function reasoningCallSettings(
  providerID: AIProviderID,
  level: ThinkingLevel,
  minEffort?: ReasoningEffort
): ReasoningCallSettings {
  const effective = raisedLevel(level.trim(), minEffort)
  if (!effective || effective === 'default') return {}
  if (providerID === 'openrouter') {
    const effort = effective === 'off' ? 'none' : effective
    return { providerOptions: { openrouter: { reasoning: { effort } } } }
  }
  if (effective === 'max') {
    if (providerID === 'anthropic') {
      return {
        reasoning: 'xhigh',
        providerOptions: { anthropic: { effort: 'max' } }
      }
    }
    return { reasoning: 'xhigh' }
  }
  if (effective === 'off') {
    return { reasoning: 'none' }
  }
  if (isStandardEffort(effective)) {
    return { reasoning: effective }
  }
  if (effective === 'none') {
    return { reasoning: 'none' }
  }
  return customKeyProviderOptions(providerID, effective)
}

/** Reasoning settings for a runtime's own thinking level. */
export function runtimeReasoningSettings(
  runtime: Pick<DirectAIModelRuntime, 'role' | 'minReasoningEffort'>
): ReasoningCallSettings {
  return reasoningCallSettings(
    runtime.role.connection.providerID,
    runtime.role.profile.thinkingLevel,
    runtime.minReasoningEffort
  )
}
