import { parseColor } from '@open-pencil/scene-graph/color'

import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import type { EditorStore } from '@/app/editor/active-store'

import { findStyleGuidePreset } from './style-guides'
import type { DocumentDesignSystemState, ParsedDesignMd, StyleGuidePreset } from './types'

const COLLECTION_NAME = 'DesignSystem'

export interface SyncVariablesResult {
  collectionName: string
  created: number
  updated: number
  modes: string[]
}

interface SyncEntry {
  name: string
  type: 'COLOR' | 'FLOAT'
  light?: string | number
  dark?: string | number
}

function entriesFromPreset(preset: StyleGuidePreset): SyncEntry[] {
  const entries: SyncEntry[] = []
  for (const [name, value] of Object.entries(preset.tokens.colors)) {
    entries.push({ name, type: 'COLOR', light: value.light, dark: value.dark })
  }
  for (const [name, value] of Object.entries(preset.tokens.radii)) {
    entries.push({ name, type: 'FLOAT', light: value, dark: value })
  }
  for (const [name, value] of Object.entries(preset.tokens.spacing)) {
    entries.push({ name, type: 'FLOAT', light: value, dark: value })
  }
  return entries
}

function entriesFromDesignMd(parsed: ParsedDesignMd): SyncEntry[] {
  const entries: SyncEntry[] = []
  for (const token of parsed.colors) {
    const light = token.light ?? token.dark
    const dark = token.dark ?? token.light
    if (!light && !dark) continue
    entries.push({ name: token.name, type: 'COLOR', light, dark })
  }
  for (const scalar of parsed.scalars) {
    if (!Number.isFinite(scalar.value)) continue
    entries.push({ name: scalar.name, type: 'FLOAT', light: scalar.value, dark: scalar.value })
  }
  return entries
}

function ensureModes(
  collection: ReturnType<
    ReturnType<typeof makeFigmaFromStore>['variables']['createVariableCollection']
  >,
  hasDualTheme: boolean
): { lightModeId: string; darkModeId: string | null } {
  const modes = collection.modes
  let light = modes.find((m) => /^light$/i.test(m.name))
  let dark = modes.find((m) => /^dark$/i.test(m.name))

  if (!light && modes.length > 0) {
    if (dark && modes.length === 1) {
      const id = collection.addMode('Light')
      light = { modeId: id, name: 'Light' }
    } else {
      const first = modes.find((m) => m !== dark) ?? modes[0]
      collection.renameMode(first.modeId, 'Light')
      light = { modeId: first.modeId, name: 'Light' }
    }
  }

  if (hasDualTheme && !dark) {
    const id = collection.addMode('Dark')
    dark = { modeId: id, name: 'Dark' }
  }

  return {
    lightModeId: light?.modeId ?? collection.defaultModeId,
    darkModeId: dark?.modeId ?? null
  }
}

function upsertEntries(
  store: EditorStore,
  entries: readonly SyncEntry[],
  hasDualTheme: boolean
): SyncVariablesResult {
  const figma = makeFigmaFromStore(store)
  const existing = figma.variables
    .getLocalVariableCollections()
    .find((col) => col.name === COLLECTION_NAME)
  const collection = existing ?? figma.variables.createVariableCollection(COLLECTION_NAME)
  const { lightModeId, darkModeId } = ensureModes(collection, hasDualTheme)

  const byName = new Map(
    store.graph
      .getVariablesForCollection(collection.id)
      .map((variable) => [variable.name.toLowerCase(), variable])
  )

  let created = 0
  let updated = 0
  const colorSpace = store.graph.documentColorSpace

  for (const entry of entries) {
    const existingVar = byName.get(entry.name.toLowerCase())
    const variable =
      existingVar && existingVar.type === entry.type
        ? figma.variables.getVariableById(existingVar.id)
        : null
    const target = variable ?? figma.variables.createVariable(entry.name, collection.id, entry.type)
    if (variable) updated++
    else created++

    if (entry.type === 'COLOR') {
      if (typeof entry.light === 'string') {
        target.setValueForMode(lightModeId, parseColor(entry.light, colorSpace))
      }
      if (darkModeId && typeof entry.dark === 'string') {
        target.setValueForMode(darkModeId, parseColor(entry.dark, colorSpace))
      }
    } else {
      if (typeof entry.light === 'number') {
        target.setValueForMode(lightModeId, entry.light)
      }
      if (darkModeId && typeof entry.dark === 'number') {
        target.setValueForMode(darkModeId, entry.dark)
      }
    }
  }

  store.requestRender()
  const finalCol = store.graph.variableCollections.get(collection.id)
  return {
    collectionName: COLLECTION_NAME,
    created,
    updated,
    modes: finalCol?.modes.map((m) => m.name) ?? ['Light']
  }
}

/**
 * Syncs the active style guide preset or parsed `DESIGN.md` tokens into the document's native
 * `DesignSystem` variable collection (with Light/Dark modes when available).
 */
export function syncDesignSystemToVariables(
  store: EditorStore,
  state: DocumentDesignSystemState
): SyncVariablesResult | null {
  if (state.mode === 'preset') {
    const preset = findStyleGuidePreset(state.presetId)
    if (!preset) return null
    return upsertEntries(store, entriesFromPreset(preset), true)
  }
  if (state.mode === 'design-md' && state.designMd) {
    const entries = entriesFromDesignMd(state.designMd.parsed)
    if (entries.length === 0) return null
    const hasDualTheme = state.designMd.parsed.colors.some(
      (c) => Boolean(c.light) && Boolean(c.dark) && c.light !== c.dark
    )
    return upsertEntries(store, entries, hasDualTheme)
  }
  return null
}
