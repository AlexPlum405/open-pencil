import { useLocalStorage } from '@vueuse/core'
import { computed } from 'vue'

import { ALL_UIUX_PACK_IDS, BUILT_IN_UIUX_PACKS } from './catalog'
import type { UIUXPack } from './types'

export type PrototypeOutputMode = 'figma' | 'html'

export interface UIUXPackPreferences {
  /** Dual-track output mode: static Figma screens or interactive single-file HTML prototype. */
  outputMode: PrototypeOutputMode
  /** Ask whether to enter a Grill-Me discovery phase when requirements are ambiguous. */
  offerGrillMe: boolean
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
  outputMode: 'figma',
  offerGrillMe: true,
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

export function setPrototypeOutputMode(outputMode: PrototypeOutputMode): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    outputMode
  }
}

export function setOfferGrillMe(offerGrillMe: boolean): void {
  uiuxPackPreferences.value = {
    ...uiuxPackPreferences.value,
    offerGrillMe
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
 * Builds system-prompt instructions reflecting the user's dual-track output mode,
 * Grill-Me -> 3-Proposal -> Design-System-First workflow, and Production UI iron laws.
 */
export function buildUIUXPromptGuidance(): string {
  const prefs = uiuxPackPreferences.value
  const packs = enabledUIUXPacks.value

  const lines: string[] = [
    '## Contemporary Production UI Iron Laws (MANDATORY ON ALL TRACKS)',
    '- **Anti-AI-Slop Aesthetic**: Reject generic AI clichés (purple-blue neon gradients, floating glowing orbs, empty oversized KPI cards, symmetrical 3-column icon feature grids, bloated pill borders, heavy muddy shadows).',
    '- **100% Production UI Only**: Product screens and HTML prototypes MUST contain ONLY authentic shipped UI. NEVER draw design annotations, callout arrows, component-name labels, swatch legends, or explanatory paragraphs outside or inside product frames.',
    '- **Zero Instruction / Marketing Fluff**: NEVER include feature introductions, marketing slogans, onboarding hints, or explanatory subtitles inside the UI (e.g., forbidden: "每日为您精选 7 篇未读内容", "点击即可使用 BYOK 模型分析", "支持一键永久归档", "一站式", "赋能"). Populate every view with realistic domain content (real article titles, timestamps, authors, concise action verbs).',
    '- **Zero Prompt / Design-Jargon Leakage**: NEVER render design terms from prompts or libraries as visible UI text (forbidden in UI copy: "视差 Hero", "Bento 卡片", "自动轮播进度条", "Border Beam", "Spotlight Card", "Shimmer Button", "Marquee", "Design System").',
    '- **2025–2026 Contemporary Craft**: Target Linear, Raycast, Vercel, Craft, Apple HIG, or Swiss Editorial quality—high signal-to-noise ratio, crisp 1px hairlines, subtle tonal layering, disciplined typography hierarchy, and a single restrained accent.',
    '- **Screenshot-to-Design-System Reverse Engineering**: When the user attaches a visual reference screenshot, extract its exact surface tones, hairline opacity, radius rhythm, typography scale, and accent contrast into the Design System instead of inventing generic colors.'
  ]

  lines.push('', '## Structured 4-Stage Design Workflow')

  if (prefs.offerGrillMe) {
    lines.push(
      '1. **Stage 0 — Optional Grill-Me Discovery (New Projects Only)**: When the user starts a new product/page request whose goals, audience, or scope are not yet fully concrete, FIRST briefly ask whether they want to enter a **Grill-Me** discovery phase to sharpen core requirements through quick back-and-forth Q&A. If they agree, probe concisely until the essential product model is clear; if their brief is already detailed or they decline Grill-Me, skip straight to Stage 1.'
    )
  }

  lines.push(
    '2. **Stage 1 — Present 3 Contemporary Design Proposals**: Before creating a Design System or rendering any new product, propose **3 distinct, contemporary design directions** (concise name + visual/structural thesis + key UX focus—zero outdated templates) and ask the user to choose one. (Skip Stages 0–1 when the user is making targeted edits to an existing design.)'
  )

  if (prefs.designSystemFirst) {
    lines.push(
      '3. **Stage 2 — Lock Design System (ENFORCED BY TOOL GATE)**: After the user selects a proposal, call `recommend_uiux_stack` / `search_uiux_components` and `create_design_system_board` to lock the palette, typography, surface rules, and local UI/UX components on the canvas (and sync colors into `DesignSystem` Variables).'
    )
    if (prefs.confirmDesignSystemFirst) {
      lines.push(
        '   - **Checkpoint Pause**: Stop right after `create_design_system_board` succeeds and invite the user to review the Design System board (they may also tweak Variables) and click Confirm before generating the prototype.'
      )
    }
  }

  if (prefs.outputMode === 'html') {
    lines.push(
      '4. **Stage 3 — Active Track: Interactive HTML Prototype (`publish_html_prototype`)**:',
      '   - Deliver the product as a complete, self-contained HTML5 + inline `<style>` + vanilla `<script>` interactive prototype via `publish_html_prototype` (no external CDN scripts required so it runs reliably offline inside the sandboxed player).',
      '   - Strictly reuse the locked Design System `:root` CSS Variables and implement authentic stateful micro-interactions from the enabled local UI/UX libraries (e.g. real ⌘K live search modal, spring segmented control, Vaul draggable bottom sheet, Sonner stacked toasts with undo, Hold-to-Confirm progress, mouse-tracking Spotlight cards).',
      '   - Include real interactive states beyond the happy path (e.g. clean empty search state, realistic AI loading/skeleton state, toast undo feedback).'
    )
  } else {
    lines.push(
      '4. **Stage 3 — Active Track: Static Figma-Style Design (`render`)**:',
      '   - Deliver crisp, 100% static Production UI screens on the canvas strictly following the locked Design System palette, typography, and surface rules. Do NOT add prototype arrows or canvas animations—focus purely on visual craft and static preview.'
    )
  }

  if (prefs.preferLocalLibrary && packs.length > 0) {
    const packList = packs
      .map((p) => `  - \`${p.id}\` (${p.name}): ${p.components.map((c) => c.name).join(', ')}`)
      .join('\n')
    lines.push(
      '',
      `## Enabled Local Modern UI/UX Libraries (${packs.length})`,
      'Prefer patterns from these enabled local packs via `search_uiux_components` / `recommend_uiux_stack`:',
      packList
    )
  }

  return lines.join('\n')
}
