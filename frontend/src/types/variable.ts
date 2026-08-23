export interface ProjectVariable {
  id: string
  project_id: string
  key: string
  value: string | null
  created_at: string
  updated_at: string
}

export interface Environment {
  id: string
  project_id: string
  name: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface EnvironmentVariable {
  id: string
  environment_id: string
  key: string
  value: string | null
  created_at: string
  updated_at: string
}

export interface EnvironmentAuthConfig {
  id: string
  environment_id: string
  login_endpoint_id: string | null
  token_path: string | null
  username: string | null
  password: string | null
  username_field: string
  password_field: string
  token_variable_key: string
  created_at: string
  updated_at: string
}
