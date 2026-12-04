import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { clearShapedTextCache, shapeTextCacheKey } from '#core/io/shaping'

describe('shapeTextCacheKey', () => {
  test('matches for identical text layout inputs across different nodes', () => {
    clearShapedTextCache()
    const graph = new SceneGraph()
    const pageId = graph.getPages()[0].id
    const first = graph.createNode('TEXT', pageId, {
      name: 'Label A',
      text: 'Status',
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 500,
      width: 120,
      height: 20
    })
    const second = graph.createNode('TEXT', pageId, {
      name: 'Label B',
      text: 'Status',
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 500,
      width: 120,
      height: 20,
      x: 400,
      y: 250
    })

    expect(shapeTextCacheKey(first)).toBe(shapeTextCacheKey(second))
  })

  test('differs when text content or typography changes', () => {
    const graph = new SceneGraph()
    const pageId = graph.getPages()[0].id
    const base = graph.createNode('TEXT', pageId, {
      text: 'Status',
      fontFamily: 'Inter',
      fontSize: 14,
      fontWeight: 500,
      width: 120,
      height: 20
    })
    const baseKey = shapeTextCacheKey(base)

    graph.updateNode(base.id, { fontSize: 16 })
    expect(shapeTextCacheKey(expectDefined(graph.getNode(base.id)))).not.toBe(baseKey)

    graph.updateNode(base.id, { fontSize: 14, text: 'Priority' })
    expect(shapeTextCacheKey(expectDefined(graph.getNode(base.id)))).not.toBe(baseKey)
  })
})
