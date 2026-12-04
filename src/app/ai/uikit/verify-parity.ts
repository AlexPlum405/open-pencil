/**
 * Deterministic UI Kit parity verifier adapted from OpenCoworkAI/open-codesign's
 * `verify_ui_kit_parity` architecture for OpenPencil's native SceneGraph.
 *
 * Computes 3 deterministic, zero-LLM signals:
 *   1. Token coverage (0.35)       — `UIKit` variable collection + variable bindings
 *   2. Component library (0.35)    — `COMPONENT` / `COMPONENT_SET` masters with content
 *   3. Instance reuse & layout (0.30) — `<Instance>` usage in reconstructed screen + zero-size check
 *
 * If `parityScore < 0.85`, returns `status: 'needs_iteration'` with explicit actionable `gaps`
 * so the agent can self-correct before finishing.
 */

import { valibotSchema } from '@ai-sdk/valibot'
import { tool } from 'ai'
import * as v from 'valibot'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'

export const UIKIT_PARITY_THRESHOLD = 0.85
export const UIKIT_TOOL_NAMES: readonly string[] = ['verify_uikit_parity']

export interface UIKitParityGap {
  kind: 'token' | 'component' | 'instance' | 'layout'
  message: string
}

export interface UIKitParityReport {
  parityScore: number
  status: 'ok' | 'needs_iteration'
  signals: {
    tokenCoverage: number
    componentLibrary: number
    instanceReuse: number
  }
  counts: {
    variables: number
    boundNodes: number
    components: number
    componentSets: number
    instances: number
    screenNodes: number
    zeroSizeNodes: number
  }
  gaps: UIKitParityGap[]
}

export interface VerifyUIKitParityOptions {
  collectionName?: string
  kitFrameName?: string
  screenNodeId?: string
}

function walkSubtree(graph: SceneGraph, rootId: string): SceneNode[] {
  const result: SceneNode[] = []
  const stack: string[] = [rootId]
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id) continue
    const node = graph.getNode(id)
    if (!node) continue
    result.push(node)
    for (let i = node.childIds.length - 1; i >= 0; i--) {
      const childId = node.childIds[i]
      if (childId) stack.push(childId)
    }
  }
  return result
}

function countCollectionVariables(graph: SceneGraph, collectionName: string): number {
  const target = collectionName.trim().toLowerCase()
  const matchedCollectionIds = new Set<string>()
  for (const collection of graph.variableCollections.values()) {
    if (!target || collection.name.trim().toLowerCase().includes(target)) {
      matchedCollectionIds.add(collection.id)
    }
  }
  if (matchedCollectionIds.size === 0) return graph.variables.size
  let count = 0
  for (const variable of graph.variables.values()) {
    if (matchedCollectionIds.has(variable.collectionId)) count += 1
  }
  return count
}

function evaluateTokens(
  graph: SceneGraph,
  allNodes: readonly SceneNode[],
  collectionName: string
): { score: number; variables: number; boundNodes: number; gaps: UIKitParityGap[] } {
  const gaps: UIKitParityGap[] = []
  const variables = countCollectionVariables(graph, collectionName)
  const boundNodes = allNodes.filter((n) => Object.keys(n.boundVariables).length > 0).length

  if (variables === 0) {
    gaps.push({
      kind: 'token',
      message: `No variables found in "${collectionName}" collection. Create color/spacing/radius tokens in Stage 1.`
    })
  } else if (variables < 4) {
    gaps.push({
      kind: 'token',
      message: `Only ${variables} variable(s) defined in "${collectionName}" (expected at least 4 tokens: surface, text, border, accent).`
    })
  }
  if (variables > 0 && boundNodes === 0) {
    gaps.push({
      kind: 'token',
      message:
        'Variables exist but 0 layers bind to them. Bind fills/strokes/radii to UIKit variables.'
    })
  }

  const varScore = Math.min(1, variables / 4)
  const bindScore = allNodes.length === 0 ? 0 : Math.min(1, boundNodes / Math.min(4, allNodes.length))
  return {
    score: varScore * 0.6 + bindScore * 0.4,
    variables,
    boundNodes,
    gaps
  }
}

