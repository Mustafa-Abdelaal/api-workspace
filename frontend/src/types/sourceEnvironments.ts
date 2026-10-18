import type { ResponseShape } from '@/types/endpoint'
import type { FieldType } from '@/types/field'
import type { IntegrationPushSummary } from '@/types/project'
import type { SyncDeletedEndpoint, SyncDetachedStep } from '@/types/openApiImport'

/** One push source's stored contract (ADR 031 §2), without the contract itself. */
export interface IntegrationContract {
  id: string
  /** `null` is the Manual push: a push that named no environment. */
  environment: { id: string; name: string } | null
  /** The last push's `source` as sent, e.g. `{ sha, branch, app_url }`. */
  source: Record<string, string | null> | null
  summary: IntegrationPushSummary | null
  synced_at: string | null
}

/** `GET /api/integrations/{integration}/contracts/{contract}/removal-preview` (ADR 037 §5): what removing
 *  the contract would delete and detach, for the confirm dialog. `mass_delete` means the removal needs the
 *  owner's explicit confirmation (`allow_mass_delete`). */
export interface ContractRemovalPreview {
  deleted: SyncDeletedEndpoint[]
  detached_steps: SyncDetachedStep[]
  /** The project's shared synced endpoints, before the removal. */
  synced: number
  mass_delete: boolean
}

/** `GET /api/projects/{project}/source-environments` (ADR 031 §6). Contracts are most recently synced first. */
export interface SourceEnvironments {
  contracts: IntegrationContract[]
  /** Per endpoint `source.key`: the contracts that have it, with its comparison hash in each. */
  endpoints: { key: string; contracts: { id: string; compare_hash: string }[] }[]
}

/** A field as a stored contract has it, by the facts the Contract view compares. */
export interface SourceContractField {
  name: string
  type: FieldType
  required: boolean
  nullable: boolean
}

/** `GET /api/endpoints/{endpoint}/source-environments`: the endpoint in one contract that has its key. */
export interface EndpointSourceContract extends IntegrationContract {
  compare_hash: string
  method: string
  path: string
  path_params: string[]
  query_params: { key: string; required: boolean }[]
  request_fields: SourceContractField[]
  /** The response Resource's `source.key`, not its id. */
  response_resource_key: string | null
  response_shape: ResponseShape
  response_wrapped: boolean
  response_fields: SourceContractField[]
  /** The response Resource's own fields in that contract; empty when it has none. */
  resource_fields: SourceContractField[]
}
