import type { Fill, SceneGraph, Stroke } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'
import type { Vector } from '@open-pencil/scene-graph/primitives'

export interface DesignSystemBoardStore {
  graph: SceneGraph
  state: { currentPageId: string }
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
  const accent = input.colors[0]?.hex || '#3B82F6'

  const boardWidth = 960
  const origin = computeBoardOrigin(store, pageId, boardWidth)
  const frameName = `Design System · ${input.title}`

  const root = store.graph.createNode('FRAME', pageId, {
    name: frameName,
    x: origin.x,
    y: origin.y,
    width: boardWidth,
    height: 760,
    fills: solidFill(bg),
    strokes: solidStroke(border),
    cornerRadius: 20,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    paddingTop: 36,
    paddingRight: 36,
    paddingBottom: 36,
    paddingLeft: 36,
    itemSpacing: 28
  })

  // Header
  const header = store.graph.createNode('FRAME', root.id, {
    name: 'Header',
    width: boardWidth - 72,
    height: 80,
    fills: [],
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    itemSpacing: 8
  })
  store.graph.createNode('TEXT', header.id, {
    name: 'Eyebrow',
    text: 'DESIGN SYSTEM & UI/UX SPECIFICATION',
    fontFamily: 'Inter',
    fontSize: 11,
    fontWeight: 600,
    fills: solidFill(accent)
  })
  store.graph.createNode('TEXT', header.id, {
    name: 'Title',
    text: input.title,
    fontFamily: 'Inter',
    fontSize: 28,
    fontWeight: 700,
    fills: solidFill(fg)
  })
  store.graph.createNode('TEXT', header.id, {
    name: 'Direction',
    text: input.aestheticDirection,
    fontFamily: 'Inter',
    fontSize: 13,
    fontWeight: 400,
    fills: solidFill(muted)
  })

  // Color Palette Row
  if (input.colors.length > 0) {
    const colorSection = store.graph.createNode('FRAME', root.id, {
      name: 'Color Tokens',
      width: boardWidth - 72,
      height: 120,
      fills: [],
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      itemSpacing: 12
    })
    store.graph.createNode('TEXT', colorSection.id, {
      name: 'Colors Heading',
      text: 'Color Palette',
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 600,
      fills: solidFill(fg)
    })
    const swatchRow = store.graph.createNode('FRAME', colorSection.id, {
      name: 'Swatches',
      width: boardWidth - 72,
      height: 92,
      fills: [],
      layoutMode: 'HORIZONTAL',
      layoutWrap: 'WRAP',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'HUG',
      itemSpacing: 12,
      counterAxisSpacing: 12
    })
    for (const token of input.colors.slice(0, 8)) {
      const swatchCard = store.graph.createNode('FRAME', swatchRow.id, {
        name: `Swatch ${token.name}`,
        width: 138,
        height: 92,
        fills: solidFill(cardBg),
        strokes: solidStroke(border),
        cornerRadius: 12,
        layoutMode: 'VERTICAL',
        primaryAxisSizing: 'HUG',
        counterAxisSizing: 'FIXED',
        paddingTop: 8,
        paddingRight: 8,
        paddingBottom: 10,
        paddingLeft: 8,
        itemSpacing: 6
      })
      store.graph.createNode('RECTANGLE', swatchCard.id, {
        name: 'Color Chip',
        width: 122,
        height: 40,
        cornerRadius: 8,
        fills: solidFill(token.hex),
        strokes: solidStroke(border, 1, 0.5)
      })
      store.graph.createNode('TEXT', swatchCard.id, {
        name: 'Token Name',
        text: token.name,
        fontFamily: 'Inter',
        fontSize: 12,
        fontWeight: 600,
        fills: solidFill(fg)
      })
      store.graph.createNode('TEXT', swatchCard.id, {
        name: 'Token Hex',
        text: token.role ? `${token.hex} · ${token.role}` : token.hex,
        fontFamily: 'Inter',
        fontSize: 10,
        fontWeight: 400,
        fills: solidFill(muted)
      })
    }
  }

