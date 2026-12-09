import { colorToHex, parseColor } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/active-store'

import {
  hasDesignSystemBoardOnPage,
  readUpdatedColorsFromVariables,
  resolveLiveDesignSystemContract,
  type DesignSystemContract
} from './contract'
import { uiuxPackPreferences } from './preferences'

export interface RenderAuditResult {
  status: 'aligned' | 'drift_detected'
  checkedNodes: number
  offPaletteColors: string[]
  textViolations: string[]
  reminder?: string
}

export interface HTMLAuditResult {
  status: 'aligned' | 'drift_detected'
  textViolations: string[]
  missingCSSVariables: boolean
  reminder?: string
}

interface ColorRGB {
  r: number
  g: number
  b: number
}

const DESIGN_JARGON_PATTERNS: readonly RegExp[] = [
  /视差\s*Hero/i,
  /Bento\s*(?:卡片|网格|布局|Grid|Card)/i,
  /自动轮播进度条/,
  /Border\s*Beam/i,
  /Spotlight\s*Card/i,
  /Shimmer\s*(?:Button|CTA)/i,
  /Hold\s*to\s*Confirm/i,
  /Spring\s*Segmented/i,
  /Design\s*System\s*(?:locked|spec|board)/i,
  /UI\/UX\s*组件库/i
]

const INSTRUCTION_FLUFF_PATTERNS: readonly RegExp[] = [
  /每日为您精选/,
  /点击即可(?:使用|查看|体验|开启)/,
  /支持一键(?:永久)?归档/,
  /一站式[\u4e00-\u9fa5]{1,8}(?:平台|体验|工作台|方案)/,
  /全面赋能/,
  /为您(?:智能)?推荐\d+/,
  /Lorem\s+ipsum/i
]

const PLACEHOLDER_TEXT_PATTERNS: readonly RegExp[] = [
  /测试文本/,
  /\bprobe\b/i,
  /\bTODO\b/,
  /\bTBD\b/,
  /示例文案/,
  /\bdummy\b/i
]

const SEMANTIC_COLOR_EXEMPT_NAME_RE =
  /(?:code|syntax|terminal|snippet|illustration|artwork|avatar|chart|graph|sparkline|badge|status|photo|cover|thumbnail)/i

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
 * Scans visible UI strings for leaked design/prompt terminology or instruction-manual marketing
 * fluff so Production UI screens and HTML prototypes stay 100% authentic.
 */
export function auditProductionUIText(texts: readonly string[]): string[] {
  const violations = new Set<string>()
  for (const raw of texts) {
    const text = raw.trim()
    if (!text) continue
    for (const pattern of DESIGN_JARGON_PATTERNS) {
      const match = text.match(pattern)
      if (match) violations.add(`术语泄露: "${match[0]}"`)
    }
    for (const pattern of INSTRUCTION_FLUFF_PATTERNS) {
      const match = text.match(pattern)
      if (match) violations.add(`说明书废话: "${match[0]}"`)
    }
    for (const pattern of PLACEHOLDER_TEXT_PATTERNS) {
      const match = text.match(pattern)
      if (match) violations.add(`占位文本: "${match[0]}"`)
    }
    if (violations.size >= 8) break
  }
  return [...violations]
}

function stripHTMLToVisibleText(html: string): string[] {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  return withoutBlocks
    .split(/<[^>]+>/g)
    .map((chunk) => chunk.replace(/\s+/g, ' ').trim())
    .filter((chunk) => chunk.length >= 2)
}

/**
 * Audits an HTML interactive prototype against the locked Design System tokens and Production UI
 * anti-slop / zero-jargon rules.
 */
export function auditHTMLAgainstContract(
  html: string,
  contract: DesignSystemContract | null
): HTMLAuditResult {
  const visibleTexts = stripHTMLToVisibleText(html)
  const textViolations = auditProductionUIText(visibleTexts)
  const missingCSSVariables = Boolean(contract && !html.includes('--ds-'))

  if (textViolations.length === 0 && !missingCSSVariables) {
    return { status: 'aligned', textViolations: [], missingCSSVariables: false }
  }

  const reasons: string[] = []
  if (textViolations.length > 0) {
    reasons.push(
      `Found Production UI copy violations (${textViolations.join('; ')}). Replace all design jargon and instruction-manual fluff with real product content.`
    )
  }
  if (missingCSSVariables && contract) {
    reasons.push(
      `Locked Design System "${contract.title}" CSS variables (--ds-*) were not detected in the HTML. Bind your styles directly to the locked :root tokens.`
    )
  }
  return {
    status: 'drift_detected',
    textViolations,
    missingCSSVariables,
    reminder: reasons.join(' ')
  }
}

/**
 * Audits newly rendered canvas nodes against the locked Design System palette (fills + strokes)
 * and Production UI text rules.
 */
