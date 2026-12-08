import { describe, expect, test } from 'bun:test'

import { createPrototypeTools } from '@/app/ai/prototype/tools'
import {
  collectHotspotsInFrame,
  framesHaveInteractions,
  hitTestInteractiveNode,
  isSafePrototypeURL,
  readClickInteraction,
  setNodeInteractions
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
      { trigger: 'ON_CLICK', action: 'NAVIGATE', destinationId: screenB.id }
    ])

    expect(readClickInteraction(store.graph.getNode(button.id))).toEqual({
      trigger: 'ON_CLICK',
      action: 'NAVIGATE',
      destinationId: screenB.id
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
      { nodeId: button.id, x: 24, y: 120, width: 160, height: 44 }
    ])

    store.undoAction()
    expect(readClickInteraction(store.graph.getNode(button.id))).toBeNull()
  })

  test('validates safe external URLs', () => {
    expect(isSafePrototypeURL('https://openpencil.dev')).toBe(true)
    expect(isSafePrototypeURL('http://localhost:3000')).toBe(true)
    expect(isSafePrototypeURL(['javascript', 'alert(1)'].join(':'))).toBe(false)
    expect(isSafePrototypeURL('file:///etc/passwd')).toBe(false)
    expect(isSafePrototypeURL('')).toBe(false)
  })

  test('AI set_interaction and list_interactions tools wire and inspect flows', async () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const home = store.graph.createNode('FRAME', pageId, {
      name: 'Home',
      x: 0,
      y: 0,
      width: 390,
      height: 844
    })
    const settings = store.graph.createNode('FRAME', pageId, {
      name: 'Settings',
      x: 440,
      y: 0,
      width: 390,
      height: 844
    })
    const navBtn = store.graph.createNode('FRAME', home.id, {
      name: 'Settings Button',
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
      { nodeId: navBtn.id, action: 'NAVIGATE', destinationId: settings.id },
      { toolCallId: 't1', messages: [] }
    )
    expect(res).toMatchObject({ ok: true, destinationId: settings.id })

    const listed = await listExecute({}, { toolCallId: 't2', messages: [] })
    expect(listed).toMatchObject({
      pageId,
      interactions: [
        {
          frameId: home.id,
          nodeId: navBtn.id,
          interaction: { trigger: 'ON_CLICK', action: 'NAVIGATE', destinationId: settings.id }
        }
      ]
    })
  })
})
