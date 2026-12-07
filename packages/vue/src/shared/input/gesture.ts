import { useEventListener } from '@vueuse/core'
import { computed, onScopeDispose, type Ref } from 'vue'

import type { Editor } from '@open-pencil/core'

import { useNavigationSettle } from '#vue/shared/input/navigation-settle'
import { getEditorFrameScheduler } from '#vue/shared/input/raf-scheduler'
import { PINCH_SCALE_EXPONENT } from '#vue/shared/input/wheel'

/**
 * Zooms on WebKit pinch gestures, which WebKit reports as gesture events instead of Ctrl+wheel.
 * The Linux desktop app replays WebKitGTK's touchpad pinches as the same events. It listens on the canvas's container, so pinches over layers laid on the canvas, such as
 * Preview's live controls and comment pins, zoom it too; they can forward wheel events, but not
 * gestures. A pinch on a touch screen, which WebKit on iOS reports as touches too, is left to the
 * touch handler that `touchPinching` reports.
 */
export function setupGestureZoom(
  canvasRef: Ref<HTMLCanvasElement | null>,
  editor: Editor,
  zoomSpeed: () => number = () => 1,
  touchPinching: () => boolean = () => false
) {
  const surface = computed(() => canvasRef.value?.parentElement ?? null)
  const { navigate, scheduleSettle, scheduleAfterPause } = useNavigationSettle(editor)
  const frameScheduler = getEditorFrameScheduler(editor)
  let gestureStartZoom = 1
  let gestureRect: { left: number; top: number } | null = null
  let pendingGesture: { scale: number; sx: number; sy: number } | null = null

  function flushGesture() {
    const pending = pendingGesture
    pendingGesture = null
    if (!pending || touchPinching()) return
    editor.setHoveredNode(null)
    const { scale, sx, sy } = pending
    editor.setZoomAroundPoint(
      gestureStartZoom * scale ** (PINCH_SCALE_EXPONENT * zoomSpeed()),
      sx,
      sy
    )
    scheduleAfterPause()
  }

  onScopeDispose(() => {
    frameScheduler.cancelBeforeRender(flushGesture)
  })

  useEventListener(
    surface,
    'gesturestart' as keyof HTMLElementEventMap,
    (e: Event) => {
      e.preventDefault()
      gestureStartZoom = editor.state.zoom
      pendingGesture = null
      const rect = canvasRef.value?.getBoundingClientRect()
      gestureRect = rect ? { left: rect.left, top: rect.top } : null
      navigate('zoom', performance.now())
    },
    { passive: false }
  )
  useEventListener(
    surface,
    'gesturechange' as keyof HTMLElementEventMap,
    (e: Event) => {
      e.preventDefault()
      const ge = e as GestureEvent
      const canvas = canvasRef.value
      if (!canvas || touchPinching()) return
      const rect = gestureRect ?? canvas.getBoundingClientRect()
      navigate('zoom', performance.now())
      pendingGesture = {
        scale: ge.scale,
        sx: ge.clientX - rect.left,
        sy: ge.clientY - rect.top
      }
      frameScheduler.scheduleBeforeRender(flushGesture)
    },
    { passive: false }
  )
  useEventListener(
    surface,
    'gestureend' as keyof HTMLElementEventMap,
    (e: Event) => {
      e.preventDefault()
      gestureRect = null
      frameScheduler.cancelBeforeRender(flushGesture)
      if (pendingGesture) flushGesture()
      scheduleSettle()
    },
    { passive: false }
  )
}
