import type { Fill, SceneGraph, Stroke } from '@open-pencil/scene-graph'
import { parseColor } from '@open-pencil/scene-graph/color'

export interface BoardThemePalette {
  dark: boolean
  bg: string
  cardBg: string
  subtleBg: string
  border: string
  fg: string
  muted: string
  accent: string
  accentFg: string
}

export function solidFill(hex: string, opacity = 1): Fill[] {
  return [{ type: 'SOLID', color: parseColor(hex), opacity, visible: true }]
}

export function solidStroke(hex: string, weight = 1, opacity = 1): Stroke[] {
  return [{ type: 'SOLID', color: parseColor(hex), weight, opacity, visible: true, align: 'INSIDE' }]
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
    totalLines += Math.max(1, Math.ceil((visualUnits * fontSize) / safeWidth))
  }
  return Math.max(lineHeight, totalLines * lineHeight)
}

export function addWrappedText(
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

export function addInlineLabel(
  graph: SceneGraph,
  parentId: string,
  opts: {
    name: string
    text: string
    width: number
    fontSize: number
    fontWeight: number
    color: string
  }
): void {
  const lineHeight = Math.round(opts.fontSize * 1.3)
  graph.createNode('TEXT', parentId, {
    name: opts.name,
    text: opts.text,
    width: opts.width,
    height: lineHeight,
    fontFamily: 'Inter',
    fontSize: opts.fontSize,
    fontWeight: opts.fontWeight,
    lineHeight: { value: lineHeight, unit: 'PIXELS' },
    textAutoResize: 'WIDTH_AND_HEIGHT',
    fills: solidFill(opts.color)
  })
}

/** Magazine-grade Hero Banner with locked badge and 60/30/10 color proportion bar. */
export function buildHeroBanner(
  graph: SceneGraph,
  rootId: string,
  innerWidth: number,
  palette: BoardThemePalette,
  opts: {
    title: string
    aestheticDirection: string
    proportionHexes: readonly [string, string, string]
    componentCount: number
  }
): void {
  const heroInnerW = innerWidth - 48
  const hero = graph.createNode('FRAME', rootId, {
    name: 'Hero Banner',
    width: innerWidth,
    height: 180,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 16,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    layoutAlignSelf: 'STRETCH',
    paddingTop: 24,
    paddingRight: 24,
    paddingBottom: 22,
    paddingLeft: 24,
    itemSpacing: 12
  })

  // Top meta badge strip
  const badgeRow = graph.createNode('FRAME', hero.id, {
    name: 'Meta Badges',
    width: heroInnerW,
    height: 24,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'HUG',
    itemSpacing: 8
  })
  const pills: Array<{ label: string; bg: string; fg: string; borderHex: string }> = [
    {
      label: 'DESIGN SYSTEM · LOCKED',
      bg: palette.accent,
      fg: palette.accentFg,
      borderHex: palette.accent
    },
    {
      label: palette.dark ? 'DARK THEME' : 'LIGHT THEME',
      bg: palette.subtleBg,
      fg: palette.muted,
      borderHex: palette.border
    },
    {
      label: `${opts.componentCount} LOCAL UI/UX SPECS`,
      bg: palette.subtleBg,
      fg: palette.muted,
      borderHex: palette.border
    }
  ]
  for (const pill of pills) {
    const pillFrame = graph.createNode('FRAME', badgeRow.id, {
      name: pill.label,
      width: 120,
      height: 22,
      fills: solidFill(pill.bg),
      strokes: solidStroke(pill.borderHex),
      cornerRadius: 999,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      paddingTop: 4,
      paddingRight: 10,
      paddingBottom: 4,
      paddingLeft: 10
    })
    addInlineLabel(graph, pillFrame.id, {
      name: 'Badge Text',
      text: pill.label,
      width: 120,
      fontSize: 10,
      fontWeight: 600,
      color: pill.fg
    })
  }

  addWrappedText(graph, hero.id, {
    name: 'Title',
    text: opts.title,
    width: heroInnerW,
    fontSize: 32,
    fontWeight: 700,
    color: palette.fg,
    lineHeightMultiplier: 1.25
  })
  addWrappedText(graph, hero.id, {
    name: 'Direction',
    text: opts.aestheticDirection,
    width: heroInnerW,
    fontSize: 13,
    fontWeight: 400,
    color: palette.muted,
    lineHeightMultiplier: 1.55
  })

  // 60 / 30 / 10 Color Proportion Bar
  const bar = graph.createNode('FRAME', hero.id, {
    name: 'Color Proportion 60-30-10',
    width: heroInnerW,
    height: 10,
    fills: [],
    strokes: solidStroke(palette.border, 1, 0.7),
    cornerRadius: 999,
    clipsContent: true,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 0
  })
  const w60 = Math.round(heroInnerW * 0.6)
  const w30 = Math.round(heroInnerW * 0.3)
  const w10 = Math.max(24, heroInnerW - w60 - w30)
  const segments: Array<[string, number, string]> = [
    ['60% Ground', w60, opts.proportionHexes[0]],
    ['30% Surface', w30, opts.proportionHexes[1]],
    ['10% Accent', w10, opts.proportionHexes[2]]
  ]
  for (const [name, width, hex] of segments) {
    graph.createNode('RECTANGLE', bar.id, {
      name,
      width,
      height: 10,
      fills: solidFill(hex)
    })
  }
}

/** 2-column Live Type Specimen + Visual Spacing & Radius Scale cards. */
export function buildTypeAndScaleRow(
  graph: SceneGraph,
  rootId: string,
  innerWidth: number,
  palette: BoardThemePalette,
  opts: { typography: string; surfaceRules: string }
): void {
  const twoColW = Math.floor((innerWidth - 14) / 2)
  const colInnerW = twoColW - 36
  const row = graph.createNode('FRAME', rootId, {
    name: 'Typography & Scale Specimens',
    width: innerWidth,
    height: 220,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'MIN',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 14
  })

  // Left: Live Type Specimen
  const typeCard = graph.createNode('FRAME', row.id, {
    name: 'Live Type Specimen',
    width: twoColW,
    height: 220,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 14,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    paddingTop: 18,
    paddingRight: 18,
    paddingBottom: 18,
    paddingLeft: 18,
    itemSpacing: 10
  })
  addWrappedText(graph, typeCard.id, {
    name: 'Type Heading',
    text: 'Typography Specimen',
    width: colInnerW,
    fontSize: 13,
    fontWeight: 600,
    color: palette.fg
  })
  const specimens: Array<{ label: string; size: number; weight: number }> = [
    { label: 'Aa Display · 28 / 700', size: 24, weight: 700 },
    { label: 'Section Heading · 18 / 600', size: 17, weight: 600 },
    { label: 'Body Copy · 14 / 400 — Clear reading rhythm', size: 13, weight: 400 },
    { label: 'CAPTION & META · 11 / 600', size: 11, weight: 600 }
  ]
  for (const spec of specimens) {
    addWrappedText(graph, typeCard.id, {
      name: spec.label,
      text: spec.label,
      width: colInnerW,
      fontSize: spec.size,
      fontWeight: spec.weight,
      color: spec.size <= 13 ? palette.muted : palette.fg,
      lineHeightMultiplier: 1.3
    })
  }
  addWrappedText(graph, typeCard.id, {
    name: 'Typography Rules',
    text: opts.typography,
    width: colInnerW,
    fontSize: 11,
    fontWeight: 400,
    color: palette.muted,
    lineHeightMultiplier: 1.5
  })

  // Right: Visual Spacing & Radius Scale
  const scaleCard = graph.createNode('FRAME', row.id, {
    name: 'Spacing & Radius Scale',
    width: twoColW,
    height: 220,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 14,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    paddingTop: 18,
    paddingRight: 18,
    paddingBottom: 18,
    paddingLeft: 18,
    itemSpacing: 10
  })
  addWrappedText(graph, scaleCard.id, {
    name: 'Scale Heading',
    text: 'Spacing, Radius & Surface',
    width: colInnerW,
    fontSize: 13,
    fontWeight: 600,
    color: palette.fg
  })

  // Visual radius boxes
  const radiusRow = graph.createNode('FRAME', scaleCard.id, {
    name: 'Radius Preview Row',
    width: colInnerW,
    height: 40,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'HUG',
    itemSpacing: 10
  })
  for (const [label, radius] of [
    ['4px', 4],
    ['8px', 8],
    ['12px', 12],
    ['16px', 16],
    ['Full', 999]
  ] as const) {
    const box = graph.createNode('FRAME', radiusRow.id, {
      name: `Radius ${label}`,
      width: 54,
      height: 36,
      fills: solidFill(palette.subtleBg),
      strokes: solidStroke(palette.border),
      cornerRadius: radius,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'FIXED',
      primaryAxisAlign: 'CENTER',
      counterAxisAlign: 'CENTER'
    })
    addInlineLabel(graph, box.id, {
      name: 'Radius Label',
      text: label,
      width: 40,
      fontSize: 10,
      fontWeight: 600,
      color: palette.muted
    })
  }

  // Visual spacing bars
  const spacingRow = graph.createNode('FRAME', scaleCard.id, {
    name: 'Spacing Bars Row',
    width: colInnerW,
    height: 28,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'MAX',
    itemSpacing: 8
  })
  for (const px of [4, 8, 12, 16, 24, 32]) {
    graph.createNode('RECTANGLE', spacingRow.id, {
      name: `Space ${px}px`,
      width: Math.max(12, px * 1.4),
      height: 8,
      cornerRadius: 4,
      fills: solidFill(palette.accent, 0.78)
    })
  }

  addWrappedText(graph, scaleCard.id, {
    name: 'Surface Rules',
    text: opts.surfaceRules,
    width: colInnerW,
    fontSize: 11,
    fontWeight: 400,
    color: palette.muted,
    lineHeightMultiplier: 1.5
  })
}