function evaluateComponents(
  allNodes: readonly SceneNode[]
): { score: number; components: number; componentSets: number; gaps: UIKitParityGap[] } {
  const gaps: UIKitParityGap[] = []
  const componentMasters = allNodes.filter((n) => n.type === 'COMPONENT')
  const componentSets = allNodes.filter((n) => n.type === 'COMPONENT_SET')
  const nonEmptyMasters = componentMasters.filter((n) => n.childIds.length > 0)
  const totalReusable = componentMasters.length + componentSets.length

  if (totalReusable === 0) {
    gaps.push({
      kind: 'component',
      message:
        'No COMPONENT or COMPONENT_SET masters found on the page. Define reusable atoms/molecules in `UI Kit / Components`.'
    })
  } else if (componentMasters.length < 3 && componentSets.length === 0) {
    gaps.push({
      kind: 'component',
      message: `Only ${componentMasters.length} component master(s) found; extract at least 3 repeatable UI primitives.`
    })
  }

  if (componentMasters.length > 0 && nonEmptyMasters.length < componentMasters.length) {
    const emptyCount = componentMasters.length - nonEmptyMasters.length
    gaps.push({
      kind: 'component',
      message: `${emptyCount} component master(s) are empty shells with no children.`
    })
  }

  const countScore = Math.min(1, (componentMasters.length + componentSets.length * 2) / 3)
  const fillRatio =
    componentMasters.length === 0 ? 0 : nonEmptyMasters.length / componentMasters.length
  return {
    score: countScore * 0.7 + fillRatio * 0.3,
    components: componentMasters.length,
    componentSets: componentSets.length,
    gaps
  }
}

function findScreenNodes(
  graph: SceneGraph,
  pageId: string,
  kitFrameName: string,
  screenNodeId?: string
): SceneNode[] {
  if (screenNodeId) {
    return walkSubtree(graph, screenNodeId)
  }
  const normalizedKit = kitFrameName.trim().toLowerCase()
  const topChildren = graph.getChildren(pageId)
  const screenRoots = topChildren.filter(
    (child) => !child.name.trim().toLowerCase().includes(normalizedKit)
  )
  const nodes: SceneNode[] = []
  for (const root of screenRoots) {
    for (const node of walkSubtree(graph, root.id)) {
      nodes.push(node)
    }
  }
  return nodes
}

function evaluateInstancesAndLayout(
  screenNodes: readonly SceneNode[]
): { score: number; instances: number; zeroSizeNodes: number; gaps: UIKitParityGap[] } {
  const gaps: UIKitParityGap[] = []
  const instances = screenNodes.filter((n) => n.type === 'INSTANCE').length
  const zeroSizeNodes = screenNodes.filter(
    (n) => (n.type === 'FRAME' || n.type === 'RECTANGLE') && (n.width <= 0 || n.height <= 0)
  ).length

  if (screenNodes.length === 0) {
    gaps.push({
      kind: 'instance',
      message:
        'No assembled screen frame found outside `UI Kit / Components`. Assemble the target screen using `<Instance>`.'
    })
    return { score: 0, instances: 0, zeroSizeNodes: 0, gaps }
  }

  if (instances === 0) {
    gaps.push({
      kind: 'instance',
      message:
        'Reconstructed screen uses 0 `<Instance>` nodes — repeated controls appear to be flat duplicated primitives.'
    })
  } else if (instances < 2) {
    gaps.push({
      kind: 'instance',
      message: `Only ${instances} <Instance> node used in the assembled screen; reuse Stage 2 components for repeated controls.`
    })
  }

  if (zeroSizeNodes > 0) {
    gaps.push({
      kind: 'layout',
      message: `${zeroSizeNodes} frame/rectangle node(s) in the screen have zero width or height.`
    })
  }

  const instanceScore = Math.min(1, instances / 2)
  const layoutPenalty = Math.min(0.4, zeroSizeNodes * 0.15)
  return {
    score: Math.max(0, instanceScore - layoutPenalty),
    instances,
    zeroSizeNodes,
    gaps
  }
}

