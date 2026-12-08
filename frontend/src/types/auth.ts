export interface User {
  id: string
  name: string
  email: string
  is_admin: boolean
  must_change_password: boolean
  /** False for an account made by its first iSupply sign-in. Absent on a session stored before it. */
  has_password?: boolean
  created_at: string
}

export interface AdminProjectMembership {
  id: string
  name: string
  role: string
  is_verified: boolean
}

export interface AdminUser extends User {
  projects: AdminProjectMembership[]
}

export interface AuthResponse {
  user: User
  token: string
  access_token: string
}

export interface MeResponse {
  user: User
}
