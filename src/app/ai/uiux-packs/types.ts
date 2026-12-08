export type UIUXPackCategory = 'micro-interaction' | 'modern-ui' | 'ux-pattern'
export type UIUXComponentKind = 'micro-interaction' | 'ui-component' | 'ux-pattern'

export interface UIUXComponentRecipe {
  id: string
  name: string
  category: string
  kind: UIUXComponentKind
  summary: string
  tags: readonly string[]
  /** Concrete visual styling guidance for canvas layers (surfaces, borders, radii, typography). */
  visualSpec: string
  /** Physical motion & tactile feel specification (spring curves, timing, feedback). */
  motionSpec: string
  /** Optional OpenPencil Present-mode wiring recipe using `set_interaction`. */
  prototypeRecipe?: string
}

export interface UIUXPack {
  id: string
  name: string
  category: UIUXPackCategory
  repoURL: string
  demoURL: string
  summary: string
  components: readonly UIUXComponentRecipe[]
}
