export interface DTOConsumerEndpoint {
  id: string
  name: string | null
  method: string
  path: string
}

export interface RequestDTO {
  id: string
  endpoint_id: string
  description: string | null
  used_by_count: number | null
  used_by: DTOConsumerEndpoint[] | null
  created_at: string
  updated_at: string
}

export interface ProjectDTOListItem {
  id: string
  endpoint_id: string
  description: string | null
  endpoint: {
    name: string | null
    method: string
    path: string
  }
  used_by_count: number | null
  used_by: DTOConsumerEndpoint[] | null
}

export interface CreateDTOPayload {
  description?: string | null
}

export interface UpdateDTOPayload {
  description?: string | null
}
