import { compact } from 'es-toolkit/array'
import { computed, shallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

import { buildDesignMdPromptSummary, parseDesignMd } from './parse'
import {
  readDesignSystemFromStorage,
  removeDesignSystemFromStorage,
  writeDesignSystemToStorage
} from './storage'
import { findStyleGuidePreset } from './style-guides'
import type { DesignMdSourceKind, DocumentDesignSystemState, StoredDesignMd } from './types'

const MAX_RAW_CHARS = 256_000

const cache = new Map<string, DocumentDesignSystemState>()
const revision = shallowRef(0)

function emptyState(documentKey: string): DocumentDesignSystemState {
  return {
    version: 1,
    documentKey,
    mode: 'none',
    presetId: null,
    designMd: null,
    updatedAt: 0
  }
}

export function getDocumentDesignSystem(documentKey: string): DocumentDesignSystemState {
  const cached = cache.get(documentKey)
  if (cached) return cached
  const restored = readDesignSystemFromStorage(documentKey) ?? emptyState(documentKey)
  cache.set(documentKey, restored)
  return restored
}

function saveState(
  documentKey: string,
  state: DocumentDesignSystemState
): DocumentDesignSystemState {
  const stamped: DocumentDesignSystemState = { ...state, documentKey, updatedAt: Date.now() }
  const persisted = writeDesignSystemToStorage(documentKey, stamped)
  cache.set(documentKey, persisted)
  revision.value++
  return persisted
}

export function useDocumentDesignSystem(getDocumentKey: () => string | null) {
  return computed<DocumentDesignSystemState | null>(() => {
    void revision.value
    const key = getDocumentKey()
    return key ? getDocumentDesignSystem(key) : null
  })
}

export function selectStyleGuidePreset(
  documentKey: string,
  presetId: string | null
): DocumentDesignSystemState {
  const current = getDocumentDesignSystem(documentKey)
  if (!presetId) {
    return saveState(documentKey, { ...current, mode: 'none', presetId: null })
  }
  return saveState(documentKey, { ...current, mode: 'preset', presetId })
}

export function setDocumentDesignMd(
  documentKey: string,
  input: {
    name: string
    raw: string
    sourceKind: DesignMdSourceKind
    sourcePath?: string
  }
): DocumentDesignSystemState {
  const current = getDocumentDesignSystem(documentKey)
  const boundedRaw = input.raw.slice(0, MAX_RAW_CHARS)
  const designMd: StoredDesignMd = {
    name: input.name.trim() || 'DESIGN.md',
    sourceKind: input.sourceKind,
    sourcePath: input.sourcePath,
    raw: boundedRaw,
    parsed: parseDesignMd(boundedRaw),
    loadedAt: Date.now()
  }
  return saveState(documentKey, {
    ...current,
    mode: 'design-md',
    designMd
  })
}

export function activateStoredDesignMd(documentKey: string): DocumentDesignSystemState {
  const current = getDocumentDesignSystem(documentKey)
  if (!current.designMd) return current
  return saveState(documentKey, { ...current, mode: 'design-md' })
}

export function clearDocumentDesignMd(documentKey: string): DocumentDesignSystemState {
  const current = getDocumentDesignSystem(documentKey)
  const nextMode =
    current.mode === 'design-md' ? (current.presetId ? 'preset' : 'none') : current.mode
  return saveState(documentKey, {
    ...current,
    mode: nextMode,
    designMd: null
  })
}

export function clearDocumentDesignSystem(documentKey: string): void {
  cache.delete(documentKey)
  removeDesignSystemFromStorage(documentKey)
  revision.value++
}

function syncedVariableHint(graph?: SceneGraph): string {
  if (!graph) return ''
  const col = graph.getLiveCollections().find((item) => item.name === 'DesignSystem')
  if (!col) return ''
  const vars = graph.getVariablesForCollection(col.id)
  if (vars.length === 0) return ''
  const names = vars
    .slice(0, 24)
    .map((variable) => variable.name)
    .join(', ')
  const modes = col.modes.map((mode) => mode.name).join(' / ')
  return `Document already has a synced "DesignSystem" variable collection (modes: ${modes}). Prefer binding via designVar('DesignSystem', '<name>') for matching tokens: ${names}.`
}

/**
 * Builds the active Design System instruction block (either the bound `DESIGN.md` budgeted summary
 * or the selected built-in Style Guide) ready to append to model context.
 */
export function buildDesignSystemContext(
  state: DocumentDesignSystemState | null,
  graph?: SceneGraph
): string {
  if (!state || state.mode === 'none') return ''
  const varHint = syncedVariableHint(graph)

  if (state.mode === 'preset') {
    const preset = findStyleGuidePreset(state.presetId)
    if (!preset) return ''
    const tokenLines = Object.entries(preset.tokens.colors)
      .map(([name, val]) => `- ${name}: light ${val.light} / dark ${val.dark}`)
      .join('\n')
    return compact([
      preset.guidance,
      `Primary fonts: heading ${preset.fonts.heading}, body ${preset.fonts.body}${preset.fonts.mono ? `, mono ${preset.fonts.mono}` : ''}.`,
      `Reference tokens:\n${tokenLines}`,
      varHint
    ]).join('\n\n')
  }

  if (state.designMd) {
    const summary = buildDesignMdPromptSummary(state.designMd.parsed, state.designMd.raw)
    return compact([
      `Follow the active project DESIGN.md specification ("${state.designMd.name}") strictly for palette, typography, radii, elevation, and anti-patterns:`,
      summary,
      varHint
    ]).join('\n\n')
  }

  return ''
}
