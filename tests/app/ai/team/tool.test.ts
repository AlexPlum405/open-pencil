import { describe, expect, test } from 'bun:test'

import { MockLanguageModelV4 } from 'ai/test'

import {
  createDesignTeamTools,
  MAX_STYLE_CONTRACT_LENGTH,
  MAX_TEAM_BRIEF_LENGTH
} from '@/app/ai/team/tool'
import { createEditorStore } from '@/app/editor/session/create'

/** The team tool over a store whose model must never be reached by a refusal. */
function teamTools() {
  const store = createEditorStore()
  const tools = createDesignTeamTools({
    store,
    model: new MockLanguageModelV4({
      doStream: async () => {
        throw new Error('A refused call must not reach the model.')
      }
    }),
    effectiveModelID: 'test',
    maxOutputTokens: 100
  })
  return { store, tools }
}

const call = { toolCallId: 'call', messages: [], abortSignal: undefined, context: {} }

describe('the team tool refuses an input too long to survive an output limit', () => {
  test('a brief past the cap comes back as a result the model can act on', async () => {
    const { store, tools } = teamTools()
    try {
      const result = await tools.dispatch_design_team.execute?.(
        {
          styleContract: 'Palette, type scale, radii.',
          tasks: [
            {
              title: 'Hero',
              slotNodeId: 'slot-hero',
              brief: 'x'.repeat(MAX_TEAM_BRIEF_LENGTH + 1)
            }
          ],
          concurrency: 2
        },
        call
      )
      expect(result).toMatchObject({ error: expect.stringContaining('cut off before it runs') })
    } finally {
      store.dispose()
    }
  })

  test('a style contract past the cap is refused before any worker starts', async () => {
    const { store, tools } = teamTools()
    try {
      const result = await tools.dispatch_design_team.execute?.(
        {
          styleContract: 'x'.repeat(MAX_STYLE_CONTRACT_LENGTH + 1),
          tasks: [{ title: 'Hero', slotNodeId: 'slot-hero', brief: 'Build the hero.' }],
          concurrency: 2
        },
        call
      )
      expect(result).toMatchObject({
        error: expect.stringContaining(`under ${MAX_STYLE_CONTRACT_LENGTH}`)
      })
    } finally {
      store.dispose()
    }
  })
})
