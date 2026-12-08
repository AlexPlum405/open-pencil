import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { normalizeFontFamily } from '@open-pencil/scene-graph/font-style'

import {
  buildDesignSystemBoard,
  pickBoardAccentColor,
  type DesignSystemBoardStore
} from '@/app/ai/uiux-packs/board'
import { BUILT_IN_UIUX_PACKS, searchUIUXComponents } from '@/app/ai/uiux-packs/catalog'
import {
  buildUIUXPromptGuidance,
  setAllUIUXPacks,
  setDesignSystemFirst,
  setPreferLocalUIUXLibrary
} from '@/app/ai/uiux-packs/preferences'

const EXPECTED_PACK_IDS = [
  'ui-moments',
  'motion-primitives',
  'animate-ui',
  'uselayouts',
  'berlix',
  'tween-ui',
  'magic-ui',
  'react-bits',
  'coss-ui',
  'lightswind-ui',
  'vaul',
  'sonner',
  'cmdk',
  'base-ui'
] as const

describe('local UI/UX packs', () => {
  test('bundles all 14 curated UI/UX packs offline', () => {
    const ids = BUILT_IN_UIUX_PACKS.map((pack) => pack.id)
    expect(ids).toHaveLength(14)
    for (const id of EXPECTED_PACK_IDS) {
      expect(ids).toContain(id)
    }
    for (const pack of BUILT_IN_UIUX_PACKS) {
      expect(pack.components.length).toBeGreaterThanOrEqual(1)
      expect(pack.demoURL.startsWith('https://')).toBe(true)
    }
  })

  test('searches components across packs and respects category/enabled filters', () => {
    const drawerHits = searchUIUXComponents({ query: 'drawer' })
    expect(drawerHits.some((hit) => hit.packId === 'vaul')).toBe(true)

    const onlyCommand = searchUIUXComponents({
      query: 'command',
      enabledPackIds: ['cmdk']
    })
    expect(onlyCommand.length).toBeGreaterThan(0)
    expect(onlyCommand.every((hit) => hit.packId === 'cmdk')).toBe(true)

    const microOnly = searchUIUXComponents({
      query: 'dial',
      category: 'micro-interaction'
    })
    expect(microOnly.some((hit) => hit.packId === 'ui-moments')).toBe(true)
  })

  test('generates prompt guidance reflecting preferLocalLibrary and designSystemFirst toggles', () => {
    setAllUIUXPacks(true)
    setPreferLocalUIUXLibrary(true)
    setDesignSystemFirst(true)

    const both = buildUIUXPromptGuidance()
    expect(both).toContain('Design-System-First on Canvas')
    expect(both).toContain('create_design_system_board')
    expect(both).toContain('Prefer local modern UI/UX libraries')
    expect(both).toContain('UI Moments')
    expect(both).toContain('Vaul')

    setPreferLocalUIUXLibrary(false)
    setDesignSystemFirst(false)
    expect(buildUIUXPromptGuidance()).toBe('')

    setPreferLocalUIUXLibrary(true)
    setDesignSystemFirst(true)
  })

  test('builds a structured Design System board directly on the canvas', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    expect(page).toBeDefined()
    let renderCount = 0
    let layoutCount = 0
    const store: DesignSystemBoardStore = {
      graph,
      state: { currentPageId: page.id },
      runLayoutForNode: () => {
        layoutCount += 1
      },
      requestRender: () => {
        renderCount += 1
      }
    }

    const result = buildDesignSystemBoard(store, {
      title: 'Fintech Mobile',
      theme: 'dark',
      aestheticDirection: 'High-contrast dark neo-banking with tactile spring micro-interactions',
      typography: 'Display: Inter 32px/700, Body: Inter 14px/400, Mono: JetBrains Mono 12px',
      surfaceRules: '8px spacing grid, 16px card radius, 1px subtle borders',
      colors: [
        { name: 'Accent', hex: '#3B82F6', role: 'Primary CTA' },
        { name: 'Surface', hex: '#14161D', role: 'Elevated Card' }
      ],
      components: [
        {
          packName: 'UI Moments',
          componentName: 'Hold to Confirm',
          kind: 'Motion',
          usage: 'High-stakes transfer confirmation button',
          interactionSpec: '600ms radial fill progress with spring release'
        },
        {
          packName: 'Vaul',
          componentName: 'Snap-Point Bottom Drawer',
          kind: 'UX',
          usage: 'Asset selector sheet on mobile',
          interactionSpec: 'iOS-style damped drag with 0.45 / 0.9 snap points'
        }
      ]
    })

    expect(result.frameName).toBe('Design System · Fintech Mobile')
    expect(result.componentCount).toBe(2)
    expect(layoutCount).toBe(1)
    expect(renderCount).toBe(1)
    const root = graph.getNode(result.frameId)
    expect(root?.name).toBe('Design System · Fintech Mobile')
    expect(graph.getChildren(result.frameId).length).toBeGreaterThanOrEqual(4)

    // Verify all TEXT nodes stretch to container width instead of defaulting to 100px narrow boxes.
    const collectTexts = (
      id: string,
      out: ReturnType<typeof graph.getChildren> = []
    ): ReturnType<typeof graph.getChildren> => {
      for (const child of graph.getChildren(id)) {
        if (child.type === 'TEXT') out.push(child)
        collectTexts(child.id, out)
      }
      return out
    }
    const textNodes = collectTexts(result.frameId)
    expect(textNodes.length).toBeGreaterThan(8)
    for (const textNode of textNodes) {
      expect(textNode.textAutoResize).toBe('HEIGHT')
      expect(textNode.layoutAlignSelf).toBe('STRETCH')
      expect(textNode.width).toBeGreaterThan(150)
    }

    // Verify light theme accent selection skips washed-out background tokens.
    expect(
      pickBoardAccentColor(
        [
          { name: 'Ground', hex: '#F5F7F6', role: 'Background' },
          { name: 'Accent', hex: '#0F5B42', role: 'Primary brand green' }
        ],
        false
      )
    ).toBe('#0F5B42')
  })
})

describe('normalizeFontFamily CSS stack parsing', () => {
  test('extracts the primary unquoted font family from a CSS font stack', () => {
    expect(normalizeFontFamily("'JetBrains Mono','Roboto Mono',monospace")).toBe('JetBrains Mono')
    expect(normalizeFontFamily('"IBM Plex Sans", -apple-system, sans-serif')).toBe('IBM Plex Sans')
    expect(normalizeFontFamily('monospace')).toBe('monospace')
    expect(normalizeFontFamily('Inter')).toBe('Inter')
  })
})
