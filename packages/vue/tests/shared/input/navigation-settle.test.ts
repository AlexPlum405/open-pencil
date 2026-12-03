import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import { effectScope, shallowReactive } from 'vue'

import { createDefaultEditorState, createEditor, type Editor } from '@open-pencil/core'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { useNavigationSettle } from '#vue/shared/input/navigation-settle'

const PAST_SETTLE_MS = 1000
const WHEEL_TICK_MS = 40
const PAST_PAUSE_MS = 90
const PAST_TAIL_MS = 50

const cleanups: Array<() => void> = []

function makeEditor() {
  const graph = new SceneGraph()
  const state = shallowReactive(createDefaultEditorState(graph.getPages()[0].id))
  const editor = createEditor({ graph, state })
  cleanups.push(() => editor.dispose())
  return editor
}

function canvasOf(editor: Editor) {
  const scope = effectScope()
  const settle = expectDefined(
    scope.run(() => useNavigationSettle(editor)),
    'navigation settle'
  )
  cleanups.push(() => scope.stop())
  return { ...settle, dispose: () => scope.stop() }
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  try {
    for (const cleanup of cleanups.splice(0).reverse()) {
      cleanup()
    }
  } finally {
    jest.useRealTimers()
  }
})

describe('navigation settle', () => {
  test('turns idle a moment after the last step', () => {
    const editor = makeEditor()
    const canvas = canvasOf(editor)
    canvas.navigate('zoom', 1)
    canvas.scheduleSettle()
    expect(editor.state.navigation.phase).toBe('settling')

    jest.advanceTimersByTime(PAST_SETTLE_MS)
    expect(editor.state.navigation.phase).toBe('idle')
  })

  test('turns idle when the canvas goes away while settling', () => {
    const editor = makeEditor()
    const canvas = canvasOf(editor)
    canvas.navigate('zoom', 1)
    canvas.scheduleSettle()
    canvas.dispose()

    expect(editor.state.navigation.phase).toBe('idle')
  })

  test('turns idle when the canvas goes away in the middle of a pinch', () => {
    const editor = makeEditor()
    const canvas = canvasOf(editor)
    canvas.navigate('zoom', 1)
    canvas.dispose()

    expect(editor.state.navigation.phase).toBe('idle')
  })

  test('keeps zooming when a pinch starts before an earlier gesture settled', () => {
    const editor = makeEditor()
    const wheel = canvasOf(editor)
    const pinch = canvasOf(editor)
    wheel.navigate('zoom', 1)
    wheel.scheduleSettle()
    pinch.navigate('zoom', 2)

    jest.advanceTimersByTime(PAST_SETTLE_MS)
    expect(editor.state.navigation.phase).toBe('zoom')

    wheel.dispose()
    expect(editor.state.navigation.phase).toBe('zoom')
    pinch.dispose()
    expect(editor.state.navigation.phase).toBe('idle')
  })

  test('keeps active phase and generation across consecutive wheel ticks before settling', () => {
    const editor = makeEditor()
    const wheel = canvasOf(editor)

    wheel.navigate('zoom', 1)
    wheel.scheduleAfterPause()
    const initialGeneration = editor.state.navigation.generation
    expect(editor.state.navigation.phase).toBe('zoom')

    jest.advanceTimersByTime(WHEEL_TICK_MS)
    wheel.navigate('zoom', 2)
    wheel.scheduleAfterPause()
    expect(editor.state.navigation.phase).toBe('zoom')
    expect(editor.state.navigation.generation).toBe(initialGeneration)

    jest.advanceTimersByTime(PAST_PAUSE_MS)
    expect(editor.state.navigation.phase).toBe('settling')

    jest.advanceTimersByTime(PAST_TAIL_MS)
    expect(editor.state.navigation.phase).toBe('idle')
  })
})
