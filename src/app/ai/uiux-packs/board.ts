import type { Fill, SceneGraph, Stroke } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'
import type { Vector } from '@open-pencil/scene-graph/primitives'

export interface DesignSystemBoardStore {
  graph: SceneGraph
  state: { currentPageId: string }
  runLayoutForNode?(id: string): void
  requestRender(): void
}

export interface DesignSystemColorToken {
  name: string
  hex: string
  role?: string
}

export interface DesignSystemComponentChoice {
  packName: string
  componentName: string
  kind: 'UI' | 'UX' | 'Motion'
  usage: string
  interactionSpec: string
}

export interface DesignSystemBoardInput {
  title: string
  theme?: 'dark' | 'light'
  aestheticDirection: string
  typography: string
  surfaceRules: string
  colors: readonly DesignSystemColorToken[]
  components: readonly DesignSystemComponentChoice[]
}

function solidFill(hex: string, opacity = 1): Fill[] {
  return [{ type: 'SOLID', color: parseColor(hex), opacity, visible: true }]
}

function solidStroke(hex: string, weight = 1, opacity = 1): Stroke[] {
  return [{ type: 'SOLID', color: parseColor(hex), weight, opacity, visible: true, align: 'INSIDE' }]
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseColor(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function colorSaturation(hex: string): number {
  const { r, g, b } = parseColor(hex)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return max - min
}

function hasReadableContrast(hex: string, dark: boolean): boolean {
  const lum = relativeLuminance(hex)
  return dark ? lum >= 0.35 : lum <= 0.62
}

/** Picks a legible accent color from tokens, avoiding washed-out background swatches. */
export function pickBoardAccentColor(
  colors: readonly DesignSystemColorToken[],
  dark: boolean
): string {
  const fallback = dark ? '#60A5FA' : '#2563EB'
  const accentNamed = colors.find(
    (token) =>
      /(accent|primary|brand|action|cta|highlight)/i.test(`${token.name} ${token.role ?? ''}`) &&
      hasReadableContrast(token.hex, dark)
  )
  if (accentNamed) return accentNamed.hex

  let best: DesignSystemColorToken | null = null
  let bestScore = -1
  for (const token of colors) {
    if (!hasReadableContrast(token.hex, dark)) continue
    const score = colorSaturation(token.hex)
    if (score > bestScore) {
      bestScore = score
      best = token
    }
  }
  return best && bestScore >= 0.15 ? best.hex : fallback
}

/** Estimates wrapped text height accounting for wider CJK glyphs before Taffy/CanvasKit layout. */
function estimateWrappedHeight(
  text: string,
  width: number,
  fontSize: number,
  lineHeight: number
): number {
  const safeWidth = Math.max(width, fontSize * 2)
  let totalLines = 0
  for (const paragraph of text.split('\n')) {
    if (paragraph.length === 0) {
      totalLines += 1
      continue
    }
    let visualUnits = 0
    for (const ch of paragraph) {
      visualUnits += ch.charCodeAt(0) > 0x2e80 ? 1.05 : 0.56
    }
    const linePx = visualUnits * fontSize
    totalLines += Math.max(1, Math.ceil(linePx / safeWidth))
  }
  return Math.max(lineHeight, totalLines * lineHeight)
}

function addWrappedText(
  graph: SceneGraph,
  parentId: string,
  opts: {
    name: string
    text: string
    width: number
    fontSize: number
    fontWeight: number
    color: string
    lineHeightMultiplier?: number
  }
): void {
  const lineHeight = Math.round(opts.fontSize * (opts.lineHeightMultiplier ?? 1.45))
  const height = estimateWrappedHeight(opts.text, opts.width, opts.fontSize, lineHeight)
  graph.createNode('TEXT', parentId, {
    name: opts.name,
    text: opts.text,
    width: opts.width,
    height,
    fontFamily: 'Inter',
    fontSize: opts.fontSize,
    fontWeight: opts.fontWeight,
    lineHeight: { value: lineHeight, unit: 'PIXELS' },
    textAutoResize: 'HEIGHT',
    layoutAlignSelf: 'STRETCH',
    fills: solidFill(opts.color)
  })
}

function computeBoardOrigin(
  store: DesignSystemBoardStore,
  pageId: string,
  boardWidth: number
): Vector {
  const siblings = store.graph.getChildren(pageId).filter((node) => node.visible)
  if (siblings.length === 0) return { x: 0, y: 0 }
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  for (const node of siblings) {
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
  }
  return { x: Math.round(minX - boardWidth - 120), y: Math.round(minY) }
}

/**
 * Creates a structured Design System & UI/UX Spec board directly on the current canvas page so
 * visual tokens and chosen local UI/UX components are locked in before drawing product screens.
 */
export function buildDesignSystemBoard(
  store: DesignSystemBoardStore,
  input: DesignSystemBoardInput
): { frameId: string; frameName: string; componentCount: number } {
  const pageId = store.state.currentPageId
  const dark = input.theme !== 'light'
  const bg = dark ? '#0B0C10' : '#FAFAFA'
  const cardBg = dark ? '#14161D' : '#FFFFFF'
  const border = dark ? '#262936' : '#E4E4E7'
  const fg = dark ? '#F4F4F5' : '#09090B'
  const muted = dark ? '#A1A1AA' : '#52525B'
  const accent = pickBoardAccentColor(input.colors, dark)

  const boardWidth = 960
  const padding = 36
  const innerWidth = boardWidth - padding * 2
  const origin = computeBoardOrigin(store, pageId, boardWidth)
  const frameName = `Design System · ${input.title}`

  const root = store.graph.createNode('FRAME', pageId, {
    name: frameName,
    x: origin.x,
    y: origin.y,
    width: boardWidth,
    height: 800,
    fills: solidFill(bg),
    strokes: solidStroke(border),
    cornerRadius: 20,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    paddingTop: padding,
    paddingRight: padding,
    paddingBottom: padding,
    paddingLeft: padding,
    itemSpacing: 28
  })

  // Header
  const header = store.graph.createNode('FRAME', root.id, {
    name: 'Header',
    width: innerWidth,
    height: 100,
    fills: [],
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 8
  })
  addWrappedText(store.graph, header.id, {
    name: 'Eyebrow',
    text: 'DESIGN SYSTEM & UI/UX SPECIFICATION',
    width: innerWidth,
    fontSize: 11,
    fontWeight: 600,
    color: accent,
    lineHeightMultiplier: 1.35
  })
  addWrappedText(store.graph, header.id, {
    name: 'Title',
    text: input.title,
    width: innerWidth,
    fontSize: 28,
    fontWeight: 700,
    color: fg,
    lineHeightMultiplier: 1.28
  })
  addWrappedText(store.graph, header.id, {
    name: 'Direction',
    text: input.aestheticDirection,
    width: innerWidth,
    fontSize: 13,
    fontWeight: 400,
    color: muted,
    lineHeightMultiplier: 1.55
  })

  // Color Palette Grid (4 columns for crisp breathing room)
  if (input.colors.length > 0) {
    const colorSection = store.graph.createNode('FRAME', root.id, {
      name: 'Color Tokens',
      width: innerWidth,
      height: 140,
      fills: [],
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      layoutAlignSelf: 'STRETCH',
      itemSpacing: 12
    })
    addWrappedText(store.graph, colorSection.id, {
      name: 'Colors Heading',
      text: 'Color Palette',
      width: innerWidth,
      fontSize: 14,
      fontWeight: 600,
      color: fg
    })
    const swatchRow = store.graph.createNode('FRAME', colorSection.id, {
      name: 'Swatches',
      width: innerWidth,
      height: 110,
      fills: [],
      layoutMode: 'HORIZONTAL',
      layoutWrap: 'WRAP',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'HUG',
      layoutAlignSelf: 'STRETCH',
      itemSpacing: 12,
      counterAxisSpacing: 12
    })
    const swatchCardW = Math.floor((innerWidth - 12 * 3) / 4)
    const swatchInnerW = swatchCardW - 20
    for (const token of input.colors.slice(0, 8)) {
      const swatchCard = store.graph.createNode('FRAME', swatchRow.id, {
        name: `Swatch ${token.name}`,
        width: swatchCardW,
        height: 108,
        fills: solidFill(cardBg),
        strokes: solidStroke(border),
        cornerRadius: 12,
        layoutMode: 'VERTICAL',
        primaryAxisSizing: 'HUG',
        counterAxisSizing: 'FIXED',
        paddingTop: 10,
        paddingRight: 10,
        paddingBottom: 12,
        paddingLeft: 10,
        itemSpacing: 6
      })
      store.graph.createNode('RECTANGLE', swatchCard.id, {
        name: 'Color Chip',
        width: swatchInnerW,
        height: 44,
        cornerRadius: 8,
        layoutAlignSelf: 'STRETCH',
        fills: solidFill(token.hex),
        strokes: solidStroke(border, 1, 0.5)
      })
      addWrappedText(store.graph, swatchCard.id, {
        name: 'Token Name',
        text: token.name,
        width: swatchInnerW,
        fontSize: 12,
        fontWeight: 600,
        color: fg,
        lineHeightMultiplier: 1.35
      })
      addWrappedText(store.graph, swatchCard.id, {
        name: 'Token Hex',
        text: token.role ? `${token.hex} · ${token.role}` : token.hex,
        width: swatchInnerW,
        fontSize: 11,
        fontWeight: 400,
        color: muted,
        lineHeightMultiplier: 1.45
      })
    }
  }

  // Typography & Surface Rules (2 columns)
  const twoColW = Math.floor((innerWidth - 14) / 2)
  const twoColInnerW = twoColW - 32
  const rulesRow = store.graph.createNode('FRAME', root.id, {
    name: 'Typography & Surface Rules',
    width: innerWidth,
    height: 120,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'MIN',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 14
  })
  for (const [label, body] of [
    ['Typography Scale', input.typography],
    ['Surface, Radius & Elevation', input.surfaceRules]
  ] as const) {
    const ruleCard = store.graph.createNode('FRAME', rulesRow.id, {
      name: label,
      width: twoColW,
      height: 110,
      fills: solidFill(cardBg),
      strokes: solidStroke(border),
      cornerRadius: 12,
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
      itemSpacing: 8
    })
    addWrappedText(store.graph, ruleCard.id, {
      name: `${label} Label`,
      text: label,
      width: twoColInnerW,
      fontSize: 13,
      fontWeight: 600,
      color: fg,
      lineHeightMultiplier: 1.35
    })
    addWrappedText(store.graph, ruleCard.id, {
      name: `${label} Body`,
      text: body,
      width: twoColInnerW,
      fontSize: 12,
      fontWeight: 400,
      color: muted,
      lineHeightMultiplier: 1.55
    })
  }

  // Selected Local UI/UX Components Grid (2 columns)
  const compSection = store.graph.createNode('FRAME', root.id, {
    name: 'Selected UI/UX Components',
    width: innerWidth,
    height: 220,
    fills: [],
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 12
  })
  addWrappedText(store.graph, compSection.id, {
    name: 'Components Heading',
    text: `Selected Local UI & UX Components (${input.components.length})`,
    width: innerWidth,
    fontSize: 14,
    fontWeight: 600,
    color: fg
  })
  const compGrid = store.graph.createNode('FRAME', compSection.id, {
    name: 'Component Cards',
    width: innerWidth,
    height: 180,
    fills: [],
    layoutMode: 'HORIZONTAL',
    layoutWrap: 'WRAP',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'MIN',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 14,
    counterAxisSpacing: 14
  })

  for (const item of input.components.slice(0, 12)) {
    const card = store.graph.createNode('FRAME', compGrid.id, {
      name: `${item.packName} · ${item.componentName}`,
      width: twoColW,
      height: 136,
      fills: solidFill(cardBg),
      strokes: solidStroke(border),
      cornerRadius: 12,
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
      itemSpacing: 6
    })
    addWrappedText(store.graph, card.id, {
      name: 'Source Pack',
      text: `${item.packName} · ${item.kind}`,
      width: twoColInnerW,
      fontSize: 11,
      fontWeight: 600,
      color: accent,
      lineHeightMultiplier: 1.35
    })
    addWrappedText(store.graph, card.id, {
      name: 'Component Name',
      text: item.componentName,
      width: twoColInnerW,
      fontSize: 14,
      fontWeight: 600,
      color: fg,
      lineHeightMultiplier: 1.35
    })
    addWrappedText(store.graph, card.id, {
      name: 'Usage',
      text: `Where: ${item.usage}`,
      width: twoColInnerW,
      fontSize: 12,
      fontWeight: 400,
      color: muted,
      lineHeightMultiplier: 1.5
    })
    addWrappedText(store.graph, card.id, {
      name: 'Interaction',
      text: `UX/Motion: ${item.interactionSpec}`,
      width: twoColInnerW,
      fontSize: 11,
      fontWeight: 400,
      color: muted,
      lineHeightMultiplier: 1.5
    })
  }

  store.runLayoutForNode?.(root.id)
  store.requestRender()
  return { frameId: root.id, frameName, componentCount: input.components.length }
}
