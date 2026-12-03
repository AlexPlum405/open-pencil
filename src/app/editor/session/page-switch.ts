import type { Editor } from '@open-pencil/core'
import { errorMessage } from '@open-pencil/std/errors'

import type { EditorPreparationController } from '@/app/editor/preparation/controller'
import { pageProgressUnit } from '@/app/editor/preparation/types'
import type { AppSwitchPageOptions } from '@/app/editor/session/types'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'

function canFastSwitchPage(editor: Editor, pageId: string, options: AppSwitchPageOptions): boolean {
  return (
    options.preparation === undefined &&
    !options.beforePresentation &&
    !options.onProgress &&
    editor.isPagePrepared(pageId)
  )
}

export function createPageSwitcher(
  editor: Editor,
  preparationController: EditorPreparationController
) {
  return async function switchPage(pageId: string, options: AppSwitchPageOptions = {}) {
    if (canFastSwitchPage(editor, pageId, options)) {
      // Already-prepared pages commit immediately without flashing the full-screen overlay.
      preparationController.cancelActive('superseded')
      const prepared = await editor.preparePage(pageId)
      if (prepared) editor.commitPageSwitch(prepared)
      return
    }
    const page = editor.graph.getNode(pageId)
    const preparation =
      options.preparation ??
      preparationController.begin({
        kind: 'page-switch',
        phase: 'populating-page',
        subject: page?.name ?? null
      })
    const ownsPreparation = options.preparation === undefined
    let succeeded = false
    try {
      const prepared = await editor.preparePage(pageId, {
        signal: preparation.signal,
        onProgress: (progress) => {
          options.onProgress?.(progress)
          preparation.update({
            ...progress,
            unit: pageProgressUnit(progress.phase)
          })
        }
      })
      preparation.signal.throwIfAborted()
      if (prepared) {
        editor.commitPageSwitch(prepared)
        preparation.update({ phase: 'preparing-render', detail: page?.name ?? null })
        await options.beforePresentation?.()
        preparation.signal.throwIfAborted()
        try {
          await preparationController.waitForPresentation(preparation.id, editor.state)
        } catch (error) {
          preparation.signal.throwIfAborted()
          // The page is in by now: a canvas that cannot show it fails the render, not the
          // switch, so an open that waits on it keeps its document.
          preparation.fail({ code: 'render-failed', message: errorMessage(error), retryable: true })
          toast.error(notificationMessages.get().operationFailed({ error: errorMessage(error) }))
          return
        }
        preparation.signal.throwIfAborted()
      }
      succeeded = true
    } catch (error) {
      if (preparation.signal.aborted) {
        if (ownsPreparation) return
        throw error
      }
      if (ownsPreparation) {
        preparation.fail({ code: 'layout-failed', message: errorMessage(error), retryable: true })
      }
      throw error
    } finally {
      if (ownsPreparation && succeeded) preparation.complete()
    }
  }
}
