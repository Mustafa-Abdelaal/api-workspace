import { describe, expect, it } from 'vitest'
import {
  beginAuthorizationCodeFlow,
  buildClientCredentialsTokenRequest,
  isAuthorizationCode,
  isClientCredentials,
  oauth2TokenVariable,
  parseTokenResponse,
} from './oauth2'
import type { AuthConfig } from './authInjector'
import type { ExecutionResponse } from '@/types/execution'

const BASE: AuthConfig = {
  type: 'oauth2',
  grant_type: 'client_credentials',
  token_url: '{{auth_host}}/oauth/token',
  client_id: 'app-client',
  client_secret: '{{client_secret}}',
}
const SCOPES: Array<Record<string, string>> = [{ client_secret: 's3cr3t' }, { auth_host: 'https://auth.test' }]

function response(overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return { status: 200, statusText: 'OK', headers: {}, body: '', durationMs: 5, ...overrides }
}

describe('buildClientCredentialsTokenRequest', () => {
  it('posts a form-encoded grant with the client in an HTTP Basic header by default', () => {
    const result = buildClientCredentialsTokenRequest({ ...BASE, scope: 'read write' }, SCOPES)

    expect(result).toEqual({
      ok: true,
      request: {
        method: 'POST',
        url: 'https://auth.test/oauth/token',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          Authorization: `Basic ${btoa('app-client:s3cr3t')}`,
        },
        body: 'grant_type=client_credentials&scope=read+write',
      },
    })
  })

  it('form-encodes the client id and secret before base64 (RFC 6749 §2.3.1)', () => {
    const result = buildClientCredentialsTokenRequest({ ...BASE, client_secret: 'a:b&c' }, SCOPES)
    expect(result.ok && result.request.headers.Authorization).toBe(`Basic ${btoa('app-client:a%3Ab%26c')}`)
  })

  it('sends client_id and client_secret in the body with client_auth: body', () => {
    const result = buildClientCredentialsTokenRequest({ ...BASE, client_auth: 'body' }, SCOPES)

    expect(result.ok && result.request.headers.Authorization).toBeUndefined()
    expect(result.ok && result.request.body).toBe('grant_type=client_credentials&client_id=app-client&client_secret=s3cr3t')
  })

  it('sends a public client (no secret) as client_id in the body, whichever client_auth is set', () => {
    for (const clientAuth of ['basic', 'body'] as const) {
      const result = buildClientCredentialsTokenRequest({ ...BASE, client_auth: clientAuth, client_secret: undefined }, SCOPES)
      expect(result.ok && result.request.headers.Authorization).toBeUndefined()
      expect(result.ok && result.request.body).toBe('grant_type=client_credentials&client_id=app-client')
    }
  })

  it('fails before dispatch on a missing token URL or client ID, or an unresolved variable', () => {
    expect(buildClientCredentialsTokenRequest({ ...BASE, token_url: '' }, SCOPES)).toEqual({ ok: false, error: 'Set a token URL first' })
    expect(buildClientCredentialsTokenRequest({ ...BASE, client_id: ' ' }, SCOPES)).toEqual({ ok: false, error: 'Set a client ID first' })
    expect(buildClientCredentialsTokenRequest(BASE, [{ auth_host: 'https://auth.test' }])).toEqual({
      ok: false,
      error: 'Unresolved variable: {{client_secret}}',
    })
  })
})

describe('parseTokenResponse', () => {
  it('reads access_token from a JSON body', () => {
    expect(parseTokenResponse(response({ body: '{"access_token":"at-1","token_type":"Bearer","refresh_token":"rt"}' })))
      .toEqual({ ok: true, token: 'at-1' })
  })

  it("reports the status and the provider's error and error_description", () => {
    expect(parseTokenResponse(response({ status: 401, body: '{"error":"invalid_client","error_description":"Bad secret"}' })))
      .toEqual({ ok: false, error: 'Token request failed (401) — invalid_client: Bad secret' })
    expect(parseTokenResponse(response({ status: 500, body: 'oops' })))
      .toEqual({ ok: false, error: 'Token request failed (500)' })
  })

  it('fails on a network error, a non-JSON body or a missing access_token', () => {
    expect(parseTokenResponse(response({ status: 0, statusText: 'Failed to fetch' })))
      .toEqual({ ok: false, error: 'Token request failed: Failed to fetch' })
    expect(parseTokenResponse(response({ body: 'access_token=at-1' })))
      .toEqual({ ok: false, error: 'Token response is not JSON' })
    expect(parseTokenResponse(response({ body: '{"token":"at-1"}' })))
      .toEqual({ ok: false, error: 'Token response has no access_token' })
  })
})

