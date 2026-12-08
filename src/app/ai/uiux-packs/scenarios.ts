import { BUILT_IN_UIUX_PACKS } from './catalog'
import type { UIUXComponentRecipe } from './types'

export type UIUXScenarioId =
  | 'reader'
  | 'saas-dashboard'
  | 'mobile-app'
  | 'landing-page'
  | 'fintech'
  | 'ai-workspace'
  | 'ecommerce'

export interface UIUXRecommendedItem {
  packId: string
  packName: string
  demoURL: string
  component: UIUXComponentRecipe
  reason: string
}

interface ScenarioPick {
  packId: string
  componentId: string
  reason: string
}

const SCENARIO_RECIPES: Record<UIUXScenarioId, readonly ScenarioPick[]> = {
  reader: [
    {
      packId: 'cmdk',
      componentId: 'command-palette',
      reason: 'Fast ⌘K full-text search across articles, highlights, and tags'
    },
    {
      packId: 'vaul',
      componentId: 'side-inspector-drawer',
      reason: 'Non-intrusive right-side AI summary & annotation drawer'
    },
    {
      packId: 'berlix',
      componentId: 'minimal-preview-hover-card',
      reason: 'Quiet citation & link preview on hover without leaving reading flow'
    },
    {
      packId: 'coss-ui',
      componentId: 'precision-segmented-control',
      reason: 'Crisp hairline view switcher (Unread / Archive / Highlights)'
    },
    {
      packId: 'sonner',
      componentId: 'stacked-toast',
      reason: 'Subtle stacked feedback for bookmarking, archiving, and sync'
    }
  ],
  'saas-dashboard': [
    {
      packId: 'cmdk',
      componentId: 'command-palette',
      reason: 'Keyboard-first navigation & global workspace actions'
    },
    {
      packId: 'coss-ui',
      componentId: 'precision-data-table',
      reason: 'High-density hairline data table with clear visual hierarchy'
    },
    {
      packId: 'lightswind-ui',
      componentId: 'modern-kpi-metric-card',
      reason: 'Clean metric cards with delta pills and sparkline clarity'
    },
    {
      packId: 'animate-ui',
      componentId: 'spring-sliding-tabs',
      reason: 'Physical spring indicator for dashboard section tabs'
    },
    {
      packId: 'sonner',
      componentId: 'stacked-toast',
      reason: 'Expandable stacked notifications for background jobs'
    }
  ],
  'mobile-app': [
    {
      packId: 'vaul',
      componentId: 'bottom-sheet-drawer',
      reason: 'iOS-grade damped bottom sheet drawer with snap points'
    },
    {
      packId: 'ui-moments',
      componentId: 'elastic-pull-to-refresh',
      reason: 'Tactile spring pull-to-refresh feedback on feed top'
    },
    {
      packId: 'animate-ui',
      componentId: 'spring-sliding-tabs',
      reason: 'Smooth spring-driven bottom/top tab indicator'
    },
    {
      packId: 'uselayouts',
      componentId: 'expandable-action-pill',
      reason: 'Compact floating action pill that morphs smoothly on tap'
    },
    {
      packId: 'sonner',
      componentId: 'stacked-toast',
      reason: 'Lightweight floating toast banner above the tab bar'
    }
  ],
  'landing-page': [
    {
      packId: 'tween-ui',
      componentId: 'split-line-hero-reveal',
      reason: 'Editorial hero typography reveal with choreographed timing'
    },
    {
      packId: 'magic-ui',
      componentId: 'magic-bento-grid',
      reason: 'High-craft Bento feature showcase with asymmetric rhythm'
    },
    {
      packId: 'magic-ui',
      componentId: 'shimmer-cta-button',
      reason: 'High-contrast primary CTA with refined edge shimmer'
    },
    {
      packId: 'react-bits',
      componentId: 'tilted-spotlight-card',
      reason: 'Interactive depth and cursor spotlight on key feature cards'
    },
    {
      packId: 'magic-ui',
      componentId: 'edge-faded-marquee',
      reason: 'Smooth edge-faded social proof / partner strip'
    }
  ],
  fintech: [
    {
      packId: 'ui-moments',
      componentId: 'hold-to-confirm',
      reason: 'Prevents accidental high-stakes transfers with tactile hold progress'
    },
    {
      packId: 'motion-primitives',
      componentId: 'sliding-number-counter',
      reason: 'Tabular rolling digits for live balances and PnL deltas'
    },
    {
      packId: 'vaul',
      componentId: 'bottom-sheet-drawer',
      reason: 'Gesture-driven asset picker & order confirmation sheet'
    },
    {
      packId: 'coss-ui',
      componentId: 'precision-hairline-card',
      reason: 'Trustworthy hairline borders and disciplined financial hierarchy'
    },
    {
      packId: 'sonner',
      componentId: 'stacked-toast',
      reason: 'Clear execution receipts and settlement status toasts'
    }
  ],
  'ai-workspace': [
    {
      packId: 'cmdk',
      componentId: 'command-palette',
      reason: 'Instant model/tool/prompt switching via ⌘K'
    },
    {
      packId: 'motion-primitives',
      componentId: 'dynamic-morphing-toolbar',
      reason: 'Context-aware floating toolbar that morphs smoothly across modes'
    },
    {
      packId: 'berlix',
      componentId: 'kinetic-status-badge',
      reason: 'Calm live streaming / reasoning status indicator'
    },
    {
      packId: 'vaul',
      componentId: 'side-inspector-drawer',
      reason: 'Slide-over context, sources, and tool-trace inspector'
    },
    {
      packId: 'base-ui',
      componentId: 'searchable-combobox',
      reason: 'Keyboard-accessible model & knowledge source selector'
    }
  ],
  ecommerce: [
    {
      packId: 'motion-primitives',
      componentId: 'morphing-dialog',
      reason: 'Seamless shared-element quick-view product modal'
    },
    {
      packId: 'uselayouts',
      componentId: 'fluid-filter-chip-group',
      reason: 'Fluid animated category & attribute filter chips'
    },
    {
      packId: 'vaul',
      componentId: 'side-inspector-drawer',
      reason: 'Smooth slide-over shopping bag drawer'
    },
    {
      packId: 'ui-moments',
      componentId: 'hue-orbit-selector',
      reason: 'Tactile color variant selector for product finishes'
    },
    {
      packId: 'sonner',
      componentId: 'stacked-toast',
      reason: 'Instant add-to-cart feedback with quick undo action'
    }
  ]
}

/**
 * Curates a cohesive 4–5 component UI/UX stack for a given product scenario from enabled local packs.
 */
export function recommendUIUXStack(
  scenario: UIUXScenarioId,
  enabledPackIds?: readonly string[]
): UIUXRecommendedItem[] {
  const allowed = enabledPackIds ? new Set(enabledPackIds) : null
  const picks = SCENARIO_RECIPES[scenario]
  const packMap = new Map(BUILT_IN_UIUX_PACKS.map((p) => [p.id, p]))
  const results: UIUXRecommendedItem[] = []

  for (const pick of picks) {
    if (allowed && !allowed.has(pick.packId)) continue
    const pack = packMap.get(pick.packId)
    if (!pack) continue
    const component = pack.components.find((c) => c.id === pick.componentId) ?? pack.components.at(0)
    if (!component) continue
    results.push({
      packId: pack.id,
      packName: pack.name,
      demoURL: pack.demoURL,
      component,
      reason: pick.reason
    })
  }
  return results
}
