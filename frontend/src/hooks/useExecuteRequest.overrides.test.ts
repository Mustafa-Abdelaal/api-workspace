import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { resetJournalStore } from '@/stores/journalStore'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'
import { globalVariableQueryKey, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import {
  mockUser,
  mockGlobalVariables,
  mockVariableOverrides,
  setMockGlobalVariables,
  setMockVariableOverrides,
  authAreasHandler,
  makeAuthArea,
  makeAuthLogin,
} from '@/test/handlers'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import type { EnvironmentVariable } from '@/types/variable'
import { useExecuteRequest } from './useExecuteRequest'

// Personal Variable Overrides: every resolver checks the signed-in user's own override
// for a key before the shared environment/project value, and never publishes the
// user's values back into shared scopes.

const TAB_ID = 'tab-overrides'
const API = 'http://localhost:8000/api'
const TARGET = 'https://api.example.com/whoami'

function makeEnvVar(key: string, value: string): EnvironmentVariable {
  return { id: `ev-${key}`, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

function seedDraft(url: string) {
  useUIStore.setState({
    requestDrafts: { [TAB_ID]: { method: 'GET', url, headers: [], body: '' } },
  })
}

function useProjectEnvironment(envVars: EnvironmentVariable[]) {
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () =>
      HttpResponse.json({ data: [{ id: 'env-1', project_id: 'proj-1', name: 'Staging', is_active: true, created_at: '', updated_at: '' }] }),
    ),
    http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: envVars })),
  )
  useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
}

function captureTarget() {
  const captured: { url: string | null; auth: string | null } = { url: null, auth: null }
  server.use(
    http.get(`${TARGET}/:rest*`, ({ request }) => {
      captured.url = request.url
      captured.auth = request.headers.get('Authorization')
      return HttpResponse.json({ ok: true })
    }),
  )
  return captured
}

async function renderReady(options: Parameters<typeof useExecuteRequest>[1] = { projectId: 'proj-1' }) {
  const rendered = renderHookWithProviders(() => useExecuteRequest(TAB_ID, options))
  const { queryClient } = rendered
  await waitFor(() => {
    expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined()
    expect(queryClient.getQueryData(variableOverrideQueryKey('proj-1'))).toBeDefined()
    expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined()
    expect(queryClient.getQueryData(authAreasQueryKey('proj-1'))).toBeDefined()
  })
  return rendered
}

