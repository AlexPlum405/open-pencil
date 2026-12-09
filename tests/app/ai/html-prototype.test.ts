import { describe, expect, test } from 'bun:test'

import { safeColor } from '@open-pencil/fig/node-change'

import {
  auditHTMLPrototypeStatic,
  buildPreviewHTMLWithPicker,
  clearHTMLPrototype,
  closeHTMLPrototypeModal,
  getHTMLPrototype,
  getHTMLPrototypeHistory,
  htmlPrototypeModalState,
  normalizeHTMLDocument,
  openHTMLPrototypeModal,
  pendingHTMLPickPrompt,
  queueHTMLPickPrompt,
  selectHTMLPrototypeVersion,
  setHTMLPrototype
} from '@/app/ai/prototype/html-store'
import { PROTOTYPE_TOOL_NAMES } from '@/app/ai/prototype/tools'
import { auditHTMLAgainstContract, auditProductionUIText } from '@/app/ai/uiux-packs/gate'
import { editorPanelPreferences } from '@/app/settings/editor-panels'

describe('safeColor autosave resilience', () => {
  test('handles hex string, null, undefined, and RGB-only objects without throwing', () => {
    const fromHex = safeColor('#6366F1')
    expect(fromHex.a).toBe(1)
    expect(fromHex.b).toBeGreaterThan(0.9)

    expect(safeColor(null)).toEqual({ r: 0, g: 0, b: 0, a: 0 })
    expect(safeColor(undefined)).toEqual({ r: 0, g: 0, b: 0, a: 0 })
    expect(safeColor({ r: 0.2, g: 0.4, b: 0.6 })).toEqual({ r: 0.2, g: 0.4, b: 0.6, a: 1 })
  })
})

describe('workspace panel defaults', () => {
  test('hides Motion and Design Check tabs by default', () => {
    expect(editorPanelPreferences.value.showMotionPanel).toBe(false)
    expect(editorPanelPreferences.value.showDesignCheckPanel).toBe(false)
  })
})

describe('Production UI anti-slop & jargon audit', () => {
  test('detects leaked design jargon and instruction-manual fluff', () => {
    const violations = auditProductionUIText([
      '视差 Hero 区域',
      '每日为您精选 7 篇未读内容',
      '点击即可使用 BYOK 模型分析',
      'Border Beam 高亮卡片',
      '正常文章标题：现代 Web 渲染管线解析'
    ])
    expect(violations.length).toBeGreaterThanOrEqual(4)
  })

  test('passes authentic Production UI HTML using locked CSS variables', () => {
    const cleanHTML = `<!doctype html><html><head><style>:root{--ds-accent:#6366f1;}</style></head><body><main><h1>现代 Web 渲染管线解析</h1><button>归档</button></main></body></html>`
    const audit = auditHTMLAgainstContract(cleanHTML, null)
    expect(audit.status).toBe('aligned')
    expect(audit.textViolations).toEqual([])
  })
})

describe('HTML interactive prototype store, versioning & element picker', () => {
  test('exposes only publish_html_prototype (legacy set_interaction removed)', () => {
    expect(PROTOTYPE_TOOL_NAMES).toEqual(['publish_html_prototype'])
  })

  test('tracks version history, supports rollback, injects picker only for preview, and queues pick draft', () => {
    const docId = 'test-doc-html-proto-v2'
    clearHTMLPrototype(docId)

    const wrapped = normalizeHTMLDocument('<main>Hello</main>', 'Demo App')
    expect(wrapped).toContain('<!doctype html>')
    expect(wrapped).toContain('<title>Demo App</title>')

    const v1 = setHTMLPrototype(docId, {
      title: 'Wake',
      html: '<div>Version 1</div>',
      summary: 'Initial',
      librariesUsed: ['CMDK']
    })
    const v2 = setHTMLPrototype(docId, {
      title: 'Wake',
      html: '<div>Version 2</div>',
      summary: 'Refined',
      librariesUsed: ['CMDK', 'Vaul']
    })

    expect(v1.version).toBe(1)
    expect(v2.version).toBe(2)
    expect(getHTMLPrototypeHistory(docId)?.versions.length).toBe(2)
    expect(getHTMLPrototype(docId)?.version).toBe(2)

    selectHTMLPrototypeVersion(docId, 1)
    expect(getHTMLPrototype(docId)?.version).toBe(1)
    expect(getHTMLPrototype(docId)?.html).toContain('Version 1')

    const previewWithPicker = buildPreviewHTMLWithPicker(v2.html)
    expect(previewWithPicker).toContain('openpencil:picked')
    expect(previewWithPicker).toContain('openpencil:log')
    expect(previewWithPicker).toContain('openpencil:highlight')
    expect(previewWithPicker).toContain('data-op-screen')
    expect(v2.html).not.toContain('openpencil:picked')

    const staticAudit = auditHTMLPrototypeStatic(
      '<html><body><button data-op-go="detail">Open</button><section data-op-screen="detail"></section></body></html>',
      [
        {
          target: 'Hero Card',
          selector: '.hero-card',
          trigger: 'hover',
          effect: 'translateY(-4px) 上浮',
          timing: '200ms ease',
          sourceKind: 'library',
          packName: 'COSS UI'
        },
        {
          target: 'Search',
          trigger: 'keydown',
          effect: 'Open palette',
          timing: '160ms',
          sourceKind: 'custom'
        }
      ]
    )
    expect(staticAudit.hasInteractivePath).toBe(true)
    expect(staticAudit.usesHardDisplayNoneSwitch).toBe(false)
    expect(staticAudit.motionProvenance.libraryCount).toBe(1)
    expect(staticAudit.motionProvenance.customCount).toBe(1)
    expect(staticAudit.motionProvenance.driftWarnings.length).toBe(1)

    const placeholderViolations = auditProductionUIText(['测试文本', 'probe slot', 'TODO replace'])
    expect(placeholderViolations.length).toBe(3)

    queueHTMLPickPrompt({ tag: 'button', text: '归档', selector: 'button.primary', classes: '.primary' })
    expect(pendingHTMLPickPrompt.value).toContain('<button>「归档」')
    pendingHTMLPickPrompt.value = null

    openHTMLPrototypeModal(docId)
    expect(htmlPrototypeModalState.value).toEqual({ open: true, docId })
    closeHTMLPrototypeModal()
    expect(htmlPrototypeModalState.value.open).toBe(false)

    clearHTMLPrototype(docId)
    expect(getHTMLPrototype(docId)).toBeNull()
  })
})
