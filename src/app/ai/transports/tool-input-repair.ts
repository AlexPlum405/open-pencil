import {
  InvalidToolInputError,
  type JSONSchema7,
  type ToolCallRepairFunction,
  type ToolSet
} from 'ai'

/**
 * A model can get a tool's argument shape almost right and still fail the strict schema: an extra
 * key, a number written as a string, a whole object sent as JSON text. The AI SDK throws
 * `InvalidToolInputError` for those before the tool runs, which would end the whole reply. Repair
 * only what the schema proves is safe, then let the SDK validate the repaired input again.
 *
 * Ported from opencode's `tool-input-repair` plugin. Repairing is deliberately conservative: when
 * the schema is composed, open, or a required key is missing, the original input is returned and
 * the reply still fails as it did before.
 */

type Schema = JSONSchema7 & {
  $defs?: Record<string, Schema>
  definitions?: Record<string, Schema>
  prefixItems?: Schema[]
  items?: Schema | Schema[]
  additionalItems?: Schema
  additionalProperties?: boolean | Schema
  properties?: Record<string, Schema>
  patternProperties?: Record<string, Schema>
  required?: string[]
  type?: string | string[]
  anyOf?: Schema[]
  oneOf?: Schema[]
  allOf?: Schema[]
  enum?: unknown[]
  const?: unknown
  nullable?: boolean
  $ref?: string
}

