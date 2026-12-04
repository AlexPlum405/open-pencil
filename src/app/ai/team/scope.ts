import type { SceneGraph } from '@open-pencil/scene-graph'

/** Tools a spatial-partition worker may read freely across the document. */
export const WORKER_READ_ONLY_TOOLS = new Set([
  'describe',
  'lint',
  'list_variables',
  'list_components',
  'list_libraries',
  'get_variable_modes',
  'export_image',
  'find_nodes',
  'get_node',
  'list_pages'
])

/** Mutating tools a spatial-partition worker may invoke strictly inside its assigned subtree. */
export const WORKER_MUTATING_TOOLS = new Set([
  'render',
  'update_node',
  'delete_node',
  'bind_variable',
  'set_variable_mode',
  'insert_library_component',
  'lint_fix'
])

export const WORKER_ALLOWED_TOOLS = new Set([...WORKER_READ_ONLY_TOOLS, ...WORKER_MUTATING_TOOLS])

export interface ScopeCheckResult {
  allowed: boolean
  reason?: string
}

/**
 * Returns true if `nodeId` is equal to `allowedRootId` or is a strict descendant of it
 * in `graph`. Prevents workers from mutating sibling slots or ancestor containers.
 */
export function isNodeWithinSubtree(
  graph: SceneGraph,
  nodeId: string,
  allowedRootId: string
): boolean {
  if (!nodeId || !allowedRootId) return false
  if (nodeId === allowedRootId) return true
  let current = graph.getNode(nodeId)
  let depth = 0
  while (current?.parentId && depth < 128) {
    if (current.parentId === allowedRootId) return true
    current = graph.getNode(current.parentId)
    depth += 1
  }
  return false
}

function extractStringIDs(value: unknown): string[] {
  if (typeof value === 'string' && value.trim().length > 0) return [value.trim()]
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0
    )
  }
  return []
}

function collectMutationTargetIDs(toolName: string, args: Record<string, unknown>): string[] {
  if (toolName === 'render') {
    const replaceIDs = extractStringIDs(args.replace_id)
    if (replaceIDs.length > 0) return replaceIDs
    return extractStringIDs(args.parent_id)
  }
  const keys = ['id', 'node_id', 'nodeId', 'parent_id', 'ids', 'nodeIds']
  const found: string[] = []
  for (const key of keys) {
    for (const id of extractStringIDs(args[key])) {
      found.push(id)
    }
  }
  return found
}

/** Tools that may target `allowedRootId` itself (inserting children into the slot or linting it). */
const SLOT_CONTAINER_TARGET_TOOLS = new Set(['insert_library_component', 'lint_fix'])

function checkSlotShellGuard(
  toolName: string,
  args: Record<string, unknown>,
  allowedRootId: string
): ScopeCheckResult | null {
  if (toolName === 'render') {
    const replaceIDs = extractStringIDs(args.replace_id)
    if (replaceIDs.includes(allowedRootId)) {
      return {
        allowed: false,
        reason: `Cannot replace the owned slot container "${allowedRootId}" itself. Render inside it with parent_id: "${allowedRootId}" so outer layout constraints stay intact.`
      }
    }
    return null
  }
  if (SLOT_CONTAINER_TARGET_TOOLS.has(toolName)) return null
  const targets = collectMutationTargetIDs(toolName, args)
  if (targets.includes(allowedRootId)) {
    return {
      allowed: false,
      reason: `Cannot mutate or delete the owned slot shell "${allowedRootId}" directly with "${toolName}". Modify descendants inside "${allowedRootId}" instead.`
    }
  }
  return null
}

/**
 * Validates that a worker's tool call either reads safely or mutates strictly within
 * `allowedRootId`, without replacing or mutating the slot container shell itself.
 * Rejects page-wide mutations, sibling edits, slot-shell overrides, or recursive team calls.
 */
export function validateScopedToolCall(
  graph: SceneGraph,
  toolName: string,
  args: Record<string, unknown>,
  allowedRootId: string
): ScopeCheckResult {
  if (!WORKER_ALLOWED_TOOLS.has(toolName)) {
    return {
      allowed: false,
      reason: `Tool "${toolName}" is not permitted inside a scoped design team worker.`
    }
  }
  if (WORKER_READ_ONLY_TOOLS.has(toolName)) {
    return { allowed: true }
  }

  const shellGuard = checkSlotShellGuard(toolName, args, allowedRootId)
  if (shellGuard) return shellGuard

  const targets = collectMutationTargetIDs(toolName, args)
  if (targets.length === 0) {
    return {
      allowed: false,
      reason: `Scoped worker call "${toolName}" must explicitly target "${allowedRootId}" or one of its descendants.`
    }
  }

  for (const targetID of targets) {
    if (!isNodeWithinSubtree(graph, targetID, allowedRootId)) {
      return {
        allowed: false,
        reason: `Target "${targetID}" is outside this worker's owned subtree "${allowedRootId}".`
      }
    }
  }
  return { allowed: true }
}

/**
 * Tracks active subtree ownership across concurrent workers to guarantee that no two workers
 * claim the same slot or overlapping ancestor/descendant subtrees simultaneously.
 */
export class SubtreeOwnershipRegistry {
  private readonly owners = new Map<string, string>()

  claim(graph: SceneGraph, slotNodeId: string, workerId: string): ScopeCheckResult {
    if (!graph.getNode(slotNodeId)) {
      return {
        allowed: false,
        reason: `Slot node "${slotNodeId}" does not exist on the canvas.`
      }
    }
    for (const [ownedSlot, ownerWorker] of this.owners.entries()) {
      if (ownerWorker === workerId) continue
      if (
        isNodeWithinSubtree(graph, slotNodeId, ownedSlot) ||
        isNodeWithinSubtree(graph, ownedSlot, slotNodeId)
      ) {
        return {
          allowed: false,
          reason: `Slot "${slotNodeId}" overlaps with active worker "${ownerWorker}" owning "${ownedSlot}".`
        }
      }
    }
    this.owners.set(slotNodeId, workerId)
    return { allowed: true }
  }

  rebind(oldSlotId: string, newSlotId: string, workerId: string): void {
    if (oldSlotId === newSlotId) return
    if (this.owners.get(oldSlotId) === workerId) {
      this.owners.delete(oldSlotId)
      this.owners.set(newSlotId, workerId)
    }
  }

  release(workerId: string): void {
    for (const [slot, owner] of this.owners.entries()) {
      if (owner === workerId) this.owners.delete(slot)
    }
  }
}
