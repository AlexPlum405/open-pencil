export type DecisionCategory = 'color' | 'typography' | 'layout' | 'component' | 'tone'

export const DECISION_CATEGORIES: readonly DecisionCategory[] = [
  'color',
  'typography',
  'layout',
  'component',
  'tone'
]

export const MAX_EXEMPLARS = 4
export const MAX_DECISIONS = 16
export const MAX_PROPOSALS = 10

/** Compact structural style fingerprint extracted from a pinned exemplar frame. */
export interface DesignFingerprint {
  colors: string[]
  fonts: string[]
  fontSizes: number[]
  radii: number[]
  spacings: number[]
}

/** A canvas layer pinned by the user as a visual north star for future AI turns. */
export interface DesignExemplar {
  nodeId: string
  pageId: string
  name: string
  width: number
  height: number
  note?: string
  thumbnailDataURL?: string
  fingerprint: DesignFingerprint
  pinnedAt: number
}

/** A durable preference or rule captured from user feedback or entered manually. */
export interface DesignDecision {
  id: string
  summary: string
  rawText?: string
  category: DecisionCategory
  enabled: boolean
  sourceNodeId?: string
  distilledAt?: number
  createdAt: number
}

export type ProposalStatus = 'pending' | 'accepted' | 'dismissed'

/**
 * A rule proposed by the distiller from accumulated decisions and exemplars.
 * Only enters active rules once the user accepts it; dismissed rules are kept so they are not re-pitched.
 */
export interface MemoryProposal {
  id: string
  rule: string
  rationale: string
  category: DecisionCategory
  basedOn: string[]
  status: ProposalStatus
  createdAt: number
}

export interface DocumentDesignMemory {
  version: 1
  documentKey: string
  exemplars: DesignExemplar[]
  decisions: DesignDecision[]
  proposals: MemoryProposal[]
  updatedAt: number
}

export type ExploreOptionCount = 2 | 3 | 4

export interface ExploreConfig {
  enabled: boolean
  count: ExploreOptionCount
}

export interface ExploreOptionNode {
  id: string
  label: string
  name: string
  x: number
  y: number
  width: number
  height: number
}
