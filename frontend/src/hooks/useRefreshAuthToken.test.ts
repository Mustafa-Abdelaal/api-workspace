import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { resetUIStore } from '@/lib/store'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { exampleListQueryKey } from '@/features/examples/queries/useExampleMutations'
import type { Endpoint } from '@/types/endpoint'
import type { EndpointExample } from '@/types/example'
import type { EnvironmentAuthConfig, EnvironmentVariable } from '@/types/variable'
import { useRefreshAuthToken } from './useRefreshAuthToken'

const API = 'http://localhost:8000/api'
const LOGIN_URL = 'https://api.example.com/login'

const loginEndpoint: Endpoint = {
  id: 'endpoint-login',
  project_id: 'proj-1',
  folder_id: null,
  order: 0,
  resource_id: null,
  request_schema_id: null,
  method: 'POST',
  path: LOGIN_URL,
  name: 'Login',
  description: null,
  auth_type: 'none',
  auth_config: null,
  query_params: null,
  created_at: '',
  updated_at: '',
}

function makeExample(overrides: Partial<EndpointExample> = {}): EndpointExample {
  return {
    id: 'example-1',
    endpoint_id: loginEndpoint.id,
    name: 'Default',
    request_method: 'POST',
    request_url: null,
    request_headers: { 'Content-Type': 'application/json' },
    request_query_params: null,
    request_body: { username: '{{username}}', password: '{{password}}' },
    response_status_code: 200,
    response_body: null,
    order: 0,
    created_at: '',
    updated_at: '',
    ...overrides,
  }
}

function makeAuthConfig(overrides: Partial<EnvironmentAuthConfig> = {}): EnvironmentAuthConfig {
  return {
    id: 'auth-cfg-1',
    environment_id: 'env-1',
    login_endpoint_id: loginEndpoint.id,
    token_path: 'data.token',
    username: 'alice',
    password: 'secret',
    token_variable_key: 'access_token',
    created_at: '',
    updated_at: '',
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

function mockExamples(examples: EndpointExample[]) {
  server.use(
    http.get(`${API}/endpoints/${loginEndpoint.id}/examples`, () => HttpResponse.json({ data: examples })),
  )
}

/**
 * Renders the hook and waits for its underlying endpoint/example queries to
 * populate before returning — the hook reads whatever is in the TanStack
 * cache at call time, so `refresh()` must not fire before that initial fetch
 * settles (unlike real usage, where the parent panel has already loaded the
 * endpoint list by the time the user can click "Refresh Token").
 */
async function renderReadyHook(authConfig: EnvironmentAuthConfig) {
  const rendered = renderHookWithProviders(() =>
    useRefreshAuthToken({ projectId: 'proj-1', environmentId: 'env-1', authConfig }),
  )

  await waitFor(() => {
    expect(rendered.queryClient.getQueryData(endpointListQueryKey('proj-1'))).toBeDefined()
  })
  if (authConfig.login_endpoint_id) {
    await waitFor(() => {
      expect(rendered.queryClient.getQueryData(exampleListQueryKey(authConfig.login_endpoint_id!))).toBeDefined()
    })
  }

  return rendered
}

describe('useRefreshAuthToken', () => {
  beforeEach(() => {
    resetUIStore()
    mockEndpointList()
    mockExamples([makeExample()])
    server.use(
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string }
        return HttpResponse.json({ data: makeEnvVar('ev-new', body.key, body.value) }, { status: 201 })
      }),
    )
  })

  it('dispatches the login endpoint request with the override username/password beating an env variable of the same name', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'username', 'should-not-be-used')] }),
      ),
    )

    let capturedBody: unknown = null
    let capturedUpsert: unknown = null
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedUpsert = await request.json()
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'access_token', 'abc123') }, { status: 201 })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(capturedBody).toEqual({ username: 'alice', password: 'secret' })
    await waitFor(() => expect(capturedUpsert).toEqual({ key: 'access_token', value: 'abc123' }))
    expect(result.current.error).toBeNull()
  })

  it('extracts the token at token_path and writes it to token_variable_key', async () => {
    server.use(
      http.post(LOGIN_URL, () => HttpResponse.json({ data: { user: { token: { access_token: 'nested-token' } } } })),
    )
    let capturedUpsert: unknown = null
    server.use(
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedUpsert = await request.json()
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'my_token', 'nested-token') }, { status: 201 })
      }),
    )

    const { result } = await renderReadyHook(
      makeAuthConfig({ token_path: 'data.user.token.access_token', token_variable_key: 'my_token' }),
    )

    await act(async () => { await result.current.refresh() })

    await waitFor(() => expect(capturedUpsert).toEqual({ key: 'my_token', value: 'nested-token' }))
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

  it('sets an error when the login request itself fails', async () => {
    server.use(http.post(LOGIN_URL, () => HttpResponse.json({ message: 'bad creds' }, { status: 401 })))

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(result.current.error).toBe('Login request failed (401)')
  })

  it('falls back to the endpoint method/path with no body when no saved example exists', async () => {
    mockExamples([])
    let sawRequest = false
    server.use(
      http.post(LOGIN_URL, async ({ request }) => {
        sawRequest = true
        expect(await request.text()).toBe('')
        return HttpResponse.json({ data: { token: 'abc123' } })
      }),
    )

    const { result } = await renderReadyHook(makeAuthConfig())

    await act(async () => { await result.current.refresh() })

    expect(sawRequest).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('isPending is true while the request is in flight and false once settled', async () => {
    let resolveRequest!: (r: Response) => void
    server.use(
      http.post(LOGIN_URL, () => new Promise<Response>((resolve) => { resolveRequest = resolve })),
    )

    const { result } = await renderReadyHook(makeAuthConfig())

    let pendingRefresh!: Promise<void>
    act(() => { pendingRefresh = result.current.refresh() })
    await waitFor(() => expect(result.current.isPending).toBe(true))

    resolveRequest(HttpResponse.json({ data: { token: 'abc123' } }) as unknown as Response)
    await act(async () => { await pendingRefresh })

    expect(result.current.isPending).toBe(false)
  })
})
