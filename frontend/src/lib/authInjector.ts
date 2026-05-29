export type AuthType = 'bearer' | 'basic' | 'api_key' | 'none'

export interface AuthConfig {
  type: AuthType
  /** Variable name holding the bearer token. Defaults to 'token'. */
  tokenVariable?: string
  /** Variable name holding the Basic auth username. Defaults to 'username'. */
  usernameVariable?: string
  /** Variable name holding the Basic auth password. Defaults to 'password'. */
  passwordVariable?: string
  /** Variable name holding the API key value. Defaults to 'api_key'. */
  keyVariable?: string
  /** Header name for API key injection. Defaults to 'X-API-Key'. */
  keyHeader?: string
}

/**
 * Returns an auth header object derived from the given config and resolved
 * variable scope. Returns an empty object when the auth type is 'none' or
 * the required variables are absent from the scope.
 */
export function buildAuthHeaders(
  config: AuthConfig,
  variables: Record<string, string>,
): Record<string, string> {
  switch (config.type) {
    case 'bearer': {
      const varKey = config.tokenVariable ?? 'token'
      const token = variables[varKey]
      if (!token) return {}
      return { Authorization: `Bearer ${token}` }
    }

    case 'basic': {
      const uKey = config.usernameVariable ?? 'username'
      const pKey = config.passwordVariable ?? 'password'
      const username = variables[uKey]
      const password = variables[pKey] ?? ''
      if (!username) return {}
      const encoded = btoa(`${username}:${password}`)
      return { Authorization: `Basic ${encoded}` }
    }

    case 'api_key': {
      const varKey = config.keyVariable ?? 'api_key'
      const value = variables[varKey]
      if (!value) return {}
      const header = config.keyHeader ?? 'X-API-Key'
      return { [header]: value }
    }

    case 'none':
    default:
      return {}
  }
}
