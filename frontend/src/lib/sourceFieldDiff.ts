import { describeResponseShape } from '@/lib/responseContract'
import { joinEnvironmentNames, type TaggedEnvironment } from '@/lib/sourcePresence'
import type { ResponseShape } from '@/types/endpoint'
import type { FieldType } from '@/types/field'
import type { SourceContractField } from '@/types/sourceEnvironments'

/** One tagged environment's version of a field list (request fields, extra response fields or the
 *  response Resource's own fields). */
export interface EnvironmentFields {
  env: TaggedEnvironment
  fields: SourceContractField[]
}

/** The input to a field-level comparison (ADR 031 §7): every tagged environment that has the
 *  endpoint, `reference` (the active tagged one, else the most recently synced) first. */
export interface FieldComparison {
  reference: TaggedEnvironment
  sources: EnvironmentFields[]
}

/** What the Contract view says about one field across environments. */
export interface FieldEnvironmentNote {
  /** The reference environment lacks the field but another has it. */
  greyed: boolean
  /** Set when greyed: the environments that do have it. */
  onlyOn: TaggedEnvironment[]
  /** Set when not greyed: the environments that lack it. */
  notOn: TaggedEnvironment[]
  /** Environments whose type, required or nullable differ from the row as shown, e.g. "string, required". */
  differs: { env: TaggedEnvironment; text: string }[]
}

/** Fields some environments have that the row doesn't, grouped by the environments that have them. */
export interface AlsoOnGroup {
  envs: TaggedEnvironment[]
  fields: SourceContractField[]
}

export interface FieldSectionComparison {
  /** By field name; only fields with something to say. */
  notes: Map<string, FieldEnvironmentNote>
  alsoOn: AlsoOnGroup[]
}

export const NO_FIELD_DIFFERENCES: FieldSectionComparison = { notes: new Map(), alsoOn: [] }

interface ComparableField {
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
}

/** "string, required" — only the facets of `theirs` that differ from `ours`; empty when none do. */
function differenceText(ours: ComparableField, theirs: ComparableField): string {
  const parts: string[] = []
  if (theirs.type !== ours.type) parts.push(theirs.type)
  if (theirs.required !== ours.required) parts.push(theirs.required ? 'required' : 'optional')
  if (theirs.nullable !== ours.nullable) parts.push(theirs.nullable ? 'nullable' : 'not nullable')
  return parts.join(', ')
}

/**
 * Compares a row's fields with each environment's version by name (ADR 031 §7). Presence (greyed,
 * "on", "not on") is relative to the reference environment; type, required and nullable are compared
 * with the row as shown, since the row holds whichever environment's push last changed it (ADR 031
 * §4), so every environment whose contract disagrees with the table is named. A row field no
 * environment has (added by hand) gets no note.
 */
export function compareFields(rowFields: ComparableField[], comparison: FieldComparison | null): FieldSectionComparison {
  if (!comparison) return NO_FIELD_DIFFERENCES

  const byEnv = comparison.sources.map((s) => ({ env: s.env, fields: new Map(s.fields.map((f) => [f.name, f])) }))
  const notes = new Map<string, FieldEnvironmentNote>()

  for (const field of rowFields) {
    const having = byEnv.filter((s) => s.fields.has(field.name))
    if (having.length === 0) continue

    const greyed = !having.some((s) => s.env.id === comparison.reference.id)
    const notOn = greyed ? [] : byEnv.filter((s) => !s.fields.has(field.name)).map((s) => s.env)
    const differs = having.flatMap((s) => {
      const text = differenceText(field, s.fields.get(field.name) as SourceContractField)
      return text ? [{ env: s.env, text }] : []
    })

    if (greyed || notOn.length > 0 || differs.length > 0) {
      notes.set(field.name, { greyed, onlyOn: greyed ? having.map((s) => s.env) : [], notOn, differs })
    }
  }

  // Fields the row lacks, in first-seen order (reference first), each typed as the first environment has it.
  const rowNames = new Set(rowFields.map((f) => f.name))
  const missing = new Map<string, { field: SourceContractField; envs: TaggedEnvironment[] }>()
  for (const source of byEnv) {
    for (const [name, field] of source.fields) {
      if (rowNames.has(name)) continue
      const entry = missing.get(name)
      if (entry) entry.envs.push(source.env)
      else missing.set(name, { field, envs: [source.env] })
    }
  }

  const groups = new Map<string, AlsoOnGroup>()
  for (const { field, envs } of missing.values()) {
    const groupKey = envs.map((e) => e.id).join(',')
    const group = groups.get(groupKey)
    if (group) group.fields.push(field)
    else groups.set(groupKey, { envs, fields: [field] })
  }

  return { notes, alsoOn: [...groups.values()] }
}

