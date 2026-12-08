import { colorToHex, parseColor } from '@open-pencil/scene-graph/color'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import type { EditorStore } from '@/app/editor/active-store'

import {
  getDesignSystemContract,
  hasDesignSystemBoardOnPage,
  type DesignSystemContract
} from './contract'
import { uiuxPackPreferences } from './preferences'

export interface RenderAuditResult {
  status: 'aligned' | 'drift_detected'
  checkedNodes: number
  offPaletteColors: string[]
  reminder?: string
}

interface ColorRGB {
  r: number
  g: number
  b: number
}

function rgbDistance(a: ColorRGB, b: ColorRGB): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)
}

function isNeutralBlackOrWhite(c: ColorRGB): boolean {
  const max = Math.max(c.r, c.g, c.b)
  const min = Math.min(c.r, c.g, c.b)
  if (max - min > 0.04) return false
  return max >= 0.94 || min <= 0.08
}

/**
 * Audits newly rendered nodes against the locked Design System palette so any color drift is
 * surfaced immediately in the tool result for self-correction.
 */
export function auditNodesAgainstContract(
  store: Pick<EditorStore, 'graph'>,
  contract: DesignSystemContract,
  rootNodeIds: readonly string[]
): RenderAuditResult {
  const palette: ColorRGB[] = contract.colors.map((token) => parseColor(token.hex))
  const offPalette = new Set<string>()
  let checkedNodes = 0

  const visit = (nodeId: string): void => {
    const node = store.graph.getNode(nodeId)
    if (!node || !node.visible) return
    checkedNodes += 1
    for (const fill of node.fills) {
      if (fill.type !== 'SOLID' || !fill.visible || fill.opacity < 0.05) continue
      const c = fill.color
      if (isNeutralBlackOrWhite(c)) continue
      const matches = palette.some((ref) => rgbDistance(c, ref) <= 0.09)
      if (!matches) offPalette.add(colorToHex(c).toUpperCase())
    }
    for (const child of store.graph.getChildren(nodeId)) {
      visit(child.id)
    }
  }

  for (const id of rootNodeIds) visit(id)

  const offPaletteColors = [...offPalette].slice(0, 8)
  if (offPaletteColors.length === 0) {
    return { status: 'aligned', checkedNodes, offPaletteColors: [] }
  }
  return {
    status: 'drift_detected',
    checkedNodes,
    offPaletteColors,
    reminder: `Detected ${offPaletteColors.length} fill color(s) outside the locked "${contract.title}" palette (${offPaletteColors.join(', ')}). Replace them with tokens from the Design System palette unless intentional photography/illustration.`
  }
}

function isTopLevelScreenRender(
  store: Pick<EditorStore, 'state'>,
  input: Record<string, unknown>
): boolean {
  const parentId = typeof input.parentId === 'string' ? input.parentId : null
  const replaceId = typeof input.replaceId === 'string' ? input.replaceId : null
  if (replaceId) return false
  return !parentId || parentId === store.state.currentPageId
}

interface RenderToolResult {
  id?: unknown
  nodeId?: unknown
  ids?: unknown
  error?: unknown
}

function isRenderToolResult(value: unknown): value is RenderToolResult {
  return Boolean(value) && typeof value === 'object'
}

function extractRenderedIds(result: unknown): string[] {
  if (!isRenderToolResult(result)) return []
  const ids: string[] = []
  if (typeof result.id === 'string') ids.push(result.id)
  if (typeof result.nodeId === 'string') ids.push(result.nodeId)
  if (Array.isArray(result.ids)) {
    for (const item of result.ids) {
      if (typeof item === 'string') ids.push(item)
    }
  }
  return ids
}

/**
 * Evaluates whether a `render` call should be hard-blocked by Design-System-First or Checkpoint
 * rules before it mutates the canvas.
 */
export function checkDesignSystemRenderGate(
  store: EditorStore,
  input: Record<string, unknown>,
  currentRunId: string
): { blocked: false } | { blocked: true; code: string; message: string } {
  const prefs = uiuxPackPreferences.value
  if (!prefs.designSystemFirst) return { blocked: false }

  const docKey = chatDocumentId(store)
  const contract = getDesignSystemContract(docKey)
  const hasBoard = Boolean(contract) || hasDesignSystemBoardOnPage(store)

  if (!hasBoard && isTopLevelScreenRender(store, input)) {
    return {
      blocked: true,
      code: 'DESIGN_SYSTEM_REQUIRED',
      message:
        'Design-System-First mode is enabled. You MUST establish the Design System on the canvas BEFORE drawing product screens: first call `recommend_uiux_stack` or `search_uiux_components` to choose modern local UI/UX components, then call `create_design_system_board` to place the Design System board on the canvas.'
    }
  }

  if (
    prefs.confirmDesignSystemFirst &&
    contract &&
    !contract.confirmed &&
    contract.createdInRunId === currentRunId &&
    isTopLevelScreenRender(store, input)
  ) {
    return {
      blocked: true,
      code: 'DESIGN_SYSTEM_AWAITING_APPROVAL',
      message:
        'Checkpoint pause: the Design System board has just been placed on the canvas and is awaiting user review. Stop calling `render` now, briefly present the palette, typography, and selected local UI/UX components to the user, and invite them to click "Confirm & Draw Screens" or request tweaks.'
    }
  }

  return { blocked: false }
}

/**
 * Wraps the `render` tool with:
 * 1. Pre-render hard gate (enforces Design-System-First & Checkpoint approval pause), and
 * 2. Post-render compliance audit against the locked Design System palette.
 */
export function wrapRenderWithDesignSystemGate<T extends { execute?: (...args: never[]) => unknown }>(
  store: EditorStore,
  renderTool: T,
  getCurrentRunId: () => string
): T {
  const originalExecute = renderTool.execute as
    | ((input: Record<string, unknown>, options: unknown) => Promise<unknown>)
    | undefined
  if (!originalExecute) return renderTool

  return {
    ...renderTool,
    execute: async (input: Record<string, unknown>, options: unknown) => {
      const gate = checkDesignSystemRenderGate(store, input, getCurrentRunId())
      if (gate.blocked) {
        return { error: gate.code, message: gate.message }
      }

      const result = await originalExecute(input, options)
      const contract = getDesignSystemContract(chatDocumentId(store))
      if (contract && isRenderToolResult(result) && !('error' in result)) {
        const ids = extractRenderedIds(result)
        if (ids.length > 0) {
          const audit = auditNodesAgainstContract(store, contract, ids)
          return Object.assign({}, result, { designSystemAudit: audit })
        }
      }
      return result
    }
  }
}
