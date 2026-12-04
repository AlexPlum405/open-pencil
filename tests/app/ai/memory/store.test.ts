import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import {
  appendDesignMemoryContext,
  appendExploreModeContext,
  stripModelNotes
} from '@/app/ai/chat/context'
import { chatDocumentId } from '@/app/ai/chat/history/document'
import {
  addDesignDecision,
  adoptExploreOption,
  buildDesignMemoryContext,
  buildExploreModeContext,
  clearDocumentDesignMemory,
  computeExploreSlots,
  distillDesignMemoryProposal,
  extractDesignFingerprint,
  findExploreOptionNodes,
  getDocumentDesignMemory,
  pinDesignExemplar,
  pruneMissingExemplars,
  resolveMemoryProposal,
  toggleDesignDecision,
  unpinDesignExemplar
} from '@/app/ai/memory'
import type { AIModelRuntime } from '@/app/ai/models/runtime'
import { createEditorStore } from '@/app/editor/session/create'

const TEST_DOC_KEYS: string[] = []

function trackKey(key: string): string {
  TEST_DOC_KEYS.push(key)
  return key
}

afterEach(() => {
  for (const key of TEST_DOC_KEYS.splice(0)) {
    clearDocumentDesignMemory(key)
  }
})

describe('Design Memory fingerprint, persistence, and distillation', () => {
  test('extracts palette, typography, radii, and spacing fingerprint from a subtree', () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const frame = store.graph.createNode('FRAME', pageId, {
      name: 'Pricing Card',
      width: 320,
      height: 420,
      cornerRadius: 12,
      layoutMode: 'VERTICAL',
      itemSpacing: 16,
      paddingTop: 24,
      paddingLeft: 24,
      fills: [
        { type: 'SOLID', color: { r: 0.06, g: 0.06, b: 0.07, a: 1 }, opacity: 1, visible: true }
      ]
    })
    store.graph.createNode('TEXT', frame.id, {
      name: 'Title',
      text: 'Pro Plan',
      fontFamily: 'Inter',
      fontSize: 20,
      fills: [
        { type: 'SOLID', color: { r: 0.97, g: 0.97, b: 0.98, a: 1 }, opacity: 1, visible: true }
      ]
    })

    const fp = extractDesignFingerprint(store.graph, frame.id)
    expect(fp.colors.length).toBeGreaterThanOrEqual(2)
    expect(fp.fonts).toContain('Inter')
    expect(fp.fontSizes).toContain(20)
    expect(fp.radii).toContain(12)
    expect(fp.spacings).toContain(16)
    expect(fp.spacings).toContain(24)
  })

  test('pins, prunes missing nodes, toggles decisions, and strips context markers cleanly', () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const frame = store.graph.createNode('FRAME', pageId, {
      name: 'Hero',
      width: 1200,
      height: 640
    })
    const docKey = trackKey(chatDocumentId(store))

    pinDesignExemplar(docKey, {
      nodeId: frame.id,
      pageId,
      name: 'Hero',
      width: 1200,
      height: 640,
      note: 'Use this monochrome contrast',
      fingerprint: {
        colors: ['#08090a', '#7170ff'],
        fonts: ['Inter'],
        fontSizes: [48, 16],
        radii: [8],
        spacings: [16, 24]
      },
      pinnedAt: Date.now()
    })

    const decision = addDesignDecision(docKey, {
      summary: 'No drop shadows on static cards',
      category: 'tone'
    })
    expect(decision).not.toBeNull()

    const memory = getDocumentDesignMemory(docKey)
    expect(memory.exemplars).toHaveLength(1)
    expect(memory.decisions).toHaveLength(1)

    const block = buildDesignMemoryContext(memory, store.graph)
    expect(block).toContain(`[Hero](openpencil://node/${frame.id})`)
    expect(block).toContain('No drop shadows on static cards')

    const combined = appendDesignMemoryContext('Design settings page', block)
    expect(stripModelNotes(combined)).toBe('Design settings page')

    if (decision) toggleDesignDecision(docKey, decision.id)
    expect(buildDesignMemoryContext(getDocumentDesignMemory(docKey), store.graph)).not.toContain(
      'No drop shadows on static cards'
    )

    store.graph.deleteNode(frame.id)
    pruneMissingExemplars(docKey, store.graph)
    expect(getDocumentDesignMemory(docKey).exemplars).toHaveLength(0)
    unpinDesignExemplar(docKey, frame.id)
  })

  test('distills a pending rule proposal and promotes it on accept without repeating', async () => {
    const docKey = trackKey('file:/tmp/distill-test.fig')
    addDesignDecision(docKey, {
      summary: 'Keep accent color monochrome purple only',
      category: 'color'
    })

    const fakeRuntime = { kind: 'direct' } as AIModelRuntime
    const proposal = await distillDesignMemoryProposal(getDocumentDesignMemory(docKey), {
      createRuntime: async () => fakeRuntime,
      ask: async () => ({
        hasRule: true,
        category: 'color',
        rule: 'Reserve accent purple strictly for interactive elements',
        rationale: 'Derived from standing color preference.'
      })
    })

    expect(proposal).not.toBeNull()
    expect(getDocumentDesignMemory(docKey).proposals[0]?.status).toBe('pending')

    // A second distill pass skips while a pending proposal is awaiting user review.
    const skipped = await distillDesignMemoryProposal(getDocumentDesignMemory(docKey), {
      createRuntime: async () => fakeRuntime,
      ask: async () => {
        throw new Error('should not call model while pending')
      }
    })
    expect(skipped).toBeNull()

    if (proposal) resolveMemoryProposal(docKey, proposal.id, true)
    const after = getDocumentDesignMemory(docKey)
    expect(after.proposals[0]?.status).toBe('accepted')
    expect(
      after.decisions.some((d) =>
        d.summary.includes('Reserve accent purple strictly for interactive elements')
      )
    ).toBe(true)
  })
})

