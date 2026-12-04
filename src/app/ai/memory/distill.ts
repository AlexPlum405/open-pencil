import * as v from 'valibot'

import { answersQuestions, askModel, type ModelAnswer } from '@/app/ai/models/ask'
import { createAIModelRuntime, type AIModelRuntime } from '@/app/ai/models/runtime'

import { addMemoryProposal } from './store'
import {
  DECISION_CATEGORIES,
  type DecisionCategory,
  type DocumentDesignMemory,
  type MemoryProposal
} from './types'

interface DistillOutput {
  hasRule: boolean
  category: DecisionCategory
  rule: string
  rationale: string
}

const DISTILL_ANSWER: ModelAnswer<DistillOutput> = {
  schema: v.object({
    hasRule: v.boolean(),
    category: v.picklist(DECISION_CATEGORIES),
    rule: v.string(),
    rationale: v.string()
  }),
  name: 'design_memory_proposal',
  fromText: (text) => {
    const cleaned = text.trim()
    if (!cleaned || /^none$/i.test(cleaned)) {
      return { hasRule: false, category: 'tone', rule: '', rationale: '' }
    }
    const firstLine = cleaned.split('\n').find((line) => line.trim()) ?? ''
    return {
      hasRule: firstLine.length >= 8,
      category: 'tone',
      rule: firstLine.replace(/^[-*•]\s*/, '').slice(0, 140),
      rationale: 'Distilled from pinned exemplars and recent design decisions.'
    }
  }
}

async function resolveDistillRuntime() {
  const fast = await createAIModelRuntime('fast')
  if (fast && answersQuestions(fast)) return fast
  const design = await createAIModelRuntime('design')
  if (design && answersQuestions(design)) return design
  return null
}

/**
 * Generalizes raw user feedback (e.g. "make this card darker like the sidebar") into a concise,
 * durable preference line under 100 chars. Falls back to the trimmed raw text if no model is ready.
 */
export async function generalizeDesignDecision(rawText: string): Promise<string> {
  const trimmed = rawText.trim()
  if (!trimmed) return ''
  const runtime = await resolveDistillRuntime()
  if (!runtime) return trimmed.slice(0, 120)
  try {
    const reply = await askModel(runtime, {
      text: [
        'Rewrite the following specific design feedback as ONE short, durable style rule for this project.',
        'Keep the same language as the input. Imperative, under 90 characters, no quotes, no trailing period. Reply with the rule only.',
        `Feedback: "${trimmed}"`
      ].join('\n'),
      maxOutputTokens: 120,
      thinking: 'off'
    })
    const normalized = reply
      .trim()
      .replace(/^["“]+|["”.。]+$/g, '')
      .slice(0, 120)
    return normalized || trimmed.slice(0, 120)
  } catch {
    return trimmed.slice(0, 120)
  }
}

function buildDistillPrompt(memory: DocumentDesignMemory): string {
  const exemplars = memory.exemplars
    .map((item) => {
      const colors = item.fingerprint.colors.slice(0, 5).join(', ')
      const fonts = item.fingerprint.fonts.join(', ')
      return `- ${item.name} (${item.width}×${item.height})${item.note ? `: ${item.note}` : ''}${colors ? ` | colors: ${colors}` : ''}${fonts ? ` | fonts: ${fonts}` : ''}`
    })
    .join('\n')

  const decisions = memory.decisions
    .filter((item) => !item.distilledAt)
    .slice(0, 12)
    .map((item) => `- [${item.category}] ${item.summary}`)
    .join('\n')

  const prior = memory.proposals
    .filter((item) => item.status !== 'pending')
    .slice(0, 6)
    .map((item) => `- [${item.status}] ${item.rule}`)
    .join('\n')

  return [
    'You maintain the curated Design Memory of an OpenPencil document.',
    'Analyze the pinned exemplar fingerprints and recent design decisions below. If a durable, reusable design rule emerges that is not already explicitly stated or previously dismissed, propose ONE concise executable rule.',
    'If there is no clear durable rule yet, set hasRule=false.',
    '',
    'Pinned exemplars:',
    exemplars || '(none)',
    '',
    'Undistilled decisions:',
    decisions || '(none)',
    '',
    'Prior proposals (never repeat accepted or dismissed rules):',
    prior || '(none)'
  ].join('\n')
}

export interface DistillDependencies {
  ask?: (
    runtime: AIModelRuntime,
    question: Parameters<typeof askModel<DistillOutput>>[1]
  ) => Promise<DistillOutput>
  createRuntime?: typeof createAIModelRuntime
}

/**
 * Runs one bounded distillation pass over a document's Design Memory and records a pending
 * human-reviewed proposal if a durable preference emerges.
 */
export async function distillDesignMemoryProposal(
  memory: DocumentDesignMemory,
  deps: DistillDependencies = {}
): Promise<MemoryProposal | null> {
  if (memory.exemplars.length === 0 && memory.decisions.length === 0) return null
  if (memory.proposals.some((item) => item.status === 'pending')) return null

  const createRuntime = deps.createRuntime ?? createAIModelRuntime
  const ask =
    deps.ask ??
    ((rt: AIModelRuntime, q: Parameters<typeof askModel<DistillOutput>>[1]) =>
      askModel<DistillOutput>(rt, q))
  let runtime = await createRuntime('fast')
  if (!runtime || !answersQuestions(runtime)) runtime = await createRuntime('design')
  if (!runtime || !answersQuestions(runtime)) return null

  const output = await ask(runtime, {
    text: buildDistillPrompt(memory),
    maxOutputTokens: 350,
    thinking: 'off',
    answer: DISTILL_ANSWER
  })

  if (!output.hasRule || !output.rule.trim()) return null

  const basedOn = memory.decisions
    .filter((item) => !item.distilledAt)
    .slice(0, 12)
    .map((item) => item.id)

  return addMemoryProposal(memory.documentKey, {
    rule: output.rule
      .replace(/^[-*•]\s*/, '')
      .trim()
      .slice(0, 160),
    rationale: output.rationale.trim().slice(0, 220) || 'Distilled from recent design memory.',
    category: output.category,
    basedOn
  })
}
