import { compact } from 'es-toolkit/array'

import { AWESOME_STYLE_GUIDES } from './awesome/guides'
import type { StyleGuidePreset } from './types'

/** Every guide offered comes from the previewable bundled collection. */
export const STYLE_GUIDES: readonly StyleGuidePreset[] = [...AWESOME_STYLE_GUIDES]

export function findStyleGuidePreset(id: string | null | undefined): StyleGuidePreset | null {
  if (!id) return null
  return STYLE_GUIDES.find((guide) => guide.id === id) ?? null
}

/** Filters style guides by name, tagline, theme, or tag tokens (fuzzy substring match). */
export function matchStyleGuides(query: string): readonly StyleGuidePreset[] {
  const tokens = compact(query.trim().toLowerCase().split(/\s+/))
  if (tokens.length === 0) return STYLE_GUIDES
  return STYLE_GUIDES.filter((guide) => {
    const haystack = [guide.id, guide.name, guide.tagline, guide.theme, ...guide.tags]
      .join(' ')
      .toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}
