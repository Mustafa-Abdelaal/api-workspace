import type { EndpointAuthType } from '@/types/endpoint'

export type ProjectRole = 'owner' | 'backend' | 'frontend' | 'qa'

export interface Project {
  id: string
  name: string
  description: string | null
  base_url: string | null
  default_auth_type: EndpointAuthType
  default_auth_config: Record<string, string> | null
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

export interface ProjectMember {
  id: string
  project_id: string
  user_id: string
  role: ProjectRole
  user: {
    id: string
    name: string
    email: string
  }
  created_at: string
  updated_at: string
}
