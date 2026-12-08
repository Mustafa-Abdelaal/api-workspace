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
 *  runs fetch a token for without the user signing in (ADR 026 §3). A config saved
 *  without a `grant_type` is treated as Client Credentials. */
export function isClientCredentials(config: AuthConfig | null | undefined): config is AuthConfig {
  return config?.type === 'oauth2' && (config.grant_type ?? 'client_credentials') === 'client_credentials'
}

/** RFC 6749 §2.3.1: the client id and secret are form-encoded before they're joined
 *  and base64-encoded for the Basic header. Also keeps `btoa` to ASCII. */
function formEncode(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+')
}

/** Whether the config is an Authorization Code + PKCE grant: getting its token needs the
 *  user to sign in with the provider (ADR 026 §3, §5). */
export function isAuthorizationCode(config: AuthConfig | null | undefined): config is AuthConfig {
  return config?.type === 'oauth2' && config.grant_type === 'authorization_code'
}

export type TokenRequestResult =
  | { ok: true; request: ExecutionRequest }
  | { ok: false; error: string }

/** The config's client settings with every `{{variable}}` resolved. */
interface ResolvedClient {
  tokenUrl: string
  authUrl: string
  clientId: string
  clientSecret: string
  scope: string
}

type ResolvedClientResult = { ok: true; client: ResolvedClient } | { ok: false; error: string }

/** Resolves the config against `scopes` (first scope wins) and checks the fields the grant
 *  needs, so a flow that would fail at the token exchange fails before it starts. */
function resolveClient(config: AuthConfig, scopes: Array<Record<string, string>>): ResolvedClientResult {
  const needsAuthUrl = config.grant_type === 'authorization_code'
  const client: ResolvedClient = {
    tokenUrl: interpolate(config.token_url ?? '', scopes).trim(),
    authUrl: needsAuthUrl ? interpolate(config.auth_url ?? '', scopes).trim() : '',
    clientId: interpolate(config.client_id ?? '', scopes).trim(),
    clientSecret: interpolate(config.client_secret ?? '', scopes),
    scope: interpolate(config.scope ?? '', scopes).trim(),
  }

  if (needsAuthUrl && !client.authUrl) return { ok: false, error: 'Set an auth URL first' }
  if (!client.tokenUrl) return { ok: false, error: 'Set a token URL first' }
  if (!client.clientId) return { ok: false, error: 'Set a client ID first' }

  const unresolved = new Set<string>()
  for (const value of Object.values(client)) {
    for (const match of value.matchAll(UNRESOLVED_VAR_RE)) unresolved.add(match[1].trim())
  }
  if (unresolved.size > 0) {
    return { ok: false, error: `Unresolved variable: ${[...unresolved].map((k) => `{{${k}}}`).join(', ')}` }
  }
  return { ok: true, client }
}

/**
 * A token request to `client.tokenUrl`: an `application/x-www-form-urlencoded` POST of
 * `grant`, always with `Accept: application/json` (ADR 026 §2). The client authenticates
 * with an HTTP Basic header by default, or with `client_id`/`client_secret` body fields.
 */
function tokenRequest(
  client: ResolvedClient,
  clientAuth: AuthConfig['client_auth'],
  grant: Array<[string, string]>,
): ExecutionRequest {
  const body = [...grant]
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
  // A public client (no secret) always identifies itself in the body (ADR 026 §2).
  if ((clientAuth ?? 'basic') === 'body' || !client.clientSecret) {
    body.push(['client_id', client.clientId])
    if (client.clientSecret) body.push(['client_secret', client.clientSecret])
  } else {
    headers.Authorization = `Basic ${btoa(`${formEncode(client.clientId)}:${formEncode(client.clientSecret)}`)}`
  }

  return {
    method: 'POST',
    url: client.tokenUrl,
    headers,
    body: body.map(([key, value]) => `${formEncode(key)}=${formEncode(value)}`).join('&'),
  }
}

/** The Client Credentials token request for `config`, resolved against `scopes`. */
export function buildClientCredentialsTokenRequest(
  config: AuthConfig,
  scopes: Array<Record<string, string>>,
): TokenRequestResult {
  const resolved = resolveClient({ ...config, grant_type: 'client_credentials' }, scopes)
  if (!resolved.ok) return resolved

  const grant: Array<[string, string]> = [['grant_type', 'client_credentials']]
  if (resolved.client.scope) grant.push(['scope', resolved.client.scope])
  return { ok: true, request: tokenRequest(resolved.client, config.client_auth, grant) }
}

/** What one Authorization Code flow needs to open the sign-in page and redeem its code. */
export interface AuthorizationCodeFlow {
  /** The provider's authorize URL with the PKCE challenge, `state` and `redirect_uri`. */
  authorizationUrl: string
  state: string
  redirectUri: string
  /** Builds the code exchange once the provider redirects back with `code`. */
  tokenRequest: (code: string) => ExecutionRequest
}

export type AuthorizationCodeFlowResult =
  | { ok: true; flow: AuthorizationCodeFlow }
  | { ok: false; error: string }

/** URL-safe base64 without padding (RFC 7636 Appendix A). */
function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)))
}

/** A fresh PKCE `code_verifier`, its S256 `code_challenge` and a random `state` (RFC 7636). */
export async function createPkceSecrets(): Promise<{ codeVerifier: string; codeChallenge: string; state: string }> {
  const codeVerifier = randomToken()
  const state = randomToken()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier))
  return { codeVerifier, codeChallenge: base64Url(new Uint8Array(digest)), state }
}

/**
 * Starts an Authorization Code + PKCE flow for `config` (ADR 026 §5): a 32-byte random
 * `code_verifier` with its S256 `code_challenge`, and a random `state`. The verifier lives
 * only in the returned closure, for the life of this one flow.
 */
export async function beginAuthorizationCodeFlow(
  config: AuthConfig,
  scopes: Array<Record<string, string>>,
  redirectUri: string,
): Promise<AuthorizationCodeFlowResult> {
  const resolved = resolveClient({ ...config, grant_type: 'authorization_code' }, scopes)
  if (!resolved.ok) return resolved
  const { client } = resolved

  let url: URL
  try {
    url = new URL(client.authUrl)
  } catch {
    return { ok: false, error: `Auth URL is not a valid URL: ${client.authUrl}` }
  }
  // The URL is opened in a window of the app's own origin — a `javascript:` or `data:`
  // URL saved by any project editor would run there, next to every viewer's session.
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, error: 'Auth URL must start with http:// or https://' }
  }

  const { codeVerifier, codeChallenge, state } = await createPkceSecrets()

  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', client.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  if (client.scope) url.searchParams.set('scope', client.scope)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')

  return {
    ok: true,
    flow: {
      authorizationUrl: url.toString(),
      state,
      redirectUri,
      tokenRequest: (code) => tokenRequest(client, config.client_auth, [
        ['grant_type', 'authorization_code'],
        ['code', code],
        ['redirect_uri', redirectUri],
        ['code_verifier', codeVerifier],
      ]),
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
