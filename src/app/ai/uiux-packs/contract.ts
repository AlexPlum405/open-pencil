import { useLocalStorage } from '@vueuse/core'
import { computed, type ComputedRef } from 'vue'

import { parseColor } from '@open-pencil/scene-graph/color'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import type { EditorStore } from '@/app/editor/active-store'

import type { DesignSystemColorToken, DesignSystemComponentChoice } from './board'

export interface DesignSystemContract {
  documentKey: string
  boardFrameId: string
  title: string
  theme: 'dark' | 'light'
  aestheticDirection: string
  typography: string
  surfaceRules: string
  colors: DesignSystemColorToken[]
  components: DesignSystemComponentChoice[]
  /** Whether the user has approved this Design System to begin drawing product screens. */
  confirmed: boolean
  /** Run ID that created or last updated this board, used to pause once for user review. */
  createdInRunId: string | null
  updatedAt: number
}

const STORAGE_KEY = 'open-pencil:ds-contract:v1'
const COLLECTION_NAME = 'DesignSystem'

export const designSystemContracts = useLocalStorage<Partial<Record<string, DesignSystemContract>>>(
  STORAGE_KEY,
  {},
  { mergeDefaults: true }
)

export function getDesignSystemContract(documentKey: string | null): DesignSystemContract | null {
  if (!documentKey) return null
  return designSystemContracts.value[documentKey] ?? null
}

export function useDocumentDesignSystemContract(
  documentKey: () => string | null
): ComputedRef<DesignSystemContract | null> {
  return computed(() => getDesignSystemContract(documentKey()))
}

export function saveDesignSystemContract(
  documentKey: string,
  contract: DesignSystemContract
): void {
  designSystemContracts.value = {
    ...designSystemContracts.value,
    [documentKey]: contract
  }
}

export function confirmDesignSystemContract(documentKey: string): void {
  const existing = designSystemContracts.value[documentKey]
  if (!existing || existing.confirmed) return
  designSystemContracts.value = {
    ...designSystemContracts.value,
    [documentKey]: { ...existing, confirmed: true, updatedAt: Date.now() }
  }
}

export function clearDesignSystemContract(documentKey: string): void {
  if (!(documentKey in designSystemContracts.value)) return
  designSystemContracts.value = Object.fromEntries(
    Object.entries(designSystemContracts.value).filter(([key]) => key !== documentKey)
  )
}

/** Checks whether a Design System board currently exists on the active page. */
export function hasDesignSystemBoardOnPage(
  store: Pick<EditorStore, 'graph' | 'state'>
): boolean {
  const children = store.graph.getChildren(store.state.currentPageId)
  return children.some(
    (node) => node.visible && node.type === 'FRAME' && /^Design System\s*[·:-]/i.test(node.name)
  )
}

/**
 * Automatically syncs the Design System color tokens into the document's native `DesignSystem`
 * variable collection so subsequent screens and human edits can bind directly to them.
 */
export function syncContractColorsToVariables(
  store: EditorStore,
  colors: readonly DesignSystemColorToken[],
  theme: 'dark' | 'light'
): { collectionName: string; synced: number } {
  if (colors.length === 0) return { collectionName: COLLECTION_NAME, synced: 0 }
  try {
    const figma = makeFigmaFromStore(store)
    const existingCol = figma.variables
      .getLocalVariableCollections()
      .find((col) => col.name === COLLECTION_NAME)
    const collection = existingCol ?? figma.variables.createVariableCollection(COLLECTION_NAME)
    const modeId = collection.defaultModeId
    const byName = new Map(
      store.graph
        .getVariablesForCollection(collection.id)
        .map((variable) => [variable.name.toLowerCase(), variable])
    )
    const colorSpace = store.graph.documentColorSpace
    let synced = 0
    for (const token of colors) {
      const slug = token.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/gu, '-')
        .replace(/^-+|-+$/gu, '')
      const varName = `color/${slug || `token-${synced + 1}`}`
      const existingVar = byName.get(varName.toLowerCase())
      const target =
        existingVar?.type === 'COLOR'
          ? figma.variables.getVariableById(existingVar.id)
          : figma.variables.createVariable(varName, collection.id, 'COLOR')
      if (!target) continue
      target.setValueForMode(modeId, parseColor(token.hex, colorSpace))
      synced += 1
    }
    const modeLabel = theme === 'dark' ? 'Dark' : 'Light'
    if (collection.modes.length === 1 && collection.modes[0]?.name === 'Mode 1') {
      collection.renameMode(modeId, modeLabel)
    }
    return { collectionName: COLLECTION_NAME, synced }
  } catch {
    return { collectionName: COLLECTION_NAME, synced: 0 }
  }
}

/**
 * Formats the active document's locked Design System contract so every subsequent turn (even after
 * context compaction or reopening the document) stays strictly faithful to the chosen system.
 */
export function buildActiveContractPrompt(store: EditorStore): string {
  const docKey = chatDocumentId(store)
  const contract = getDesignSystemContract(docKey)
  if (!contract) return ''

  const colorList = contract.colors
    .map((c) => `${c.name}: ${c.hex}${c.role ? ` (${c.role})` : ''}`)
    .join(' | ')
  const compList = contract.components
    .map((c) => `  - [${c.packName}] ${c.componentName} (${c.kind}): ${c.usage} — ${c.interactionSpec}`)
    .join('\n')

  return [
    `## ACTIVE DESIGN SYSTEM CONTRACT (LOCKED · ${contract.title})`,
    `Status: ${contract.confirmed ? 'CONFIRMED — follow strictly on every screen' : 'PENDING USER APPROVAL — wait for user confirmation before drawing product screens'}`,
    `Theme: ${contract.theme} | Direction: ${contract.aestheticDirection}`,
    `Locked Palette (also synced to DesignSystem Variables): ${colorList}`,
    `Typography: ${contract.typography}`,
    `Surface / Radius / Elevation: ${contract.surfaceRules}`,
    `Locked Local UI/UX Components:\n${compList}`,
    'Compliance Rule: Every new screen you render MUST reuse these exact color hexes, typography hierarchy, surface rules, and wire the selected UX/Motion patterns with `set_interaction` where applicable.'
  ].join('\n')
}
