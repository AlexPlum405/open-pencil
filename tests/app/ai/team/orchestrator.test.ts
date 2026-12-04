import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { appendTeamModeContext, stripModelNotes } from '@/app/ai/chat/context'
import {
  buildTeamModeContext,
  CanvasWriteMutex,
  isNodeWithinSubtree,
  MAX_TEAM_CONCURRENCY,
  RATE_LIMIT_DEGRADED_CONCURRENCY,
  runDesignTeam,
  setTeamParallelMode,
  SubtreeOwnershipRegistry,
  validateScopedToolCall
} from '@/app/ai/team'

describe('subtree ownership lock and scope guard', () => {
  test('enforces strict subtree boundaries for mutations while allowing read-only tools', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const skeleton = graph.createNode('FRAME', page.id, { name: 'Page', width: 1440, height: 2400 })
    const heroSlot = graph.createNode('FRAME', skeleton.id, {
      name: 'slot-hero',
      width: 1440,
      height: 600
    })
    const heroChild = graph.createNode('TEXT', heroSlot.id, { name: 'Heading' })
    const pricingSlot = graph.createNode('FRAME', skeleton.id, {
      name: 'slot-pricing',
      width: 1440,
      height: 600
    })

    expect(isNodeWithinSubtree(graph, heroSlot.id, heroSlot.id)).toBe(true)
    expect(isNodeWithinSubtree(graph, heroChild.id, heroSlot.id)).toBe(true)
    expect(isNodeWithinSubtree(graph, pricingSlot.id, heroSlot.id)).toBe(false)
    expect(isNodeWithinSubtree(graph, skeleton.id, heroSlot.id)).toBe(false)

    // Allowed: render inside own slot via parent_id, replace/update own child, reading global variables
    expect(
      validateScopedToolCall(
        graph,
        'render',
        { parent_id: heroSlot.id, jsx: '<Frame />' },
        heroSlot.id
      ).allowed
    ).toBe(true)
    expect(
      validateScopedToolCall(
        graph,
        'render',
        { replace_id: heroChild.id, jsx: '<Text>Hi</Text>' },
        heroSlot.id
      ).allowed
    ).toBe(true)
    expect(
      validateScopedToolCall(graph, 'update_node', { id: heroChild.id }, heroSlot.id).allowed
    ).toBe(true)
    expect(validateScopedToolCall(graph, 'list_variables', {}, heroSlot.id).allowed).toBe(true)

    // Blocked: replacing or mutating the slot shell itself, editing sibling slot, deleting parent skeleton, missing target, recursive team dispatch
    expect(
      validateScopedToolCall(
        graph,
        'render',
        { replace_id: heroSlot.id, jsx: '<Frame />' },
        heroSlot.id
      ).allowed
    ).toBe(false)
    expect(
      validateScopedToolCall(graph, 'update_node', { id: heroSlot.id }, heroSlot.id).allowed
    ).toBe(false)
    expect(
      validateScopedToolCall(graph, 'delete_node', { id: heroSlot.id }, heroSlot.id).allowed
    ).toBe(false)
    expect(
      validateScopedToolCall(graph, 'render', { replace_id: pricingSlot.id }, heroSlot.id).allowed
    ).toBe(false)
    expect(
      validateScopedToolCall(graph, 'delete_node', { id: skeleton.id }, heroSlot.id).allowed
    ).toBe(false)
    expect(validateScopedToolCall(graph, 'render', { jsx: '<Frame />' }, heroSlot.id).allowed).toBe(
      false
    )
    expect(
      validateScopedToolCall(graph, 'dispatch_design_team', { tasks: [] }, heroSlot.id).allowed
    ).toBe(false)
  })

  test('rejects overlapping ancestor/descendant claims in SubtreeOwnershipRegistry', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const parent = graph.createNode('FRAME', page.id, { name: 'Section' })
    const child = graph.createNode('FRAME', parent.id, { name: 'Card' })
    const sibling = graph.createNode('FRAME', page.id, { name: 'Footer' })

    const registry = new SubtreeOwnershipRegistry()
    expect(registry.claim(graph, parent.id, 'w1').allowed).toBe(true)
    expect(registry.claim(graph, child.id, 'w2').allowed).toBe(false)
    expect(registry.claim(graph, sibling.id, 'w2').allowed).toBe(true)

    registry.release('w1')
    expect(registry.claim(graph, child.id, 'w3').allowed).toBe(true)
  })
})