describe('oauth2TokenVariable / isClientCredentials', () => {
  it('defaults the token variable and unwraps a saved {{name}}', () => {
    expect(oauth2TokenVariable({})).toBe('oauth2_access_token')
    expect(oauth2TokenVariable({ token_variable: ' {{svc}} ' })).toBe('svc')
  })

  it('treats a config with no grant_type as Client Credentials', () => {
    expect(isClientCredentials({ type: 'oauth2' })).toBe(true)
    expect(isClientCredentials({ type: 'oauth2', grant_type: 'authorization_code' })).toBe(false)
    expect(isClientCredentials({ type: 'bearer' })).toBe(false)
    expect(isClientCredentials(null)).toBe(false)
  })
})

describe('beginAuthorizationCodeFlow', () => {
  const AUTH_CODE: AuthConfig = {
    type: 'oauth2',
    grant_type: 'authorization_code',
    auth_url: '{{auth_host}}/authorize?audience=api',
    token_url: '{{auth_host}}/oauth/token',
    client_id: 'app-client',
    scope: 'openid profile',
  }
  const REDIRECT = 'https://app.test/oauth2/callback'

  it('builds the authorize URL with an S256 challenge, a random state and the redirect URI', async () => {
    const result = await beginAuthorizationCodeFlow(AUTH_CODE, SCOPES, REDIRECT)
    if (!result.ok) throw new Error(result.error)
    const url = new URL(result.flow.authorizationUrl)

    expect(url.origin + url.pathname).toBe('https://auth.test/authorize')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      audience: 'api',
      response_type: 'code',
      client_id: 'app-client',
      redirect_uri: REDIRECT,
      scope: 'openid profile',
      state: result.flow.state,
      code_challenge_method: 'S256',
    })
    expect(result.flow.state).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it("redeems the code with the verifier behind the challenge, as a public client when there's no secret", async () => {
    const result = await beginAuthorizationCodeFlow(AUTH_CODE, SCOPES, REDIRECT)
    if (!result.ok) throw new Error(result.error)
    const request = result.flow.tokenRequest('the-code')
    const form = new URLSearchParams(request.body ?? '')

    expect(request).toMatchObject({ method: 'POST', url: 'https://auth.test/oauth/token' })
    expect(request.headers.Authorization).toBeUndefined()
    expect([...form.keys()]).toEqual(['grant_type', 'code', 'redirect_uri', 'code_verifier', 'client_id'])
    expect(form.get('grant_type')).toBe('authorization_code')
    expect(form.get('code')).toBe('the-code')
    expect(form.get('redirect_uri')).toBe(REDIRECT)

    const verifier = form.get('code_verifier')!
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(new URL(result.flow.authorizationUrl).searchParams.get('code_challenge')).toBe(challenge)
  })

  it('authenticates a confidential client the same way Client Credentials does', async () => {
    const result = await beginAuthorizationCodeFlow({ ...AUTH_CODE, client_secret: '{{client_secret}}' }, SCOPES, REDIRECT)
    if (!result.ok) throw new Error(result.error)
    expect(result.flow.tokenRequest('c').headers.Authorization).toBe(`Basic ${btoa('app-client:s3cr3t')}`)
  })

  it('fails before any sign-in when the auth URL is missing, invalid or unresolved', async () => {
    await expect(beginAuthorizationCodeFlow({ ...AUTH_CODE, auth_url: '' }, SCOPES, REDIRECT))
      .resolves.toEqual({ ok: false, error: 'Set an auth URL first' })
    await expect(beginAuthorizationCodeFlow({ ...AUTH_CODE, auth_url: 'not a url' }, SCOPES, REDIRECT))
      .resolves.toEqual({ ok: false, error: 'Auth URL is not a valid URL: not a url' })
    await expect(beginAuthorizationCodeFlow({ ...AUTH_CODE, auth_url: '{{idp}}/authorize' }, SCOPES, REDIRECT))
      .resolves.toEqual({ ok: false, error: 'Unresolved variable: {{idp}}' })
  })

  it('refuses an auth URL that is not http(s) — it would run in the app’s own origin', async () => {
    for (const authUrl of ["javascript:alert(document.cookie)//", 'data:text/html,<script>1</script>', '{{evil}}']) {
      await expect(beginAuthorizationCodeFlow({ ...AUTH_CODE, auth_url: authUrl }, [{ evil: 'javascript:alert(1)//' }, ...SCOPES], REDIRECT))
        .resolves.toEqual({ ok: false, error: 'Auth URL must start with http:// or https://' })
    }
  })

  it('isAuthorizationCode tells the grants apart', () => {
    expect(isAuthorizationCode(AUTH_CODE)).toBe(true)
    expect(isAuthorizationCode(BASE)).toBe(false)
    expect(isClientCredentials(AUTH_CODE)).toBe(false)
  })
})
