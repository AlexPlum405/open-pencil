import type { Editor } from '@open-pencil/core'

export interface EditorFrameScheduler {
  /** Runs at the start of the next animation frame, before canvas layers render. */
  scheduleBeforeRender: (callback: () => void) => void
  cancelBeforeRender: (callback: () => void) => void
  /** Runs during the render phase of the animation frame. */
  scheduleRender: (callback: () => void) => void
  cancelRender: (callback: () => void) => void
}

const frameSchedulers = new WeakMap<Editor, EditorFrameScheduler>()

/**
 * Coordinates pre-render input flushes (wheel, pinch) and canvas surface renders on one
 * `requestAnimationFrame` per editor, so viewport updates render in the same frame they land
 * instead of bouncing across two frames or running after a stale draw.
 */
export function getEditorFrameScheduler(editor: Editor): EditorFrameScheduler {
  const existing = frameSchedulers.get(editor)
  if (existing) return existing

  let frameId: number | null = null
  let flushingBeforeRender = false
  const beforeRender = new Set<() => void>()
  const renderCallbacks = new Set<() => void>()

  function scheduleNextFrame() {
    if (frameId !== null) return
    frameId = requestAnimationFrame(flush)
  }

  function maybeCancelFrame() {
    if (beforeRender.size === 0 && renderCallbacks.size === 0 && frameId !== null) {
      cancelAnimationFrame(frameId)
      frameId = null
    }
  }

  function flush() {
    frameId = null
    try {
      if (beforeRender.size > 0) {
        const pendingInputs = [...beforeRender]
        beforeRender.clear()
        flushingBeforeRender = true
        try {
          for (const callback of pendingInputs) callback()
        } finally {
          flushingBeforeRender = false
        }
      }
      if (renderCallbacks.size > 0) {
        const pendingRenders = [...renderCallbacks]
        renderCallbacks.clear()
        for (const callback of pendingRenders) callback()
      }
    } finally {
      if (beforeRender.size > 0 || renderCallbacks.size > 0) {
        scheduleNextFrame()
      }
    }
  }

  const scheduler: EditorFrameScheduler = {
    scheduleBeforeRender(callback) {
      beforeRender.add(callback)
      scheduleNextFrame()
    },
    cancelBeforeRender(callback) {
      beforeRender.delete(callback)
      maybeCancelFrame()
    },
    scheduleRender(callback) {
      renderCallbacks.add(callback)
      if (!flushingBeforeRender) scheduleNextFrame()
    },
    cancelRender(callback) {
      renderCallbacks.delete(callback)
      maybeCancelFrame()
    }
  }

  frameSchedulers.set(editor, scheduler)
  return scheduler
}
