import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { compareExecutionKey, resetExecutionStore, useExecutionStore } from '@/stores/executionStore'
import { resetJournalStore } from '@/stores/journalStore'
import { authAreasQueryKey } from '@/features/projects/queries/useAuthAreas'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { folderListQueryKey } from '@/features/folders/queries/useFolderMutations'
import { environmentListQueryKey, environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'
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
import { useExecuteRequest } from './useExecuteRequest'

// A send to a second environment: its variables, overrides, login and Base URL, while another one stays
// selected — and no token of the selected environment ever reaching its host, or the other way round.

const TAB_ID = 'tab-compare'
const API = 'http://localhost:8000/api'
const DEV = 'https://dev.example.com'
const STAGING = 'https://staging.example.com'

const environment = (id: string, name: string) => ({ id, project_id: 'proj-1', name, is_active: id === 'env-1', created_at: '', updated_at: '' })
const variable = (envId: string, key: string, value: string) => ({ id: `${envId}-${key}`, environment_id: envId, key, value, created_at: '', updated_at: '' })

interface Seen {
  url: string
  auth: string | null
  body: string
}

/** Records every request reaching either environment's host. */
function watchHosts() {
  const seen: Seen[] = []
  const record = async (request: Request) => {
    seen.push({ url: request.url, auth: request.headers.get('Authorization'), body: await request.text() })
  }
  server.use(
    http.post(`${STAGING}/login`, async ({ request }) => {
      await record(request)
      return HttpResponse.json({ token: 'staging-fresh-token' })
    }),
    ...[DEV, STAGING].map((host) =>
      http.get(`${host}/orders`, async ({ request }) => {
        await record(request)
        return HttpResponse.json({ total: 200 })
      }),
    ),
  )
  return seen
}

function seed({ url = '/orders', stagingVars = [] as Array<ReturnType<typeof variable>> } = {}) {
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [environment('env-1', 'Dev'), environment('env-2', 'Staging')] })),
    http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [variable('env-1', 'apiHost', 'dev.example.com'), variable('env-1', 'token', 'dev-env-token')] })),
    http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [variable('env-2', 'apiHost', 'staging.example.com'), ...stagingVars] })),
    http.get(`${API}/projects/proj-1/default-headers`, () => HttpResponse.json({ data: [] })),
  )
  useUIStore.setState({
    selectedProjectId: 'proj-1',
    activeEnvironmentId: 'env-1',
    requestDrafts: { [TAB_ID]: { method: 'GET', url, headers: [], body: '' } },
  })
}

async function renderForStaging(options: Parameters<typeof useExecuteRequest>[1] = {}) {
  const rendered = renderHookWithProviders(() =>
    useExecuteRequest(TAB_ID, {
      projectId: 'proj-1',
      // Environments differ through the variables in the one project Base URL (`baseUrl` itself is reserved).
      projectBaseUrl: 'https://{{apiHost}}',
      targetEnvironmentId: 'env-2',
      authType: 'bearer',
      authConfig: { type: 'bearer', token: '{{token}}' },
      ...options,
    }),
  )
  const { queryClient } = rendered
  await waitFor(() => {
    for (const key of [
      environmentListQueryKey('proj-1'),
      environmentVariableQueryKey('env-2'),
      variableOverrideQueryKey('proj-1'),
      globalVariableQueryKey,
      authAreasQueryKey('proj-1'),
      folderListQueryKey('proj-1'),
      endpointListQueryKey('proj-1'),
    ]) {
      expect(queryClient.getQueryData(key)).toBeDefined()
    }
    // The project's variables and default headers have arrived with them.
    expect(queryClient.isFetching()).toBe(0)
  })
  return rendered
}

const answer = () => useExecutionStore.getState().tabs[compareExecutionKey(TAB_ID)]

