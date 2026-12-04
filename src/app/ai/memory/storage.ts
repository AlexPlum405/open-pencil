import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import {
  DECISION_CATEGORIES,
  MAX_DECISIONS,
  MAX_EXEMPLARS,
  MAX_PROPOSALS,
  type DocumentDesignMemory,
  type ExploreConfig
} from './types'

const MEMORY_MAP_KEY = 'openpencil:design-memory:v1'
const EXPLORE_STORAGE_KEY = 'openpencil:ai-explore-config:v1'

const fingerprintSchema = v.object({
  colors: v.array(v.string()),
  fonts: v.array(v.string()),
  fontSizes: v.array(v.number()),
  radii: v.array(v.number()),
  spacings: v.array(v.number())
})

const exemplarSchema = v.object({
  nodeId: v.string(),
  pageId: v.string(),
  name: v.string(),
  width: v.number(),
  height: v.number(),
  note: v.optional(v.string()),
  thumbnailDataURL: v.optional(v.string()),
  fingerprint: fingerprintSchema,
  pinnedAt: v.number()
})

const decisionSchema = v.object({
  id: v.string(),
  summary: v.string(),
  rawText: v.optional(v.string()),
  category: v.picklist(DECISION_CATEGORIES),
  enabled: v.boolean(),
  sourceNodeId: v.optional(v.string()),
  distilledAt: v.optional(v.number()),
  createdAt: v.number()
})

const proposalSchema = v.object({
  id: v.string(),
  rule: v.string(),
  rationale: v.string(),
  category: v.picklist(DECISION_CATEGORIES),
  basedOn: v.array(v.string()),
  status: v.picklist(['pending', 'accepted', 'dismissed']),
  createdAt: v.number()
})

const documentMemorySchema = v.object({
  version: v.literal(1),
  documentKey: v.string(),
  exemplars: v.array(exemplarSchema),
  decisions: v.array(decisionSchema),
  proposals: v.array(proposalSchema),
  updatedAt: v.number()
})

const memoryMapSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.record(v.string(), documentMemorySchema)
)

const exploreConfigSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    enabled: v.boolean(),
    count: v.picklist([2, 3, 4])
  })
)

const persistedExplore = useLocalStorage<ExploreConfig>(
  EXPLORE_STORAGE_KEY,
  { enabled: false, count: 3 },
  {
    serializer: {
      read: (raw) => {
        const parsed = v.safeParse(exploreConfigSchema, raw)
        return parsed.success ? parsed.output : { enabled: false, count: 3 }
      },
      write: (value) => JSON.stringify(value)
    }
  }
)

const persistedMemories = useLocalStorage<Record<string, DocumentDesignMemory | undefined>>(
  MEMORY_MAP_KEY,
  {},
  {
    serializer: {
      read: (raw) => {
        const parsed = v.safeParse(memoryMapSchema, raw)
        return parsed.success ? parsed.output : {}
      },
      write: (value) => JSON.stringify(value)
    }
  }
)

export function readExploreConfigFromStorage(): ExploreConfig {
  return { ...persistedExplore.value }
}

export function writeExploreConfigToStorage(config: ExploreConfig): boolean {
  persistedExplore.value = { ...config }
  return true
}

export function readDesignMemoryFromStorage(documentKey: string): DocumentDesignMemory | null {
  const entry = persistedMemories.value[documentKey]
  if (!entry) return null
  return {
    ...entry,
    documentKey,
    exemplars: entry.exemplars.slice(0, MAX_EXEMPLARS),
    decisions: entry.decisions.slice(0, MAX_DECISIONS),
    proposals: entry.proposals.slice(0, MAX_PROPOSALS)
  }
}

export function writeDesignMemoryToStorage(
  documentKey: string,
  memory: DocumentDesignMemory
): DocumentDesignMemory {
  try {
    persistedMemories.value = { ...persistedMemories.value, [documentKey]: memory }
    return memory
  } catch {
    const slim: DocumentDesignMemory = {
      ...memory,
      exemplars: memory.exemplars.map((item) => ({ ...item, thumbnailDataURL: undefined }))
    }
    persistedMemories.value = { ...persistedMemories.value, [documentKey]: slim }
    return slim
  }
}

export function removeDesignMemoryFromStorage(documentKey: string): boolean {
  persistedMemories.value = Object.fromEntries(
    Object.entries(persistedMemories.value).filter(([key]) => key !== documentKey)
  )
  return true
}
