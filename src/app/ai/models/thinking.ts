import { uniq } from 'es-toolkit/array'

import { providerKind } from '@open-pencil/core/constants'

import {
  THINKING_LEVELS,
  type BuiltInThinkingLevel,
  type ThinkingLevel
} from '@/app/ai/models/types'

const LABEL_KEYS = {
  default: 'thinkingDefault',
  off: 'thinkingOff',
  minimal: 'thinkingMinimal',
  low: 'thinkingLow',
  medium: 'thinkingMedium',
  high: 'thinkingHigh',
  xhigh: 'thinkingExtraHigh',
  max: 'thinkingMax'
} as const satisfies Record<BuiltInThinkingLevel, string>

export type ThinkingLevelLabels = Record<(typeof LABEL_KEYS)[BuiltInThinkingLevel], string>

export function isBuiltInThinkingLevel(level: string): level is BuiltInThinkingLevel {
  return Object.hasOwn(LABEL_KEYS, level)
}

export function thinkingLevelLabel(level: ThinkingLevel, labels: ThinkingLevelLabels): string {
  if (isBuiltInThinkingLevel(level)) return labels[LABEL_KEYS[level]]
  return level
}

export interface ThinkingLevelPreset {
  id: string
  label: string
  levels: readonly ThinkingLevel[]
}

/** Well-known provider effort vocabularies for 1-click setup. */
export const THINKING_LEVEL_PRESETS: readonly ThinkingLevelPreset[] = [
  { id: 'claude-max', label: 'Claude / Max', levels: ['off', 'low', 'medium', 'high', 'xhigh', 'max'] },
  { id: 'openai', label: 'OpenAI', levels: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'] },
  { id: 'standard', label: 'Standard', levels: ['off', 'low', 'medium', 'high'] }
]

/**
 * Parses user-typed or pasted thinking level keys.
 * Supports comma/space/pipe separation and strips surrounding quotes
 * (e.g. pasting `"off"|"low"|"medium"|"high"|"xhigh"|"max"` directly).
 */
export function parseThinkingLevelKeys(raw: string): ThinkingLevel[] {
  return uniq(
    raw
      .split(/[\s,，|;]+/)
      .map((token) => token.replaceAll(/^['"`]+|['"`]+$/g, '').trim())
      .filter((token) => token.length > 0 && token.length <= 64)
  )
}

/**
 * Resolves the ordered list of thinking levels a model profile offers.
 * When `customLevels` is omitted or empty, all built-in levels are offered.
 */
export function resolveModelThinkingLevels(
  customLevels?: readonly ThinkingLevel[] | null
): readonly ThinkingLevel[] {
  if (!customLevels || customLevels.length === 0) return THINKING_LEVELS
  const cleaned = uniq(customLevels.map((level) => level.trim()).filter((level) => level.length > 0))
  return cleaned.length > 0 ? cleaned : THINKING_LEVELS
}

export function thinkingLevelOptions(
  labels: ThinkingLevelLabels,
  allowedLevels?: readonly ThinkingLevel[] | null
) {
  const levels = resolveModelThinkingLevels(allowedLevels)
  return levels.map((value) => ({ value, label: thinkingLevelLabel(value, labels) }))
}

/** ACP agents choose their own reasoning; API models and Pi accept a level. */
export function supportsThinkingLevel(providerID: string): boolean {
  return providerKind(providerID) !== 'acp'
}
