import { interpolate } from '@/lib/interpolation'
import type { EndpointAuthType } from '@/types/endpoint'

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
  /**
   * API key value: either a bare variable *name* (legacy, e.g. `api_key`) or a template
   * containing {{variable}} references — the field's own autocomplete inserts the latter.
   * Defaults to the variable named 'api_key'.
   */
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
      const raw = config.keyVariable ?? 'api_key'
      // The Key-variable field is a `VariableInput` with suggestions attached, so picking
      // from its own dropdown writes `{{apiKey}}` — accept that as well as the legacy bare
      // name, or the header is silently never sent (2026-08-17 audit F-A2).
      const value = raw.includes('{{') ? interpolate(raw, scopes) : variables[raw]
      if (!value) return {}
      const header = config.keyHeader ?? 'X-API-Key'
      return { [header]: value }
    }

    case 'none':
    default:
      return {}
  }
}

/**
 * Resolves an `EndpointAuthType`/`AuthConfig` pair (which may itself be `'inherit'`, meaning
 * "use the project's default auth") into concrete request headers — the exact
 * `hasAuthHeader`/`effectiveType`/`effectiveConfig`/`buildAuthHeaders` sequence
 * `useExecuteRequest.ts` already inlines for the single-request builder, extracted here so
 * scenario step dispatch (real run + dry run) can reuse it instead of reimplementing it.
 * Returns `{}` when an explicit `Authorization` header is already present, or when the
 * resolved type is `'none'`/`'inherit'`-with-no-project-default.
 */
export function resolveRequestAuthHeaders(
  authType: EndpointAuthType | null | undefined,
  authConfig: AuthConfig | null | undefined,
  projectDefaultAuthType: EndpointAuthType | null | undefined,
  projectDefaultAuthConfig: AuthConfig | null | undefined,
  hasExplicitAuthHeader: boolean,
  variables: Record<string, string>,
): Record<string, string> {
  if (hasExplicitAuthHeader) return {}

  const effectiveType = authType === 'inherit' ? (projectDefaultAuthType ?? 'none') : (authType ?? 'none')
  if (!effectiveType || effectiveType === 'none' || effectiveType === 'inherit') return {}

  const effectiveConfig = authType === 'inherit' ? projectDefaultAuthConfig : authConfig
  const config: AuthConfig = { ...(effectiveConfig ?? {}), type: effectiveType as AuthConfig['type'] }
  return buildAuthHeaders(config, variables)
}
