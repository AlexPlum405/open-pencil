import type { SceneGraph } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { computeExploreSlots } from '@/app/ai/memory/explore'

export const UIKIT_DECOMPOSE_MARKER = '\n\n[UIKit Decomposition Pipeline]\n'

export interface UIKitDecomposeOptions {
  /** Optional user note or target screen focus (e.g. "iOS Settings" or "SaaS Billing"). */
  note?: string
  /** Optional starting X/Y coordinates calculated from the current page so nothing overlaps. */
  originX?: number
  originY?: number
}

/**
 * Computes a clean, non-overlapping origin on the current page for placing the
 * `UI Kit / Components` section (left) and the assembled screen frame (right).
 */
export function computeUIKitOrigin(graph: SceneGraph, pageId: string): Vector {
  const slots = computeExploreSlots(graph, pageId, 2, 480)
  return slots[0] ? { x: slots[0].x, y: slots[0].y } : { x: 0, y: 0 }
}

/**
 * Builds the 3-stage Reference Image → Componentized UI Kit workflow instructions
 * injected into the model message (stripped from visible chat text via MODEL_NOTE_MARKERS):
 *
 * 1. Token Extraction → Native Variables (`UIKit` collection)
 * 2. Atomic Component Library → `UI Kit / Components` frame with `ComponentSet` / `Component`
 * 3. Screen Assembly & Verification → Assembled screen using `<Instance of="..." />` + `describe`/`lint`
 */
export function buildImageToUIKitPrompt(options: UIKitDecomposeOptions = {}): string {
  const originX = options.originX ?? 0
  const originY = options.originY ?? 0
  const screenX = originX + 560
  const focusLine = options.note?.trim()
    ? `Additional user focus: ${options.note.trim()}`
    : 'Reconstruct the attached reference UI as a reusable componentized design system.'

  return [
    focusLine,
    'Execute this strict 3-stage Image → Componentized UI Kit pipeline instead of drawing flat disconnected rectangles:',
    '',
    'Stage 1 — Design Tokens → Native Variables:',
    '- Inspect the attached reference image(s) for surface/background, text, border, primary accent, and semantic status colors, plus core corner radii and spacing rhythm.',
    '- Create or update a native variable collection named `UIKit` (using `defineVars` / `create_collection` + `create_variable`) storing these extracted tokens.',
    '',
    'Stage 2 — Reusable Component Library (`UI Kit / Components`):',
    `- Create an Auto-Layout frame named \`UI Kit / Components\` at x=${originX}, y=${originY} (width 480, vertical layout, generous padding and section headings).`,
    '- Inside it, identify the repeatable UI atoms/molecules from the reference (e.g., Button variants, Input/Search, Badge/Tag, Card, Nav Item, Avatar/List Row) and define them as real `<Component>` / `<ComponentSet>` masters with `property(...)` props bound to the `UIKit` variables.',
    '',
    'Stage 3 — Screen Assembly with Instances & Deterministic Parity Check:',
    `- Create the reconstructed screen frame at x=${screenX}, y=${originY} (non-overlapping with \`UI Kit / Components\`).`,
    '- Assemble the screen using `<Instance of="..." />` referencing the Stage 2 master components wherever applicable — do NOT duplicate flat primitives for repeated controls.',
    '- After rendering, call `verify_uikit_parity` (and `lint`) to deterministically verify UIKit variables, variable bindings, component masters, and `<Instance>` reuse. If `status` is `"needs_iteration"` (`parityScore < 0.85`), fix every listed gap and re-run `verify_uikit_parity` before finishing.'
  ].join('\n')
}