const MAX_DEPTH = 6

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJSON(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

function referenceTarget(schema: Schema, root: Schema): Schema | undefined {
  const reference = schema.$ref
  if (reference === undefined) return undefined
  let definitions: Record<string, Schema> | undefined
  if (/^#\/\$defs\/[^/]+$/.test(reference)) definitions = root.$defs
  else if (/^#\/definitions\/[^/]+$/.test(reference)) definitions = root.definitions
  if (!isRecord(definitions)) return undefined
  const name = reference
    .slice(reference.lastIndexOf('/') + 1)
    .replaceAll('~1', '/')
    .replaceAll('~0', '~')
  const target = definitions[name]
  return isRecord(target) ? target : undefined
}

function isComposed(schema: Schema): boolean {
  return Array.isArray(schema.allOf) || Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)
}

/** The schema a named key is repaired against, when the object declares one. */
function propertyFor(
  properties: Record<string, Schema>,
  key: string,
  patterned: boolean,
  additional: Schema['additionalProperties']
): unknown {
  if (Object.hasOwn(properties, key)) return properties[key]
  return patterned ? undefined : additional
}

/** A closed object rejects keys its schema does not name; one missing required key stays whole. */
function dropsUnknownKey(
  schema: Schema,
  context: { patterned: boolean; composed: boolean; missing: boolean },
  declared: boolean
): boolean {
  return (
    !declared &&
    schema.additionalProperties === false &&
    !context.patterned &&
    !context.composed &&
    !context.missing
  )
}

/**
 * Only a bare single-type property provably rejects null and `{}`. Compositions, enums, constants,
 * references and nullable flags may accept them, so those are left alone.
 */
function isPlainProperty(property: Schema, composed: boolean): boolean {
  if (typeof property.type !== 'string' || property.type === 'null' || composed) return false
  return ['anyOf', 'oneOf', 'allOf', 'enum', 'const', '$ref', 'nullable'].every(
    (keyword) => !(keyword in property)
  )
}

/** An omitted optional value written as null or an empty object, which the schema rejects. */
function isPlaceholder(current: unknown, property: Schema): boolean {
  if (property.type === 'object') return false
  if (current === null) return true
  return isRecord(current) && Object.keys(current).length === 0
}

function repairObject(value: unknown, schema: Schema, root: Schema, depth: number): unknown {
  const parsed = typeof value === 'string' ? parseJSON(value) : value
  if (!isRecord(parsed)) return value

  const properties = isRecord(schema.properties) ? schema.properties : {}
  const required = Array.isArray(schema.required) ? schema.required : []
  const context = {
    patterned: isRecord(schema.patternProperties),
    composed: isComposed(schema),
    missing: required.some((key) => !Object.hasOwn(parsed, key))
  }
  let changed = false
  const result: Record<string, unknown> = {}

  for (const [key, current] of Object.entries(parsed)) {
    const declared = Object.hasOwn(properties, key)
    if (dropsUnknownKey(schema, context, declared)) {
      changed = true
      continue
    }
    const property = propertyFor(properties, key, context.patterned, schema.additionalProperties)
    if (!isRecord(property)) {
      result[key] = current
      continue
    }
    const optional = declared && !required.includes(key)
    if (
      optional &&
      isPlainProperty(property, context.composed) &&
      isPlaceholder(current, property)
    ) {
      changed = true
      continue
    }

    const repaired = repair(current, property, root, depth + 1)
    if (repaired !== current) changed = true
    result[key] = repaired
  }

  // A string the model sent as JSON text is itself the repair when it parses.
  return changed || parsed !== value ? result : value
}

function tupleFor(schema: Schema): Schema[] | undefined {
  if (Array.isArray(schema.prefixItems)) return schema.prefixItems
  if (Array.isArray(schema.items)) return schema.items as Schema[]
  return undefined
}

function memberFor(schema: Schema, tuple: Schema[] | undefined, index: number): unknown {
  if (tuple === undefined) return schema.items
  if (Object.hasOwn(tuple, index)) return tuple[index]
  return Array.isArray(schema.prefixItems) ? schema.items : schema.additionalItems
}

function isCompatible(repaired: unknown, type: unknown): boolean {
  if (type === 'object') return isRecord(repaired)
  if (type === 'array') return Array.isArray(repaired)
  if (type === 'integer') return typeof repaired === 'number' && Number.isSafeInteger(repaired)
  if (type === 'number') return typeof repaired === 'number' && Number.isFinite(repaired)
  if (type === 'string' || type === 'boolean') return typeof repaired === type
  return false
}

function repairArray(value: unknown, schema: Schema, root: Schema, depth: number): unknown {
  const parsed = typeof value === 'string' ? parseJSON(value) : value
  const tuple = tupleFor(schema)

  if (Array.isArray(parsed)) {
    let changed = false
    const repaired = parsed.map((item, index) => {
      const member = memberFor(schema, tuple, index)
      if (!isRecord(member)) return item
      const next = repair(item, member, root, depth + 1)
      if (next !== item) changed = true
      return next
    })
    // The parsed array differs from the original only when the model sent JSON text.
    // eslint-disable-next-line typescript/no-unnecessary-condition -- String input parses to a new array.
    return changed || parsed !== value ? repaired : value
  }

  if (tuple !== undefined || !isRecord(schema.items)) return value
  const repaired = repair(value, schema.items, root, depth + 1)
  return isCompatible(repaired, schema.items.type) ? [repaired] : value
}

function branchesFor(schema: Schema): Schema[] | undefined {
  if (Array.isArray(schema.anyOf)) return schema.anyOf
  if (Array.isArray(schema.oneOf)) return schema.oneOf
  return undefined
}

function repairUnion(value: unknown, schema: Schema, root: Schema, depth: number): unknown {
  if (Array.isArray(schema.allOf)) return value
  const branches = branchesFor(schema)
  if (branches === undefined || value === null) return value
  if (branches.some((branch) => !isRecord(branch) || (branch as Schema).type === typeof value)) {
    return value
  }
  const candidates = branches.filter(
    (branch): branch is Schema => isRecord(branch) && (branch as Schema).type !== 'null'
  )
  return candidates.length === 1 ? repair(value, candidates[0], root, depth + 1) : value
}

/** A value against a list of types: handled when the list decides, left alone otherwise. */
function repairTypeList(
  value: unknown,
  schema: Schema,
  root: Schema,
  depth: number
): { handled: boolean; value: unknown } {
  if (!Array.isArray(schema.type)) return { handled: false, value }
  if (value === null && schema.type.includes('null')) return { handled: true, value }
  if (schema.type.includes(typeof value)) return { handled: true, value }
  const types = schema.type.filter((type) => type !== 'null')
  if (types.length !== 1) return { handled: true, value }
  return {
    handled: true,
    value: repair(value, { ...schema, type: types[0] } as Schema, root, depth + 1)
  }
}

function repairNumber(value: unknown, integer: boolean): unknown {
  if (typeof value !== 'string' || value.trim() === '') return value
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return value
  if (integer && !Number.isSafeInteger(parsed)) return value
  return parsed
}

function repair(value: unknown, schema: Schema, root: Schema, depth: number): unknown {
  if (depth > MAX_DEPTH) return value

  const target = referenceTarget(schema, root)
  if (target !== undefined) return repair(value, target, root, depth + 1)

  const listed = repairTypeList(value, schema, root, depth)
  if (listed.handled) return listed.value

  if (schema.type === undefined) return repairUnion(value, schema, root, depth)
  if (schema.type === 'number') return repairNumber(value, false)
  if (schema.type === 'integer') return repairNumber(value, true)
  if (schema.type === 'boolean') {
    if (value === 'true') return true
    if (value === 'false') return false
    return value
  }
  if (schema.type === 'object') return repairObject(value, schema, root, depth)
  if (schema.type === 'array') return repairArray(value, schema, root, depth)
  return value
}

/** The input repaired against a tool's JSON schema, or the same value when no safe repair exists. */
export function repairToolInput(value: unknown, schema: JSONSchema7): unknown {
  return repair(value, schema, schema, 0)
}

/**
 * Repairs a tool call the model sent with an input its schema rejects. Returning null keeps the
 * SDK's original error, so a call that cannot be repaired still fails the way it did before.
 */
export const repairInvalidToolCall: ToolCallRepairFunction<ToolSet> = async ({
  toolCall,
  inputSchema,
  error
}) => {
  if (!InvalidToolInputError.isInstance(error)) return null
  const parsed = parseJSON(toolCall.input)
  if (parsed === undefined) return null
  const schema = await inputSchema({ toolName: toolCall.toolName })
  const repaired = repairToolInput(parsed, schema)
  if (repaired === parsed) return null
  return { ...toolCall, input: JSON.stringify(repaired) }
}
