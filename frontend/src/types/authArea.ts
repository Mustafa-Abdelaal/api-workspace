import type { EndpointAuthType } from './endpoint'

/** Any auth a login can send (ADR 039 §1); `inherit` is what endpoints use to reach a login. */
export type AuthLoginAuthType = Exclude<EndpointAuthType, 'inherit'>

/** One fixed body field of a login request: its JSON key and its value (may hold `{{variables}}`). */
export interface LoginExtraField {
  key: string
  value: string
}

/** `AuthLoginResource`: a login of an auth area, with its auth and its login automation (ADR 016's fields). */
export interface AuthLogin {
  id: string
  auth_area_id: string
  name: string
  position: number
  auth_type: AuthLoginAuthType
  auth_config: Record<string, string> | null
  login_endpoint_id: string | null
  /** `METHOD /path` of the login endpoint sync deleted (ADR 037 §5); `null` once another is picked. */
  login_endpoint_detached_from: string | null
  token_path: string | null
  username: string | null
  password: string | null
  username_field: string
  password_field: string
  /** Fixed body fields the login request sends besides the username and password; values may hold `{{variables}}`. */
  extra_fields: LoginExtraField[]
  token_variable_key: string
  /** How many Workflow steps are set to **Run as** this login; deleting it sends them back to the active login. */
  steps_using_count: number
  created_at: string
  updated_at: string
}

/** `AuthAreaResource`: an area with its folder and endpoint targets, its logins and the viewer's own
 *  active login (ADR 039 §1, §3). The default area (*Everything else*) has no targets. */
export interface AuthArea {
  id: string
  project_id: string
  name: string
  position: number
  is_default: boolean
  folder_ids: string[]
  endpoint_ids: string[]
  logins: AuthLogin[]
  /** The viewer's own active login; with no selection, the area's first login (`null` with none). */
  active_login_id: string | null
  created_at: string
  updated_at: string
}

export interface CreateAuthAreaPayload {
  name: string
  folder_ids?: string[]
  endpoint_ids?: string[]
}

export interface UpdateAuthAreaPayload {
  name?: string
  folder_ids?: string[]
  endpoint_ids?: string[]
}

/** A name, and optionally any other field a login has (a new login copies its area's first one). */
export type CreateAuthLoginPayload = { name: string } & Omit<UpdateAuthLoginPayload, 'name'>

export type UpdateAuthLoginPayload = Partial<{
  name: string
  auth_type: AuthLoginAuthType
  auth_config: Record<string, string> | null
  login_endpoint_id: string | null
  token_path: string | null
  username: string | null
  password: string | null
  username_field: string
  password_field: string
  extra_fields: LoginExtraField[] | null
  token_variable_key: string
}>
