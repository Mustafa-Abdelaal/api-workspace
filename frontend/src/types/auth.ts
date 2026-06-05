export interface User {
  id: string
  name: string
  email: string
  is_admin: boolean
  created_at: string
}

export interface AuthResponse {
  user: User
  token: string
}

export interface MeResponse {
  user: User
}
