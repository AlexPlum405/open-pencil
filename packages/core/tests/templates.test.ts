import { describe, expect, test } from 'bun:test'

import { renderJSX } from '@open-pencil/core/design-jsx'
import { getStarterTemplate, listStarterTemplates } from '@open-pencil/core/tools'
import { getNodeOrThrow } from '@open-pencil/test-support/assert'
import { makeSceneGraph } from '@open-pencil/test-support/scene'

describe('code-based starter templates', () => {
  const templates = listStarterTemplates()

  test('provides 6 curated starter templates with unique IDs', () => {
    expect(templates).toHaveLength(6)
    const ids = new Set(templates.map((item) => item.id))
    expect(ids.size).toBe(6)
    expect(getStarterTemplate('saas-dashboard')?.name).toBe('SaaS Dashboard')
    expect(getStarterTemplate('non-existent')).toBeUndefined()
  })

  for (const template of templates) {
    test(`renders template "${template.id}" cleanly via Design JSX`, async () => {
      const graph = makeSceneGraph()
      const page = graph.getPages()[0]
      const results = await renderJSX(graph, template.jsx, { parentId: page.id })

      expect(results).toHaveLength(1)
      const [root] = results
      expect(root.warnings ?? []).toHaveLength(0)

      const frame = getNodeOrThrow(graph, root.id)
      expect(frame.type).toBe('FRAME')
      expect(frame.width).toBe(template.width)
      expect(frame.height).toBe(template.height)
      expect(graph.getChildren(frame.id).length).toBeGreaterThan(0)
    })
  }
})