  // Typography & Surface Rules
  const rulesRow = store.graph.createNode('FRAME', root.id, {
    name: 'Typography & Surface Rules',
    width: boardWidth - 72,
    height: 90,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    itemSpacing: 14
  })
  for (const [label, body] of [
    ['Typography Scale', input.typography],
    ['Surface, Radius & Elevation', input.surfaceRules]
  ] as const) {
    const ruleCard = store.graph.createNode('FRAME', rulesRow.id, {
      name: label,
      width: (boardWidth - 72 - 14) / 2,
      height: 84,
      fills: solidFill(cardBg),
      strokes: solidStroke(border),
      cornerRadius: 12,
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      paddingTop: 14,
      paddingRight: 16,
      paddingBottom: 14,
      paddingLeft: 16,
      itemSpacing: 6
    })
    store.graph.createNode('TEXT', ruleCard.id, {
      name: `${label} Label`,
      text: label,
      fontFamily: 'Inter',
      fontSize: 12,
      fontWeight: 600,
      fills: solidFill(fg)
    })
    store.graph.createNode('TEXT', ruleCard.id, {
      name: `${label} Body`,
      text: body,
      fontFamily: 'Inter',
      fontSize: 12,
      fontWeight: 400,
      fills: solidFill(muted)
    })
  }

  // Selected Local UI/UX Components Grid
  const compSection = store.graph.createNode('FRAME', root.id, {
    name: 'Selected UI/UX Components',
    width: boardWidth - 72,
    height: 200,
    fills: [],
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    itemSpacing: 12
  })
  store.graph.createNode('TEXT', compSection.id, {
    name: 'Components Heading',
    text: `Selected Local UI & UX Components (${input.components.length})`,
    fontFamily: 'Inter',
    fontSize: 14,
    fontWeight: 600,
    fills: solidFill(fg)
  })
  const compGrid = store.graph.createNode('FRAME', compSection.id, {
    name: 'Component Cards',
    width: boardWidth - 72,
    height: 160,
    fills: [],
    layoutMode: 'HORIZONTAL',
    layoutWrap: 'WRAP',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    itemSpacing: 14,
    counterAxisSpacing: 14
  })

  const cardW = (boardWidth - 72 - 14) / 2
  for (const item of input.components.slice(0, 12)) {
    const card = store.graph.createNode('FRAME', compGrid.id, {
      name: `${item.packName} · ${item.componentName}`,
      width: cardW,
      height: 112,
      fills: solidFill(cardBg),
      strokes: solidStroke(border),
      cornerRadius: 12,
      layoutMode: 'VERTICAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      paddingTop: 14,
      paddingRight: 16,
      paddingBottom: 14,
      paddingLeft: 16,
      itemSpacing: 6
    })
    store.graph.createNode('TEXT', card.id, {
      name: 'Source Pack',
      text: `${item.packName} · ${item.kind}`,
      fontFamily: 'Inter',
      fontSize: 10,
      fontWeight: 600,
      fills: solidFill(accent)
    })
    store.graph.createNode('TEXT', card.id, {
      name: 'Component Name',
      text: item.componentName,
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 600,
      fills: solidFill(fg)
    })
    store.graph.createNode('TEXT', card.id, {
      name: 'Usage',
      text: `Where: ${item.usage}`,
      fontFamily: 'Inter',
      fontSize: 12,
      fontWeight: 400,
      fills: solidFill(muted)
    })
    store.graph.createNode('TEXT', card.id, {
      name: 'Interaction',
      text: `UX/Motion: ${item.interactionSpec}`,
      fontFamily: 'Inter',
      fontSize: 11,
      fontWeight: 400,
      fills: solidFill(muted)
    })
  }

  store.requestRender()
  return { frameId: root.id, frameName, componentCount: input.components.length }
}
