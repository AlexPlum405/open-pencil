import { describe, expect, test } from 'bun:test'

import {
  createLatestWinsScheduler,
  hasUnclosedCodeFence,
  splitStreamingBlocks
} from '@/app/shell/markdown/stream'

describe('streaming Markdown block splitting and coalescing', () => {
  test('splits closed top-level paragraphs while leaving the trailing block active', () => {
    const result = splitStreamingBlocks('第一段内容。\n\n第二段内容。\n\n第三段正在输')
    expect(result).toEqual({
      settled: ['第一段内容。', '第二段内容。'],
      active: '第三段正在输'
    })
  })

  test('never splits blank lines inside fenced code blocks', () => {
    const md = '说明文字。\n\n```ts\nconst a = 1\n\nconst b = 2\n```\n\n后续段落'
    expect(splitStreamingBlocks(md)).toEqual({
      settled: ['说明文字。', '```ts\nconst a = 1\n\nconst b = 2\n```'],
      active: '后续段落'
    })
  })

  test('detects unclosed fenced code blocks cleanly', () => {
    expect(hasUnclosedCodeFence('```ts\nconst x = 1')).toBe(true)
    expect(hasUnclosedCodeFence('```ts\nconst x = 1\n```')).toBe(false)
    expect(hasUnclosedCodeFence('inline ```code``` text')).toBe(false)
  })

  test('keeps the whole reply active when reference-style link definitions appear', () => {
    const md = 'See [docs][ref].\n\n[ref]: https://example.com'
    expect(splitStreamingBlocks(md)).toEqual({ settled: [], active: md })
  })

  test('latest-wins scheduler drops intermediate values while a parse is in flight', async () => {
    const seen: string[] = []
    let releaseFirst: (() => void) | undefined
    const scheduler = createLatestWinsScheduler<string>(async (value) => {
      seen.push(value)
      if (seen.length === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve
        })
      }
    }, 5)

    scheduler.flush('v1')
    scheduler.schedule('v2')
    scheduler.schedule('v3')
    scheduler.schedule('v4')
    releaseFirst?.()

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 25)
    })
    scheduler.dispose()
    expect(seen).toEqual(['v1', 'v4'])
  })
})
