import type { UIUXPack } from '../types'

export const MODERN_UI_PACKS: readonly UIUXPack[] = [
  {
    id: 'magic-ui',
    name: 'Magic UI',
    category: 'modern-ui',
    repoURL: 'https://github.com/magicuidesign/magicui',
    demoURL: 'https://magicui.design/docs/components',
    summary: '150+ modern animated UI components for SaaS & landing pages: Bento Grid, Animated Beam, Shimmer Button, Border Beam.',
    components: [
      {
        id: 'bento-grid',
        name: 'Magic Bento Grid',
        category: 'layout',
        kind: 'ui-component',
        summary: 'Modern asymmetric multi-span feature grid with embedded visual miniatures and hover elevation.',
        tags: ['bento', 'grid', 'features', 'landing', 'dashboard'],
        visualSpec:
          'Asymmetric 3-column grid (16px gap), 16–20px radius cards, 1px hairline border, subtle top highlight gradient, embedded mini-UI illustration + bottom-left title/caption.',
        motionSpec: 'Hover lifts caption +4px and reveals inline "Learn more ->" link over 200ms ease-out.'
      },
      {
        id: 'animated-beam',
        name: 'Animated Beam Architecture Diagram',
        category: 'data',
        kind: 'ui-component',
        summary: 'Glowing curved connector paths streaming light pulses between hub and spoke nodes.',
        tags: ['beam', 'flow', 'architecture', 'integrations', 'diagram'],
        visualSpec:
          'Clean circular icon nodes (48–56px, 1px border, subtle shadow) linked by 1.5px muted Bezier paths with gradient accent light streaks.',
        motionSpec: 'Continuous gradient dash travel along Bezier paths (2.4s ease-in-out loop).'
      },
      {
        id: 'shimmer-button',
        name: 'Shimmer CTA Button',
        category: 'button',
        kind: 'ui-component',
        summary: 'Primary hero CTA pill with a subtle rotating metallic rim shimmer and crisp contrast.',
        tags: ['button', 'cta', 'shimmer', 'primary', 'hero'],
        visualSpec:
          '44px height pill (radius 999px), deep charcoal/accent fill, 1px luminous gradient rim, 14px Medium crisp label + trailing arrow.',
        motionSpec: 'Subtle 3s border sheen orbit; 0.98 press scale with 120ms spring.',
        prototypeRecipe: 'Wire ON_CLICK -> NAVIGATE to primary flow screen with SLIDE_LEFT or DISSOLVE.'
      },
      {
        id: 'border-beam-card',
        name: 'Border Beam Highlight Card',
        category: 'card',
        kind: 'ui-component',
        summary: 'Featured pricing or showcase card framed by a single travelling gradient accent beam along its border.',
        tags: ['pricing', 'card', 'featured', 'beam', 'highlight'],
        visualSpec:
          '20px radius card, 1px neutral border with a focused accent gradient segment on top-right edge, elevated surface contrast.',
        motionSpec: 'Continuous 8s linear perimeter beam sweep.'
      },
      {
        id: 'marquee-strip',
        name: 'Edge-Faded Marquee Strip',
        category: 'layout',
        kind: 'ui-component',
        summary: 'Infinite horizontal ticker for logos, testimonials, or activity pills with soft edge masks.',
        tags: ['marquee', 'logos', 'testimonials', 'social-proof', 'ticker'],
        visualSpec:
          'Horizontal row (16px gap) of uniform pill/card items with left/right alpha gradient fade masks into page background.',
        motionSpec: 'Smooth linear horizontal scroll, pausing smoothly on hover.'
      }
    ]
  },
  {
    id: 'react-bits',
    name: 'React Bits',
    category: 'modern-ui',
    repoURL: 'https://github.com/DavidHDev/react-bits',
    demoURL: 'https://www.reactbits.dev',
    summary: 'Creative interactive React components: spotlight tilt cards, aurora backgrounds, magnetic buttons, kinetic typography.',
    components: [
      {
        id: 'tilted-spotlight-card',
        name: '3D Tilted Spotlight Card',
        category: 'card',
        kind: 'ui-component',
        summary: 'Interactive showcase card with subtle 3D perspective tilt and specular gloss highlight.',
        tags: ['3d', 'tilt', 'card', 'showcase', 'portfolio'],
        visualSpec:
          '20px radius card, layered foreground badge + crisp media area, subtle specular top-left sheen, deep soft drop shadow.',
        motionSpec: 'Max 6deg X/Y perspective tilt following pointer with spring(260, 22).'
      },
      {
        id: 'aurora-mesh-backdrop',
        name: 'Aurora Mesh Backdrop',
        category: 'background',
        kind: 'ui-component',
        summary: 'Soft atmospheric multi-stop radial mesh gradient giving modern depth without harsh stripes.',
        tags: ['background', 'aurora', 'mesh', 'gradient', 'hero'],
        visualSpec:
          '2–3 heavily blurred organic radial blobs (opacity 18–35%) blended over a clean obsidian or warm alabaster base.',
        motionSpec: 'Slow 12s organic drift; zero visual distraction from foreground typography.'
      },
      {
        id: 'magnetic-cta',
        name: 'Magnetic Pull Button',
        category: 'button',
        kind: 'ui-component',
        summary: 'Tactile button or circular icon control that subtly leans toward the cursor within proximity.',
        tags: ['magnetic', 'button', 'interactive', 'cta'],
        visualSpec:
          'High-contrast pill or 44px circular button, crisp 1px border, centered icon/label with generous horizontal padding (20–24px).',
        motionSpec: 'Up to 6px pointer pull with spring(300, 20) elastic return on leave.'
      }
    ]
  },
  {
    id: 'coss-ui',
    name: 'COSS UI',
    category: 'modern-ui',
    repoURL: 'https://github.com/cosscom/ui',
    demoURL: 'https://coss.com/ui',
    summary: 'Precision Base UI + Tailwind interface components (incl. Origin UI craft): hairline surfaces, refined forms, toolbars, tables.',
    components: [
      {
        id: 'hairline-surface-card',
        name: 'Precision Hairline Card',
        category: 'card',
        kind: 'ui-component',
        summary: 'Ultra-clean SaaS card using subtle 1px hairline borders, inner 1px top highlight, and disciplined spacing.',
        tags: ['card', 'saas', 'clean', 'surface', 'minimal'],
        visualSpec:
          '12–14px radius, 1px hairline border (#e4e4e7 light / #27272a dark), subtle 2-layer shadow (0 1px 2px), 16–20px padding, clear header/body/footer rhythm.',
        motionSpec: '150ms crisp border contrast shift on hover.'
      },
      {
        id: 'precision-input-field',
        name: 'Refined Input & Label Field',
        category: 'input',
        kind: 'ui-component',
        summary: 'Modern form input with leading icon/prefix, crisp focus ring, and inline keyboard shortcut or validation hint.',
        tags: ['input', 'form', 'field', 'search', 'auth'],
        visualSpec:
          '36–40px height, 8–10px radius, 1px neutral border, subtle inner shadow, 13px text, 12px Medium label above (6px gap), muted helper text below.',
        motionSpec: '120ms focus ring expansion (2px accent at 20% opacity).'
      },
      {
        id: 'refined-data-table',
        name: 'Precision Data Table',
        category: 'data',
        kind: 'ui-component',
        summary: 'High-signal SaaS table with sticky muted header, hairline row dividers, status pills, and hover row actions.',
        tags: ['table', 'data', 'dashboard', 'list', 'saas'],
        visualSpec:
          '12px rounded outer frame with 1px border, 36px muted header row (11px Medium uppercase/muted), 44–48px body rows, tabular-nums for figures, subtle hover surface.',
        motionSpec: 'Row action buttons fade in (120ms) on row hover.'
      },
      {
        id: 'segmented-control',
        name: 'Precision Segmented Control',
        category: 'navigation',
        kind: 'ui-component',
        summary: 'Compact view/mode switcher (e.g. List/Grid, Day/Week/Month) with crisp elevated active segment.',
        tags: ['segmented', 'tabs', 'switcher', 'toolbar'],
        visualSpec:
          '32px height muted pill track (radius 8px, padding 2px), elevated active segment (radius 6px, 1px subtle border + tiny shadow), 12px Medium labels.',
        motionSpec: 'Spring(420, 34) sliding active plate.',
        prototypeRecipe: 'Wire each segment ON_CLICK -> NAVIGATE to alternate view frame with DISSOLVE.'
      }
    ]
  },
  {
    id: 'lightswind-ui',
    name: 'Lightswind UI',
    category: 'modern-ui',
    repoURL: 'https://github.com/codingstella/Lightswind-UI-Library',
    demoURL: 'https://github.com/codingstella/Lightswind-UI-Library',
    summary: 'AI-native animated React/Tailwind library with 160+ modern glass KPI cards, steppers, and interactive layouts.',
    components: [
      {
        id: 'glass-kpi-card',
        name: 'Modern KPI Metric Card',
        category: 'data',
        kind: 'ui-component',
        summary: 'Executive dashboard metric card pairing large tabular value, delta trend pill, and minimal sparkline.',
        tags: ['kpi', 'metric', 'analytics', 'dashboard', 'sparkline'],
        visualSpec:
          '14px radius card, 1px hairline border, top row (12px muted label + icon), main 28px SemiBold tabular figure, green/red tinted trend pill (+12.4%), subtle bottom sparkline.',
        motionSpec: 'Subtle hover border lift + sparkline highlight.'
      },
      {
        id: 'animated-stepper',
        name: 'Interactive Progress Stepper',
        category: 'navigation',
        kind: 'ui-component',
        summary: 'Multi-step onboarding/checkout indicator with animated connecting progress line and checkmarks.',
        tags: ['stepper', 'onboarding', 'checkout', 'progress', 'wizard'],
        visualSpec:
          '28px circular step nodes (completed=solid accent + check, active=accent ring, upcoming=muted border) connected by 2px track.',
        motionSpec: 'Connector bar fills smoothly (300ms ease-out) as step advances.',
        prototypeRecipe: 'Wire Next/Back buttons ON_CLICK -> NAVIGATE with SLIDE_LEFT / BACK.'
      }
    ]
  }
]
