import { beforeAll, describe, expect, test } from 'bun:test'

import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { SkiaRenderer } from '#core/canvas'
import { RenderChunkIndex, RenderChunkPictureCache } from '#core/canvas/renderer/chunks'
import {
  deleteRenderedTile,
  renderTile,
  TILE_DEVICE_SIZE,
  TileSurfacePool
} from '#core/canvas/renderer/tiles'

let ck: Awaited<ReturnType<typeof getCanvasKit>>

beforeAll(async () => {
  ck = await getCanvasKit()
})

describe('tile surface pool', () => {
  test('pools oversized surfaces for backdrop-margin tiles and disposes them on clear', () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0], 'page')
    graph.createNode('RECTANGLE', page.id, {
      x: 10,
      y: 10,
      width: 120,
      height: 120,
      fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.5, b: 0.9, a: 1 }, opacity: 1, visible: true }]
    })
    graph.createNode('RECTANGLE', page.id, {
      x: 40,
      y: 40,
      width: 100,
      height: 100,
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 0.4 }, opacity: 1, visible: true }],
      effects: [
        {
          type: 'BACKGROUND_BLUR',
          visible: true,
          radius: 24,
          spread: 0,
          offset: { x: 0, y: 0 },
          color: { r: 0, g: 0, b: 0, a: 0 }
        }
      ]
    })
    const surface = expectDefined(ck.MakeSurface(320, 240), 'backdrop pool surface')
    const renderer = new SkiaRenderer(ck, surface)
    renderer.pageColor = { r: 1, g: 1, b: 1, a: 1 }
    const makeSurface = renderer.surface.makeSurface.bind(renderer.surface)
    let allocations = 0
    renderer.surface.makeSurface = (info) => {
      allocations++
      return makeSurface(info)
    }
    const { index } = RenderChunkIndex.build(graph, page.id)
    const pictureCache = new RenderChunkPictureCache()
    const surfacePool = new TileSurfacePool()
    const key = { pageId: page.id, level: 1, x: 0, y: 0 }
    try {
      const first = expectDefined(
        renderTile(renderer, graph, index, key, pictureCache, surfacePool),
        'first backdrop tile'
      )
      const second = expectDefined(
        renderTile(renderer, graph, index, key, pictureCache, surfacePool),
        'second backdrop tile'
      )
      expect(allocations).toBe(1)
      expect(surfacePool.size()).toBe(1)
      expect(expectDefined(second.image, 'second backdrop image').width()).toBe(TILE_DEVICE_SIZE)
      deleteRenderedTile(first)
      deleteRenderedTile(second)
      surfacePool.clear()
      expect(surfacePool.size()).toBe(0)
    } finally {
      surfacePool.clear()
      pictureCache.clear()
      index.dispose()
      renderer.destroy()
    }
  })
})
