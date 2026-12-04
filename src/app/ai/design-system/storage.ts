import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import { buildDesignMdPromptSummary } from './parse'
import type { DocumentDesignSystemState } from './types'

const STORAGE_MAP_KEY = 'openpencil:design-system:v1'

const colorTokenSchema = v.object({
  name: v.string(),
  light: v.optional(v.string()),
  dark: v.optional(v.string()),
  usage: v.optional(v.string())
})

const scalarTokenSchema = v.object({
  name: v.string(),
  value: v.number(),
  unit: v.picklist(['px', 'rem', 'em', 'unitless']),
  kind: v.picklist(['radius', 'spacing', 'fontSize', 'other']),
  usage: v.optional(v.string())
})

const sectionSchema = v.object({
  level: v.number(),
  heading: v.string(),
  content: v.string()
})

const parsedDesignMdSchema = v.object({
  title: v.string(),
  summary: v.string(),
  colors: v.array(colorTokenSchema),
  scalars: v.array(scalarTokenSchema),
  fonts: v.array(v.string()),
  rules: v.array(v.string()),
  sections: v.array(sectionSchema),
  rawLength: v.number()
})

const storedDesignMdSchema = v.object({
  name: v.string(),
  sourceKind: v.picklist(['uploaded', 'pasted', 'project', 'exported']),
  sourcePath: v.optional(v.string()),
  raw: v.string(),
  parsed: parsedDesignMdSchema,
  loadedAt: v.number()
})

const documentDesignSystemSchema = v.object({
  version: v.literal(1),
  documentKey: v.string(),
  mode: v.picklist(['none', 'preset', 'design-md']),
  presetId: v.nullable(v.string()),
  designMd: v.nullable(storedDesignMdSchema),
  updatedAt: v.number()
})

const designSystemMapSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.record(v.string(), documentDesignSystemSchema)
)

const persistedDesignSystems = useLocalStorage<
  Record<string, DocumentDesignSystemState | undefined>
>(
  STORAGE_MAP_KEY,
  {},
  {
    serializer: {
      read: (raw) => {
        const parsed = v.safeParse(designSystemMapSchema, raw)
        return parsed.success ? parsed.output : {}
      },
      write: (value) => JSON.stringify(value)
    }
  }
)

export function readDesignSystemFromStorage(documentKey: string): DocumentDesignSystemState | null {
  const entry = persistedDesignSystems.value[documentKey]
  return entry ? { ...entry, documentKey } : null
}

export function writeDesignSystemToStorage(
  documentKey: string,
  state: DocumentDesignSystemState
): DocumentDesignSystemState {
  try {
    persistedDesignSystems.value = { ...persistedDesignSystems.value, [documentKey]: state }
    return state
  } catch {
    if (!state.designMd) return state
    const trimmedRaw = buildDesignMdPromptSummary(state.designMd.parsed, state.designMd.raw, 12_000)
    const compact: DocumentDesignSystemState = {
      ...state,
      designMd: { ...state.designMd, raw: trimmedRaw }
    }
    persistedDesignSystems.value = { ...persistedDesignSystems.value, [documentKey]: compact }
    return compact
  }
}

export function removeDesignSystemFromStorage(documentKey: string): boolean {
  persistedDesignSystems.value = Object.fromEntries(
    Object.entries(persistedDesignSystems.value).filter(([key]) => key !== documentKey)
  )
  return true
}
