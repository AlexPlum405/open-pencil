import { compact } from 'es-toolkit/array'

import type { StyleGuidePreset } from './types'

export const BUILT_IN_STYLE_GUIDES: readonly StyleGuidePreset[] = [
  {
    id: 'linear-minimal',
    name: 'Linear Minimal',
    tagline: 'Precision monochrome instrument with crisp 1px borders and restrained accent',
    theme: 'dark',
    tags: ['minimal', 'saas', 'dark', 'developer', 'tool', 'dashboard', 'linear'],
    swatches: ['#08090a', '#141516', '#7170ff', '#f7f8f8'],
    fonts: { heading: 'Inter', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#ffffff', dark: '#08090a' },
        'Surface/Panel': { light: '#f8f8f8', dark: '#0f1011' },
        'Surface/Elevated': { light: '#f4f4f5', dark: '#141516' },
        'Surface/Control': { light: '#ececef', dark: '#191a1b' },
        'Text/Primary': { light: '#18181b', dark: '#f7f8f8' },
        'Text/Secondary': { light: '#52525b', dark: '#d0d6e0' },
        'Text/Muted': { light: '#71717a', dark: '#8a8f98' },
        'Border/Subtle': { light: '#e4e4e7', dark: '#23252a' },
        'Accent/Primary': { light: '#5e6ad2', dark: '#7170ff' }
      },
      radii: { 'Radius/Control': 6, 'Radius/Card': 10, 'Radius/Modal': 14 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 24, 'Space/XL': 32 }
    },
    guidance: [
      '## Style Guide: Linear Minimal',
      '- Hierarchy via surface luminance steps (`#08090a` → `#0f1011` → `#141516` → `#191a1b` in dark; `#ffffff` → `#f8f8f8` → `#f4f4f5` in light) and crisp 1px hairline borders — never heavy drop shadows on static cards.',
      '- Accent (`#7170ff` / `#5e6ad2`) is strictly reserved for primary actions, active states, and focus rings — never decorative backgrounds or multi-color gradients.',
      '- Typography: Inter throughout, tight display tracking (-0.02em), clean tabular numbers for metrics (`fontFeatures={{ tnum: true }}`), body 13–14px, captions 11–12px.',
      '- Compact scannable density: 6px radius for buttons/inputs, 10px for cards, 8px base rhythm.'
    ].join('\n')
  },
  {
    id: 'swiss-editorial',
    name: 'Swiss Editorial',
    tagline: 'High-contrast typographic grid, gallery whitespace, hairline rules',
    theme: 'light',
    tags: ['editorial', 'swiss', 'magazine', 'light', 'landing', 'serif', 'clean', 'agency'],
    swatches: ['#faf9f6', '#ffffff', '#e63946', '#111111'],
    fonts: { heading: 'Instrument Serif', body: 'Inter', mono: 'IBM Plex Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#faf9f6', dark: '#111110' },
        'Surface/Panel': { light: '#ffffff', dark: '#1a1a18' },
        'Surface/Elevated': { light: '#f2f0ea', dark: '#242420' },
        'Text/Primary': { light: '#111111', dark: '#f5f4ef' },
        'Text/Secondary': { light: '#444440', dark: '#b8b6ae' },
        'Text/Muted': { light: '#76756e', dark: '#7c7a72' },
        'Border/Subtle': { light: '#e2dfd7', dark: '#2d2d28' },
        'Accent/Primary': { light: '#d9381e', dark: '#f0523a' }
      },
      radii: { 'Radius/Control': 2, 'Radius/Card': 4, 'Radius/Modal': 8 },
      spacing: { 'Space/XS': 8, 'Space/SM': 16, 'Space/MD': 24, 'Space/LG': 48, 'Space/XL': 80 }
    },
    guidance: [
      '## Style Guide: Swiss Editorial',
      '- Lead with scale contrast and generous breathing room: oversized editorial display headlines (48–72px) paired with crisp 14–16px body copy and subtle uppercase mono overlines.',
      '- Warm off-white gallery canvas (`#faf9f6`) with ink-black type (`#111111`), 1px structural hairline rules (`#e2dfd7`), and a single vermilion accent (`#d9381e`) used sparingly.',
      '- Sharp, architectural geometry (2–4px corners); avoid puffy pill cards, heavy shadows, and generic gradient blobs.'
    ].join('\n')
  },
  {
    id: 'apple-hig',
    name: 'Apple HIG Native',
    tagline: 'Refined tactile clarity, balanced system hierarchy, effortless legibility',
    theme: 'light',
    tags: ['apple', 'ios', 'macos', 'mobile', 'native', 'light', 'clean', 'app'],
    swatches: ['#f5f5f7', '#ffffff', '#0071e3', '#1d1d1f'],
    fonts: { heading: 'Inter', body: 'Inter', mono: 'SF Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#f5f5f7', dark: '#000000' },
        'Surface/Panel': { light: '#ffffff', dark: '#1c1c1e' },
        'Surface/Elevated': { light: '#f2f2f7', dark: '#2c2c2e' },
        'Text/Primary': { light: '#1d1d1f', dark: '#f5f5f7' },
        'Text/Secondary': { light: '#515154', dark: '#aeaeb2' },
        'Text/Muted': { light: '#86868b', dark: '#8e8e93' },
        'Border/Subtle': { light: '#d2d2d7', dark: '#38383a' },
        'Accent/Primary': { light: '#0071e3', dark: '#0a84ff' }
      },
      radii: { 'Radius/Control': 10, 'Radius/Card': 16, 'Radius/Modal': 20 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 24, 'Space/XL': 40 }
    },
    guidance: [
      '## Style Guide: Apple HIG Native',
      '- Calm grouped surfaces (`#f5f5f7` canvas with crisp `#ffffff` cards in light; `#000000` with `#1c1c1e` grouped sheets in dark).',
      '- Generous interactive touch targets (minimum 44×44px on mobile), smooth continuous corners (10px controls, 16px cards, 20px sheets).',
      '- System blue (`#0071e3` / `#0a84ff`) guides primary actions cleanly; semantic green/orange/red reserved strictly for status.'
    ].join('\n')
  },
  {
    id: 'warm-craft',
    name: 'Warm Paper Craft',
    tagline: 'Calm tactile paper surfaces, deep charcoal ink, organic terracotta accent',
    theme: 'light',
    tags: ['warm', 'notion', 'craft', 'docs', 'writing', 'knowledge', 'light', 'organic'],
    swatches: ['#fbf9f5', '#f4f0e8', '#c85a32', '#26231f'],
    fonts: { heading: 'Newsreader', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#fbf9f5', dark: '#181614' },
        'Surface/Panel': { light: '#ffffff', dark: '#211e1b' },
        'Surface/Elevated': { light: '#f4f0e8', dark: '#2b2723' },
        'Text/Primary': { light: '#26231f', dark: '#f3efe8' },
        'Text/Secondary': { light: '#5e584f', dark: '#bfb7aa' },
        'Text/Muted': { light: '#8c8478', dark: '#8d8579' },
        'Border/Subtle': { light: '#e8e1d5', dark: '#35302a' },
        'Accent/Primary': { light: '#c85a32', dark: '#e07a52' }
      },
      radii: { 'Radius/Control': 8, 'Radius/Card': 12, 'Radius/Modal': 16 },
      spacing: { 'Space/XS': 6, 'Space/SM': 12, 'Space/MD': 20, 'Space/LG': 28, 'Space/XL': 48 }
    },
    guidance: [
      '## Style Guide: Warm Paper Craft',
      '- Approachable warm paper canvas (`#fbf9f5`) and soft oatmeal panels (`#f4f0e8`) paired with deep charcoal ink (`#26231f`) — never sterile stark blue-white.',
      '- Humanist serif headings (Newsreader) + clean neutral sans body (Inter); comfortable 1.5–1.6 line-height for readability.',
      '- Terracotta (`#c85a32`) accent for key highlights and primary buttons; quiet warm hairline dividers (`#e8e1d5`).'
    ].join('\n')
  },
  {
    id: 'enterprise-bento',
    name: 'Enterprise Bento',
    tagline: 'Structured B2B workbench with clear KPI cards, clean tables, and semantic status',
    theme: 'light',
    tags: ['enterprise', 'b2b', 'bento', 'analytics', 'dashboard', 'fintech', 'table', 'light'],
    swatches: ['#f8fafc', '#ffffff', '#2563eb', '#0f172a'],
    fonts: { heading: 'Inter', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#f8fafc', dark: '#0b1120' },
        'Surface/Panel': { light: '#ffffff', dark: '#111827' },
        'Surface/Elevated': { light: '#f1f5f9', dark: '#1e293b' },
        'Text/Primary': { light: '#0f172a', dark: '#f8fafc' },
        'Text/Secondary': { light: '#475569', dark: '#cbd5e1' },
        'Text/Muted': { light: '#64748b', dark: '#94a3b8' },
        'Border/Subtle': { light: '#e2e8f0', dark: '#1e293b' },
        'Accent/Primary': { light: '#2563eb', dark: '#3b82f6' },
        'Status/Success': { light: '#16a34a', dark: '#22c55e' },
        'Status/Warning': { light: '#d97706', dark: '#f59e0b' },
        'Status/Danger': { light: '#dc2626', dark: '#ef4444' }
      },
      radii: { 'Radius/Control': 6, 'Radius/Card': 10, 'Radius/Modal': 12 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 20, 'Space/XL': 24 }
    },
    guidance: [
      '## Style Guide: Enterprise Bento',
      '- Structured multi-column Bento grid over a quiet slate canvas (`#f8fafc`) with crisp `#ffffff` cards and 1px `#e2e8f0` borders.',
      '- Designed for rapid scanning: right-aligned tabular numbers in tables/KPIs, muted 11–12px column headers, subtle status pills (green/amber/red tints).',
      '- Consistent 16px grid gutter and 16–20px card padding; avoid decorative illustrations competing with data.'
    ].join('\n')
  },
  {
    id: 'modern-saas',
    name: 'Modern SaaS Clean',
    tagline: 'Crisp Stripe/Vercel-inspired commercial polish with confident typography',
    theme: 'light',
    tags: ['saas', 'landing', 'startup', 'pricing', 'vercel', 'stripe', 'modern', 'light'],
    swatches: ['#ffffff', '#fafafa', '#111827', '#18181b'],
    fonts: { heading: 'Plus Jakarta Sans', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#ffffff', dark: '#09090b' },
        'Surface/Panel': { light: '#fafafa', dark: '#111113' },
        'Surface/Elevated': { light: '#f4f4f5', dark: '#18181b' },
        'Text/Primary': { light: '#09090b', dark: '#fafafa' },
        'Text/Secondary': { light: '#52525b', dark: '#a1a1aa' },
        'Text/Muted': { light: '#71717a', dark: '#71717a' },
        'Border/Subtle': { light: '#e4e4e7', dark: '#27272a' },
        'Accent/Primary': { light: '#18181b', dark: '#fafafa' },
        'Accent/Highlight': { light: '#4f46e5', dark: '#818cf8' }
      },
      radii: { 'Radius/Control': 8, 'Radius/Card': 12, 'Radius/Modal': 16 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 32, 'Space/XL': 64 }
    },
    guidance: [
      '## Style Guide: Modern SaaS Clean',
      '- High-confidence monochrome core (crisp `#ffffff` canvas, `#09090b` ink, solid black primary CTA buttons) with disciplined `#4f46e5` highlights only on badges or featured tiers.',
      '- Strong rhythm between section blocks (64–96px), clear visual anchors (interactive-looking UI previews, clean pricing grids, scannable feature bullets).',
      '- Subtle 1px `#e4e4e7` borders and whisper-quiet elevation (`0 1px 2px #0000000d`) instead of heavy shadows.'
    ].join('\n')
  },
  {
    id: 'neo-brutalist',
    name: 'Neo-Brutalist Bold',
    tagline: 'Hard ink outlines, offset solid shadows, vivid editorial punch',
    theme: 'light',
    tags: ['brutalist', 'bold', 'creative', 'poster', 'marketing', 'playful', 'retro'],
    swatches: ['#fffdf5', '#ffe66d', '#ff595e', '#111111'],
    fonts: { heading: 'Space Grotesk', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#fffdf5', dark: '#141414' },
        'Surface/Panel': { light: '#ffffff', dark: '#1f1f1f' },
        'Surface/Highlight': { light: '#ffe66d', dark: '#facc15' },
        'Text/Primary': { light: '#111111', dark: '#fafafa' },
        'Text/Secondary': { light: '#2e2e2e', dark: '#d4d4d8' },
        'Border/Strong': { light: '#111111', dark: '#fafafa' },
        'Accent/Primary': { light: '#ff595e', dark: '#ff6b6b' },
        'Accent/Secondary': { light: '#1982c4', dark: '#38bdf8' }
      },
      radii: { 'Radius/Control': 4, 'Radius/Card': 6, 'Radius/Modal': 8 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 24, 'Space/XL': 40 }
    },
    guidance: [
      '## Style Guide: Neo-Brutalist Bold',
      '- Confident 2px solid `#111111` borders and crisp zero-blur offset shadows (`4 4 0 #111111`) on cards and primary buttons.',
      '- Warm cream canvas (`#fffdf5`) punctuated by flat high-saturation blocks (`#ffe66d`, `#ff595e`, `#1982c4`) — zero blur gradients.',
      '- Heavy geometric display headings (Space Grotesk 700), tight uppercase pill tags, strong visual contrast.'
    ].join('\n')
  },
  {
    id: 'dark-studio',
    name: 'Dark Studio Pro',
    tagline:
      'Deep obsidian creative workspace with refined glass overlays and cyan/emerald telemetry',
    theme: 'dark',
    tags: ['dark', 'ai', 'studio', 'creative', 'media', 'devtools', 'obsidian', 'pro'],
    swatches: ['#09090b', '#141418', '#10b981', '#f4f4f5'],
    fonts: { heading: 'Geist', body: 'Inter', mono: 'JetBrains Mono' },
    tokens: {
      colors: {
        'Surface/Canvas': { light: '#fafafa', dark: '#09090b' },
        'Surface/Panel': { light: '#ffffff', dark: '#111114' },
        'Surface/Elevated': { light: '#f4f4f5', dark: '#18181d' },
        'Text/Primary': { light: '#09090b', dark: '#f4f4f5' },
        'Text/Secondary': { light: '#52525b', dark: '#a1a1aa' },
        'Text/Muted': { light: '#71717a', dark: '#71717a' },
        'Border/Subtle': { light: '#e4e4e7', dark: '#27272d' },
        'Accent/Primary': { light: '#059669', dark: '#10b981' },
        'Accent/Secondary': { light: '#0284c7', dark: '#38bdf8' }
      },
      radii: { 'Radius/Control': 8, 'Radius/Card': 12, 'Radius/Modal': 16 },
      spacing: { 'Space/XS': 4, 'Space/SM': 8, 'Space/MD': 16, 'Space/LG': 24, 'Space/XL': 40 }
    },
    guidance: [
      '## Style Guide: Dark Studio Pro',
      '- Near-black obsidian base (`#09090b`) with subtle elevated surfaces (`#111114` / `#18181d`) and clean 1px `#27272d` edges.',
      '- Crisp emerald (`#10b981`) and sky (`#38bdf8`) accents for active controls, live metrics, and status indicators; avoid loud neon glows.',
      '- Clean geometric sans headings paired with monospace badges/telemetry readouts (`tnum`).'
    ].join('\n')
  }
]

export function findStyleGuidePreset(id: string | null | undefined): StyleGuidePreset | null {
  if (!id) return null
  return BUILT_IN_STYLE_GUIDES.find((guide) => guide.id === id) ?? null
}

/** Filters built-in style guides by name, tagline, theme, or tag tokens (fuzzy substring match). */
export function matchStyleGuides(query: string): readonly StyleGuidePreset[] {
  const tokens = compact(query.trim().toLowerCase().split(/\s+/))
  if (tokens.length === 0) return BUILT_IN_STYLE_GUIDES
  return BUILT_IN_STYLE_GUIDES.filter((guide) => {
    const haystack = [guide.id, guide.name, guide.tagline, guide.theme, ...guide.tags]
      .join(' ')
      .toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}
