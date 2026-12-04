import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { verifyUIKitParity } from '@/app/ai/uikit/verify-parity'

describe('verifyUIKitParity', () => {
  test('flags missing variables, components, and instances on a flat page', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const screen = graph.createNode('FRAME', page.id, {
      name: 'Dashboard',
      width: 1200,
      height: 800
    })
    graph.createNode('RECTANGLE', screen.id, { name: 'Flat Card', width: 300, height: 200 })

    const report = verifyUIKitParity(graph, page.id)
    expect(report.status).toBe('needs_iteration')
    expect(report.parityScore).toBeLessThan(0.85)
    expect(report.counts.variables).toBe(0)
    expect(report.counts.components).toBe(0)
    expect(report.counts.instances).toBe(0)
    expect(report.gaps.some((g) => g.kind === 'token')).toBe(true)
    expect(report.gaps.some((g) => g.kind === 'component')).toBe(true)
    expect(report.gaps.some((g) => g.kind === 'instance')).toBe(true)
  })

  test('passes when UIKit variables, component masters, and screen instances are present', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]

    const col = graph.createCollection('UIKit')
    const modeId = col.defaultModeId
    const vBg = graph.createVariable('surface/bg', 'COLOR', col.id, { r: 0.08, g: 0.08, b: 0.1, a: 1 })
    const vText = graph.createVariable('text/primary', 'COLOR', col.id, { r: 1, g: 1, b: 1, a: 1 })
    const vBorder = graph.createVariable('border/subtle', 'COLOR', col.id, { r: 0.2, g: 0.2, b: 0.25, a: 1 })
    const vAccent = graph.createVariable('accent/primary', 'COLOR', col.id, { r: 0.35, g: 0.45, b: 1, a: 1 })
    expect(modeId).toBeTruthy()
    expect(vText.id).toBeTruthy()
    expect(vBorder.id).toBeTruthy()

    const kit = graph.createNode('FRAME', page.id, {
      name: 'UI Kit / Components',
      width: 480,
      height: 600
    })
    const solidFill = [{ type: 'SOLID' as const, color: { r: 0.1, g: 0.1, b: 0.1, a: 1 }, opacity: 1, visible: true }]
    const btn = graph.createNode('COMPONENT', kit.id, { name: 'Button', width: 120, height: 40, fills: solidFill })
    graph.createNode('TEXT', btn.id, { name: 'Label', width: 80, height: 20 })
    graph.bindVariable(btn.id, 'fills/0/color', vAccent.id)

    const card = graph.createNode('COMPONENT', kit.id, { name: 'Card', width: 240, height: 140, fills: solidFill })
    graph.createNode('TEXT', card.id, { name: 'Title', width: 160, height: 24 })
    graph.bindVariable(card.id, 'fills/0/color', vBg.id)

    const badge = graph.createNode('COMPONENT', kit.id, { name: 'Badge', width: 64, height: 24, fills: solidFill })
    graph.createNode('TEXT', badge.id, { name: 'Tag', width: 48, height: 16 })
    graph.bindVariable(badge.id, 'fills/0/color', vBorder.id)

    const screen = graph.createNode('FRAME', page.id, {
      name: 'Reconstructed Screen',
      x: 560,
      y: 0,
      width: 1200,
      height: 800,
      fills: solidFill
    })
    graph.bindVariable(screen.id, 'fills/0/color', vBg.id)
    graph.createNode('INSTANCE', screen.id, {
      name: 'Primary CTA',
      componentId: btn.id,
      width: 120,
      height: 40
    })
    graph.createNode('INSTANCE', screen.id, {
      name: 'Summary Card',
      componentId: card.id,
      width: 240,
      height: 140
    })

    const report = verifyUIKitParity(graph, page.id)
    expect(report.status).toBe('ok')
    expect(report.parityScore).toBeGreaterThanOrEqual(0.85)
    expect(report.counts.variables).toBe(4)
    expect(report.counts.components).toBe(3)
    expect(report.counts.instances).toBe(2)
    expect(report.gaps).toHaveLength(0)
  })
})
