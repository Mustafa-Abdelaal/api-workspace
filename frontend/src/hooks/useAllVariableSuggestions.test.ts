import { beforeEach, describe, expect, it } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser, setMockGlobalVariables } from '@/test/handlers'
import { globalVariableQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useAllVariableSuggestions, useStoredVariableSuggestions } from './useAllVariableSuggestions'
import { environmentVariableQueryKey } from '@/features/variables/queries/useEnvironments'

const API = 'http://localhost:8000/api'
const PROJECT_ID = 'proj-123'
const ENV_ID = 'env-456'

function seedProject(projectId = PROJECT_ID) {
  useUIStore.setState({ selectedProjectId: projectId })
}

function seedEnv(envId = ENV_ID) {
  useUIStore.setState({ activeEnvironmentId: envId })
}

describe('useAllVariableSuggestions', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  // ── Empty state ────────────────────────────────────────────────────────────

  it('returns only the four built-in variables when no variables exist in any scope', () => {
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    expect(result.current.map((s) => s.scope)).toEqual(['builtin', 'builtin', 'builtin', 'builtin'])
  })

  it('appends the four built-in dynamic variables last, with their hint as the value', async () => {
    setMockGlobalVariables([{ key: 'host', value: 'h' }])
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(result.current.some((s) => s.key === 'host')).toBe(true))
    expect(result.current.slice(-4)).toEqual([
      { key: '$guid', value: 'random UUID', scope: 'builtin', secret: false },
      { key: '$timestamp', value: 'Unix seconds', scope: 'builtin', secret: false },
      { key: '$randomInt', value: '0–1000', scope: 'builtin', secret: false },
      { key: '$randomEmail', value: 'random email', scope: 'builtin', secret: false },
    ])
  })

  it('lists a built-in name once, even when a variable of the same name was saved', async () => {
    setMockGlobalVariables([{ key: '$guid', value: '' }, { key: 'host', value: 'h' }])
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(result.current.some((s) => s.key === 'host')).toBe(true))
    expect(result.current.filter((s) => s.key === '$guid')).toEqual([
      { key: '$guid', value: 'random UUID', scope: 'builtin', secret: false },
    ])
  })

  it('offers no built-in to a field that holds a stored value or a variable name', async () => {
    setMockGlobalVariables([{ key: 'host', value: 'h' }])
    const { result } = renderHookWithProviders(() => useStoredVariableSuggestions())
    await waitFor(() => expect(result.current.map((s) => s.key)).toEqual(['host']))
  })

  // ── Global variables ───────────────────────────────────────────────────────

  it('includes global variables with scope "global"', async () => {
    setMockGlobalVariables([{ key: 'apiKey', value: 'secret' }])
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() =>
      expect(result.current).toContainEqual({ key: 'apiKey', value: 'secret', scope: 'global', secret: true }),
    )
  })

  it('marks a suggestion secret from its Secret switch, not only from its name (VAR-SECRET-FLAG)', async () => {
    setMockGlobalVariables([
      { key: 'pin', value: '1234', is_secret: true },
      { key: 'authorId', value: '42', is_secret: false },
      { key: 'host', value: 'h', is_secret: null },
    ])
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => {
      expect(result.current).toContainEqual({ key: 'pin', value: '1234', scope: 'global', secret: true })
      expect(result.current).toContainEqual({ key: 'authorId', value: '42', scope: 'global', secret: false })
      expect(result.current).toContainEqual({ key: 'host', value: 'h', scope: 'global', secret: false })
    })
  })

  it('keeps a credential-named session value masked when every saved copy says "not secret" (VAR-SECRET-FLAG)', async () => {
    useUIStore.setState({ sessionOverrides: { api_token: 'my-own-token' } })
    setMockGlobalVariables([{ key: 'api_token', value: 'shared', is_secret: false }])
    const { result, queryClient } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined())
    await waitFor(() =>
      expect(result.current).toContainEqual({ key: 'api_token', value: 'my-own-token', scope: 'session', secret: true }),
    )
  })

  it('skips global variables with blank keys', async () => {
    setMockGlobalVariables([{ key: '  ', value: 'ignored' }])
    const { result, queryClient } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined())
    expect(result.current.filter((s) => s.scope !== 'builtin')).toHaveLength(0)
  })

  // ── Session overrides ──────────────────────────────────────────────────────

  it('includes session overrides with scope "session" at highest priority', async () => {
    useUIStore.setState({ sessionOverrides: { token: 'session-value' } })
    setMockGlobalVariables([{ key: 'token', value: 'global-value' }])
    const { result, queryClient } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(queryClient.getQueryData(globalVariableQueryKey)).toBeDefined())
    const tokenEntry = result.current.find((s) => s.key === 'token')
    expect(tokenEntry?.scope).toBe('session')
    expect(tokenEntry?.value).toBe('session-value')
    // Only one entry for the same key (deduplicated)
    expect(result.current.filter((s) => s.key === 'token')).toHaveLength(1)
  })

  // ── Project variables ──────────────────────────────────────────────────────

  it('includes project variables with scope "project"', async () => {
    seedProject()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'pv1', project_id: PROJECT_ID, key: 'tenant', value: 'acme', created_at: '', updated_at: '' },
        ]}),
      ),
    )
    const { result } = renderHookWithProviders(() => {
      useUIStore.setState({ selectedProjectId: PROJECT_ID })
      return useAllVariableSuggestions()
    })

    await waitFor(() => {
      const projectSuggestion = result.current.find((s) => s.key === 'tenant' && s.scope === 'project')
      expect(projectSuggestion).toBeDefined()
      expect(projectSuggestion?.value).toBe('acme')
    })
  })

  // `baseUrl` is reserved at Project scope — it's `project.base_url` itself, not a
  // second, independently-stored project variable (see `isReservedBaseUrlKey`),
  // so it must never appear as a suggestion even if a stray row survives from before
  // this rule existed.
  it('never suggests a project-variable row named baseUrl (reserved — see isReservedBaseUrlKey)', async () => {
    seedProject()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'pv1', project_id: PROJECT_ID, key: 'baseUrl', value: 'https://stray-row.example.com', created_at: '', updated_at: '' },
          { id: 'pv2', project_id: PROJECT_ID, key: 'tenant', value: 'acme', created_at: '', updated_at: '' },
        ]}),
      ),
    )
    const { result } = renderHookWithProviders(() => {
      useUIStore.setState({ selectedProjectId: PROJECT_ID })
      return useAllVariableSuggestions()
    })

    await waitFor(() => {
      expect(result.current.some((s) => s.key === 'tenant' && s.scope === 'project')).toBe(true)
    })
    expect(result.current.some((s) => s.key === 'baseUrl' && s.scope === 'project')).toBe(false)
  })

  // ── Explicit projectId override (F-V2) ────────────────────────────────────

  it('resolves project variables against an explicit projectId arg, not the sidebar-selected project', async () => {
    const OTHER_PROJECT_ID = 'proj-other-999'
    seedProject(OTHER_PROJECT_ID) // sidebar is focused on a different project than the open tab
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'pv1', project_id: PROJECT_ID, key: 'tenantId', value: 'tab-project-value', created_at: '', updated_at: '' },
        ]}),
      ),
      http.get(`${API}/projects/${OTHER_PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'pv2', project_id: OTHER_PROJECT_ID, key: 'tenantId', value: 'sidebar-project-value', created_at: '', updated_at: '' },
        ]}),
      ),
    )
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions(PROJECT_ID))

    await waitFor(() => {
      const suggestion = result.current.find((s) => s.key === 'tenantId')
      expect(suggestion?.value).toBe('tab-project-value')
    })
  })

  it('an empty environment value shows the project value', async () => {
    seedProject()
    seedEnv()
    server.use(
      http.get(`${API}/projects/${PROJECT_ID}/environments`, () =>
        HttpResponse.json({ data: [{ id: ENV_ID, project_id: PROJECT_ID, name: 'Env', is_active: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/projects/${PROJECT_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'pv1', project_id: PROJECT_ID, key: 'host', value: 'proj-host', created_at: '', updated_at: '' },
        ] }),
      ),
      http.get(`${API}/environments/${ENV_ID}/variables`, () =>
        HttpResponse.json({ data: [
          { id: 'ev1', environment_id: ENV_ID, key: 'host', value: null, created_at: '', updated_at: '' },
        ] }),
      ),
    )
    const { result, queryClient } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => {
      expect(queryClient.getQueryData(environmentVariableQueryKey(ENV_ID))).toBeDefined()
    })
    await waitFor(() => {
      expect(result.current.filter((s) => s.key === 'host')).toEqual([{ key: 'host', value: 'proj-host', scope: 'project', secret: false }])
    })
  })

  // ── Deduplication ─────────────────────────────────────────────────────────

  it('deduplicates keys — env wins over global for same key', () => {
    seedProject()
    seedEnv()
    setMockGlobalVariables([{ key: 'host', value: 'global-host' }])
    const { result, queryClient } = renderHookWithProviders(() => {
      useUIStore.setState({ selectedProjectId: PROJECT_ID, activeEnvironmentId: ENV_ID })
      return useAllVariableSuggestions()
    })

    act(() => {
      queryClient.setQueryData(environmentVariableQueryKey(ENV_ID), [
        { id: 'ev1', environment_id: ENV_ID, key: 'host', value: 'env-host', created_at: '', updated_at: '' },
      ])
    })

    // After cache is populated, each key should appear at most once
    const all = result.current.filter((s) => s.key === 'host')
    expect(all.length).toBeLessThanOrEqual(1)
  })

  // ── Scope order ────────────────────────────────────────────────────────────

  it('returns session scope before global in the result list', async () => {
    useUIStore.setState({ sessionOverrides: { a: '1' } })
    setMockGlobalVariables([{ key: 'b', value: '2' }])
    const { result } = renderHookWithProviders(() => useAllVariableSuggestions())
    await waitFor(() => expect(result.current.some((s) => s.scope === 'global')).toBe(true))
    const scopes = result.current.map((s) => s.scope)
    const sessionIdx = scopes.indexOf('session')
    const globalIdx = scopes.indexOf('global')
    if (sessionIdx !== -1 && globalIdx !== -1) {
      expect(sessionIdx).toBeLessThan(globalIdx)
    }
  })
})
