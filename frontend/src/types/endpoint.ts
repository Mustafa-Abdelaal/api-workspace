export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface Endpoint {
  id: string
  project_id: string
  folder_id: string | null
  resource_id: string | null
  method: HttpMethod
  path: string
  name: string | null
  description: string | null
  auth_required: boolean
  created_at: string
  updated_at: string
}

export interface CreateEndpointPayload {
  method: HttpMethod
  path: string
  name?: string | null
  description?: string | null
  auth_required?: boolean
  resource_id?: string | null
  folder_id?: string | null
}

export interface UpdateEndpointPayload {
  method?: HttpMethod
  path?: string
  name?: string | null
  description?: string | null
  auth_required?: boolean
  resource_id?: string | null
  folder_id?: string | null
}