/**
 * Deterministic structural parity check for the Image → Componentized UI Kit pipeline.
 * Runs synchronously against the live SceneGraph with zero LLM variance.
 */
export function verifyUIKitParity(
  graph: SceneGraph,
  pageId: string,
  options: VerifyUIKitParityOptions = {}
): UIKitParityReport {
  const collectionName = options.collectionName ?? 'UIKit'
  const kitFrameName = options.kitFrameName ?? 'UI Kit'
  const allNodes = walkSubtree(graph, pageId).filter((n) => n.id !== pageId)
  const screenNodes = findScreenNodes(graph, pageId, kitFrameName, options.screenNodeId)

  const tokenResult = evaluateTokens(graph, allNodes, collectionName)
  const componentResult = evaluateComponents(allNodes)
  const instanceResult = evaluateInstancesAndLayout(screenNodes)

  const parityScore =
    tokenResult.score * 0.35 + componentResult.score * 0.35 + instanceResult.score * 0.3
  const status: UIKitParityReport['status'] =
    parityScore >= UIKIT_PARITY_THRESHOLD ? 'ok' : 'needs_iteration'

  const gaps = [...tokenResult.gaps, ...componentResult.gaps, ...instanceResult.gaps].slice(0, 8)

  return {
    parityScore: Number(parityScore.toFixed(3)),
    status,
    signals: {
      tokenCoverage: Number(tokenResult.score.toFixed(3)),
      componentLibrary: Number(componentResult.score.toFixed(3)),
      instanceReuse: Number(instanceResult.score.toFixed(3))
    },
    counts: {
      variables: tokenResult.variables,
      boundNodes: tokenResult.boundNodes,
      components: componentResult.components,
      componentSets: componentResult.componentSets,
      instances: instanceResult.instances,
      screenNodes: screenNodes.length,
      zeroSizeNodes: instanceResult.zeroSizeNodes
    },
    gaps
  }
}

const verifyUIKitParityInputSchema = v.object({
  collectionName: v.optional(
    v.pipe(v.string(), v.description('Variable collection name to check (default "UIKit")'))
  ),
  kitFrameName: v.optional(
    v.pipe(
      v.string(),
      v.description('Name prefix of the component library frame (default "UI Kit")')
    )
  ),
  screenNodeId: v.optional(
    v.pipe(v.string(), v.description('Optional ID of the assembled target screen frame'))
  )
})

export function createUIKitParityTools(store: EditorStore) {
  return {
    verify_uikit_parity: tool({
      description:
        'Deterministically verify a decomposed UI Kit on the current page (no LLM judge, zero variance): checks UIKit variables & bindings, reusable COMPONENT/COMPONENT_SET masters, and INSTANCE reuse in the assembled screen. Call this after completing Stage 3 of Image → UI Kit decomposition. If status is "needs_iteration" (parityScore < 0.85), fix the listed gaps and re-verify.',
      inputSchema: valibotSchema(verifyUIKitParityInputSchema),
      execute: (input) => {
        const report = verifyUIKitParity(store.graph, store.state.currentPageId, input)
        const summary =
          report.status === 'ok'
            ? `UIKit parity OK (${report.parityScore}). Tokens ${report.signals.tokenCoverage}, components ${report.signals.componentLibrary}, instances ${report.signals.instanceReuse}.`
            : `UIKit parity needs iteration (${report.parityScore} < ${UIKIT_PARITY_THRESHOLD}). ${report.gaps.length} gap(s) to address.`
        return { summary, ...report }
      }
    })
  }
}
