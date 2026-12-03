import { onScopeDispose } from 'vue'

import type { Editor } from '@open-pencil/core'

const NAVIGATION_SETTLE_DELAY_MS = 120
/**
 * Quiet window after a wheel or pinch step before leaving active pan/zoom for settling.
 * Bridges both 60/120 Hz trackpad frames and discrete mouse-wheel spins so continuous gestures
 * stay in one generation and keep quantized zoom tiles instead of churning every tick.
 */
const NAVIGATION_PAUSE_DELAY_MS = 80
const NAVIGATION_SETTLE_TAIL_MS = NAVIGATION_SETTLE_DELAY_MS - NAVIGATION_PAUSE_DELAY_MS

interface PendingSettle {
  pauseTimer: ReturnType<typeof setTimeout> | null
  timer: ReturnType<typeof setTimeout> | null
  owner: symbol | null
}

const pendingSettles = new WeakMap<Editor, PendingSettle>()

function pendingSettleOf(editor: Editor): PendingSettle {
  const existing = pendingSettles.get(editor)
  if (existing) {
    return existing
  }
  const created: PendingSettle = { pauseTimer: null, timer: null, owner: null }
  pendingSettles.set(editor, created)
  return created
}

export function useNavigationSettle(editor: Editor) {
  const pending = pendingSettleOf(editor)
  const scopeOwner = Symbol('navigation-settle')

  function cancelPendingSettle() {
    if (pending.pauseTimer !== null) {
      clearTimeout(pending.pauseTimer)
      pending.pauseTimer = null
    }
    if (pending.timer !== null) {
      clearTimeout(pending.timer)
      pending.timer = null
    }
  }

  function becomeIdle() {
    pending.pauseTimer = null
    pending.timer = null
    pending.owner = null
    editor.setNavigationPhase('idle')
    editor.requestRepaint()
  }

  function navigate(phase: 'pan' | 'zoom', inputAt: number) {
    cancelPendingSettle()
    pending.owner = scopeOwner
    editor.setNavigationPhase(phase, inputAt)
  }

  function scheduleSettle(delayMs = NAVIGATION_SETTLE_DELAY_MS) {
    cancelPendingSettle()
    pending.owner = scopeOwner
    editor.setNavigationPhase('settling')
    pending.timer = setTimeout(becomeIdle, delayMs)
  }

  /**
   * Keeps the active pan/zoom phase alive across consecutive wheel/gesture events, then enters
   * `settling` after a short pause and turns `idle` within the same total settle window.
   */
  function scheduleAfterPause() {
    cancelPendingSettle()
    pending.owner = scopeOwner
    pending.pauseTimer = setTimeout(() => {
      pending.pauseTimer = null
      scheduleSettle(NAVIGATION_SETTLE_TAIL_MS)
    }, NAVIGATION_PAUSE_DELAY_MS)
  }

  onScopeDispose(() => {
    if (pending.owner === scopeOwner) {
      cancelPendingSettle()
      becomeIdle()
    }
  })

  return { navigate, scheduleSettle, scheduleAfterPause }
}
