import type { Editor, EditorState } from '@open-pencil/core'

import { getEditorFrameScheduler } from '#vue/shared/input/raf-scheduler'

import type { CanvasRenderLayer } from './types'

type RenderLoopOptions = {
  layer?: CanvasRenderLayer
  getRenderState?: () => EditorState
  shouldSuspendRender?: () => boolean
}

function shouldScheduleForSelection(layer: CanvasRenderLayer | undefined) {
  return layer !== 'scene'
}

export function createCanvasRenderLoop(
  editor: Editor,
  renderNow: () => void,
  options: RenderLoopOptions = {}
) {
  const getRenderState = options.getRenderState ?? (() => editor.state)
  const scheduler = getEditorFrameScheduler(editor)
  let dirty = true
  let frameScheduled = false
  let lastRenderVersion = -1
  let lastCanvasVersion = -1
  let lastSelectedIds: Set<string> | null = null

  function renderFrame() {
    frameScheduled = false
    const state = getRenderState()
    if (options.shouldSuspendRender?.() === true) {
      dirty = true
      scheduleFrame()
      return
    }

    const versionChanged = state.renderVersion !== lastRenderVersion
    const sceneChanged = state.canvasVersion !== lastCanvasVersion
    const selectionChanged = state.selectedIds !== lastSelectedIds
    if (dirty || versionChanged || sceneChanged || selectionChanged) {
      dirty = false
      renderNow()
    }
  }

  const scheduleFrame = () => {
    if (frameScheduled) return
    frameScheduled = true
    scheduler.scheduleRender(renderFrame)
  }

  const scheduleDirtyFrame = () => {
    dirty = true
    scheduleFrame()
  }

  const unsubscribe = [
    editor.onEditorEvent('render:requested', scheduleDirtyFrame),
    editor.onEditorEvent('viewport:changed', scheduleFrame),
    editor.onEditorEvent('repaint:requested', scheduleDirtyFrame)
  ]

  if (shouldScheduleForSelection(options.layer)) {
    unsubscribe.push(editor.onEditorEvent('selection:changed', scheduleFrame))
  }

  function markRendered() {
    const state = getRenderState()
    lastRenderVersion = state.renderVersion
    lastCanvasVersion = state.canvasVersion
    lastSelectedIds = state.selectedIds
  }

  function pause() {
    for (const off of unsubscribe) off()
    if (frameScheduled) {
      scheduler.cancelRender(renderFrame)
      frameScheduled = false
    }
  }

  return {
    pause,
    markRendered,
    markDirty() {
      dirty = true
      scheduleFrame()
    }
  }
}