export function auditNodesAgainstContract(
  store: Pick<EditorStore, 'graph'>,
  contract: DesignSystemContract,
  rootNodeIds: readonly string[]
): RenderAuditResult {
  const liveColors = readUpdatedColorsFromVariables(store, contract.colors)
  const palette: ColorRGB[] = liveColors.map((token) => parseColor(token.hex))
  const offPalette = new Set<string>()
  const collectedTexts: string[] = []
  let checkedNodes = 0

  const checkColor = (c: Color): void => {
    if (isNeutralBlackOrWhite(c)) return
    const matches = palette.some((ref) => rgbDistance(c, ref) <= 0.09)
    if (!matches) offPalette.add(colorToHex(c).toUpperCase())
  }

  const visit = (nodeId: string, exemptFromPalette = false): void => {
    const node = store.graph.getNode(nodeId)
    if (!node || !node.visible) return
    checkedNodes += 1

    const hasImageFill = node.fills.some((fill) => fill.type === 'IMAGE' && fill.visible)
    const isSemanticArtwork =
      exemptFromPalette ||
      hasImageFill ||
      node.type === 'VECTOR' ||
      node.type === 'BOOLEAN_OPERATION' ||
      SEMANTIC_COLOR_EXEMPT_NAME_RE.test(node.name)

    if (!isSemanticArtwork) {
      for (const fill of node.fills) {
        if (fill.type !== 'SOLID' || !fill.visible || fill.opacity < 0.05) continue
        checkColor(fill.color)
      }
      for (const stroke of node.strokes) {
        if (!stroke.visible || stroke.opacity < 0.05) continue
        checkColor(stroke.color)
      }
    }
    if (node.type === 'TEXT' && node.text) {
      collectedTexts.push(node.text)
    }
    for (const child of store.graph.getChildren(nodeId)) {
      visit(child.id, isSemanticArtwork)
    }
  }

  for (const id of rootNodeIds) visit(id)

  const offPaletteColors = [...offPalette].slice(0, 8)
  const textViolations = auditProductionUIText(collectedTexts)
  if (offPaletteColors.length === 0 && textViolations.length === 0) {
    return { status: 'aligned', checkedNodes, offPaletteColors: [], textViolations: [] }
  }

  const reminders: string[] = []
  if (offPaletteColors.length > 0) {
    reminders.push(
      `Detected ${offPaletteColors.length} fill/stroke color(s) outside the locked "${contract.title}" palette (${offPaletteColors.join(', ')}). Replace them with tokens from the Design System palette.`
    )
  }
  if (textViolations.length > 0) {
    reminders.push(
      `Detected Production UI copy violations (${textViolations.join('; ')}). Remove all design jargon and instruction-manual fluff immediately.`
    )
  }

  return {
    status: 'drift_detected',
    checkedNodes,
    offPaletteColors,
    textViolations,
    reminder: reminders.join(' ')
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
 * Shared Design-System-First & Checkpoint gate used by BOTH the Figma `render` track and the
 * Interactive HTML `publish_html_prototype` track.
 */
export function checkDesignSystemGateForPrototype(
  store: EditorStore,
  currentRunId: string
): { blocked: false } | { blocked: true; code: string; message: string } {
  const prefs = uiuxPackPreferences.value
  if (!prefs.designSystemFirst) return { blocked: false }

  const contract = resolveLiveDesignSystemContract(store)
  const hasBoard = Boolean(contract) || hasDesignSystemBoardOnPage(store)

  if (!hasBoard) {
    return {
      blocked: true,
      code: 'DESIGN_SYSTEM_REQUIRED',
      message:
        'Design-System-First mode is enabled. You MUST establish the Design System BEFORE generating screens or an HTML prototype: call `recommend_uiux_stack` / `search_uiux_components` and `create_design_system_board` first.'
    }
  }

  if (
    prefs.confirmDesignSystemFirst &&
    contract &&
    !contract.confirmed &&
    contract.createdInRunId === currentRunId
  ) {
    return {
      blocked: true,
      code: 'DESIGN_SYSTEM_AWAITING_APPROVAL',
      message:
        'Checkpoint pause: the Design System board has just been placed on the canvas and is awaiting user review. Stop now, briefly present the locked palette, typography, and selected local UI/UX components, and invite the user to click Confirm or request tweaks.'
    }
  }

  return { blocked: false }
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
  if (!isTopLevelScreenRender(store, input)) return { blocked: false }
  if (uiuxPackPreferences.value.outputMode === 'html') {
    return {
      blocked: true,
      code: 'HTML_TRACK_ACTIVE',
      message:
        'Active output track is Interactive HTML Prototype (outputMode="html"). Do NOT render product screens onto the canvas or dispatch the canvas design team — keep the canvas clean with the Design System board only, and deliver or iterate on the interactive prototype exclusively via `publish_html_prototype`.'
    }
  }
  return checkDesignSystemGateForPrototype(store, currentRunId)
}

/**
 * Wraps the `render` tool with:
 * 1. Pre-render hard gate (enforces Design-System-First & Checkpoint approval pause), and
 * 2. Post-render compliance audit against the locked Design System palette & Production UI copy rules.
 */
export function wrapRenderWithDesignSystemGate<
  T extends { execute?: (...args: never[]) => unknown }
>(store: EditorStore, renderTool: T, getCurrentRunId: () => string): T {
  const originalExecute = renderTool.execute as
    | ((input: Record<string, unknown>, options: unknown) => Promise<unknown>)
    | undefined
  if (!originalExecute) return renderTool

  const wrapped = async (input: Record<string, unknown>, options: unknown): Promise<unknown> => {
    const gate = checkDesignSystemRenderGate(store, input, getCurrentRunId())
    if (gate.blocked) {
      return {
        error: gate.message,
        code: gate.code
      }
    }

    const result = await originalExecute(input, options)
    if (!isRenderToolResult(result) || result.error) return result

    const contract = resolveLiveDesignSystemContract(store)
    if (!contract) return result

    const renderedIds = extractRenderedIds(result)
    if (renderedIds.length === 0) return result

    const audit = auditNodesAgainstContract(store, contract, renderedIds)
    return {
      ...result,
      designSystemAudit: audit
    }
  }

  return {
    ...renderTool,
    execute: wrapped
  }
}
