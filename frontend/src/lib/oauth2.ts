import { interpolate, unwrapVariableKey } from '@/lib/interpolation'
import type { AuthConfig } from '@/lib/authInjector'
import type { ExecutionRequest, ExecutionResponse } from '@/types/execution'

/** Where a fetched access token is written when the config names no variable (ADR 026 §1). */
export const DEFAULT_OAUTH2_TOKEN_VARIABLE = 'oauth2_access_token'

const UNRESOLVED_VAR_RE = /\{\{([^}]+)}}/g

/** The bare variable name the access token is stored under — a saved `{{name}}` is
 *  unwrapped, the same tolerance Login Token Automation's token key has. */
export function oauth2TokenVariable(config: Pick<AuthConfig, 'token_variable'>): string {
  return unwrapVariableKey(config.token_variable ?? '') || DEFAULT_OAUTH2_TOKEN_VARIABLE
}

/** Whether the config is a Client Credentials grant — the only grant Send and Workflow
 *  runs fetch a token for on their own (ADR 026 §3). A config saved without a
 *  `grant_type` is treated as Client Credentials. */
export function isClientCredentials(config: AuthConfig | null | undefined): config is AuthConfig {
  return config?.type === 'oauth2' && (config.grant_type ?? 'client_credentials') === 'client_credentials'
}

/** RFC 6749 §2.3.1: the client id and secret are form-encoded before they're joined
 *  and base64-encoded for the Basic header. Also keeps `btoa` to ASCII. */
function formEncode(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+')
}

export type TokenRequestResult =
  | { ok: true; request: ExecutionRequest }
  | { ok: false; error: string }

/**
 * The Client Credentials token request for `config`, resolved against `scopes` (first
 * scope wins): an `application/x-www-form-urlencoded` POST to the token URL, always with
 * `Accept: application/json` (ADR 026 §2). The client authenticates with an HTTP Basic
 * header by default, or with `client_id`/`client_secret` body fields.
 */
export function buildClientCredentialsTokenRequest(
  config: AuthConfig,
  scopes: Array<Record<string, string>>,
): TokenRequestResult {
  const tokenUrl = interpolate(config.token_url ?? '', scopes).trim()
  const clientId = interpolate(config.client_id ?? '', scopes).trim()
  const clientSecret = interpolate(config.client_secret ?? '', scopes)
  const scope = interpolate(config.scope ?? '', scopes).trim()

  if (!tokenUrl) return { ok: false, error: 'Set a token URL first' }
  if (!clientId) return { ok: false, error: 'Set a client ID first' }

  const unresolved = new Set<string>()
  for (const value of [tokenUrl, clientId, clientSecret, scope]) {
    for (const match of value.matchAll(UNRESOLVED_VAR_RE)) unresolved.add(match[1].trim())
  }
  if (unresolved.size > 0) {
    return { ok: false, error: `Unresolved variable: ${[...unresolved].map((k) => `{{${k}}}`).join(', ')}` }
  }

  const body: Array<[string, string]> = [['grant_type', 'client_credentials']]
  if (scope) body.push(['scope', scope])

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
  // A public client (no secret) always identifies itself in the body (ADR 026 §2).
  if ((config.client_auth ?? 'basic') === 'body' || !clientSecret) {
    body.push(['client_id', clientId])
    if (clientSecret) body.push(['client_secret', clientSecret])
  } else {
    headers.Authorization = `Basic ${btoa(`${formEncode(clientId)}:${formEncode(clientSecret)}`)}`
  }

  return {
    ok: true,
    request: {
      method: 'POST',
      url: tokenUrl,
      headers,
      body: body.map(([key, value]) => `${formEncode(key)}=${formEncode(value)}`).join('&'),
    },
  }
}

export type TokenResponseResult =
  | { ok: true; token: string }
  | { ok: false; error: string }

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * Reads `access_token` from a token response. A network error, a non-2xx status, a body
 * that isn't a JSON object or a missing `access_token` fails, with the provider's
 * `error`/`error_description` (RFC 6749 §5.2) when it sent them. `refresh_token` is
 * ignored (ADR 026 §2, §8).
 */
export function parseTokenResponse(response: ExecutionResponse): TokenResponseResult {
  if (response.status === 0) {
    return { ok: false, error: `Token request failed: ${response.statusText || 'network error'}` }
  }

  const json = parseJsonObject(response.body)

  if (response.status < 200 || response.status >= 300) {
    const code = typeof json?.error === 'string' ? json.error : null
    const description = typeof json?.error_description === 'string' ? json.error_description : null
    const detail = [code, description].filter(Boolean).join(': ')
    return { ok: false, error: `Token request failed (${response.status})${detail ? ` — ${detail}` : ''}` }
  }

  if (!json) return { ok: false, error: 'Token response is not JSON' }
  const token = json.access_token
  if (typeof token !== 'string' || !token) return { ok: false, error: 'Token response has no access_token' }
  return { ok: true, token }
}
