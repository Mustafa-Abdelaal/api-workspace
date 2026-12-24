import type { EndpointChainRule } from '@/types/chain'
import type { AuthConfig } from '@/lib/authInjector'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type EndpointAuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'api_key' | 'oauth2'

/** `multipart` is the Form-data mode: Text and File rows sent as multipart/form-data. `binary` is one file sent as the whole body. */
export type EndpointBodyMode = 'form' | 'urlencoded' | 'raw' | 'multipart' | 'binary'

export interface QueryParamRow {
  key: string
  value: string
  enabled: boolean
}

/** What the OpenAPI document says about one query param (UX-run-query-params-no-metadata): source
 *  layer, written by imports only. `type` is a field type (`enum` for a scalar with allowed values;
 *  an `array` keeps its items' allowed values in `enum_values`). `enum_labels` has one label or
 *  null per `enum_values` entry. */
export interface QueryParamDoc {
  key: string
  description: string | null
  type: string | null
  required: boolean
  enum_values: string[] | null
  enum_labels: (string | null)[] | null
  example: string | null
  default_value: string | null
  /** A generated value for a param the document gives no example or default; a placeholder only. */
  sample?: string | null
}

export interface EndpointHeaderRow {
  key: string
  value: string
  enabled: boolean
}

/** Set on endpoints an OpenAPI import created (ADR 028 §6). `removed_at` is when a Source
 *  Sync push last found the endpoint missing from the contract; an import that sees it again
 *  clears it. */
export interface EndpointSource {
  key: string
  removed_at: string | null
}

/** How an endpoint returns its Resource (ADR 030): one object, a list, or a Laravel paginator response. */
export type ResponseShape = 'single' | 'list' | 'paginated'

export interface Endpoint {
  id: string
  project_id: string
  folder_id: string | null
  order: number
  resource_id: string | null
  /** How `resource_id` is returned. Always under `data` when `paginated`. */
  response_shape: ResponseShape
  /** Whether the Resource (or list) sits under a `data` key (Laravel's default). */
  response_wrapped: boolean
  request_schema_id: string | null
  method: HttpMethod
  path: string
  name: string | null
  description: string | null
  /** ADR 038 §3: the team's note on the endpoint, which no import writes; `null` when none.
   *  Optional only so fixtures predating the column still type-check. */
  notes?: string | null
  /** ADR 038 §3: the team's notes on body fields, query params and headers, keyed
   *  `body:<dotted path>`, `query:<key>`, `header:<key>`; `null` when none. Optional like `notes`. */
  field_notes?: Record<string, string> | null
  /** ADR 038 §6: the Postman request the "Enrich synced endpoints" import paired this endpoint with,
   *  so a re-import updates it instead of matching again; `null` until then. Optional like `notes`. */
  postman_item_id?: string | null
  auth_type: EndpointAuthType
  auth_config: AuthConfig | null
  query_params: QueryParamRow[] | null
  /** What the document says about each query param; `null` on hand-made endpoints. Optional like `notes`. */
  query_param_docs?: QueryParamDoc[] | null
  headers: EndpointHeaderRow[] | null
  /** Values for the path's Postman-style `:name` segments, keyed by name (without the `:`). */
  path_params: Record<string, string> | null
  /** What the document says about each `:name` path param; `null` on hand-made endpoints. Optional like `notes`. */
  path_param_docs?: QueryParamDoc[] | null
  body: string | null
  body_mode: EndpointBodyMode | null
  /** ADR 034: saved post-request extraction rules; `null` when none were ever saved.
   *  Optional only so fixtures predating the column still type-check. */
  chain_rules?: EndpointChainRule[] | null
  /** Seconds Send waits for the reply; `null` keeps the default. Optional like `chain_rules`. */
  wait_seconds?: number | null
  /** `null` on endpoints no import touched. */
  source: EndpointSource | null
  /** Exists only in the signed-in user's own local contract (ADR 037 §3); nobody else receives such an endpoint. */
  is_local: boolean
  created_at: string
  updated_at: string
}

export interface CreateEndpointPayload {
  method: HttpMethod
  path: string
  name?: string | null
  description?: string | null
  auth_type?: EndpointAuthType
  auth_config?: AuthConfig | null
  resource_id?: string | null
  response_shape?: ResponseShape
  response_wrapped?: boolean
  request_schema_id?: string | null
  folder_id?: string | null
  query_params?: QueryParamRow[] | null
  headers?: EndpointHeaderRow[] | null
  path_params?: Record<string, string> | null
  body?: string | null
  body_mode?: EndpointBodyMode | null
  wait_seconds?: number | null
}

export interface UpdateEndpointPayload {
  method?: HttpMethod
  path?: string
  name?: string | null
  description?: string | null
  notes?: string | null
  field_notes?: Record<string, string> | null
  postman_item_id?: string | null
  auth_type?: EndpointAuthType
  auth_config?: AuthConfig | null
  resource_id?: string | null
  response_shape?: ResponseShape
  response_wrapped?: boolean
  request_schema_id?: string | null
  folder_id?: string | null
  order?: number
  query_params?: QueryParamRow[] | null
  headers?: EndpointHeaderRow[] | null
  path_params?: Record<string, string> | null
  body?: string | null
  body_mode?: EndpointBodyMode | null
  chain_rules?: EndpointChainRule[]
  wait_seconds?: number | null
}
