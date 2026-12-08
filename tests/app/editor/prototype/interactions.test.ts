import { describe, expect, test } from 'bun:test'

import { createPrototypeTools } from '@/app/ai/prototype/tools'
import {
  collectHotspotsInFrame,
  collectPrototypeConnections,
  framesHaveInteractions,
  hitTestInteractiveNode,
  isSafePrototypeURL,
  readClickInteraction,
  readNodeInteractions,
  reverseTransition,
  setNodeInteractions,
  upsertNodeInteraction
} from '@/app/editor/prototype/interactions'
import { createEditorStore } from '@/app/editor/session/create'

describe('prototype interactions', () => {
  test('persists ON_CLICK interactions via pluginData and supports undo', () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const screenA = store.graph.createNode('FRAME', pageId, {
      name: 'Home',
      x: 0,
      y: 0,
      width: 390,
      height: 844
    })
    const screenB = store.graph.createNode('FRAME', pageId, {
      name: 'Detail',
      x: 440,
      y: 0,
      width: 390,
      height: 844
    })
    const button = store.graph.createNode('FRAME', screenA.id, {
      name: 'Primary Button',
      x: 24,
      y: 120,
      width: 160,
      height: 44
    })
    const label = store.graph.createNode('TEXT', button.id, {
      name: 'Label',
      x: 16,
      y: 12,
      width: 120,
      height: 20,
      text: 'Continue'
    })

    expect(framesHaveInteractions(store.graph, [screenA.id, screenB.id])).toBe(false)

    setNodeInteractions(store, button.id, [
      { trigger: 'ON_CLICK', action: 'NAVIGATE', destinationId: screenB.id, transition: 'SLIDE_LEFT' }
    ])

    expect(readClickInteraction(store.graph.getNode(button.id))).toEqual({
      trigger: 'ON_CLICK',
      action: 'NAVIGATE',
      destinationId: screenB.id,
      transition: 'SLIDE_LEFT'
    })
    expect(framesHaveInteractions(store.graph, [screenA.id, screenB.id])).toBe(true)

    // Clicking the child text label resolves the parent button's interaction.
    const hit = hitTestInteractiveNode(store.graph, screenA.id, 60, 140)
    expect(hit?.nodeId).toBe(button.id)
    expect(hit?.interaction.destinationId).toBe(screenB.id)
    expect(label.parentId).toBe(button.id)

    // Clicking outside the button misses.
    expect(hitTestInteractiveNode(store.graph, screenA.id, 300, 500)).toBeNull()

    // Hotspot coordinates are relative to the root frame.
    expect(collectHotspotsInFrame(store.graph, screenA.id)).toEqual([
      { nodeId: button.id, x: 24, y: 120, width: 160, height: 44, triggers: ['ON_CLICK'] }
    ])

    store.undoAction()
    expect(readClickInteraction(store.graph.getNode(button.id))).toBeNull()
  })

  test('supports ON_CLICK + ON_HOVER coexistence, OPEN_OVERLAY, and canvas flow connections', () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const home = store.graph.createNode('FRAME', pageId, {
      name: 'Home',
      x: 0,
      y: 0,
      width: 390,
      height: 844
    })
    const detail = store.graph.createNode('FRAME', pageId, {
      name: 'Detail',
      x: 500,
      y: 0,
      width: 390,
      height: 844
    })
    const tooltip = store.graph.createNode('FRAME', pageId, {
      name: 'Tooltip',
      x: 500,
      y: 900,
      width: 200,
      height: 80
    })
    const btn = store.graph.createNode('FRAME', home.id, {
      name: 'Info Button',
      x: 40,
      y: 100,
      width: 120,
      height: 40
    })

    upsertNodeInteraction(store, btn.id, {
      trigger: 'ON_CLICK',
      action: 'NAVIGATE',
      destinationId: detail.id,
      transition: 'DISSOLVE'
    })
    upsertNodeInteraction(store, btn.id, {
      trigger: 'ON_HOVER',
      action: 'OPEN_OVERLAY',
      destinationId: tooltip.id,
      overlayPosition: 'CENTER',
      overlayBackdrop: false,
      closeOnOutsideClick: true
    })

    expect(readNodeInteractions(store.graph.getNode(btn.id))).toHaveLength(2)

    const clickHit = hitTestInteractiveNode(store.graph, home.id, 60, 120, 'ON_CLICK')
    const hoverHit = hitTestInteractiveNode(store.graph, home.id, 60, 120, 'ON_HOVER')
    expect(clickHit?.interaction.action).toBe('NAVIGATE')
    expect(hoverHit?.interaction.action).toBe('OPEN_OVERLAY')
    expect(hoverHit?.interaction.destinationId).toBe(tooltip.id)

    const connections = collectPrototypeConnections(store.graph, pageId)
    expect(connections).toHaveLength(2)
    expect(connections.map((c) => `${c.trigger}:${c.action}:${c.destinationFrameId}`)).toEqual([
      `ON_CLICK:NAVIGATE:${detail.id}`,
      `ON_HOVER:OPEN_OVERLAY:${tooltip.id}`
    ])
  })

  test('computes inverse transitions for back navigation', () => {
    expect(reverseTransition('SLIDE_LEFT')).toBe('SLIDE_RIGHT')
    expect(reverseTransition('SLIDE_RIGHT')).toBe('SLIDE_LEFT')
    expect(reverseTransition('SLIDE_UP')).toBe('SLIDE_DOWN')
    expect(reverseTransition('SLIDE_DOWN')).toBe('SLIDE_UP')
    expect(reverseTransition('DISSOLVE')).toBe('DISSOLVE')
    expect(reverseTransition('INSTANT')).toBe('INSTANT')
    expect(reverseTransition(undefined)).toBe('INSTANT')
  })

  test('validates safe external URLs', () => {
    expect(isSafePrototypeURL('https://openpencil.dev')).toBe(true)
    expect(isSafePrototypeURL('http://localhost:3000')).toBe(true)
    expect(isSafePrototypeURL(['javascript', 'alert(1)'].join(':'))).toBe(false)
    expect(isSafePrototypeURL('file:///etc/passwd')).toBe(false)
    expect(isSafePrototypeURL('')).toBe(false)
  })

  test('AI set_interaction and list_interactions tools wire overlays, transitions, and hover', async () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const home = store.graph.createNode('FRAME', pageId, {
      name: 'Home',
      x: 0,
      y: 0,
      width: 390,
      height: 844
    })
    const modal = store.graph.createNode('FRAME', pageId, {
      name: 'Confirm Modal',
      x: 440,
      y: 0,
      width: 320,
      height: 240
    })
    const openBtn = store.graph.createNode('FRAME', home.id, {
      name: 'Open Modal Button',
      x: 20,
      y: 20,
      width: 100,
      height: 40
    })

    const tools = createPrototypeTools(store)
    const setExecute = tools.set_interaction.execute
    const listExecute = tools.list_interactions.execute
    if (!setExecute || !listExecute) throw new Error('Expected tool execute functions')

    const res = await setExecute(
      {
        nodeId: openBtn.id,
        trigger: 'ON_CLICK',
        action: 'OPEN_OVERLAY',
        destinationId: modal.id,
        overlayPosition: 'BOTTOM_CENTER',
        overlayBackdrop: true
      },
      { toolCallId: 't1', messages: [] }
    )
    expect(res).toMatchObject({ ok: true, destinationId: modal.id })

    const listed = await listExecute({}, { toolCallId: 't2', messages: [] })
    expect(listed).toMatchObject({
      pageId,
      interactions: [
        {
          frameId: home.id,
          nodeId: openBtn.id,
          interactions: [
            {
              trigger: 'ON_CLICK',
              action: 'OPEN_OVERLAY',
              destinationId: modal.id,
              overlayPosition: 'BOTTOM_CENTER',
              overlayBackdrop: true,
              closeOnOutsideClick: true
            }
          ]
        }
      ]
    })
  })
})
