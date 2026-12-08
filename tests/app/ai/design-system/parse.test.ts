import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { appendDesignSystemContext, stripModelNotes } from '@/app/ai/chat/context'
import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  STYLE_GUIDES,
  buildDesignMdPromptSummary,
  buildDesignSystemContext,
  clearDocumentDesignSystem,
  exportDocumentToDesignMd,
  getDocumentDesignSystem,
  matchStyleGuides,
  normalizeHexColor,
  parseDesignMd,
  selectStyleGuidePreset,
  setDocumentDesignMd,
  syncDesignSystemToVariables
} from '@/app/ai/design-system'
import { createEditorStore } from '@/app/editor/session/create'

const SAMPLE_DUAL_THEME_MD = `# DESIGN.md — Precision Dark Instrument

> High-craft dark monochrome design system for developer tools.

## Non-Negotiable Rules

| # | 规则 | 为什么 |
|---|---|---|
| 1 | 静止状态的卡片不加 box-shadow | 层级靠明度堆叠 |
| 2 | 紫色只用于可交互与当前态，不做装饰 | 稀缺性即力量 |

> **铁律**：绝不使用多色发光渐变背景。

## 2. 色彩系统与语义角色

| Token | Dark | Light | 用途 |
|---|---|---|---|
| \`--color-accent\` | \`#7170ff\` | \`#5e6ad2\` | 主强调色 |
| \`--color-bg-level-0\` | \`#08090a\` | \`#fff\` | 页面画布 |
| \`--color-fg-primary\` | \`#f7f8f8\` | \`#282a2f\` | 主文字 |
| \`--color-bg-translucent\` | \`#ffffff0d\` | \`#00000005\` | 半透明层 |

## 3. 排版与圆角

\`\`\`css
:root {
  font-family: "Inter Variable", "JetBrains Mono", sans-serif;
  --radius-card: 10px;
  --space-section: 24px;
}
\`\`\`
`

const TRACKED_KEYS: string[] = []

function track(key: string): string {
  TRACKED_KEYS.push(key)
  return key
}

afterEach(() => {
  for (const key of TRACKED_KEYS.splice(0)) clearDocumentDesignSystem(key)
})

describe('DESIGN.md parser and Style Guides', () => {
  test('normalizes 3, 4, 6, and 8-digit hex values', () => {
    expect(normalizeHexColor('#fff')).toBe('#ffffff')
    expect(normalizeHexColor('#08f9')).toBe('#0088ff99')
    expect(normalizeHexColor('#7170FF')).toBe('#7170ff')
    expect(normalizeHexColor('#ffffff0d')).toBe('#ffffff0d')
    expect(normalizeHexColor('not-a-color')).toBeNull()
  })

  test('parses dual-theme tables, CSS vars, fonts, rules, and enforces summary budget', () => {
    const parsed = parseDesignMd(SAMPLE_DUAL_THEME_MD)
    expect(parsed.title).toBe('Precision Dark Instrument')
    expect(parsed.colors.length).toBeGreaterThanOrEqual(4)

    const accent = parsed.colors.find((c) => c.name.includes('accent'))
    expect(accent?.dark).toBe('#7170ff')
    expect(accent?.light).toBe('#5e6ad2')

    const bg0 = parsed.colors.find((c) => c.name.includes('bg-level-0'))
    expect(bg0?.light).toBe('#ffffff')

    expect(parsed.scalars.some((s) => s.name === 'radius-card' && s.value === 10)).toBe(true)
    expect(parsed.fonts).toContain('Inter Variable')
    expect(parsed.rules.length).toBeGreaterThanOrEqual(2)

    const hugeRaw = `${SAMPLE_DUAL_THEME_MD}\n${'filler paragraph '.repeat(800)}`
    const summary = buildDesignMdPromptSummary(parseDesignMd(hugeRaw), hugeRaw, 1800)
    expect(summary.length).toBeLessThanOrEqual(1800)
    expect(summary).toContain('#7170ff')
    expect(summary).toContain('Non-Negotiable Rules')
  })

  test('offers only previewable style guides with fuzzy tag search', () => {
    expect(STYLE_GUIDES.length).toBeGreaterThan(0)
    expect(STYLE_GUIDES.every((guide) => Boolean(guide.sourceUrl))).toBe(true)
    expect(matchStyleGuides('')).toHaveLength(STYLE_GUIDES.length)
    // The bundled guides are searched by their own slug.
    expect(matchStyleGuides('airbnb').map((g) => g.id)).toContain('awesome-airbnb')
  })
})

describe('Variables sync, reverse DESIGN.md export, and prompt context', () => {
  test('syncs DESIGN.md dual-theme tokens idempotently into document Variables and exports back', () => {
    const store = createEditorStore()
    const docKey = track(chatDocumentId(store))

    const state = setDocumentDesignMd(docKey, {
      name: 'DESIGN.md',
      raw: SAMPLE_DUAL_THEME_MD,
      sourceKind: 'pasted'
    })

    const first = syncDesignSystemToVariables(store, state)
    expect(first).not.toBeNull()
    expect(first?.collectionName).toBe('DesignSystem')
    expect(first?.modes).toEqual(['Light', 'Dark'])
    expect(first?.created).toBeGreaterThanOrEqual(5)
    expect(first?.updated).toBe(0)

    // Re-syncing updates existing variables instead of creating duplicate collections or vars.
    const second = syncDesignSystemToVariables(store, state)
    expect(second?.created).toBe(0)
    expect(second?.updated).toBe(first?.created)
    expect(store.graph.getLiveCollections().filter((c) => c.name === 'DesignSystem')).toHaveLength(
      1
    )

    const contextBlock = buildDesignSystemContext(getDocumentDesignSystem(docKey), store.graph)
    expect(contextBlock).toContain('DesignSystem')
    expect(contextBlock).toContain("designVar('DesignSystem'")
    expect(stripModelNotes(appendDesignSystemContext('Create modal', contextBlock))).toBe(
      'Create modal'
    )

    // Reverse export produces valid DESIGN.md that round-trips cleanly through parseDesignMd.
    const exported = exportDocumentToDesignMd(store.graph, store.state.currentPageId, 'Demo.fig')
    expect(exported).toContain('# DESIGN.md — Demo')
    const reparsed = parseDesignMd(exported)
    expect(reparsed.colors.length).toBeGreaterThanOrEqual(4)
  })

  test('switches cleanly between style guide preset and none', () => {
    const store = createEditorStore()
    const docKey = track(chatDocumentId(store))
    const presetState = selectStyleGuidePreset(docKey, 'awesome-airbnb')
    const synced = syncDesignSystemToVariables(store, presetState)
    expect(synced?.created).toBeGreaterThan(0)
    expect(buildDesignSystemContext(presetState, store.graph)).toContain('Airbnb')

    const cleared = selectStyleGuidePreset(docKey, null)
    expect(buildDesignSystemContext(cleared, store.graph)).toBe('')
  })
})
