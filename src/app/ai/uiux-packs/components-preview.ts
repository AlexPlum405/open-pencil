import type { SceneGraph } from '@open-pencil/scene-graph'
import type { KeyframeTrack } from '@open-pencil/scene-graph/motion'
import { easingPreset } from '@open-pencil/scene-graph/variables'

import {
  addInlineLabel,
  addWrappedText,
  solidFill,
  solidStroke,
  type BoardThemePalette
} from './specimens'

function floatTrack(
  operation: KeyframeTrack['operation'],
  points: readonly [number, number][],
  easingName: 'LINEAR' | 'INOUT_CUBIC' | 'GENTLE_SPRING' = 'INOUT_CUBIC'
): KeyframeTrack {
  const easing = easingPreset(easingName)
  return {
    operation,
    keyframes: points.map(([time, value]) => ({
      time,
      value: { type: 'FLOAT', value },
      easing
    }))
  }
}

/**
 * Live rendered UI & UX mini-component specimens with real 60fps keyframe animations
 * (Shimmer CTA, Hold-to-Confirm progress, Spring Segmented Control, Kinetic Pulse,
 * Border Beam ⌘K bar, and Sonner Toast entrance) that play directly on the canvas.
 */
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
    height: 162,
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

  const headingRow = graph.createNode('FRAME', container.id, {
    name: 'Specimens Header',
    width: stripInnerW,
    height: 20,
    fills: [],
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'HUG',
    primaryAxisAlign: 'SPACE_BETWEEN',
    counterAxisAlign: 'CENTER',
    layoutAlignSelf: 'STRETCH'
  })
  addInlineLabel(graph, headingRow.id, {
    name: 'Specimens Heading',
    text: 'Live Motion & UI/UX Specimens (3s Loop)',
    width: 280,
    fontSize: 13,
    fontWeight: 600,
    color: palette.fg
  })

  // Kinetic Status Badge with real pulsing halo
  const liveBadge = graph.createNode('FRAME', headingRow.id, {
    name: 'Kinetic Status Badge',
    width: 96,
    height: 22,
    fills: solidFill(palette.accent, 0.12),
    strokes: solidStroke(palette.accent, 1, 0.35),
    cornerRadius: 999,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    counterAxisAlign: 'CENTER',
    paddingLeft: 8,
    paddingRight: 10,
    itemSpacing: 6
  })
  const pulseBox = graph.createNode('FRAME', liveBadge.id, {
    name: 'Pulse Dot',
    width: 12,
    height: 12,
    fills: []
  })
  graph.createNode('RECTANGLE', pulseBox.id, {
    name: 'Pulse Halo',
    x: 0,
    y: 0,
    width: 12,
    height: 12,
    cornerRadius: 999,
    fills: solidFill(palette.accent, 0.4),
    keyframeTracks: {
      opacity: floatTrack('SET', [
        [0, 0.9],
        [0.75, 0.15],
        [1.5, 0.9],
        [2.25, 0.15],
        [3, 0.9]
      ])
    }
  })
  graph.createNode('RECTANGLE', pulseBox.id, {
    name: 'Pulse Core',
    x: 3,
    y: 3,
    width: 6,
    height: 6,
    cornerRadius: 999,
    fills: solidFill(palette.accent)
  })
  addInlineLabel(graph, liveBadge.id, {
    name: 'Live Label',
    text: 'LIVE MOTION',
    width: 72,
    fontSize: 9,
    fontWeight: 700,
    color: palette.accent
  })

  // Row 1: Shimmer CTA, Secondary, Hold-to-Confirm, Sliding Segmented Control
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

  // 1. Shimmer CTA Button (animated diagonal sheen sweep)
  const primaryBtn = graph.createNode('FRAME', row1.id, {
    name: 'Shimmer CTA Specimen',
    width: 128,
    height: 36,
    fills: solidFill(palette.accent),
    cornerRadius: 10,
    clipsContent: true,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER'
  })
  graph.createNode('RECTANGLE', primaryBtn.id, {
    name: 'Shimmer Sweep',
    layoutPositioning: 'ABSOLUTE',
    x: -36,
    y: -10,
    width: 26,
    height: 58,
    rotation: 20,
    fills: solidFill('#FFFFFF', 0.34),
    keyframeTracks: {
      'motion/translationX': floatTrack(
        'OFFSET',
        [
          [0, 0],
          [1.1, 195],
          [3, 195]
        ],
        'INOUT_CUBIC'
      )
    }
  })
  addInlineLabel(graph, primaryBtn.id, {
    name: 'Label',
    text: 'Shimmer CTA',
    width: 84,
    fontSize: 12,
    fontWeight: 600,
    color: palette.accentFg
  })

  // 2. Secondary Button
  const secondaryBtn = graph.createNode('FRAME', row1.id, {
    name: 'Secondary Button Specimen',
    width: 100,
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
    width: 72,
    fontSize: 12,
    fontWeight: 500,
    color: palette.fg
  })

  // 3. Hold to Confirm Pill (animated left-to-right progress fill)
  const holdBtn = graph.createNode('FRAME', row1.id, {
    name: 'Hold to Confirm Specimen',
    width: 148,
    height: 36,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.accent, 1, 0.55),
    cornerRadius: 999,
    clipsContent: true,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'CENTER',
    counterAxisAlign: 'CENTER',
    itemSpacing: 7
  })
  graph.createNode('RECTANGLE', holdBtn.id, {
    name: 'Hold Progress Fill',
    layoutPositioning: 'ABSOLUTE',
    x: 0,
    y: 0,
    width: 1,
    height: 36,
    fills: solidFill(palette.accent, 0.24),
    keyframeTracks: {
      width: floatTrack(
        'SET',
        [
          [0, 2],
          [1.25, 148],
          [1.95, 148],
          [2.35, 2],
          [3, 2]
        ],
        'INOUT_CUBIC'
      )
    }
  })
  graph.createNode('RECTANGLE', holdBtn.id, {
    name: 'Hold Indicator Dot',
    width: 8,
    height: 8,
    cornerRadius: 999,
    fills: solidFill(palette.accent),
    keyframeTracks: {
      opacity: floatTrack('SET', [
        [0, 0.4],
        [1.25, 1],
        [1.95, 1],
        [2.35, 0.4],
        [3, 0.4]
      ])
    }
  })
  addInlineLabel(graph, holdBtn.id, {
    name: 'Label',
    text: 'Hold to Confirm',
    width: 98,
    fontSize: 12,
    fontWeight: 600,
    color: palette.fg
  })

  // 4. Spring Segmented Control (animated sliding active pill)
  const segmented = graph.createNode('FRAME', row1.id, {
    name: 'Spring Segmented Control',
    width: 214,
    height: 36,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 10,
    clipsContent: true,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    counterAxisAlign: 'CENTER',
    paddingTop: 3,
    paddingRight: 3,
    paddingBottom: 3,
    paddingLeft: 3,
    itemSpacing: 2
  })
  graph.createNode('RECTANGLE', segmented.id, {
    name: 'Sliding Active Indicator',
    layoutPositioning: 'ABSOLUTE',
    x: 3,
    y: 3,
    width: 68,
    height: 30,
    cornerRadius: 7,
    fills: solidFill(palette.cardBg),
    strokes: solidStroke(palette.border, 1, 0.9),
    keyframeTracks: {
      'motion/translationX': floatTrack(
        'OFFSET',
        [
          [0, 0],
          [0.75, 0],
          [1.08, 70],
          [1.75, 70],
          [2.08, 140],
          [2.65, 140],
          [3, 0]
        ],
        'GENTLE_SPRING'
      )
    }
  })
  for (const label of ['Overview', 'Activity', 'Specs'] as const) {
    const seg = graph.createNode('FRAME', segmented.id, {
      name: `Segment ${label}`,
      width: 68,
      height: 30,
      fills: [],
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'FIXED',
      primaryAxisAlign: 'CENTER',
      counterAxisAlign: 'CENTER'
    })
    addInlineLabel(graph, seg.id, {
      name: 'Segment Label',
      text: label,
      width: 54,
      fontSize: 11,
      fontWeight: 600,
      color: palette.fg
    })
  }

  // Row 2: Border Beam ⌘K Command Bar + Animated Sonner Toast
  const row2 = graph.createNode('FRAME', container.id, {
    name: 'Input & UX Pattern Specimens',
    width: stripInnerW,
    height: 44,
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

  // 5. Border Beam ⌘K Command Bar
  const cmdBar = graph.createNode('FRAME', row2.id, {
    name: 'Border Beam CMDK Specimen',
    width: 268,
    height: 38,
    fills: solidFill(palette.subtleBg),
    strokes: solidStroke(palette.border),
    cornerRadius: 10,
    clipsContent: true,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    primaryAxisAlign: 'SPACE_BETWEEN',
    counterAxisAlign: 'CENTER',
    paddingLeft: 12,
    paddingRight: 10
  })
  graph.createNode('RECTANGLE', cmdBar.id, {
    name: 'Border Beam Glow',
    layoutPositioning: 'ABSOLUTE',
    x: -80,
    y: 0,
    width: 84,
    height: 2,
    cornerRadius: 999,
    fills: solidFill(palette.accent),
    keyframeTracks: {
      'motion/translationX': floatTrack(
        'OFFSET',
        [
          [0, 0],
          [2.2, 360],
          [3, 360]
        ],
        'LINEAR'
      )
    }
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

  // 6. Sonner Stacked Toast Specimen (spring float-in lift + opacity)
  const toastCard = graph.createNode('FRAME', row2.id, {
    name: 'Sonner Toast Specimen',
    width: 300,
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
    itemSpacing: 8,
    keyframeTracks: {
      'motion/translationY': floatTrack(
        'OFFSET',
        [
          [0, 6],
          [0.45, 0],
          [2.25, 0],
          [2.75, 6],
          [3, 6]
        ],
        'GENTLE_SPRING'
      ),
      opacity: floatTrack('SET', [
        [0, 0.45],
        [0.45, 1],
        [2.25, 1],
        [2.75, 0.45],
        [3, 0.45]
      ])
    }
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
    width: 244,
    fontSize: 11,
    fontWeight: 500,
    color: palette.fg
  })

  addWrappedText(graph, container.id, {
    name: 'Motion Hint',
    text: 'Interactive 60fps canvas timeline attached — plays live on canvas and in Motion Timeline.',
    width: stripInnerW,
    fontSize: 10,
    fontWeight: 400,
    color: palette.muted,
    lineHeightMultiplier: 1.4
  })
}