describe('useExecuteRequest — sending to a second environment', () => {
  beforeEach(() => {
    resetUIStore()
    resetExecutionStore()
    resetJournalStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it("sends with that environment's Base URL and override, keeps the selection and runs no extraction rule", async () => {
    seed()
    setMockVariableOverrides('proj-1', [
      { key: 'token', value: 'dev-token', environment_id: 'env-1' },
      { key: 'token', value: 'staging-token', environment_id: 'env-2' },
    ])
    setMockGlobalVariables([])
    useUIStore.setState({ chainRules: { [TAB_ID]: [{ id: 'rule-1', jsonPath: 'total', variableKey: 'total', scope: 'global' }] } })
    const seen = watchHosts()

    const { result } = await renderForStaging()
    await act(async () => { await result.current.execute() })

    expect(seen).toEqual([{ url: `${STAGING}/orders`, auth: 'Bearer staging-token', body: '' }])
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
    expect(answer()?.sentEnvironment).toEqual({ id: 'env-2', name: 'Staging' })
    expect(useExecutionStore.getState().tabs[TAB_ID]).toBeUndefined()
    expect(mockGlobalVariables).toHaveLength(0)

    useExecutionStore.getState().clearTab(TAB_ID)
    expect(answer()).toBeUndefined()
  })

  it('sends nothing rather than a token that is shared across environments', async () => {
    seed()
    setMockVariableOverrides('proj-1', [{ key: 'token', value: 'everywhere-token' }])
    setMockGlobalVariables([{ key: 'token', value: 'global-token' }])
    useUIStore.setState({ sessionOverrides: { token: 'session-token' } })
    const seen = watchHosts()

    const { result } = await renderForStaging()
    await act(async () => { await result.current.execute() })

    expect(seen).toHaveLength(0)
    expect(answer()?.error).toBe('Not sent to Staging: {{token}} has no value there.')
  })

  it("logs in to that environment with its own overrides and sends only the token it got there", async () => {
    seed()
    setMockVariableOverrides('proj-1', [
      { key: 'token', value: 'everywhere-token' },
      { key: 'password', value: 'dev-password', environment_id: 'env-1' },
      { key: 'password', value: 'staging-password', environment_id: 'env-2' },
    ])
    server.use(
      http.get(`${API}/projects/proj-1/endpoints`, () =>
        HttpResponse.json({ data: [{ id: 'endpoint-login', project_id: 'proj-1', folder_id: null, method: 'POST', path: '/login', name: 'Login' }] }),
      ),
      authAreasHandler('proj-1', [makeAuthArea('proj-1', {
        logins: [makeAuthLogin('proj-1', {
          auth_type: 'bearer',
          auth_config: { type: 'bearer', token: '{{token}}' },
          login_endpoint_id: 'endpoint-login',
          token_path: 'token',
          username: 'alice',
          password: '{{password}}',
          token_variable_key: 'token',
        })],
      })]),
    )
    const seen = watchHosts()

    const { result } = await renderForStaging({ authType: 'inherit', authConfig: null })
    await act(async () => { await result.current.execute() })

    expect(seen.map((r) => r.url)).toEqual([`${STAGING}/login`, `${STAGING}/orders`])
    expect(JSON.parse(seen[0].body)).toMatchObject({ password: 'staging-password' })
    expect(seen[1].auth).toBe('Bearer staging-fresh-token')
    await waitFor(() =>
      expect(mockVariableOverrides).toContainEqual(expect.objectContaining({ key: 'token', value: 'staging-fresh-token', environment_id: 'env-2' })),
    )
    expect(mockVariableOverrides).toContainEqual(expect.objectContaining({ key: 'token', value: 'everywhere-token', environment_id: null }))
  })

  it('refuses an address that stays the same whichever environment is asked', async () => {
    seed({ url: `${DEV}/orders`, stagingVars: [variable('env-2', 'token', 'staging-token')] })
    const seen = watchHosts()

    const { result } = await renderForStaging()
    await act(async () => { await result.current.execute() })

    expect(seen).toHaveLength(0)
    expect(answer()?.error).toBe('Not sent to Staging: this address stays the same whichever environment is asked.')
  })

  it('refuses an environment that is not one of the project', async () => {
    seed()
    const seen = watchHosts()

    const { result } = await renderForStaging()
    const other = renderHookWithProviders(() => useExecuteRequest(TAB_ID, { projectId: 'proj-1', targetEnvironmentId: 'env-9' }))
    await act(async () => { await other.result.current.execute() })

    expect(result.current.status).toBe('error')
    expect(seen).toHaveLength(0)
    expect(answer()?.error).toBe('Not sent: the other environment is not loaded yet. Try again.')
  })
})
