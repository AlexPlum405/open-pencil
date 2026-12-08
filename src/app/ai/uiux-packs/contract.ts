import { useLocalStorage } from '@vueuse/core'
import { computed, type ComputedRef } from 'vue'

import { colorToHex, parseColor } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'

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
  /** Whether the user has approved this Design System to begin generating the prototype. */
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

function toTokenSlug(name: string, index: number): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
  return slug || `token-${index + 1}`
}

function isColorObject(value: unknown): value is Color {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'r' in (value as object) &&
    'g' in (value as object) &&
    'b' in (value as object)
  )
}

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

export function confirmDesignSystemContract(
  documentKey: string,
  store?: Pick<EditorStore, 'graph'>
): void {
  const existing = designSystemContracts.value[documentKey]
  if (!existing) return
  const syncedColors = store ? readUpdatedColorsFromVariables(store, existing.colors) : existing.colors
  designSystemContracts.value = {
    ...designSystemContracts.value,
    [documentKey]: {
      ...existing,
      colors: syncedColors,
      confirmed: true,
      updatedAt: Date.now()
    }
  }
}

export function clearDesignSystemContract(documentKey: string): void {
  if (!(documentKey in designSystemContracts.value)) return
  designSystemContracts.value = Object.fromEntries(
    Object.entries(designSystemContracts.value).filter(([key]) => key !== documentKey)
  )
}

/**
 * Checks whether a stored contract still corresponds to a live Design System board in the active
 * document. Clears stale contracts left over after deleting the board or creating a fresh file.
 */
export function resolveLiveDesignSystemContract(
  store: Pick<EditorStore, 'graph' | 'state'>
): DesignSystemContract | null {
  const docKey = chatDocumentId(store as EditorStore)
  const contract = getDesignSystemContract(docKey)
  if (!contract) return null
  if (contract.boardFrameId && !store.graph.getNode(contract.boardFrameId)) {
    clearDesignSystemContract(docKey)
    return null
  }
  return contract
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
 * Reads any manual edits the user made to the `DesignSystem` Variable collection back into the
 * contract's color tokens so subsequent AI generations stay 100% synced with human edits.
 */
export function readUpdatedColorsFromVariables(
  store: Pick<EditorStore, 'graph'>,
  colors: readonly DesignSystemColorToken[]
): DesignSystemColorToken[] {
  if (colors.length === 0) return [...colors]
  try {
    const collection = [...store.graph.variableCollections.values()].find(
      (col) => col.name === COLLECTION_NAME
    )
    if (!collection) return [...colors]
    const modeId = collection.defaultModeId
    const byName = new Map(
      store.graph
        .getVariablesForCollection(collection.id)
        .map((variable) => [variable.name.toLowerCase(), variable])
    )
    return colors.map((token, index) => {
      const varName = `color/${toTokenSlug(token.name, index)}`
      const variable = byName.get(varName.toLowerCase())
      const rawValue = variable?.valuesByMode[modeId]
      if (!isColorObject(rawValue)) return token
      const latestHex = colorToHex(rawValue).toUpperCase()
      return latestHex !== token.hex.toUpperCase() ? { ...token, hex: latestHex } : token
    })
  } catch {
    return [...colors]
  }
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
    for (const [index, token] of colors.entries()) {
      const varName = `color/${toTokenSlug(token.name, index)}`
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

/** Builds a copy-pasteable `:root` CSS Variables block for the HTML interactive prototype track. */
export function buildContractCSSVariables(colors: readonly DesignSystemColorToken[]): string {
  const entries = colors.map((token, index) => `  --ds-${toTokenSlug(token.name, index)}: ${token.hex};`)
  return `:root {\n${entries.join('\n')}\n}`
}

/**
 * Formats the active document's locked Design System contract (with live Variable sync) so every
 * subsequent turn stays strictly faithful to the chosen system across both Figma and HTML tracks.
 */
export function buildActiveContractPrompt(store: EditorStore): string {
  const contract = resolveLiveDesignSystemContract(store)
  if (!contract) return ''

  const liveColors = readUpdatedColorsFromVariables(store, contract.colors)
  const colorList = liveColors
    .map((c) => `${c.name}: ${c.hex}${c.role ? ` (${c.role})` : ''}`)
    .join(' | ')
  const compList = contract.components
    .map((c) => `  - [${c.packName}] ${c.componentName} (${c.kind}): ${c.usage} — ${c.interactionSpec}`)
    .join('\n')
  const cssBlock = buildContractCSSVariables(liveColors)
  const boardNode = contract.boardFrameId ? store.graph.getNode(contract.boardFrameId) : null
  const nextScreenX = boardNode ? Math.round(boardNode.x + boardNode.width + 160) : 1600

  return [
    `## ACTIVE DESIGN SYSTEM CONTRACT (LOCKED · ${contract.title})`,
    `Status: ${contract.confirmed ? 'CONFIRMED — follow strictly on every screen and HTML prototype' : 'PENDING USER APPROVAL — wait for user confirmation before generating the prototype'}`,
    `Theme: ${contract.theme} | Direction: ${contract.aestheticDirection}`,
    `Locked Palette (synced with DesignSystem Variables): ${colorList}`,
    `CSS Variables for HTML Prototype Track:\n\`\`\`css\n${cssBlock}\n\`\`\``,
    `Typography: ${contract.typography}`,
    `Surface / Radius / Elevation: ${contract.surfaceRules}`,
    `Locked Local UI/UX Components:\n${compList}`,
    `Canvas Placement Rule (Figma Track): Place the first product screen at x >= ${nextScreenX}, y = 0 (strictly to the right of the Design System board so frames never overlap it).`,
    'Compliance Rule: Reuse these exact color tokens, typography hierarchy, and surface rules strictly. NEVER print component names, design jargon, or feature-explainer fluff inside the product UI.'
  ].join('\n')
}
