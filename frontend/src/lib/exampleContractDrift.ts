import { describeResponseShape, type ResponseShapeSource } from '@/lib/responseContract'
import type { Field } from '@/types/field'
import type {
  ExampleContractSnapshot,
  ExampleContractSnapshotField,
  ExampleContractSnapshotResponse,
} from '@/types/example'

export interface ExampleContractDriftResult {
  stale: boolean
  /** e.g. "dto.fixtureId (added)", "resource.id (retyped: string -> integer)", "response.message
   *  (removed)", "response shape (Single object under data -> List under data)". Empty when not stale. */
  changedFields: string[]
}

const NOT_STALE: ExampleContractDriftResult = { stale: false, changedFields: [] }

/** Field-name/type set diff between a snapshot half and the endpoint's current fields —
 * added/removed/retyped, by name. Order-independent. */
function diffFieldSet(
  prefix: 'dto' | 'resource' | 'response',
  snapshotFields: ExampleContractSnapshotField[] | null,
  currentFields: ExampleContractSnapshotField[] | null,
): string[] {
  // Nothing was snapshotted for this half (no DTO/Resource linked at capture time) and
  // nothing is linked now either — no basis for comparison, not a divergence.
  if (!snapshotFields && !currentFields) return []

  const snapshotByName = new Map((snapshotFields ?? []).map((f) => [f.name, f.type]))
  const currentByName = new Map((currentFields ?? []).map((f) => [f.name, f.type]))
  const changed: string[] = []

  for (const [name, type] of snapshotByName) {
    if (!currentByName.has(name)) {
      changed.push(`${prefix}.${name} (removed)`)
    } else if (currentByName.get(name) !== type) {
      changed.push(`${prefix}.${name} (retyped: ${type} -> ${currentByName.get(name)})`)
    }
  }
  for (const name of currentByName.keys()) {
    if (!snapshotByName.has(name)) {
      changed.push(`${prefix}.${name} (added)`)
    }
  }

  return changed
}

/** The response half of a contract snapshot for an endpoint as it is now: its shape and extra
 *  fields (ADR 030). Null when no Resource is linked, like the `resource` half. */
export function responseSnapshotOf(
  endpoint: ResponseShapeSource | null | undefined,
  extraFields: Field[] | undefined,
): ExampleContractSnapshotResponse | null {
  if (!endpoint?.resource_id) return null

  return {
    shape: endpoint.response_shape,
    wrapped: endpoint.response_wrapped,
    extra: (extraFields ?? []).map((f) => ({ name: f.name, type: f.type })),
  }
}

/** Shape and extra-field changes between two response halves. Compared only when both exist: an
 *  Example captured before ADR 030 has no response half, and a Resource linked or unlinked since
 *  capture is reported by the `resource` half — unless that Resource has no fields, which leaves
 *  the change unreported. */
function diffResponse(
  snapshot: ExampleContractSnapshotResponse | null | undefined,
  current: ExampleContractSnapshotResponse | null,
): string[] {
  if (!snapshot || !current) return []

  const describe = (response: ExampleContractSnapshotResponse) =>
    describeResponseShape({ resource_id: null, response_shape: response.shape, response_wrapped: response.wrapped })
  const before = describe(snapshot)
  const after = describe(current)
  const changed = before === after ? [] : [`response shape (${before} -> ${after})`]

  return [...changed, ...diffFieldSet('response', snapshot.extra, current.extra)]
}

/** Compares an Example's captured `contract_snapshot` (Phase 6.2 P2-7) against the
 * endpoint's *current* DTO/Resource field lists and response shape. Informational only — never
 * blocks, never auto-updates the snapshot. `snapshot: null` (an Example predating this feature,
 * or one with no DTO/Resource at all) always yields `stale: false` — there's nothing to compare. */
export function computeExampleContractDrift(
  snapshot: ExampleContractSnapshot | null,
  currentDtoFields: ExampleContractSnapshotField[] | null,
  currentResourceFields: ExampleContractSnapshotField[] | null,
  currentResponse: ExampleContractSnapshotResponse | null,
): ExampleContractDriftResult {
  if (!snapshot) return NOT_STALE

  const changedFields = [
    ...diffFieldSet('dto', snapshot.dto, currentDtoFields),
    ...diffFieldSet('resource', snapshot.resource, currentResourceFields),
    ...diffResponse(snapshot.response, currentResponse),
  ]

  return changedFields.length > 0 ? { stale: true, changedFields } : NOT_STALE
}
