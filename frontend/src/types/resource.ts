export interface Resource {
  id: string
  project_id: string
  parent_id: string | null
  name: string
  description: string | null
  /** Set on Resources an OpenAPI import created (ADR 028 §6); `null` on hand-made ones. */
  source: { key: string } | null
  created_at: string
  updated_at: string
}

export interface CreateResourcePayload {
  name: string
  description?: string | null
  parent_id?: string | null
}

export interface UpdateResourcePayload {
  name?: string
  description?: string | null
  parent_id?: string | null
}

export interface ResourceUsageEndpoint {
  id: string
  name: string | null
  method: string
  path: string
}

export interface ResourceUsageChild {
  id: string
  name: string
}

export interface ResourceUsageNestedField {
  field_name: string
  /** `endpoint`: a response key the endpoint returns beside its Resource (ResourceService::getUsages). */
  parent_type: 'dto' | 'resource' | 'endpoint'
  parent_id: string
  parent_name: string
}

export interface ResourceUsages {
  children: ResourceUsageChild[]
  endpoints: ResourceUsageEndpoint[]
  nested_in_fields: ResourceUsageNestedField[]
}
