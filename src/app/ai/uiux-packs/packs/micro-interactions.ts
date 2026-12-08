import type { UIUXPack } from '../types'

export const MICRO_INTERACTION_PACKS: readonly UIUXPack[] = [
  {
    id: 'ui-moments',
    name: 'UI Moments',
    category: 'micro-interaction',
    repoURL: 'https://github.com/guanmo-ai/ui-moments',
    demoURL: 'https://guanmo-ai.github.io/ui-moments',
    summary: 'Tactile micro-interaction gallery: hold-to-confirm, detent dials, hue orbit, and fluid gestures.',
    components: [
      {
        id: 'hold-to-confirm',
        name: 'Hold to Confirm Button',
        category: 'button',
        kind: 'micro-interaction',
        summary: 'Destructive or high-stakes action button that fills a radial/horizontal progress track while held.',
        tags: ['confirm', 'destructive', 'hold', 'progress', 'tactile'],
        visualSpec:
          'Pill container (radius 999px, height 40–44px), subtle 1px border, dual-layer fill (muted base + high-contrast progress sweep), crisp 13px Medium label + icon.',
        motionSpec: 'Linear 600ms fill on press with 0.97 scale detent; snaps back with spring(420, 28) on early release.',
        prototypeRecipe: 'Wire ON_CLICK -> OPEN_OVERLAY (confirmation toast/sheet) or NAVIGATE with DISSOLVE.'
      },
      {
        id: 'detent-dial',
        name: 'Detent Dial Control',
        category: 'input',
        kind: 'micro-interaction',
        summary: 'Precision circular or linear tick dial with magnetic notch detents and tabular numeric readout.',
        tags: ['dial', 'slider', 'knob', 'precision', 'settings'],
        visualSpec:
          'Elevated dark/light matte surface, 1px hairline tick marks (active ticks highlighted in accent), tabular-nums readout centered above.',
        motionSpec: 'Magnetic snap to nearest tick with micro-overshoot spring(500, 32).',
        prototypeRecipe: 'Wire ON_HOVER -> OPEN_OVERLAY (value tooltip) for interactive preview.'
      },
      {
        id: 'hue-orbit',
        name: 'Hue Orbit Selector',
        category: 'input',
        kind: 'micro-interaction',
        summary: 'Orbital color/theme ring picker with floating preview swatch and smooth angular tracking.',
        tags: ['color', 'picker', 'orbit', 'ring', 'theme'],
        visualSpec:
          'Conic-gradient ring (12px stroke), floating white-bordered thumb (20px) with soft elevation shadow, central live color pill.',
        motionSpec: 'Fluid pointer-following orbit with spring(360, 26) scale lift on drag.'
      },
      {
        id: 'pull-to-refresh',
        name: 'Elastic Pull to Refresh',
        category: 'feedback',
        kind: 'micro-interaction',
        summary: 'Mobile feed header with rubber-band stretch indicator that morphs into a minimal spinner.',
        tags: ['mobile', 'refresh', 'gesture', 'elastic', 'feed'],
        visualSpec:
          'Top-aligned 28px circular indicator pill, 1.5px stroke arc, subtle surface shadow over feed header.',
        motionSpec: 'Rubber-band resistance curve (0.45 damping) transitioning to smooth 900ms rotation.'
      }
    ]
  },
  {
    id: 'motion-primitives',
    name: 'Motion Primitives',
    category: 'micro-interaction',
    repoURL: 'https://github.com/ibelick/motion-primitives',
    demoURL: 'https://motion-primitives.com',
    summary: 'Design-engineer motion primitives: morphing dialogs, dynamic toolbars, magnetic docks, and spotlights.',
    components: [
      {
        id: 'morphing-dialog',
        name: 'Morphing Dialog',
        category: 'dialog',
        kind: 'micro-interaction',
        summary: 'Card or thumbnail that seamlessly morphs via shared layout bounds into a detailed centered modal.',
        tags: ['modal', 'dialog', 'morph', 'expand', 'card'],
        visualSpec:
          'Compact preview card (radius 16px, 1px border, subtle shadow) expanding to 520–640px modal with matching corner radius and soft blurred scrim.',
        motionSpec: 'Shared-element spring(320, 30) morphing bounds + 180ms backdrop fade.',
        prototypeRecipe: 'Wire card ON_CLICK -> OPEN_OVERLAY (CENTER, backdrop=true) and close button -> CLOSE_OVERLAY.'
      },
      {
        id: 'dynamic-toolbar',
        name: 'Dynamic Morphing Toolbar',
        category: 'navigation',
        kind: 'micro-interaction',
        summary: 'Floating pill toolbar that smoothly expands horizontally when switching into search or edit sub-modes.',
        tags: ['toolbar', 'floating', 'pill', 'search', 'actions'],
        visualSpec:
          'Floating 44px capsule (radius 999px), translucent surface with 1px hairline border, crisp 16px Lucide icons, active pill highlight.',
        motionSpec: 'Width/height layout spring(380, 32) with crossfading inner controls (140ms).',
        prototypeRecipe: 'Wire search/mode toggle ON_CLICK -> OPEN_OVERLAY or NAVIGATE with DISSOLVE.'
      },
      {
        id: 'magnetic-dock',
        name: 'Magnetic Magnification Dock',
        category: 'navigation',
        kind: 'micro-interaction',
        summary: 'macOS-inspired floating bottom dock with proximity magnification and springy hover tooltips.',
        tags: ['dock', 'navigation', 'magnify', 'floating', 'bar'],
        visualSpec:
          'Bottom-centered glass capsule (padding 6px 10px, radius 20px, 1px border), 40px rounded-xl icon wells with subtle active indicator dot.',
        motionSpec: 'Pointer-distance cosine magnification up to 1.35x with spring(400, 25).',
        prototypeRecipe: 'Wire dock icons ON_HOVER -> OPEN_OVERLAY (tooltip) and ON_CLICK -> NAVIGATE (DISSOLVE).'
      },
      {
        id: 'sliding-number',
        name: 'Sliding Number Counter',
        category: 'data',
        kind: 'micro-interaction',
        summary: 'KPI / price readout whose individual digits roll vertically like an odometer on value updates.',
        tags: ['kpi', 'number', 'counter', 'pricing', 'metric'],
        visualSpec:
          'Tabular-nums display font (28–48px SemiBold, -0.03em tracking), clipped single-line digit columns, subtle muted unit suffix.',
        motionSpec: 'Per-digit vertical spring(280, 26) roll with 30ms stagger.'
      },
      {
        id: 'spotlight-card',
        name: 'Cursor Spotlight Card',
        category: 'card',
        kind: 'micro-interaction',
        summary: 'Dark or subtle light card with a radial border/surface glow that softly follows pointer position.',
        tags: ['card', 'glow', 'spotlight', 'bento', 'hover'],
        visualSpec:
          '16px radius container, 1px subtle border (6–10% opacity), soft radial gradient highlight in top-left/cursor region, generous 24px internal padding.',
        motionSpec: '150ms opacity fade-in on hover with zero-lag radial coordinate tracking.'
      }
    ]
  },
  {
    id: 'animate-ui',
    name: 'Animate UI',
    category: 'micro-interaction',
    repoURL: 'https://github.com/imskyleen/animate-ui',
    demoURL: 'https://animate-ui.com',
    summary: 'Drop-in spring-animated primitives for tabs, switches, dialogs, tooltips, and accordions.',
    components: [
      {
        id: 'spring-tabs',
        name: 'Spring Sliding Tabs',
        category: 'navigation',
        kind: 'micro-interaction',
        summary: 'Segmented or underline tabs with a shared spring-animated active indicator pill.',
        tags: ['tabs', 'segmented', 'navigation', 'indicator', 'spring'],
        visualSpec:
          'Muted track (radius 10px, padding 3px), crisp elevated active pill (radius 7px, subtle shadow), 13px Medium labels.',
        motionSpec: 'Shared layoutId spring(420, 34) indicator glide.',
        prototypeRecipe: 'Wire each tab ON_CLICK -> NAVIGATE to tab-state frame with DISSOLVE.'
      },
      {
        id: 'tactile-switch',
        name: 'Tactile Spring Switch',
        category: 'input',
        kind: 'micro-interaction',
        summary: 'Toggle switch whose thumb stretches slightly on press and snaps cleanly with spring physics.',
        tags: ['switch', 'toggle', 'settings', 'boolean', 'form'],
        visualSpec:
          '42x24px pill track, 20px white circular thumb with subtle elevation shadow, accent fill when checked.',
        motionSpec: 'Press-stretch width +4px, translate spring(500, 30).'
      },
      {
        id: 'fluid-popover',
        name: 'Fluid Anchored Popover',
        category: 'overlay',
        kind: 'micro-interaction',
        summary: 'Contextual floating panel that scales and drifts 6px from its trigger edge.',
        tags: ['popover', 'dropdown', 'menu', 'floating'],
        visualSpec:
          '12px radius floating surface, 1px hairline border, layered soft shadow, 8px internal padding with 6px rounded item rows.',
        motionSpec: 'Scale 0.96 -> 1 + 6px origin drift over 160ms ease-out.',
        prototypeRecipe: 'Wire trigger ON_CLICK -> OPEN_OVERLAY (CENTER or TOP_CENTER, backdrop=false).'
      }
    ]
  },
  {
    id: 'uselayouts',
    name: 'useLayouts',
    category: 'micro-interaction',
    repoURL: 'https://github.com/iurvish/uselayouts',
    demoURL: 'https://github.com/iurvish/uselayouts',
    summary: 'Layout-driven micro-interactions focusing on shared-element transitions and tactile UI feel.',
    components: [
      {
        id: 'expandable-action-bar',
        name: 'Expandable Action Pill',
        category: 'navigation',
        kind: 'micro-interaction',
        summary: 'Compact status pill that expands smoothly into a multi-action control bar on click.',
        tags: ['pill', 'bar', 'expand', 'actions', 'status'],
        visualSpec:
          'Dark/elevated capsule (radius 999px), status dot + concise label, expanding to reveal inline icon actions.',
        motionSpec: 'Shared layout spring(360, 30) with staggered 40ms action fade-in.',
        prototypeRecipe: 'Wire pill ON_CLICK -> OPEN_OVERLAY (BOTTOM_CENTER, backdrop=false).'
      },
      {
        id: 'stacked-filter-chips',
        name: 'Fluid Filter Chip Group',
        category: 'input',
        kind: 'micro-interaction',
        summary: 'Multi-select filter pills with animated check icons and smooth layout reflow.',
        tags: ['filter', 'chips', 'tags', 'pills', 'search'],
        visualSpec:
          '28–32px rounded-full chips, 1px border, active chip shifts to high-contrast fill with inline check icon.',
        motionSpec: 'Width reflow spring(400, 32) when check icon mounts.'
      }
    ]
  },
  {
    id: 'berlix',
    name: 'Berlix',
    category: 'micro-interaction',
    repoURL: 'https://github.com/Reche13/berlix',
    demoURL: 'https://github.com/Reche13/berlix',
    summary: 'Minimal, motion-first copy-paste micro-interactions with crisp geometry and restraint.',
    components: [
      {
        id: 'kinetic-badge',
        name: 'Kinetic Status Badge',
        category: 'feedback',
        kind: 'micro-interaction',
        summary: 'Minimal status pill with animated pulse ring and crisp uppercase/micro typography.',
        tags: ['badge', 'status', 'live', 'pill', 'minimal'],
        visualSpec:
          '24px height capsule, tinted 10% background + 20% border, 6px live dot with soft outer ring, 11px Medium text.',
        motionSpec: 'Subtle 2s radial pulse on status dot; state text swaps with 160ms vertical slide.'
      },
      {
        id: 'minimal-hover-card',
        name: 'Minimal Preview Hover Card',
        category: 'overlay',
        kind: 'micro-interaction',
        summary: 'Clean entity preview card triggered on hover over user handles, links, or references.',
        tags: ['hover', 'preview', 'card', 'profile', 'tooltip'],
        visualSpec:
          '260–300px card, 14px radius, 1px subtle border, avatar + metadata header + 2-line summary + compact footer.',
        motionSpec: '180ms hover intent delay, fade + 4px rise spring(380, 30).',
        prototypeRecipe: 'Wire entity link ON_HOVER -> OPEN_OVERLAY (CENTER, backdrop=false).'
      }
    ]
  },
  {
    id: 'tween-ui',
    name: 'Tween UI',
    category: 'micro-interaction',
    repoURL: 'https://github.com/StaticMania/tween-ui',
    demoURL: 'https://github.com/StaticMania/tween-ui',
    summary: 'GSAP-powered timeline, scroll-trigger, and kinetic text-reveal components.',
    components: [
      {
        id: 'split-text-hero',
        name: 'Split-Line Hero Reveal',
        category: 'text',
        kind: 'micro-interaction',
        summary: 'Editorial headline with masked line-by-line upward reveal and crisp tight tracking.',
        tags: ['hero', 'headline', 'typography', 'editorial', 'reveal'],
        visualSpec:
          '48–72px SemiBold/Bold display font, -0.035em tracking, 1.05 line-height, high-contrast foreground with muted secondary subline.',
        motionSpec: 'Masked Y 100% -> 0% power4.out over 650ms with 60ms per-line stagger.'
      },
      {
        id: 'staggered-bento-reveal',
        name: 'Staggered Bento Reveal',
        category: 'layout',
        kind: 'micro-interaction',
        summary: 'Asymmetric feature grid whose tiles enter in a choreographed diagonal wave.',
        tags: ['bento', 'grid', 'scroll', 'stagger', 'landing'],
        visualSpec:
          '12-column asymmetric grid (12–16px gap), 20px rounded tiles, uniform 1px hairline border, clear visual hierarchy per tile.',
        motionSpec: 'Scroll-triggered opacity + 18px Y rise with 70ms stagger.'
      }
    ]
  }
]
