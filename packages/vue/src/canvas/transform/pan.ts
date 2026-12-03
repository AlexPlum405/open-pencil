import type { Editor } from '@open-pencil/core'

import type { DragPan } from '#vue/shared/input/types'

export function handlePanMove(editor: Editor, d: DragPan, event: MouseEvent) {
  const dx = d.startPanX + (event.clientX - d.startScreenX) - editor.state.panX
  const dy = d.startPanY + (event.clientY - d.startScreenY) - editor.state.panY
  if (dx !== 0 || dy !== 0) editor.pan(dx, dy)
}
