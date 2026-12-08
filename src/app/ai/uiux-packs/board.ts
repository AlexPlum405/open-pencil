import type { SceneGraph } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { buildLiveComponentSpecimens } from './components-preview'
import {
  addInlineLabel,
  addWrappedText,
  buildHeroBanner,
  buildTypeAndScaleRow,
  solidFill,
  solidStroke,
  type BoardThemePalette
} from './specimens'

export interface DesignSystemBoardStore {
  graph: SceneGraph
  state: { currentPageId: string }
  runLayoutForNode?(id: string): void
  playMotion?(frameId: string): void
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

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseColor(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function colorSaturation(hex: string): number {
  const { r, g, b } = parseColor(hex)
  return Math.max(r, g, b) - Math.min(r, g, b)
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
 * Creates a studio-grade visual Design System & UI/UX Showcase board directly on the current
 * canvas page so tokens, type/spacing scales, live UI specimens, and chosen local UI/UX components
 * are locked in before drawing product screens.
 */
export function buildDesignSystemBoard(
  store: DesignSystemBoardStore,
  input: DesignSystemBoardInput
): { frameId: string; frameName: string; componentCount: number } {
  const pageId = store.state.currentPageId
  const dark = input.theme !== 'light'
  const accent = pickBoardAccentColor(input.colors, dark)
  const palette: BoardThemePalette = {
    dark,
    bg: dark ? '#0B0C10' : '#F4F5F7',
    cardBg: dark ? '#14161D' : '#FFFFFF',
    subtleBg: dark ? '#1C1F2A' : '#F4F4F6',
    border: dark ? '#262936' : '#E4E4E7',
    fg: dark ? '#F4F4F5' : '#09090B',
    muted: dark ? '#A1A1AA' : '#52525B',
    accent,
    accentFg: relativeLuminance(accent) > 0.58 ? '#09090B' : '#FFFFFF'
  }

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
    height: 1100,
    fills: solidFill(palette.bg),
    strokes: solidStroke(palette.border),
    cornerRadius: 24,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    paddingTop: padding,
    paddingRight: padding,
    paddingBottom: padding,
    paddingLeft: padding,
    itemSpacing: 24,
    timeline: {
      duration: 3,
      autoplay: true,
      loop: true,
      muted: false
    }
  })

  // 1. Magazine Hero Banner with 60/30/10 Color Proportion Bar
  const groundHex = input.colors[0]?.hex ?? palette.bg
  const surfaceHex = input.colors[1]?.hex ?? palette.cardBg
  buildHeroBanner(store.graph, root.id, innerWidth, palette, {
    title: input.title,
    aestheticDirection: input.aestheticDirection,
    proportionHexes: [groundHex, surfaceHex, accent],
    componentCount: input.components.length
  })

  // 2. Color Palette Grid (4 columns)
  if (input.colors.length > 0) {
    const colorSection = store.graph.createNode('FRAME', root.id, {
      name: 'Color Tokens',
      width: innerWidth,
      height: 150,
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
      color: palette.fg
    })
    const swatchRow = store.graph.createNode('FRAME', colorSection.id, {
      name: 'Swatches',
      width: innerWidth,
      height: 120,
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
        height: 122,
        fills: solidFill(palette.cardBg),
        strokes: solidStroke(palette.border),
        cornerRadius: 14,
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
        height: 54,
        cornerRadius: 9,
        layoutAlignSelf: 'STRETCH',
        fills: solidFill(token.hex),
        strokes: solidStroke(palette.border, 1, 0.5)
      })
      addWrappedText(store.graph, swatchCard.id, {
        name: 'Token Name',
        text: token.name,
        width: swatchInnerW,
        fontSize: 12,
        fontWeight: 600,
        color: palette.fg,
        lineHeightMultiplier: 1.35
      })
      addWrappedText(store.graph, swatchCard.id, {
        name: 'Token Hex',
        text: token.role ? `${token.hex.toUpperCase()} · ${token.role}` : token.hex.toUpperCase(),
        width: swatchInnerW,
        fontSize: 11,
        fontWeight: 400,
        color: palette.muted,
        lineHeightMultiplier: 1.45
      })
    }
  }

  // 3. Live Type Specimen & Visual Spacing/Radius Scale
  buildTypeAndScaleRow(store.graph, root.id, innerWidth, palette, {
    typography: input.typography,
    surfaceRules: input.surfaceRules
  })

  // 4. Live Rendered UI & UX Component Specimens
  buildLiveComponentSpecimens(store.graph, root.id, innerWidth, palette)

  // 5. Selected Local UI/UX Component Cards (2 columns)
  const twoColW = Math.floor((innerWidth - 14) / 2)
  const twoColInnerW = twoColW - 36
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
    color: palette.fg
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
      height: 144,
      fills: solidFill(palette.cardBg),
      strokes: solidStroke(palette.border),
      cornerRadius: 14,
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      paddingTop: 16,
      paddingRight: 18,
      paddingBottom: 16,
      paddingLeft: 18,
      itemSpacing: 7
    })
    const metaRow = store.graph.createNode('FRAME', card.id, {
      name: 'Pack & Kind',
      width: twoColInnerW,
      height: 20,
      fills: [],
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      counterAxisAlign: 'CENTER',
      itemSpacing: 8
    })
    const kindPill = store.graph.createNode('FRAME', metaRow.id, {
      name: 'Kind Badge',
      width: 48,
      height: 18,
      fills: solidFill(palette.accent, 0.14),
      cornerRadius: 999,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      paddingTop: 2,
      paddingRight: 8,
      paddingBottom: 2,
      paddingLeft: 8
    })
    addInlineLabel(store.graph, kindPill.id, {
      name: 'Kind Text',
      text: item.kind.toUpperCase(),
      width: 40,
      fontSize: 9,
      fontWeight: 700,
      color: palette.accent
    })
    addInlineLabel(store.graph, metaRow.id, {
      name: 'Pack Name',
      text: item.packName,
      width: 140,
      fontSize: 11,
      fontWeight: 600,
      color: palette.muted
    })
    addWrappedText(store.graph, card.id, {
      name: 'Component Name',
      text: item.componentName,
      width: twoColInnerW,
      fontSize: 14,
      fontWeight: 600,
      color: palette.fg,
      lineHeightMultiplier: 1.35
    })
    addWrappedText(store.graph, card.id, {
      name: 'Usage',
      text: `Where: ${item.usage}`,
      width: twoColInnerW,
      fontSize: 12,
      fontWeight: 400,
      color: palette.muted,
      lineHeightMultiplier: 1.5
    })
    addWrappedText(store.graph, card.id, {
      name: 'Interaction',
      text: `UX/Motion: ${item.interactionSpec}`,
      width: twoColInnerW,
      fontSize: 11,
      fontWeight: 400,
      color: palette.muted,
      lineHeightMultiplier: 1.5
    })
  }

  store.runLayoutForNode?.(root.id)
  store.requestRender()
  store.playMotion?.(root.id)
  return { frameId: root.id, frameName, componentCount: input.components.length }
}
