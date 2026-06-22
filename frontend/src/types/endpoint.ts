import type { AuthConfig } from '@/lib/authInjector'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type EndpointAuthType = 'inherit' | 'none' | 'bearer' | 'basic' | 'api_key'

export interface Endpoint {
  id: string
  project_id: string
  folder_id: string | null
  order: number
  resource_id: string | null
  request_schema_id: string | null
  method: HttpMethod
  path: string
  name: string | null
  description: string | null
  auth_type: EndpointAuthType
  auth_config: AuthConfig | null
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
  request_schema_id?: string | null
  folder_id?: string | null
}

export interface UpdateEndpointPayload {
  method?: HttpMethod
  path?: string
  name?: string | null
  description?: string | null
  auth_type?: EndpointAuthType
  auth_config?: AuthConfig | null
  resource_id?: string | null
  request_schema_id?: string | null
  folder_id?: string | null
  order?: number
}