/** The note's short labels, in reading order: "on: development", "not on: production", "production: string". */
export function fieldNoteLabels(note: FieldEnvironmentNote): string[] {
  return [
    ...(note.greyed ? [`on: ${joinEnvironmentNames(note.onlyOn)}`] : []),
    ...(note.notOn.length > 0 ? [`not on: ${joinEnvironmentNames(note.notOn)}`] : []),
    ...note.differs.map((d) => `${d.env.name}: ${d.text}`),
  ]
}

/** One environment's query parameters. */
export interface EnvironmentQueryParams {
  env: TaggedEnvironment
  params: { key: string; required: boolean }[]
}

export interface QueryParamComparison {
  key: string
  /** As the reference environment has it, else as the first environment that has it. */
  required: boolean
  note: FieldEnvironmentNote | null
}

/**
 * Every query parameter any environment has, compared like fields. The Contract view has no row
 * table for query parameters (they live in the Params tab, without a required flag), so `required`
 * differences are relative to the reference environment's parameter, or the first that has it.
 */
export function compareQueryParams(reference: TaggedEnvironment, sources: EnvironmentQueryParams[]): QueryParamComparison[] {
  const byEnv = sources.map((s) => ({ env: s.env, params: new Map(s.params.map((p) => [p.key, p.required])) }))
  const keys = [...new Set(sources.flatMap((s) => s.params.map((p) => p.key)))]

  return keys.map((key) => {
    const having = byEnv.filter((s) => s.params.has(key))
    const greyed = !having.some((s) => s.env.id === reference.id)
    const required = having[0].params.get(key) as boolean
    const notOn = greyed ? [] : byEnv.filter((s) => !s.params.has(key)).map((s) => s.env)
    const differs = having
      .filter((s) => s.params.get(key) !== required)
      .map((s) => ({ env: s.env, text: s.params.get(key) ? 'required' : 'optional' }))
    const hasNote = greyed || notOn.length > 0 || differs.length > 0

    return {
      key,
      required,
      note: hasNote ? { greyed, onlyOn: greyed ? having.map((s) => s.env) : [], notOn, differs } : null,
    }
  })
}

/** How one environment returns the endpoint's response. */
export interface EnvironmentResponseShape {
  env: TaggedEnvironment
  response_shape: ResponseShape
  response_wrapped: boolean
  response_resource_key: string | null
}

/** "CustomerResource" for a component schema's key, else a generic phrase: generated keys are paths. */
function resourceKeyLabel(key: string | null): string {
  if (key === null) return 'no Resource'
  return key.startsWith('schema:') ? key.slice('schema:'.length) : 'a generated Resource'
}

/** Environments that return the response differently from the row as shown: another shape, `data`
 *  wrapping or Resource. `rowResourceKey` is the linked Resource's `source.key`. */
export function responseShapeDifferences(
  row: { response_shape: ResponseShape; response_wrapped: boolean },
  rowResourceKey: string | null,
  sources: EnvironmentResponseShape[],
): { env: TaggedEnvironment; text: string }[] {
  // describeResponseShape reads only the shape and the wrapping.
  const rowShape = describeResponseShape({ ...row, resource_id: null })

  return sources.flatMap((s) => {
    const parts: string[] = []
    const shape = describeResponseShape({ ...s, resource_id: null })
    if (shape !== rowShape) parts.push(shape)
    if (s.response_resource_key !== rowResourceKey) parts.push(`returns ${resourceKeyLabel(s.response_resource_key)}`)
    return parts.length > 0 ? [{ env: s.env, text: parts.join(', ') }] : []
  })
}