describe('Explore multi-option placement, discovery, and adoption', () => {
  test('computes non-overlapping slots, detects options, and adopts winner cleanly', async () => {
    const store = createEditorStore()
    const pageId = store.state.currentPageId
    const docKey = trackKey(chatDocumentId(store))

    store.graph.createNode('FRAME', pageId, {
      name: 'Existing',
      x: 0,
      y: 100,
      width: 400,
      height: 300
    })

    const slots = computeExploreSlots(store.graph, pageId, 3, 800)
    expect(slots).toHaveLength(3)
    expect(slots[0].x).toBeGreaterThanOrEqual(520)
    expect(slots[1].x).toBeGreaterThan(slots[0].x + 800)
    expect(slots[2].x).toBeGreaterThan(slots[1].x + 800)

    const exploreBlock = buildExploreModeContext({ enabled: true, count: 3 }, store.graph, pageId)
    expect(exploreBlock).toContain('[Option A]')
    expect(exploreBlock).toContain('[Option C]')
    expect(stripModelNotes(appendExploreModeContext('Build pricing', exploreBlock))).toBe(
      'Build pricing'
    )

    const optA = store.graph.createNode('FRAME', pageId, {
      name: '[Option A] Precision Utility',
      x: slots[0].x,
      y: slots[0].y,
      width: 800,
      height: 600
    })
    const optB = store.graph.createNode('FRAME', pageId, {
      name: '[Option B] Editorial Craft',
      x: slots[1].x,
      y: slots[1].y,
      width: 800,
      height: 600
    })

    const found = findExploreOptionNodes(store.graph, pageId)
    expect(found.map((item) => item.label)).toEqual(['Option A', 'Option B'])

    const ok = await adoptExploreOption(store, optA.id, [optB.id], { pinToMemory: true })
    expect(ok).toBe(true)
    expect(store.graph.getNode(optB.id)).toBeUndefined()
    expect(store.graph.getNode(optA.id)?.name).toBe('Precision Utility')
    expect(getDocumentDesignMemory(docKey).exemplars.some((item) => item.nodeId === optA.id)).toBe(
      true
    )
  })
})