describe('useExecuteRequest — personal variable overrides', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it("resolves the user's override ahead of the shared environment value", async () => {
    useProjectEnvironment([makeEnvVar('username', 'shared-user')])
    setMockVariableOverrides('proj-1', [{ key: 'username', value: 'my-user' }])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await waitFor(() => expect(result.current.buildRequestPreview()?.request.url).toBe(`${TARGET}/my-user`))
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/my-user`)
  })

  it("resolves the active environment's own override ahead of an all-environments one", async () => {
    useProjectEnvironment([makeEnvVar('username', 'shared-user')])
    setMockVariableOverrides('proj-1', [
      { key: 'username', value: 'everywhere-user' },
      { key: 'username', value: 'staging-user', environment_id: 'env-1' },
    ])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await waitFor(() => expect(result.current.buildRequestPreview()?.request.url).toBe(`${TARGET}/staging-user`))
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/staging-user`)
  })

  it("ignores an override saved for another environment", async () => {
    useProjectEnvironment([makeEnvVar('username', 'shared-user')])
    setMockVariableOverrides('proj-1', [{ key: 'username', value: 'production-user', environment_id: 'env-2' }])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/shared-user`)
  })

  it('falls through to the shared value while the override is still blank', async () => {
    useProjectEnvironment([makeEnvVar('username', 'shared-user')])
    setMockVariableOverrides('proj-1', [{ key: 'username', value: null }])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/shared-user`)
  })

  it("ignores another project's overrides", async () => {
    useProjectEnvironment([makeEnvVar('username', 'shared-user')])
    setMockVariableOverrides('proj-2', [{ key: 'username', value: 'other-project-user' }])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/shared-user`)
  })

  it('still lets a session override win over a personal override', async () => {
    useProjectEnvironment([])
    setMockVariableOverrides('proj-1', [{ key: 'username', value: 'my-user' }])
    useUIStore.setState({ sessionOverrides: { username: 'session-user' } })
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/session-user`)
  })

  it('resolves account-stored global variables when no other scope defines the key', async () => {
    useProjectEnvironment([])
    setMockGlobalVariables([{ key: 'username', value: 'global-user' }])
    const captured = captureTarget()
    seedDraft(`${TARGET}/{{username}}`)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(captured.url).toBe(`${TARGET}/global-user`)
  })

  it('writes an env-scope chain-rule extraction into the override when the key is overridden, not the shared row', async () => {
    let sharedWrites = 0
    useProjectEnvironment([makeEnvVar('token', 'shared-token')])
    setMockVariableOverrides('proj-1', [{ key: 'token', value: 'my-old-token' }])
    server.use(
      http.get(TARGET, () => HttpResponse.json({ access_token: 'my-new-token' })),
      http.post(`${API}/environments/env-1/variables`, () => { sharedWrites++; return HttpResponse.json({}, { status: 201 }) }),
      http.put(`${API}/environment-variables/:id`, () => { sharedWrites++; return HttpResponse.json({}) }),
    )
    seedDraft(TARGET)
    useUIStore.setState({
      chainRules: { [TAB_ID]: [{ id: 'r1', jsonPath: 'access_token', variableKey: 'token', scope: 'env' }] },
    })

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    await waitFor(() => expect(mockVariableOverrides.find((o) => o.key === 'token')?.value).toBe('my-new-token'))
    expect(sharedWrites).toBe(0)
  })

  it("writes a chain-rule extraction into the active environment's own override, leaving the all-environments one", async () => {
    useProjectEnvironment([makeEnvVar('token', 'shared-token')])
    setMockVariableOverrides('proj-1', [
      { key: 'token', value: 'everywhere-token' },
      { key: 'token', value: 'staging-old-token', environment_id: 'env-1' },
    ])
    server.use(http.get(TARGET, () => HttpResponse.json({ access_token: 'staging-new-token' })))
    seedDraft(TARGET)
    useUIStore.setState({
      chainRules: { [TAB_ID]: [{ id: 'r1', jsonPath: 'access_token', variableKey: 'token', scope: 'env' }] },
    })

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    await waitFor(() =>
      expect(mockVariableOverrides.find((o) => o.environment_id === 'env-1')?.value).toBe('staging-new-token'),
    )
    expect(mockVariableOverrides.find((o) => o.environment_id === null)?.value).toBe('everywhere-token')
  })

  it('writes a global-scope chain-rule extraction to the account', async () => {
    useProjectEnvironment([])
    server.use(http.get(TARGET, () => HttpResponse.json({ id: '42' })))
    seedDraft(TARGET)
    useUIStore.setState({
      chainRules: { [TAB_ID]: [{ id: 'r1', jsonPath: 'id', variableKey: 'last_id', scope: 'global' }] },
    })

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    await waitFor(() =>
      expect(mockGlobalVariables.map(({ key, value }) => ({ key, value }))).toEqual([{ key: 'last_id', value: '42' }]),
    )
  })

  it('stores the governing environment when one is selected', async () => {
    useProjectEnvironment([])
    captureTarget()
    seedDraft(TARGET)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(useExecutionStore.getState().tabs[TAB_ID].sentEnvironment).toEqual({ id: 'env-1', name: 'Staging' })
  })

  it('stores null sentEnvironment when no environment is selected', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    captureTarget()
    seedDraft(TARGET)

    const { result } = await renderReady()
    await act(async () => { await result.current.execute() })

    expect(useExecutionStore.getState().tabs[TAB_ID].sentEnvironment).toBeNull()
  })

  describe('Login Token Automation with personal credentials', () => {
    const LOGIN_URL = 'https://api.example.com/login'

    function mockLoginAutomation(credentials: { username: string; password: string }) {
      server.use(
        http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({
          data: [{
            id: 'endpoint-login', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null,
            request_schema_id: null, method: 'POST', path: LOGIN_URL, name: 'Login', description: null,
            auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null,
            body_mode: null, path_params: null, created_at: '', updated_at: '',
          }],
        })),
        authAreasHandler('proj-1', [makeAuthArea('proj-1', {
          logins: [makeAuthLogin('proj-1', {
            login_endpoint_id: 'endpoint-login', token_path: 'token', ...credentials, token_variable_key: 'access_token',
          })],
        })]),
        http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
      )
    }

    it("keeps a token issued for the user's own login in their override, never the shared environment variable", async () => {
      let loginBody: unknown = null
      let sharedTokenWrites = 0
      useProjectEnvironment([makeEnvVar('username', 'team-login'), makeEnvVar('password', 'team-pass')])
      setMockVariableOverrides('proj-1', [
        { key: 'username', value: 'me@example.com' },
        { key: 'password', value: 'my-pass' },
      ])
      mockLoginAutomation({ username: '{{username}}', password: '{{password}}' })
      server.use(
        http.post(LOGIN_URL, async ({ request }) => {
          loginBody = await request.json()
          return HttpResponse.json({ token: 'my-personal-token' })
        }),
        http.post(`${API}/environments/env-1/variables`, () => { sharedTokenWrites++; return HttpResponse.json({}, { status: 201 }) }),
        http.put(`${API}/environment-variables/:id`, () => { sharedTokenWrites++; return HttpResponse.json({}) }),
      )
      const captured = captureTarget()
      seedDraft(`${TARGET}/me`)

      const { result, queryClient } = await renderReady({
        projectId: 'proj-1',
        authType: 'bearer',
        authConfig: { type: 'bearer', token: '{{access_token}}' } as never,
      })
      // The login's token variable doesn't block Send (Send logs in for it), so wait for the login endpoint.
      await waitFor(() => expect(queryClient.getQueryData(['projects', 'proj-1', 'endpoints'])).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(loginBody).toEqual({ username: 'me@example.com', password: 'my-pass' })
      expect(mockVariableOverrides.find((o) => o.key === 'access_token')?.value).toBe('my-personal-token')
      expect(sharedTokenWrites).toBe(0)
      expect(captured.auth).toBe('Bearer my-personal-token')
      expect(useExecutionStore.getState().tabs[TAB_ID].response?.status).toBe(200)
    })

    it("stores a token from the user's own login in the active environment's override, not an all-environments one", async () => {
      useProjectEnvironment([makeEnvVar('username', 'team-login'), makeEnvVar('password', 'team-pass')])
      setMockVariableOverrides('proj-1', [
        { key: 'username', value: 'me@staging', environment_id: 'env-1' },
        { key: 'password', value: 'staging-pass', environment_id: 'env-1' },
        { key: 'access_token', value: null },
      ])
      mockLoginAutomation({ username: '{{username}}', password: '{{password}}' })
      server.use(http.post(LOGIN_URL, () => HttpResponse.json({ token: 'staging-token' })))
      const captured = captureTarget()
      seedDraft(`${TARGET}/me`)

      const { result, queryClient } = await renderReady({
        projectId: 'proj-1',
        authType: 'bearer',
        authConfig: { type: 'bearer', token: '{{access_token}}' } as never,
      })
      // The login's token variable doesn't block Send (Send logs in for it), so wait for the login endpoint.
      await waitFor(() => expect(queryClient.getQueryData(['projects', 'proj-1', 'endpoints'])).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(
        mockVariableOverrides
          .filter((o) => o.key === 'access_token')
          .map(({ value, environment_id }) => ({ value, environment_id })),
      ).toEqual([
        { value: null, environment_id: null },
        { value: 'staging-token', environment_id: 'env-1' },
      ])
      expect(captured.auth).toBe('Bearer staging-token')
    })

    it("sends an endpoint's area login, logging that login in with its own fields into its own token variable (ADR 039)", async () => {
      let loginBody: unknown = null
      useProjectEnvironment([makeEnvVar('token', 'default-login-token')])
      server.use(
        http.get(`${API}/projects/proj-1/endpoints`, () => HttpResponse.json({
          data: [
            {
              id: 'endpoint-login', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null,
              request_schema_id: null, method: 'POST', path: LOGIN_URL, name: 'Login', description: null,
              auth_type: 'none', auth_config: null, query_params: null, headers: null, body: null,
              body_mode: null, path_params: null, created_at: '', updated_at: '',
            },
            {
              id: 'endpoint-tenants', project_id: 'proj-1', folder_id: null, order: 1, resource_id: null,
              request_schema_id: null, method: 'GET', path: `${TARGET}/tenants`, name: 'Tenants', description: null,
              auth_type: 'inherit', auth_config: null, query_params: null, headers: null, body: null,
              body_mode: null, path_params: null, created_at: '', updated_at: '',
            },
          ],
        })),
        authAreasHandler('proj-1', [
          makeAuthArea('proj-1', {
            logins: [makeAuthLogin('proj-1', { auth_type: 'bearer', auth_config: { type: 'bearer', token: '{{token}}' } })],
          }),
          makeAuthArea('proj-1', {
            id: 'area-landlord', name: 'Landlord API', is_default: false, endpoint_ids: ['endpoint-tenants'],
            logins: [makeAuthLogin('proj-1', {
              id: 'login-landlord', auth_area_id: 'area-landlord', name: 'Landlord', auth_type: 'bearer', auth_config: null,
              login_endpoint_id: 'endpoint-login', token_path: 'token', username: 'landlord@example.com', password: 'lpw',
              token_variable_key: 'token_landlord',
            })],
          }),
        ]),
        http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
        http.post(LOGIN_URL, async ({ request }) => {
          loginBody = await request.json()
          return HttpResponse.json({ token: 'landlord-token' })
        }),
      )
      const captured = captureTarget()
      seedDraft(`${TARGET}/tenants`)

      const { result, queryClient } = await renderReady({ projectId: 'proj-1', authType: 'inherit', endpointId: 'endpoint-tenants' })
      await waitFor(() => expect(queryClient.getQueryData(['projects', 'proj-1', 'endpoints'])).toBeDefined())
      await act(async () => { await result.current.execute() })

      expect(loginBody).toEqual({ username: 'landlord@example.com', password: 'lpw' })
      expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
        { key: 'token_landlord', value: 'landlord-token', environment_id: 'env-1' },
      ])
      expect(captured.auth).toBe('Bearer landlord-token')
    })

    it("writes even a shared account's token to your own override, never the shared environment variable (ADR 039 §4)", async () => {
      let sharedTokenWrites = 0
      useProjectEnvironment([])
      mockLoginAutomation({ username: 'team-login', password: 'team-pass' })
      server.use(
        http.post(LOGIN_URL, () => HttpResponse.json({ token: 'team-token' })),
        http.post(`${API}/environments/env-1/variables`, () => { sharedTokenWrites++; return HttpResponse.json({}, { status: 201 }) }),
      )
      captureTarget()
      seedDraft(`${TARGET}/me`)

      const { result } = await renderReady({
        projectId: 'proj-1',
        authType: 'bearer',
        authConfig: { type: 'bearer', token: '{{access_token}}' } as never,
      })
      await act(async () => { await result.current.execute() })

      expect(sharedTokenWrites).toBe(0)
      expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
        { key: 'access_token', value: 'team-token', environment_id: 'env-1' },
      ])
    })
  })
})
