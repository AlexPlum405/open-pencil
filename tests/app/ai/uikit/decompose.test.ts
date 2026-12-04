import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { appendUIKitDecomposeContext, stripModelNotes } from '@/app/ai/chat/context'
import { buildImageToUIKitPrompt, computeUIKitOrigin } from '@/app/ai/uikit/decompose'

describe('reference image to componentized UI Kit pipeline', () => {
  test('computes a non-overlapping canvas origin to the right of existing frames', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('FRAME', page.id, { name: 'Existing', x: 100, y: 40, width: 400, height: 600 })

    const origin = computeUIKitOrigin(graph, page.id)
    expect(origin.x).toBeGreaterThanOrEqual(500)
  })

  test('builds the 3-stage Variables -> ComponentSet -> Instance prompt and strips cleanly from UI text', () => {
    const instructions = buildImageToUIKitPrompt({
      note: 'iOS Billing Screen',
      originX: 600,
      originY: 80
    })
    expect(instructions).toContain('Stage 1')
    expect(instructions).toContain('UIKit')
    expect(instructions).toContain('Stage 2')
    expect(instructions).toContain('UI Kit / Components')
    expect(instructions).toContain('<ComponentSet>')
    expect(instructions).toContain('Stage 3')
    expect(instructions).toContain('<Instance')
    expect(instructions).toContain('x=600, y=80')
    expect(instructions).toContain('x=1160, y=80')

    const visible = 'Extract componentized UI Kit from reference image'
    const modelText = appendUIKitDecomposeContext(visible, instructions)
    expect(modelText).toContain('Stage 1')
    expect(stripModelNotes(modelText)).toBe(visible)
  })
})
