import { MICRO_INTERACTION_PACKS } from './packs/micro-interactions'
import { MODERN_UI_PACKS } from './packs/modern-ui'
import { UX_PATTERN_PACKS } from './packs/ux-patterns'
import type { UIUXComponentKind, UIUXComponentRecipe, UIUXPack, UIUXPackCategory } from './types'

export const BUILT_IN_UIUX_PACKS: readonly UIUXPack[] = [
  ...MICRO_INTERACTION_PACKS,
  ...MODERN_UI_PACKS,
  ...UX_PATTERN_PACKS
]

export const ALL_UIUX_PACK_IDS: readonly string[] = BUILT_IN_UIUX_PACKS.map((pack) => pack.id)

export interface UIUXSearchResult {
  packId: string
  packName: string
  packCategory: UIUXPackCategory
  demoURL: string
  component: UIUXComponentRecipe
}

export interface SearchUIUXOptions {
  query?: string
  packId?: string
  category?: string
  kind?: UIUXComponentKind
  enabledPackIds?: readonly string[]
  limit?: number
}

function matchesQuery(pack: UIUXPack, comp: UIUXComponentRecipe, terms: readonly string[]): boolean {
  if (terms.length === 0) return true
  const haystack = [
    pack.id,
    pack.name,
    comp.id,
    comp.name,
    comp.category,
    comp.summary,
    ...comp.tags
  ]
    .join(' ')
    .toLowerCase()
  return terms.every((term) => haystack.includes(term))
}

/** Searches local UI/UX component packs by query, pack, category, or kind. */
export function searchUIUXComponents(options: SearchUIUXOptions = {}): UIUXSearchResult[] {
  const allowed = options.enabledPackIds ? new Set(options.enabledPackIds) : null
  const terms = (options.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .filter((token) => token.length > 0)
  const categoryFilter = options.category?.trim().toLowerCase()
  const limit = Math.max(1, Math.min(options.limit ?? 12, 40))

  const results: UIUXSearchResult[] = []
  for (const pack of BUILT_IN_UIUX_PACKS) {
    if (allowed && !allowed.has(pack.id)) continue
    if (options.packId && pack.id !== options.packId) continue
    for (const component of pack.components) {
      if (options.kind && component.kind !== options.kind) continue
      if (
        categoryFilter &&
        component.category.toLowerCase() !== categoryFilter &&
        pack.category.toLowerCase() !== categoryFilter
      ) {
        continue
      }
      if (!matchesQuery(pack, component, terms)) continue
      results.push({
        packId: pack.id,
        packName: pack.name,
        packCategory: pack.category,
        demoURL: pack.demoURL,
        component
      })
      if (results.length >= limit) return results
    }
  }
  return results
}
