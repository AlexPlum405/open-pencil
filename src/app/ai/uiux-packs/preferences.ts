import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

import { ALL_UIUX_PACK_IDS, BUILT_IN_UIUX_PACKS } from './catalog'
import type { UIUXPack } from './types'

export interface UIUXPackPreferences {
  /** Prefer selecting UI/UX visual & motion patterns from enabled local packs first. */
  preferLocalLibrary: boolean
  /** Establish a Design System & UI/UX Spec board on the canvas before drawing product screens. */
  designSystemFirst: boolean
  /** Pause after creating the Design System board so the user can review and confirm before drawing. */
  confirmDesignSystemFirst: boolean
  /** Enabled local pack IDs. */
  enabledPackIds: string[]
}

const DEFAULT_UIUX_PREFERENCES: UIUXPackPreferences = {
  preferLocalLibrary: true,
  designSystemFirst: true,
  confirmDesignSystemFirst: true,
  enabledPackIds: [...ALL_UIUX_PACK_IDS]
}

export const uiuxPackPreferences = useLocalStorage<UIUXPackPreferences>(
  'open-pencil:uiux-packs:v1',
  DEFAULT_UIUX_PREFERENCES,
  { mergeDefaults: true }
)

export const enabledUIUXPacks = computed<UIUXPack[]>(() => {
  const allowed = new Set(uiuxPackPreferences.value.enabledPackIds)
  return BUILT_IN_UIUX_PACKS.filter((pack) => allowed.has(pack.id))
})

export function isUIUXPackEnabled(packId: string): boolean {
  return uiuxPackPreferences.value.enabledPackIds.includes(packId)
}

export function toggleUIUXPack(packId: string): void {
  const current = uiuxPackPreferences.value.enabledPackIds
  const exists = current.includes(packId)
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    enabledPackIds: exists ? current.filter((id) => id !== packId) : [...current, packId]
  }
}

export function setAllUIUXPacks(enabled: boolean): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    enabledPackIds: enabled ? [...ALL_UIUX_PACK_IDS] : []
  }
}

export function setPreferLocalUIUXLibrary(preferLocalLibrary: boolean): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    preferLocalLibrary
  }
}

export function setDesignSystemFirst(designSystemFirst: boolean): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    designSystemFirst
  }
}

export function setConfirmDesignSystemFirst(confirmDesignSystemFirst: boolean): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    confirmDesignSystemFirst
  }
}

/**
 * Builds concise system-prompt instructions reflecting the user's current local UI/UX library
 * preferences and Design-System-First workflow.
 */
export function buildUIUXPromptGuidance(): string {
  const prefs = uiuxPackPreferences.value
  const packs = enabledUIUXPacks.value
  if (!prefs.preferLocalLibrary && !prefs.designSystemFirst) return ''

  const lines: string[] = ['## Local Modern UI/UX Component Library & Design-System-First Workflow']

  if (prefs.preferLocalLibrary && packs.length > 0) {
    lines.push(
      `- **Prefer local modern UI/UX libraries**: You have ${packs.length} local modern UI/UX packs enabled. Before designing any screen or interaction, call \`search_uiux_components\` (and \`list_components\` for enabled .fig libraries) to pick modern visual components, micro-interactions, and UX patterns instead of falling back to generic/outdated UI styles.`
    )
    const packList = packs
      .map((p) => `  - \`${p.id}\` (${p.name}): ${p.components.map((c) => c.name).join(', ')}`)
      .join('\n')
    lines.push(`Enabled local UI/UX packs:\n${packList}`)
  }

  if (prefs.designSystemFirst) {
    lines.push(
      '- **MANDATORY Design-System-First on Canvas (ENFORCED BY TOOL GATE)**: Whenever starting a new page, app, or multi-screen design (unless editing an existing element), `render` will be blocked until a Design System board exists on the canvas:',
      '  1. **Step 1 — Curate & Lock the Design System FIRST**: Call `recommend_uiux_stack` (matching the product scenario) or `search_uiux_components` to select 4–6 cohesive local UI/UX components, then call `create_design_system_board` to place a visual `Design System · <title>` showcase board on the canvas and auto-sync the color palette into document Variables.',
      prefs.confirmDesignSystemFirst
        ? '  2. **Step 2 — Pause for User Approval (Checkpoint)**: After `create_design_system_board` succeeds, STOP before calling `render`. Briefly summarize the locked palette, typography scale, and selected UI/UX components so the user can review the board and click "Confirm & Draw" or ask for tweaks.'
        : '  2. **Step 2 — Draw Product Screens & Wire Interactions**: Immediately after the Design System board is on the canvas, render the product frames strictly following the locked palette/tokens and wire overlays/drawers/hover/transitions with `set_interaction`.'
    )
  }

  return lines.join('\n')
}
