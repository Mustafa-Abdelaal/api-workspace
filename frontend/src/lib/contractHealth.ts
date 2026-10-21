import type { Endpoint } from '@/types/endpoint'
import type { Resource } from '@/types/resource'
import type { RequestDTO } from '@/types/dto'
import type { Field } from '@/types/field'
import type { EndpointExample } from '@/types/example'
import { computeExampleContractDrift, responseSnapshotOf } from '@/lib/exampleContractDrift'
import { describeResponseShape } from '@/lib/responseContract'

export interface ContractHealthRow {
  endpointId: string
  method: Endpoint['method']
  path: string
  name: string | null
  dtoLinked: boolean
  dtoFieldCount: number
  resourceLinked: boolean
  resourceName: string | null
  resourceFieldCount: number
  /** Keys the endpoint returns beside its Resource (ADR 030 §2); 0 without a linked Resource. */
  extraFieldCount: number
  /** e.g. "Paginated list under data"; null without a linked Resource. */
  responseShape: string | null
  exampleCount: number
  staleExampleCount: number
  lastModifiedAt: string | null
}

/** Aggregates the same per-endpoint DTO/Resource/Example signals `EndpointSummaryCard`
 * and `ExampleManager` already compute one endpoint at a time (docs/rules/frontend.md
 * "EndpointSummaryCard Rules") into one row per endpoint, for the project-level
 * Contract Health view (2026-08-20 UX audit §21/§24). Pure — no fetching. There is no
 * "last known drift" column here: drift is only ever computed live against a sent
 * response (`useDriftValidation`) and nothing persists it, so a project-wide drift
 * status would need a new persisted history table — out of scope for this
 * additive-only slice. */
export function computeContractHealthRows(
  endpoints: Endpoint[],
  resources: Resource[],
  dtoByEndpointId: Record<string, RequestDTO | null | undefined>,
  dtoFieldsByDtoId: Record<string, Field[] | undefined>,
  resourceFieldsByResourceId: Record<string, Field[] | undefined>,
  examplesByEndpointId: Record<string, EndpointExample[] | undefined>,
  extraFieldsByEndpointId: Record<string, Field[] | undefined>,
): ContractHealthRow[] {
  return endpoints.map((endpoint) => {
    const dto = dtoByEndpointId[endpoint.id] ?? null
    const dtoFields = dto ? dtoFieldsByDtoId[dto.id] ?? [] : []
    const resource = endpoint.resource_id
      ? resources.find((r) => r.id === endpoint.resource_id) ?? null
      : null
    const resourceFields = resource ? resourceFieldsByResourceId[resource.id] ?? [] : []
    const extraFields = resource ? extraFieldsByEndpointId[endpoint.id] ?? [] : []
    // Generated "From contract" examples (UX-sync-no-examples) are rewritten by every push, so they are
    // never stale and say nothing about whether anyone documented the endpoint: only saved ones count.
    const examples = (examplesByEndpointId[endpoint.id] ?? []).filter((example) => !example.generated)

    const currentDtoFields = dto ? dtoFields.map((f) => ({ name: f.name, type: f.type })) : null
    const currentResourceFields = resource
      ? resourceFields.map((f) => ({ name: f.name, type: f.type }))
      : null
    const currentResponse = resource ? responseSnapshotOf(endpoint, extraFields) : null

    const staleExampleCount = examples.filter(
      (example) =>
        computeExampleContractDrift(example.contract_snapshot, currentDtoFields, currentResourceFields, currentResponse)
          .stale,
    ).length

    const lastModifiedAt = latestTimestamp([
      endpoint.updated_at,
      dto?.updated_at,
      resource?.updated_at,
      ...dtoFields.map((f) => f.updated_at),
      ...resourceFields.map((f) => f.updated_at),
      ...extraFields.map((f) => f.updated_at),
    ])

    return {
      endpointId: endpoint.id,
      method: endpoint.method,
      path: endpoint.path,
      name: endpoint.name,
      dtoLinked: !!dto,
      dtoFieldCount: dtoFields.length,
      resourceLinked: !!resource,
      resourceName: resource?.name ?? null,
      resourceFieldCount: resourceFields.length,
      extraFieldCount: extraFields.length,
      responseShape: resource ? describeResponseShape(endpoint) : null,
      exampleCount: examples.length,
      staleExampleCount,
      lastModifiedAt,
    }
  })
}

/** True when a row's `lastModifiedAt` is newer than `lastViewedAt` — used by `ContractHealthTab`
 * to flag rows changed since the user last opened this project's Contract Health tab. Returns
 * `false` (never flags) when either timestamp is missing — a never-viewed project has nothing to
 * compare against, and a row with no known modification time can't be judged "changed." */
export function hasChangedSinceViewed(
  row: Pick<ContractHealthRow, 'lastModifiedAt'>,
  lastViewedAt: string | null,
): boolean {
  if (!lastViewedAt || !row.lastModifiedAt) return false
  return new Date(row.lastModifiedAt).getTime() > new Date(lastViewedAt).getTime()
}

/** Most recent of a set of ISO timestamps, ignoring missing ones — `null` when none exist. */
function latestTimestamp(timestamps: (string | null | undefined)[]): string | null {
  return timestamps.reduce<string | null>((latest, ts) => {
    if (!ts) return latest
    if (!latest) return ts
    return new Date(ts).getTime() > new Date(latest).getTime() ? ts : latest
  }, null)
}
