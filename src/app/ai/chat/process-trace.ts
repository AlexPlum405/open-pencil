import { isReasoningUIPart, isTextUIPart } from 'ai'

import { SUBAGENT_PART } from '@/app/ai/chat/subagents'
import { toolErrorText, type MessagePartGroup } from '@/app/ai/chat/tool-calls/display'
import type {
  ChatProcessCollapseLevel,
  ReasoningDisplay
} from '@/app/settings/preferences/store'

export interface ProcessTraceSummary {
  thoughts: number
  tools: number
  failedTools: number
  subagents: number
  hasProcess: boolean
  hasFinalText: boolean
}

export function isProcessGroup(group: MessagePartGroup): boolean {
  if (group.kind === 'tools') return true
  if (group.kind === 'compaction') return false
  if (group.part.type === SUBAGENT_PART) return true
  return isReasoningUIPart(group.part) && Boolean(group.part.text)
}

export function isFinalTextGroup(group: MessagePartGroup): boolean {
  return group.kind === 'part' && isTextUIPart(group.part) && Boolean(group.part.text.trim())
}

export function summarizeProcessGroups(groups: readonly MessagePartGroup[]): ProcessTraceSummary {
  let thoughts = 0
  let tools = 0
  let failedTools = 0
  let subagents = 0
  let hasFinalText = false

  for (const group of groups) {
    if (group.kind === 'tools') {
      tools += group.parts.length
      for (const { part } of group.parts) {
        if (toolErrorText(part) !== null) failedTools += 1
      }
      continue
    }
    if (group.kind === 'compaction') continue
    if (isReasoningUIPart(group.part) && group.part.text) {
      thoughts += 1
    } else if (group.part.type === SUBAGENT_PART) {
      subagents += 1
    } else if (isTextUIPart(group.part) && group.part.text.trim()) {
      hasFinalText = true
    }
  }

  return {
    thoughts,
    tools,
    failedTools,
    subagents,
    hasProcess: thoughts > 0 || tools > 0 || subagents > 0,
    hasFinalText
  }
}

export function resolveEffectiveReasoningDisplay(
  preferred: ReasoningDisplay,
  collapseLevel: ChatProcessCollapseLevel,
  override?: ReasoningDisplay
): ReasoningDisplay {
  if (override) return override
  if (collapseLevel === 'verbose') return 'expanded'
  if (collapseLevel === 'compact') return 'collapsed'
  return preferred
}

export function shouldFoldWholeTurn(
  collapseLevel: ChatProcessCollapseLevel,
  streaming: boolean,
  summary: ProcessTraceSummary
): boolean {
  return collapseLevel === 'compact' && !streaming && summary.hasProcess && summary.hasFinalText
}
