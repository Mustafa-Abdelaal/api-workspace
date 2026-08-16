/** One field's name+type, as it existed on the linked DTO/Resource at Example-capture
 * time (Phase 6.2 P2-7) — a lightweight field-set snapshot, not a full JSON-shape diff. */
export interface ExampleContractSnapshotField {
  name: string
  type: string
}

/** `dto`/`resource` are independently nullable — an Example captured against an endpoint
 * with no linked DTO (or no linked Resource) simply has `null` for that half. */
export interface ExampleContractSnapshot {
  dto: ExampleContractSnapshotField[] | null
  resource: ExampleContractSnapshotField[] | null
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
  contract_snapshot: ExampleContractSnapshot | null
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
  contract_snapshot?: ExampleContractSnapshot | null
  order?: number
}
