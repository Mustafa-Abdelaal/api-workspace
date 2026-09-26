import { interpolate } from '@/lib/interpolation'
import { oauth2TokenVariable } from '@/lib/oauth2'
import type { EndpointAuthType } from '@/types/endpoint'

export type AuthType = 'bearer' | 'basic' | 'api_key' | 'oauth2' | 'none'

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
  /** Header name for API key injection. Defaults to 'X-API-Key'. Used when `keyLocation` is 'header' (the default). */
  keyHeader?: string
  /** Where the API key is injected. Defaults to 'header'. */
  keyLocation?: 'header' | 'query'
  /** Query parameter name for API key injection. Defaults to 'api_key'. Used when `keyLocation` is 'query'. */
  keyParamName?: string
  /** Auth scheme prefix for a bearer or OAuth2 token (e.g. `Token`, `ApiKey`). Defaults to 'Bearer'. */
  scheme?: string
  // OAuth2 (ADR 026 §1) — snake_case, as the ADR's confirmed config shape names them.
  /** A config without it is Client Credentials. Authorization Code always uses PKCE (S256). */
  grant_type?: 'client_credentials' | 'authorization_code'
  /** Token endpoint. Supports {{variable}} syntax. */
  token_url?: string
  /** Authorize endpoint — Authorization Code only. Supports {{variable}} syntax. */
  auth_url?: string
  /** Supports {{variable}} syntax. */
  client_id?: string
  /** A literal or {{variable}}, like Basic's password (ADR 026 §4). */
  client_secret?: string
  /** How the client authenticates at the token endpoint. Defaults to 'basic' (an HTTP Basic header). */
  client_auth?: 'basic' | 'body'
  /** Space-separated. Supports {{variable}} syntax. */
  scope?: string
  /** Variable name the access token is written to (the user's personal override). Defaults to 'oauth2_access_token'. */
  token_variable?: string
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
      const scheme = config.scheme?.trim() || 'Bearer'
      if (config.token) {
        const token = interpolate(config.token, scopes)
        return token ? { Authorization: `${scheme} ${token}` } : {}
      }
      // Legacy: tokenVariable is a plain variable key name (no {{}} syntax)
      const varKey = config.tokenVariable ?? 'token'
      const token = variables[varKey]
      return token ? { Authorization: `${scheme} ${token}` } : {}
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
      // Query-param API keys are injected into the URL, not a header — see
      // `buildAuthQueryParams` (2026-08-17 audit F-A3).
      if (config.keyLocation === 'query') return {}
      const raw = config.keyVariable ?? 'api_key'
      // The Key-variable field is a `VariableInput` with suggestions attached, so picking
      // from its own dropdown writes `{{apiKey}}` — accept that as well as the legacy bare
      // name, or the header is silently never sent (2026-08-17 audit F-A2).
      const value = raw.includes('{{') ? interpolate(raw, scopes) : variables[raw]
      if (!value) return {}
      const header = config.keyHeader ?? 'X-API-Key'
      return { [header]: value }
    }

    case 'oauth2': {
      // The token was fetched before the request was built (ADR 026 §2) and stored under
      // `token_variable` — this only reads it, keeping header building synchronous.
      const token = variables[oauth2TokenVariable(config)]
      if (!token) return {}
      const scheme = config.scheme?.trim() || 'Bearer'
      return { Authorization: `${scheme} ${token}` }
    }

    case 'none':
    default:
      return {}
  }
}

/**
 * Returns the query-string params derived from the given config — the `api_key` /
 * `keyLocation: 'query'` counterpart to `buildAuthHeaders`, for APIs that take
 * `?api_key=...` rather than a header (2026-08-17 audit F-A3). Empty for every other
 * type/location, mirroring `buildAuthHeaders`'s `{}` convention.
 */
export function buildAuthQueryParams(
  config: AuthConfig,
  variables: Record<string, string>,
): Record<string, string> {
  if (config.type !== 'api_key' || config.keyLocation !== 'query') return {}
  const scopes = [variables]
  const raw = config.keyVariable ?? 'api_key'
  const value = raw.includes('{{') ? interpolate(raw, scopes) : variables[raw]
  if (!value) return {}
  const param = config.keyParamName ?? 'api_key'
  return { [param]: value }
}

/** Shared by `resolveRequestAuthHeaders`/`resolveRequestAuthQueryParams` — resolves
 * `'inherit'` against the project default and always forces `type` onto the resulting
 * config, so a config object missing `type` (e.g. a Postman-imported endpoint) still
 * resolves instead of silently falling through `buildAuthHeaders`'s `default: {}` branch
 * (2026-08-17 audit F-A8). Returns `null` when the resolved type is `'none'`/`'inherit'`
 * with no project default. */
export function resolveEffectiveAuthConfig(
  authType: EndpointAuthType | null | undefined,
  authConfig: AuthConfig | null | undefined,
  projectDefaultAuthType: EndpointAuthType | null | undefined,
  projectDefaultAuthConfig: AuthConfig | null | undefined,
): AuthConfig | null {
  const effectiveType = authType === 'inherit' ? (projectDefaultAuthType ?? 'none') : (authType ?? 'none')
  if (!effectiveType || effectiveType === 'none' || effectiveType === 'inherit') return null

  const effectiveConfig = authType === 'inherit' ? projectDefaultAuthConfig : authConfig
  return { ...(effectiveConfig ?? {}), type: effectiveType as AuthConfig['type'] }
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

  const config = resolveEffectiveAuthConfig(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
  if (!config) return {}
  return buildAuthHeaders(config, variables)
}

/**
 * Query-param counterpart to `resolveRequestAuthHeaders`, for `api_key` configs with
 * `keyLocation: 'query'` (2026-08-17 audit F-A3). No explicit-header suppression concept
 * applies here — a query-string credential doesn't collide with a header row.
 */
export function resolveRequestAuthQueryParams(
  authType: EndpointAuthType | null | undefined,
  authConfig: AuthConfig | null | undefined,
  projectDefaultAuthType: EndpointAuthType | null | undefined,
  projectDefaultAuthConfig: AuthConfig | null | undefined,
  variables: Record<string, string>,
): Record<string, string> {
  const config = resolveEffectiveAuthConfig(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
  if (!config) return {}
  return buildAuthQueryParams(config, variables)
}

/**
 * The header and query-param names the effective auth (after resolving `'inherit'`) writes
 * onto a request — names only, no values or variables needed. Lets code that reads a
 * recorded request back (History's Load into Run) tell an auth-injected credential apart
 * from a header or param the user actually authored.
 */
export function authInjectionKeys(
  authType: EndpointAuthType | null | undefined,
  authConfig: AuthConfig | null | undefined,
  projectDefaultAuthType: EndpointAuthType | null | undefined,
  projectDefaultAuthConfig: AuthConfig | null | undefined,
): { headers: string[]; query: string[] } {
  const config = resolveEffectiveAuthConfig(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig)
  if (!config) return { headers: [], query: [] }
  if (config.type === 'bearer' || config.type === 'basic' || config.type === 'oauth2') return { headers: ['Authorization'], query: [] }
  if (config.type === 'api_key') {
    return config.keyLocation === 'query'
      ? { headers: [], query: [config.keyParamName ?? 'api_key'] }
      : { headers: [config.keyHeader ?? 'X-API-Key'], query: [] }
  }
  return { headers: [], query: [] }
}
