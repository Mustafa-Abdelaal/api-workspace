import { interpolate } from '@/lib/interpolation'

export type AuthType = 'bearer' | 'basic' | 'api_key' | 'none'

export interface AuthConfig {
  type: AuthType
  /**
   * Bearer token value. Supports {{variable}} syntax.
   * Takes precedence over the legacy `tokenVariable` field.
   */
  token?: string
  /** @deprecated Use `token` with {{variable}} syntax instead. */
  tokenVariable?: string
  /**
   * Basic auth username value. Supports {{variable}} syntax.
   * Takes precedence over the legacy `usernameVariable` field.
   */
  username?: string
  /** @deprecated Use `username` with {{variable}} syntax instead. */
  usernameVariable?: string
  /**
   * Basic auth password value. Supports {{variable}} syntax.
   * Takes precedence over the legacy `passwordVariable` field.
   */
  password?: string
  /** @deprecated Use `password` with {{variable}} syntax instead. */
  passwordVariable?: string
  /** Variable name holding the API key value. Defaults to 'api_key'. */
  keyVariable?: string
  /** Header name for API key injection. Defaults to 'X-API-Key'. */
  keyHeader?: string
}

/** Migrate a legacy variable-name config to the new literal/{{var}} model for display. */
export function migrateAuthConfig(config: AuthConfig | null | undefined, authType: AuthType): AuthConfig {
  const base = config ?? { type: authType }
  return {
    ...base,
    // Bearer: if only legacy tokenVariable is set, seed the new token field
    token: base.token ?? (base.tokenVariable ? `{{${base.tokenVariable}}}` : undefined),
    // Basic: seed new username/password fields from legacy variable-name fields
    username: base.username ?? (base.usernameVariable ? `{{${base.usernameVariable}}}` : undefined),
    password: base.password ?? (base.passwordVariable ? `{{${base.passwordVariable}}}` : undefined),
  }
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
  const scopes = [variables]

  switch (config.type) {
    case 'bearer': {
      if (config.token) {
        const token = interpolate(config.token, scopes)
        return token ? { Authorization: `Bearer ${token}` } : {}
      }
      // Legacy: tokenVariable is a plain variable key name (no {{}} syntax)
      const varKey = config.tokenVariable ?? 'token'
      const token = variables[varKey]
      return token ? { Authorization: `Bearer ${token}` } : {}
    }

    case 'basic': {
      if (config.username) {
        const username = interpolate(config.username, scopes)
        const password = config.password ? interpolate(config.password, scopes) : ''
        if (!username) return {}
        return { Authorization: `Basic ${btoa(`${username}:${password}`)}` }
      }
      // Legacy: variable name lookup
      const uKey = config.usernameVariable ?? 'username'
      const pKey = config.passwordVariable ?? 'password'
      const username = variables[uKey]
      const password = variables[pKey] ?? ''
      if (!username) return {}
      return { Authorization: `Basic ${btoa(`${username}:${password}`)}` }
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
