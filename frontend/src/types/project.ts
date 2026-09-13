import type { EndpointAuthType } from '@/types/endpoint'

export type ProjectRole = 'owner' | 'backend' | 'frontend' | 'qa'

export interface Project {
  id: string
  name: string
  description: string | null
  base_url: string | null
  default_auth_type: EndpointAuthType
  default_auth_config: Record<string, string> | null
  is_verified: boolean
  my_role: ProjectRole | null
  member_count: number
  created_by?: string
  created_at: string
  updated_at: string
}

export interface ProjectDefaultHeader {
  id: string
  project_id: string
  key: string
  value: string
  order: number
  created_at: string
  updated_at: string
}

export interface AdminProject {
  id: string
  name: string
  is_verified: boolean
  created_by: { id: string; name: string; email: string } | null
  endpoint_count: number
  member_count: number
  folder_count: number
  environment_count: number
  dto_count: number
  created_at: string
}

export interface ProjectMember {
  id: string
  project_id: string
  user_id: string
  role: ProjectRole
  user: {
    id: string
    name: string
    email: string
    must_change_password: boolean
  }
  /** Only present for the project owner, and only while the member is still pending activation. */
  temp_password?: string
  created_at: string
  updated_at: string
}
