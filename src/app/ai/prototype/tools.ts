import { tool } from 'ai'
import { z } from 'zod'

import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  auditHTMLPrototypeStatic,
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

const INTERACTION_SPEC_SCHEMA = z.object({
  target: z.string().describe('Human-readable UI element name (e.g. "顶部状态筛选栏")'),
  selector: z
    .string()
    .optional()
    .describe('CSS selector so the player can scroll to and highlight this element'),
  trigger: z
    .enum(['click', 'hover', 'keydown', 'hold', 'scroll', 'load'])
    .describe('How the user triggers this interaction'),
  effect: z.string().describe('Visible visual or state change'),
  timing: z.string().describe('Exact duration / easing / spring spec (e.g. "spring(420,34) / 220ms")'),
  sourceKind: z
    .enum(['library', 'custom'])
    .describe('Whether this motion came from a local UI/UX library spec or custom authoring'),
  packName: z.string().optional().describe('Local UI/UX pack name if sourceKind is "library"'),
  componentName: z.string().optional().describe('Component name inside the pack if sourceKind is "library"')
})

export function createPrototypeTools(store: EditorStore, getCurrentRunId: () => string) {
  return {
    publish_html_prototype: tool({
      description:
        'Publish a self-contained, 100% Production-UI interactive HTML/CSS/JS prototype for the current design so the user can experience real clicks, stateful filters, keyboard shortcuts (⌘K), spring animations, hover spotlights, hold-to-confirm, Vaul drawers, and Sonner stacked toasts inside OpenPencil’s embedded HTML Prototype Player. Always include `interactions` so the player renders an interactive trigger map with motion provenance.',
      inputSchema: z.object({
        title: z.string().describe('Short prototype title (e.g. "Wake")'),
        html: z
          .string()
          .min(100)
          .describe(
            'Complete self-contained HTML5 document with inline <style> and <script> (no external CDN scripts required). Prefer `[data-op-screen]` + `[data-op-go]` or CSS opacity/transform transitions instead of hard `display:none` toggling so spring animations remain visible. Strictly reuse the locked Design System :root CSS variables (--ds-*) with zero design jargon or instruction-manual fluff.'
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
        interactions: z
          .array(INTERACTION_SPEC_SCHEMA)
          .optional()
          .describe(
            'Structured interaction & motion provenance map (element, CSS selector, trigger, effect, timing, and whether it came from a local library or custom spec).'
          ),
        autoOpen: z
          .boolean()
          .optional()
          .describe('Automatically open the embedded HTML Prototype Player modal (default true)')
      }),
      execute: ({
        title,
        html,
        summary = '',
        librariesUsed = [],
        interactions = [],
        autoOpen = true
      }) => {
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
          librariesUsed,
          interactions
        })
        if (autoOpen) {
          openHTMLPrototypeModal(docId)
        }

        const contract = resolveLiveDesignSystemContract(store)
        const designSystemAudit = auditHTMLAgainstContract(record.html, contract)
        const staticAudit = auditHTMLPrototypeStatic(record.html, record.interactions ?? [])

        return {
          ok: true,
          docId,
          version: record.version,
          title: record.title,
          bytes: record.html.length,
          librariesUsed: record.librariesUsed,
          interactionCount: record.interactions?.length ?? 0,
          opened: autoOpen,
          designSystemAudit,
          staticAudit
        }
      }
    })
  }
}
