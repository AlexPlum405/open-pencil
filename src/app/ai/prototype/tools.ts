import { tool } from 'ai'
import { z } from 'zod'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  openHTMLPrototypeModal,
  setHTMLPrototype
} from '@/app/ai/prototype/html-store'
import { resolveLiveDesignSystemContract } from '@/app/ai/uiux-packs/contract'
import {
  auditHTMLAgainstContract,
  checkDesignSystemGateForPrototype
} from '@/app/ai/uiux-packs/gate'
import type { EditorStore } from '@/app/editor/active-store'

export const PROTOTYPE_TOOL_NAMES: readonly string[] = ['publish_html_prototype']

export function createPrototypeTools(store: EditorStore, getCurrentRunId: () => string) {
  return {
    publish_html_prototype: tool({
      description:
        'Publish a self-contained, 100% Production-UI interactive HTML/CSS/JS prototype for the current design so the user can experience real clicks, stateful filters, keyboard shortcuts (⌘K), spring animations, hover spotlights, hold-to-confirm, Vaul drawers, and Sonner stacked toasts inside OpenPencil’s embedded HTML Prototype Player.',
      inputSchema: z.object({
        title: z.string().describe('Short prototype title (e.g. "Wake")'),
        html: z
          .string()
          .min(100)
          .describe(
            'Complete self-contained HTML5 document with inline <style> and <script> (no external CDN scripts required). Strictly reuse the locked Design System :root CSS variables (--ds-*) and implement real stateful micro-interactions with zero design jargon or instruction-manual fluff.'
          ),
        summary: z
          .string()
          .optional()
          .describe('Brief summary of the clickable flows and interactive states implemented'),
        librariesUsed: z
          .array(z.string())
          .optional()
          .describe(
            'Names of the local UI/UX libraries whose interaction patterns were implemented (e.g. ["UI Moments", "CMDK", "Vaul", "Sonner"])'
          ),
        autoOpen: z
          .boolean()
          .optional()
          .describe('Automatically open the embedded HTML Prototype Player modal (default true)')
      }),
      execute: ({ title, html, summary = '', librariesUsed = [], autoOpen = true }) => {
        const gate = checkDesignSystemGateForPrototype(store, getCurrentRunId())
        if (gate.blocked) {
          return {
            ok: false,
            code: gate.code,
            error: gate.message
          }
        }

        const docId = chatDocumentId(store)
        const record = setHTMLPrototype(docId, {
          title,
          html,
          summary,
          librariesUsed
        })
        if (autoOpen) {
          openHTMLPrototypeModal(docId)
        }

        const contract = resolveLiveDesignSystemContract(store)
        const designSystemAudit = auditHTMLAgainstContract(record.html, contract)

        return {
          ok: true,
          docId,
          version: record.version,
          title: record.title,
          bytes: record.html.length,
          librariesUsed: record.librariesUsed,
          opened: autoOpen,
          designSystemAudit
        }
      }
    })
  }
}
