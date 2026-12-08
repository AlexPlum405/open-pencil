import type { SceneGraph } from '@open-pencil/scene-graph'

import {
  addInlineLabel,
  addWrappedText,
  solidFill,
  solidStroke,
  type BoardThemePalette
} from './specimens'

/** Live rendered UI & UX mini-component specimens styled in the locked palette. */
export function buildLiveComponentSpecimens(
  graph: SceneGraph,
  rootId: string,
  innerWidth: number,
  palette: BoardThemePalette
): void {
  const stripInnerW = innerWidth - 36
  const container = graph.createNode('FRAME', rootId, {
    name: 'Live UI & UX Specimens',
    width: innerWidth,
    height: 150,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 14,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    layoutAlignSelf: 'STRETCH',
    paddingTop: 18,
    paddingRight: 18,
    paddingBottom: 18,
    paddingLeft: 18,
    itemSpacing: 14
  })
  addWrappedText(graph, container.id, {
    name: 'Specimens Heading',
    text: 'Live UI & UX Component Specimens',
    width: stripInnerW,
    fontSize: 13,
    fontWeight: 600,
    color: palette.fg
  })

  // Row 1: Primary, Secondary, Hold-to-Confirm, Segmented Control
  const row1 = graph.createNode('FRAME', container.id, {
    name: 'Action & Control Specimens',
    width: stripInnerW,
    height: 38,
    fills: [],
    layoutMode: 'HORIZONTAL',
    layoutWrap: 'WRAP',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'CENTER',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 10,
    counterAxisSpacing: 10
  })

  const primaryBtn = graph.createNode('FRAME', row1.id, {
    name: 'Primary Button Specimen',
    width: 120,
    height: 36,
    fills: solidFill(palette.accent),
    cornerRadius: 10,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER',
    paddingLeft: 16,
    paddingRight: 16
  })
  addInlineLabel(graph, primaryBtn.id, {
    name: 'Label',
    text: 'Primary Action',
    width: 96,
    fontSize: 12,
    fontWeight: 600,
    color: palette.accentFg
  })

  const secondaryBtn = graph.createNode('FRAME', row1.id, {
    name: 'Secondary Button Specimen',
    width: 112,
    height: 36,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 10,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER',
    paddingLeft: 14,
    paddingRight: 14
  })
  addInlineLabel(graph, secondaryBtn.id, {
    name: 'Label',
    text: 'Secondary',
    width: 80,
    fontSize: 12,
    fontWeight: 500,
    color: palette.fg
  })

  const holdBtn = graph.createNode('FRAME', row1.id, {
    name: 'Hold to Confirm Specimen',
    width: 146,
    height: 36,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.accent, 1, 0.55),
    cornerRadius: 999,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER',
    paddingLeft: 14,
    paddingRight: 14,
    itemSpacing: 8
  })
  graph.createNode('RECTANGLE', holdBtn.id, {
    name: 'Progress Dot',
    width: 8,
    height: 8,
    cornerRadius: 999,
    fills: solidFill(palette.accent)
  })
  addInlineLabel(graph, holdBtn.id, {
    name: 'Label',
    text: 'Hold to Confirm',
    width: 100,
    fontSize: 12,
    fontWeight: 600,
    color: palette.fg
  })

  const segmented = graph.createNode('FRAME', row1.id, {
    name: 'Segmented Control Specimen',
    width: 220,
    height: 36,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 10,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    counterAxisAlign: 'CENTER',
    paddingTop: 3,
    paddingRight: 3,
    paddingBottom: 3,
    paddingLeft: 3,
    itemSpacing: 2
  })
  for (const [label, active] of [
    ['Overview', true],
    ['Activity', false],
    ['Specs', false]
  ] as const) {
    const seg = graph.createNode('FRAME', segmented.id, {
      name: `Segment ${label}`,
      width: 68,
      height: 28,
      fills: active ? solidFill(palette.cardBg) : [],
      strokes: active ? solidStroke(palette.border, 1, 0.8) : [],
      cornerRadius: 7,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'FIXED',
      primaryAxisAlign: 'CENTER',
      counterAxisAlign: 'CENTER',
      paddingLeft: 10,
      paddingRight: 10
    })
    addInlineLabel(graph, seg.id, {
      name: 'Segment Label',
      text: label,
      width: 56,
      fontSize: 11,
      fontWeight: active ? 600 : 500,
      color: active ? palette.fg : palette.muted
    })
  }

  // Row 2: ⌘K Command Bar + Sonner Toast
  const row2 = graph.createNode('FRAME', container.id, {
    name: 'Input & UX Pattern Specimens',
    width: stripInnerW,
    height: 40,
    fills: [],
    layoutMode: 'HORIZONTAL',
    layoutWrap: 'WRAP',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    counterAxisAlign: 'CENTER',
    layoutAlignSelf: 'STRETCH',
    itemSpacing: 12,
    counterAxisSpacing: 10
  })

  const cmdBar = graph.createNode('FRAME', row2.id, {
    name: 'CMDK Command Trigger Specimen',
    width: 260,
    height: 38,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.accent, 1.5, 0.7),
    cornerRadius: 10,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'SPACE_BETWEEN',
    counterAxisAlign: 'CENTER',
    paddingLeft: 12,
    paddingRight: 10
  })
  addInlineLabel(graph, cmdBar.id, {
    name: 'Placeholder',
    text: 'Search commands, docs…',
    width: 170,
    fontSize: 12,
    fontWeight: 400,
    color: palette.muted
  })
  const kbd = graph.createNode('FRAME', cmdBar.id, {
    name: 'Shortcut Badge',
    width: 34,
    height: 22,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 6,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER',
    paddingLeft: 6,
    paddingRight: 6
  })
  addInlineLabel(graph, kbd.id, {
    name: 'Kbd Text',
    text: '⌘K',
    width: 22,
    fontSize: 10,
    fontWeight: 600,
    color: palette.muted
  })

  const toastCard = graph.createNode('FRAME', row2.id, {
    name: 'Sonner Toast Specimen',
    width: 290,
    height: 38,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 10,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    counterAxisAlign: 'CENTER',
    paddingLeft: 12,
    paddingRight: 14,
    itemSpacing: 8
  })
  graph.createNode('RECTANGLE', toastCard.id, {
    name: 'Toast Status Dot',
    width: 8,
    height: 8,
    cornerRadius: 999,
    fills: solidFill(palette.accent)
  })
  addInlineLabel(graph, toastCard.id, {
    name: 'Toast Copy',
    text: 'Design System locked & synced to Variables',
    width: 240,
    fontSize: 11,
    fontWeight: 500,
    color: palette.fg
  })
}
