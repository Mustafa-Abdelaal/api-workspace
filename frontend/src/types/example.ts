import type { ResponseShape } from '@/types/endpoint'

/** One field's name+type, as it existed on the linked DTO/Resource at Example-capture
 * time (Phase 6.2 P2-7) — a lightweight field-set snapshot, not a full JSON-shape diff. */
export interface ExampleContractSnapshotField {
  name: string
  type: string
}

/** How the endpoint returned its Resource at capture time (ADR 030): its shape, whether it was
 *  under `data`, and the extra fields the endpoint returns beside it. */
export interface ExampleContractSnapshotResponse {
  shape: ResponseShape
  wrapped: boolean
  extra: ExampleContractSnapshotField[]
}

/** `dto`/`resource` are independently nullable — an Example captured against an endpoint
 * with no linked DTO (or no linked Resource) simply has `null` for that half. `response` is
 * `null` without a linked Resource and absent on Examples captured before ADR 030. */
export interface ExampleContractSnapshot {
  dto: ExampleContractSnapshotField[] | null
  resource: ExampleContractSnapshotField[] | null
  response?: ExampleContractSnapshotResponse | null
}

export interface EndpointExample {
  id: string
  endpoint_id: string
  name: string
  request_method: string | null
  request_url: string | null
  request_headers: Record<string, string> | null
  request_query_params: Record<string, string> | null
  request_body: Record<string, unknown> | null
  response_status_code: number | null
  response_body: Record<string, unknown> | null
  /** The response headers the example documents (UX-examples-text-headers); `null` on examples
   *  saved before they were kept. */
  response_headers: Record<string, string> | null
  /** A response body that isn't JSON (text, CSV, HTML). Set only when `response_body` is `null`. */
  response_body_text: string | null
  contract_snapshot: ExampleContractSnapshot | null
  /** A "From contract" example an import generated on a synced endpoint (UX-sync-no-examples):
   *  rewritten by every push, read-only while the endpoint is source-managed. Never sent. */
  generated: boolean
  order: number
  created_at: string
  updated_at: string
}

export interface CreateExamplePayload {
  name: string
  request_method?: string | null
  request_url?: string | null
  request_headers?: Record<string, string> | null
  request_query_params?: Record<string, string> | null
  request_body?: Record<string, unknown> | null
  response_status_code?: number | null
  response_body?: Record<string, unknown> | null
  response_headers?: Record<string, string> | null
  response_body_text?: string | null
  contract_snapshot?: ExampleContractSnapshot | null
  order?: number
}

export interface UpdateExamplePayload {
  name?: string
  request_method?: string | null
  request_url?: string | null
  request_headers?: Record<string, string> | null
  request_query_params?: Record<string, string> | null
  request_body?: Record<string, unknown> | null
  response_status_code?: number | null
  response_body?: Record<string, unknown> | null
  response_headers?: Record<string, string> | null
  response_body_text?: string | null
  contract_snapshot?: ExampleContractSnapshot | null
  order?: number
}
