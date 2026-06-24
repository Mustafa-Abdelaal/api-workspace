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
  order?: number
}
