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
  /** The viewer's effective edit right — role default or the owner's per-member override (ADR 025). */
  my_can_edit: boolean
  member_count: number
  /** The official "Postboy API" project every account belongs to (view-only; admins edit). */
  is_official: boolean
  /** The display name of the account that owns the project (its creator; ownership never moves). */
  owner_name: string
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

export type IntegrationPushStatus = 'applied' | 'unchanged' | 'failed'

export interface IntegrationPushSummary {
  added: number
  changed: number
  removed: number
  unchanged: number
  /** Endpoints the push deleted and Workflow steps it detached (ADR 037 §5); missing on pushes
   *  stored before sync deleted. */
  deleted?: number
  detached_steps?: number
}

/** A Source Sync integration (ADR 027): a backend pushes its OpenAPI contract with `key` + a token. */
export interface ProjectIntegration {
  id: string
  project_id: string
  key: string
  token_last_four: string
  /** The plain token — present only in the create and rotate-token responses, never again. */
  token?: string
  last_synced_at: string | null
  /** The last push that wasn't a dry run (ADR 028 §5); all `null` before the first one. */
  last_status: IntegrationPushStatus | null
  /** `null` on a failed push. */
  last_summary: IntegrationPushSummary | null
  /** The push's `source` as sent, e.g. `{ sha, generator }`. */
  last_source: Record<string, string | null> | null
  /** Exception class and message of a failed push. */
  last_error: string | null
  created_at: string
  updated_at: string
}

/** A member's personal sync code (ADR 037 §2): pushes as that member, only to their local environment. */
export interface IntegrationUserToken {
  id: string
  project_integration_id: string
  user: { id: string; name: string; email: string }
  token_last_four: string
  /** The plain code — present only in the generate and rotate responses, never again. */
  token?: string
  last_used_at: string | null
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
  /** Effective edit right: `edit_override` when set, else the role's default. Always true for the owner. */
  can_edit: boolean
  /** The owner's per-member override; null means the role's default applies. */
  edit_override: boolean | null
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
