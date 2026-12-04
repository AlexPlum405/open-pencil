import { computed, shallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

import {
  readDesignMemoryFromStorage,
  readExploreConfigFromStorage,
  removeDesignMemoryFromStorage,
  writeDesignMemoryToStorage,
  writeExploreConfigToStorage
} from './storage'
import {
  MAX_DECISIONS,
  MAX_EXEMPLARS,
  MAX_PROPOSALS,
  type DecisionCategory,
  type DesignDecision,
  type DesignExemplar,
  type DocumentDesignMemory,
  type ExploreConfig,
  type ExploreOptionCount,
  type MemoryProposal
} from './types'

const cache = new Map<string, DocumentDesignMemory>()
const revision = shallowRef(0)

export const exploreConfig = shallowRef<ExploreConfig>(readExploreConfigFromStorage())

export function setExploreEnabled(enabled: boolean): void {
  const next: ExploreConfig = { ...exploreConfig.value, enabled }
  exploreConfig.value = next
  writeExploreConfigToStorage(next)
}

export function setExploreCount(count: ExploreOptionCount): void {
  const next: ExploreConfig = { ...exploreConfig.value, count }
  exploreConfig.value = next
  writeExploreConfigToStorage(next)
}

function emptyMemory(documentKey: string): DocumentDesignMemory {
  return {
    version: 1,
    documentKey,
    exemplars: [],
    decisions: [],
    proposals: [],
    updatedAt: 0
  }
}

export function getDocumentDesignMemory(documentKey: string): DocumentDesignMemory {
  const cached = cache.get(documentKey)
  if (cached) return cached
  const restored = readDesignMemoryFromStorage(documentKey) ?? emptyMemory(documentKey)
  cache.set(documentKey, restored)
  return restored
}

function saveMemory(documentKey: string, memory: DocumentDesignMemory): DocumentDesignMemory {
  const stamped: DocumentDesignMemory = { ...memory, documentKey, updatedAt: Date.now() }
  const persisted = writeDesignMemoryToStorage(documentKey, stamped)
  cache.set(documentKey, persisted)
  revision.value++
  return persisted
}

export function useDocumentDesignMemory(getDocumentKey: () => string | null) {
  return computed<DocumentDesignMemory | null>(() => {
    void revision.value
    const key = getDocumentKey()
    return key ? getDocumentDesignMemory(key) : null
  })
}

export function isNodePinnedInMemory(documentKey: string, nodeId: string): boolean {
  void revision.value
  return getDocumentDesignMemory(documentKey).exemplars.some(
    (exemplar) => exemplar.nodeId === nodeId
  )
}

export function pinDesignExemplar(
  documentKey: string,
  exemplar: DesignExemplar
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const without = current.exemplars.filter((item) => item.nodeId !== exemplar.nodeId)
  const exemplars = [exemplar, ...without].slice(0, MAX_EXEMPLARS)
  return saveMemory(documentKey, { ...current, exemplars })
}

export function unpinDesignExemplar(documentKey: string, nodeId: string): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const exemplars = current.exemplars.filter((item) => item.nodeId !== nodeId)
  if (exemplars.length === current.exemplars.length) return current
  return saveMemory(documentKey, { ...current, exemplars })
}

export function updateDesignExemplarNote(
  documentKey: string,
  nodeId: string,
  note: string
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const trimmed = note.trim() || undefined
  const exemplars = current.exemplars.map((item) =>
    item.nodeId === nodeId ? { ...item, note: trimmed } : item
  )
  return saveMemory(documentKey, { ...current, exemplars })
}

export function pruneMissingExemplars(
  documentKey: string,
  graph: SceneGraph
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const exemplars = current.exemplars.filter((item) => Boolean(graph.getNode(item.nodeId)))
  if (exemplars.length === current.exemplars.length) return current
  return saveMemory(documentKey, { ...current, exemplars })
}

export function addDesignDecision(
  documentKey: string,
  input: {
    summary: string
    rawText?: string
    category?: DecisionCategory
    sourceNodeId?: string
  }
): DesignDecision | null {
  const summary = input.summary.trim()
  if (!summary) return null
  const current = getDocumentDesignMemory(documentKey)
  const duplicate = current.decisions.find(
    (item) => item.summary.toLowerCase() === summary.toLowerCase()
  )
  if (duplicate) return duplicate
  const decision: DesignDecision = {
    id: crypto.randomUUID(),
    summary: summary.slice(0, 160),
    rawText: input.rawText?.trim() || undefined,
    category: input.category ?? 'tone',
    enabled: true,
    sourceNodeId: input.sourceNodeId,
    createdAt: Date.now()
  }
  const decisions = [decision, ...current.decisions].slice(0, MAX_DECISIONS)
  saveMemory(documentKey, { ...current, decisions })
  return decision
}

export function toggleDesignDecision(
  documentKey: string,
  decisionId: string
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const decisions = current.decisions.map((item) =>
    item.id === decisionId ? { ...item, enabled: !item.enabled } : item
  )
  return saveMemory(documentKey, { ...current, decisions })
}

export function removeDesignDecision(
  documentKey: string,
  decisionId: string
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const decisions = current.decisions.filter((item) => item.id !== decisionId)
  if (decisions.length === current.decisions.length) return current
  return saveMemory(documentKey, { ...current, decisions })
}

export function addMemoryProposal(
  documentKey: string,
  input: Omit<MemoryProposal, 'id' | 'status' | 'createdAt'>
): MemoryProposal {
  const current = getDocumentDesignMemory(documentKey)
  const proposal: MemoryProposal = {
    ...input,
    id: crypto.randomUUID(),
    status: 'pending',
    createdAt: Date.now()
  }
  const decisions = current.decisions.map((item) =>
    input.basedOn.includes(item.id) ? { ...item, distilledAt: Date.now() } : item
  )
  const proposals = [proposal, ...current.proposals].slice(0, MAX_PROPOSALS)
  saveMemory(documentKey, { ...current, decisions, proposals })
  return proposal
}

export function resolveMemoryProposal(
  documentKey: string,
  proposalId: string,
  accept: boolean
): DocumentDesignMemory {
  const current = getDocumentDesignMemory(documentKey)
  const target = current.proposals.find((item) => item.id === proposalId)
  if (target?.status !== 'pending') return current
  const proposals: MemoryProposal[] = current.proposals.map((item) =>
    item.id === proposalId ? { ...item, status: accept ? 'accepted' : 'dismissed' } : item
  )
  let decisions = current.decisions
  if (accept) {
    const cleanRule = target.rule.replace(/^[-*]\s*/, '').trim()
    const exists = decisions.some((item) => item.summary.toLowerCase() === cleanRule.toLowerCase())
    if (cleanRule && !exists) {
      decisions = [
        {
          id: crypto.randomUUID(),
          summary: cleanRule.slice(0, 160),
          category: target.category,
          enabled: true,
          distilledAt: Date.now(),
          createdAt: Date.now()
        },
        ...decisions
      ].slice(0, MAX_DECISIONS)
    }
  }
  return saveMemory(documentKey, { ...current, decisions, proposals })
}

export function clearDocumentDesignMemory(documentKey: string): void {
  cache.delete(documentKey)
  removeDesignMemoryFromStorage(documentKey)
  revision.value++
}
