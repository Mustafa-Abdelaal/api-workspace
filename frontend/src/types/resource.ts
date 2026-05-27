export interface Resource {
  id: string
  project_id: string
  parent_id: string | null
  name: string
  description: string | null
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