describe('spatial-partition concurrent team orchestrator', () => {
  test('respects hard concurrency cap, isolates per-worker failures, and degrades on 429 rate limits', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const slots = ['Hero', 'Features', 'Pricing', 'Footer'].map((name) =>
      graph.createNode('FRAME', page.id, { name: `slot-${name}`, width: 1200, height: 400 })
    )

    let active = 0
    let maxObserved = 0
    let pricingAttempts = 0

    const result = await runDesignTeam({
      graph,
      concurrency: 10, // should clamp to MAX_TEAM_CONCURRENCY (4)
      retryDelayMs: 1,
      tasks: slots.map((slot, index) => ({
        title: `${slot.name} Builder`,
        slotNodeId: slot.id,
        brief: `Build section ${index + 1}`
      })),
      runWorker: async (task) => {
        active += 1
        maxObserved = Math.max(maxObserved, active)
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 10)
        })
        active -= 1

        if (task.title.includes('Features')) {
          throw new Error('Malformed JSX in features')
        }
        if (task.title.includes('Pricing')) {
          pricingAttempts += 1
          if (pricingAttempts === 1) {
            return {
              title: task.title,
              slotNodeId: task.slotNodeId,
              finalRootId: task.slotNodeId,
              status: 'failed',
              summary: '',
              error: '429 Too Many Requests',
              rateLimited: true
            }
          }
        }
        return {
          title: task.title,
          slotNodeId: task.slotNodeId,
          finalRootId: task.slotNodeId,
          status: 'completed',
          summary: `Built ${task.title}`
        }
      }
    })

    expect(maxObserved).toBeLessThanOrEqual(MAX_TEAM_CONCURRENCY)
    expect(result.succeeded).toBe(3)
    expect(result.failed).toBe(1)
    expect(result.degradedForRateLimit).toBe(true)
    expect(result.concurrencyUsed).toBe(RATE_LIMIT_DEGRADED_CONCURRENCY)
    expect(pricingAttempts).toBe(2)
  })

  test('appends Team Parallel Mode instructions cleanly and strips them from visible chat text', () => {
    setTeamParallelMode(true)
    const block = buildTeamModeContext()
    expect(block).toContain('dispatch_design_team')

    const visible = 'Design a complete SaaS landing page'
    const modelText = appendTeamModeContext(visible, block)
    expect(modelText).toContain('dispatch_design_team')
    expect(stripModelNotes(modelText)).toBe(visible)

    setTeamParallelMode(false)
    expect(buildTeamModeContext()).toBe('')
  })

  test('serializes canvas writes via CanvasWriteMutex, rolls back failed slot writes, and reports postCheck', async () => {
    const mutex = new CanvasWriteMutex()
    let concurrentWriters = 0
    let maxWriters = 0
    await Promise.all(
      [1, 2, 3].map(() =>
        mutex.runExclusive(async () => {
          concurrentWriters += 1
          maxWriters = Math.max(maxWriters, concurrentWriters)
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 5)
          })
          concurrentWriters -= 1
        })
      )
    )
    expect(maxWriters).toBe(1)

    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const okSlot = graph.createNode('FRAME', page.id, { name: 'slot-ok', width: 1200, height: 400 })
    const failSlot = graph.createNode('FRAME', page.id, {
      name: 'slot-fail',
      width: 1200,
      height: 400
    })

    const result = await runDesignTeam({
      graph,
      tasks: [
        { title: 'OK Slot', slotNodeId: okSlot.id, brief: 'Build ok' },
        { title: 'Fail Slot', slotNodeId: failSlot.id, brief: 'Build fail' }
      ],
      runWorker: async (task, { writeMutex }) => {
        await writeMutex.runExclusive(() => {
          graph.createNode('TEXT', task.slotNodeId, { name: 'Generated Child' })
        })
        if (task.slotNodeId === failSlot.id) {
          throw new Error('Crash mid-render')
        }
        return {
          title: task.title,
          slotNodeId: task.slotNodeId,
          finalRootId: task.slotNodeId,
          status: 'completed',
          summary: 'Done'
        }
      }
    })

    expect(result.succeeded).toBe(1)
    expect(result.failed).toBe(1)
    expect(graph.getNode(okSlot.id)?.childIds.length).toBe(1)
    // Partial child created by the failed worker must be rolled back cleanly.
    expect(graph.getNode(failSlot.id)?.childIds.length).toBe(0)
    expect(result.postCheck.checkedSlots).toBe(1)
    expect(result.postCheck.emptySlots).toEqual([])
  })
})
