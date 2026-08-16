import type { ExampleContractSnapshot, ExampleContractSnapshotField } from '@/types/example'

export interface ExampleContractDriftResult {
  stale: boolean
  /** e.g. "dto.fixtureId (added)", "resource.id (retyped: string -> integer)". Empty when not stale. */
  changedFields: string[]
}

const NOT_STALE: ExampleContractDriftResult = { stale: false, changedFields: [] }

/** Field-name/type set diff between a snapshot half and the endpoint's current fields —
 * added/removed/retyped, by name. Order-independent. */
function diffFieldSet(
  prefix: 'dto' | 'resource',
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

/** Compares an Example's captured `contract_snapshot` (Phase 6.2 P2-7) against the
 * endpoint's *current* DTO/Resource field lists. Informational only — never blocks, never
 * auto-updates the snapshot. `snapshot: null` (an Example predating this feature, or one
 * with no DTO/Resource at all) always yields `stale: false` — there's nothing to compare. */
export function computeExampleContractDrift(
  snapshot: ExampleContractSnapshot | null,
  currentDtoFields: ExampleContractSnapshotField[] | null,
  currentResourceFields: ExampleContractSnapshotField[] | null,
): ExampleContractDriftResult {
  if (!snapshot) return NOT_STALE

  const changedFields = [
    ...diffFieldSet('dto', snapshot.dto, currentDtoFields),
    ...diffFieldSet('resource', snapshot.resource, currentResourceFields),
  ]

  return changedFields.length > 0 ? { stale: true, changedFields } : NOT_STALE
}
