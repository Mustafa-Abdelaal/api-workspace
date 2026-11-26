import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockVariableOverrides, resetMockPersonalVariables, setMockVariableOverrides } from '@/test/handlers'
import { variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import type { Endpoint } from '@/types/endpoint'
import type { EnvironmentVariable } from '@/types/variable'
import { loginFailureKey, useLoginSwitchStore } from '@/stores/loginSwitchStore'
import { useRefreshAuthToken, type LoginAutomationConfig } from './useRefreshAuthToken'

const API = 'http://localhost:8000/api'
const LOGIN_URL = 'https://api.example.com/login'

const loginEndpoint: Endpoint = {
  id: 'endpoint-login',
  project_id: 'proj-1',
  folder_id: null,
  order: 0,
  resource_id: null,
  request_schema_id: null,
  response_shape: 'single',
  response_wrapped: true,
  method: 'POST',
  path: LOGIN_URL,
  name: 'Login',
  description: null,
  auth_type: 'none',
  auth_config: null,
  query_params: null,
  headers: null,
  body: null,
  body_mode: null,
  path_params: null,
  is_local: false,
  source: null,
  created_at: '',
  updated_at: '',
}

function makeAuthConfig(overrides: Partial<LoginAutomationConfig> = {}): LoginAutomationConfig {
  return {
    login_endpoint_id: loginEndpoint.id,
    token_path: 'data.token',
    username: 'alice',
    password: 'secret',
    username_field: 'username',
    password_field: 'password',
    token_variable_key: 'token',
    ...overrides,
  }
}

function makeEnvVar(id: string, key: string, value: string): EnvironmentVariable {
  return { id, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

function mockEndpointList() {
  server.use(
    http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({ data: [loginEndpoint] })),
  )
}

/**
 * Renders the hook and waits for its underlying endpoint query to populate
 * before returning — the hook reads whatever is in the TanStack cache at call
 * time, so `refresh()` must not fire before that initial fetch settles
 * (unlike real usage, where the parent panel has already loaded the endpoint
 * list by the time the user can click "Refresh Token").
 */
async function renderReadyHook(authConfig: LoginAutomationConfig) {
  const rendered = renderHookWithProviders(() =>
    useRefreshAuthToken({ projectId: 'proj-1', environmentId: 'env-1', authConfig }),
  )

  await waitFor(() => {
    expect(rendered.queryClient.getQueryData(endpointListQueryKey('proj-1'))).toBeDefined()
  })

  return rendered
}

/** The override the login wrote: a login's token always goes to the person's own override (ADR 039 §4). */
function savedOverride(key: string) {
  return mockVariableOverrides.find((o) => o.project_id === 'proj-1' && o.key === key)
}

describe('useRefreshAuthToken', () => {
  beforeEach(() => {
    resetUIStore()
    resetMockPersonalVariables()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    mockEndpointList()
    server.use(
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string }
        return HttpResponse.json({ data: makeEnvVar('ev-new', body.key, body.value) }, { status: 201 })
      }),
    )
  })

  it('dispatches a JSON login POST built from the auth config alone — no example, no example headers/body', async () => {
    let capturedHeaders: Record<string, string> | null = null
    let capturedBody: unknown = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedHeaders = Object.fromEntries(request.headers.entries())
        capturedBody = await request.json()
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(capturedBody).toEqual({ username: 'alice', password: 'secret' })
    expect(capturedHeaders?.['content-type']).toBe('application/json')
    expect(capturedHeaders?.['accept']).toBe('application/json')
    await waitFor(() => expect(savedOverride('token')).toMatchObject({ value: 'abc123', environment_id: 'env-1' }))
    expect(result.current.error).toBeNull()
  })

  it('applies project default headers to the login request (audit F-A6)', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'X-Tenant-Id', value: 'acme', order: 0 },
        ] }),
      ),
      http.post(LOGIN_URL, () => HttpResponse.json({ data: { token: 'abc123' } })),
    )

    const rendered = await renderReadyHook(makeAuthConfig())
    await waitFor(() =>
      expect(rendered.queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )

    let capturedHeaders: Record<string, string> | null = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedHeaders = Object.fromEntries(request.headers.entries())
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    await act(async () => { await rendered.result.current.refresh() })

    expect(capturedHeaders?.['x-tenant-id']).toBe('acme')
  })

  it('lets its own Content-Type/Accept headers override a case-mismatched project default instead of merging (audit F-H1)', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/default-headers`, () =>
        HttpResponse.json({ data: [
          { id: 'dh1', project_id: 'proj-1', key: 'content-type', value: 'application/xml', order: 0 },
        ] }),
      ),
    )

    const rendered = await renderReadyHook(makeAuthConfig())
    await waitFor(() =>
      expect(rendered.queryClient.getQueryData(['projects', 'proj-1', 'default-headers'])).toBeDefined(),
    )

    let capturedContentType: string | null = null
    let contentTypeCount = 0
    server.use(
      http.post(LOGIN_URL, ({ request }) => {
        capturedContentType = request.headers.get('content-type')
        contentTypeCount = [...request.headers.keys()].filter((k) => k === 'content-type').length
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    await act(async () => { await rendered.result.current.refresh() })

    expect(capturedContentType).toBe('application/json')
    expect(contentTypeCount).toBe(1)
  })

  it("resolves the auth config's own username/password templates against env/project/global variables", async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'email', 'bob@example.com'), makeEnvVar('ev2', 'pw', 'p@ss')] }),
      ),
    )

    let capturedBody: unknown = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig({ username: '{{email}}', password: '{{pw}}' }))

    await act(async () => { await result.current.refresh() })

    expect(capturedBody).toEqual({ username: 'bob@example.com', password: 'p@ss' })
  })

  it('sends the username/password under the configured field names, not hardcoded username/password', async () => {
    let capturedBody: unknown = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    const { result } = await renderReadyHook(
      makeAuthConfig({ username_field: 'email', password_field: 'pass' }),
    )

    await act(async () => { await result.current.refresh() })

    expect(capturedBody).toEqual({ email: 'alice', pass: 'secret' })
  })

  it("sends the login's extra body fields next to the username and password, resolving their variables", async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'tenant', 'acme')] }),
      ),
    )
    let capturedBody: unknown = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig({
      username_field: 'email',
      extra_fields: [
        { key: 'device_name', value: 'postboy' },
        { key: ' tenant ', value: '{{tenant}}' },
        { key: '', value: 'ignored' },
      ],
    }))

    await act(async () => { await result.current.refresh() })

    expect(capturedBody).toEqual({ device_name: 'postboy', tenant: 'acme', email: 'alice', password: 'secret' })
  })

  it("extracts the token at token_path and writes it to your own override of token_variable_key, never the shared variable", async () => {
    let sharedWrites = 0
    server.use(
      http.post(LOGIN_URL, () => HttpResponse.json({ data: { user: { token: { access_token: 'nested-token' } } } })),
      http.post(`${API}/environments/env-1/variables`, () => { sharedWrites++; return HttpResponse.json({}, { status: 201 }) }),
    )

    const { result } = await renderReadyHook(
      makeAuthConfig({ token_path: 'data.user.token.access_token', token_variable_key: 'my_token' }),
    )

    let outcome: unknown = null
    await act(async () => { outcome = await result.current.refreshWithResult() })

    expect(outcome).toEqual({ ok: true })
    await waitFor(() => expect(savedOverride('my_token')).toMatchObject({ value: 'nested-token', environment_id: 'env-1' }))
    expect(sharedWrites).toBe(0)
  })

  it('logs in with your own override of a credential and saves the token in your override', async () => {
    setMockVariableOverrides('proj-1', [{ key: 'email', value: 'me@example.com' }])
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ data: { token: 'mine' } })))

    const rendered = await renderReadyHook(makeAuthConfig({ username: '{{email}}' }))
    await waitFor(() => expect(rendered.queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined())

    let outcome: unknown = null
    await act(async () => { outcome = await rendered.result.current.refreshWithResult() })

    expect(outcome).toEqual({ ok: true })
    await waitFor(() =>
      expect(mockVariableOverrides.find((o) => o.project_id === 'proj-1' && o.key === 'token')).toMatchObject({
        value: 'mine',
        environment_id: 'env-1',
      }),
    )
  })

  it('unwraps a `{{var}}`-form token_variable_key before upserting (audit F-A2/F-A5)', async () => {
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ data: { token: 'fresh-token' } })))

    const { result } = await renderReadyHook(makeAuthConfig({ token_variable_key: '{{apiToken}}' }))

    await act(async () => { await result.current.refresh() })

    // Without the unwrap this creates a variable literally named `{{apiToken}}`, which no
    // `{{apiToken}}` reference can ever resolve against.
    await waitFor(() => expect(savedOverride('apiToken')).toMatchObject({ value: 'fresh-token' }))
  })

  it('reports the token path as unresolved when it lands on an object, not "[object Object]" (audit F-V5)', async () => {
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ data: { token: { access_token: 'nested' } } })))
    let upsertCalled = false
    server.use(
      http.post(`${API}/environments/env-1/variables`, async () => {
        upsertCalled = true
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'token', 'x') }, { status: 201 })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig({ token_path: 'data.token' }))

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Path "data.token" not found in response')
    expect(upsertCalled).toBe(false)
  })

  it('sets an error and does not dispatch when no login endpoint is configured', async () => {
    const { result } = await renderReadyHook(makeAuthConfig({ login_endpoint_id: null }))

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Select a login endpoint first')
  })

  it('sets an error when no token_path is configured', async () => {
    const { result } = await renderReadyHook(makeAuthConfig({ token_path: '' }))

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Set a response token path first')
  })

  it('sets an error when the token path does not resolve in the response', async () => {
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ data: { nope: true } })))

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Path "data.token" not found in response')
  })

  it("records each attempt as the login's status for its environment: a failure, then a success clearing it", async () => {
    let fail = true
    server.use(http.post(LOGIN_URL, () => (fail
      ? HttpResponse.json({ message: 'bad creds' }, { status: 401 })
      : HttpResponse.json({ data: { token: 'abc123' } }))))
    const { result } = await renderReadyHook({ ...makeAuthConfig(), id: 'login-seller' })
    const key = loginFailureKey('login-seller', 'env-1')

    await act(async () => { await result.current.refresh() })
    expect(useLoginSwitchStore.getState().failures[key]).toBe('Login request failed (401): bad creds')

    fail = false
    await act(async () => { await result.current.refresh() })
    expect(useLoginSwitchStore.getState().failures).not.toHaveProperty(key)
  })

  it('sets an error when the login request itself fails', async () => {
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ message: 'bad creds' }, { status: 401 })))

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Login request failed (401): bad creds')
  })

  it('isPending is true while the request is in flight and false once settled', async () => {
    let resolveRequest!: (r: Response) => void
    server.use(
      http.post(LOGIN_URL, () => new Promise<Response>((resolve) => { resolveRequest = resolve })),
    )

    const { result } = await renderReadyHook(makeAuthConfig())

    let pendingRefresh!: Promise<boolean>
    act(() => { pendingRefresh = result.current.refresh() })
    await waitFor(() => expect(result.current.isPending).toBe(true))

    resolveRequest(HttpResponse.json({ data: { token: 'abc123' } }) as unknown as Response)
    await act(async () => { await pendingRefresh })

    expect(result.current.isPending).toBe(false)
  })
})
