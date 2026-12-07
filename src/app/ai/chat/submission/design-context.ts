import {
  appendDesignMemoryContext,
  appendDesignSystemContext,
  appendExploreModeContext,
  appendTeamModeContext
} from '@/app/ai/chat/context'
import { chatDocumentId } from '@/app/ai/chat/history/document'
import { buildDesignSystemContext, getDocumentDesignSystem } from '@/app/ai/design-system'
import {
  buildDesignMemoryContext,
  buildExploreModeContext,
  exploreConfig,
  getDocumentDesignMemory
} from '@/app/ai/memory'
import { buildTeamModeContext } from '@/app/ai/team'
import type { EditorStore } from '@/app/editor/active-store'

/**
 * Appends the active document's Design System (`DESIGN.md` / Style Guide), Design Memory
 * (pinned exemplars + standing decisions), Explore Mode, and Team Parallel Mode instructions
 * to model-only text.
 */
export function appendActiveDesignContext(text: string, editor: EditorStore): string {
  if (typeof editor.getRecoveryId !== 'function') return text
  const docKey = chatDocumentId(editor)
  const systemBlock = buildDesignSystemContext(getDocumentDesignSystem(docKey), editor.graph)
  const memoryBlock = buildDesignMemoryContext(getDocumentDesignMemory(docKey), editor.graph)
  const exploreBlock = buildExploreModeContext(
    exploreConfig.value,
    editor.graph,
    editor.state.currentPageId
  )
  const teamBlock = buildTeamModeContext(exploreConfig.value.enabled)
  let next = appendDesignSystemContext(text, systemBlock)
  next = appendDesignMemoryContext(next, memoryBlock)
  next = appendExploreModeContext(next, exploreBlock)
  next = appendTeamModeContext(next, teamBlock)
  return next
}
