/**
 * Helpers that keep streaming Markdown rendering O(1) per frame instead of O(N^2):
 *
 * 1. `splitStreamingBlocks` freezes completed top-level Markdown blocks so closed paragraphs,
 *    lists, tables, and fenced code blocks never re-parse or re-highlight as new tokens arrive.
 * 2. `createLatestWinsScheduler` replaces unbounded FIFO parse queues with a throttled
 *    latest-wins loop that drops superseded intermediate snapshots while a parse is in flight.
 */

export interface StreamingBlockSplit {
  /** Closed top-level blocks that will not change as more tokens append at the end. */
  settled: string[]
  /** The single trailing block currently receiving tokens. */
  active: string
}

const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/
const REFERENCE_LINK_DEF = /^\s{0,3}\[[^\]]+\]:\s+\S/m

interface FenceState {
  char: '`' | '~'
  length: number
}

function updateFenceState(line: string, current: FenceState | null): FenceState | null {
  const match = FENCE_OPEN.exec(line)
  if (!match) return current
  const marker = match[1]
  const char = marker[0] as '`' | '~'
  if (!current) {
    // Info string of a backtick fence cannot contain another backtick per CommonMark.
    if (char === '`' && line.slice(match[0].length).includes('`')) return null
    return { char, length: marker.length }
  }
  if (
    char === current.char &&
    marker.length >= current.length &&
    line.slice(match[0].length).trim() === ''
  ) {
    return null
  }
  return current
}

/** Whether the Markdown ends inside an unclosed fenced code block. */
export function hasUnclosedCodeFence(markdown: string): boolean {
  let fence: FenceState | null = null
  const lines = markdown.split('\n')
  for (const line of lines) {
    fence = updateFenceState(line, fence)
  }
  return fence !== null
}

/**
 * Splits a streaming Markdown reply into completed leading blocks (`settled`) and a single
 * trailing `active` block. Only splits on blank lines outside fenced code blocks, and falls back
 * to a single active block when reference-style link definitions are present so cross-block links
 * stay resolved.
 */
export function splitStreamingBlocks(markdown: string): StreamingBlockSplit {
  if (!markdown || !markdown.includes('\n\n') || REFERENCE_LINK_DEF.test(markdown)) {
    return { settled: [], active: markdown }
  }

  const lines = markdown.split('\n')
  const blocks: string[] = []
  let fence: FenceState | null = null
  let blockStart = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''
    fence = updateFenceState(line, fence)
    if (fence !== null) continue
    if (line.trim() !== '') continue

    // Collapse consecutive blank lines and close the preceding non-empty block.
    if (i > blockStart) {
      const chunk = lines.slice(blockStart, i).join('\n')
      if (chunk.trim().length > 0) blocks.push(chunk)
    }
    while (i + 1 < lines.length && (lines[i + 1] ?? '').trim() === '') i++
    blockStart = i + 1
  }

  const tail = blockStart < lines.length ? lines.slice(blockStart).join('\n') : ''
  if (tail.trim().length > 0) {
    return { settled: blocks, active: tail }
  }
  if (blocks.length === 0) {
    return { settled: [], active: markdown }
  }
  // Keep the last non-empty block active while trailing blank lines are still arriving
  // (for example, between list items or before a fenced block starts).
  const active = blocks.pop() ?? ''
  return { settled: blocks, active }
}

export interface LatestWinsScheduler<T> {
  /** Enqueue the newest snapshot; overwrites any unstarted snapshot while throttled or busy. */
  schedule: (value: T) => void
  /** Bypass the throttle delay (used when streaming settles to static). */
  flush: (value: T) => void
  /** Stop pending timers and ignore any in-flight completion. */
  dispose: () => void
}

/**
 * Runs an async task at most once per `intervalMs` with at most one execution in flight.
 * Intermediate calls made while a task runs overwrite the pending slot so stale parses are
 * discarded rather than piling up in a FIFO queue.
 */
export function createLatestWinsScheduler<T>(
  run: (value: T) => Promise<void>,
  intervalMs = 32
): LatestWinsScheduler<T> {
  let inFlight = false
  let hasPending = false
  let pending: T | undefined
  let lastStartedAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  function kick(immediate: boolean) {
    if (disposed || inFlight || !hasPending) return
    clearTimer()
    const elapsed = performance.now() - lastStartedAt
    const wait = immediate ? 0 : Math.max(0, intervalMs - elapsed)
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = undefined
        kick(true)
      }, wait)
      return
    }
    const next = pending as T
    hasPending = false
    pending = undefined
    inFlight = true
    lastStartedAt = performance.now()
    void run(next).finally(() => {
      inFlight = false
      if (!disposed && hasPending) kick(false)
    })
  }

  return {
    schedule(value: T) {
      if (disposed) return
      pending = value
      hasPending = true
      kick(false)
    },
    flush(value: T) {
      if (disposed) return
      pending = value
      hasPending = true
      kick(true)
    },
    dispose() {
      disposed = true
      hasPending = false
      pending = undefined
      clearTimer()
    }
  }
}
