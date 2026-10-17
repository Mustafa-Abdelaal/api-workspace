import { beforeEach, describe, expect, it } from 'vitest'
import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { resetUIStore, useUIStore } from '@/lib/store'
import { mockProjects, mockUser } from '@/test/handlers'
import { resolvedStepUrl } from '@/lib/stepDraft'
import { useEnvironmentBaseUrls, useWorkflowUrlContext } from './useWorkflowBaseUrls'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function env(id: string, name: string) {
  return { id, project_id: projectId, name, is_active: false, created_at: '', updated_at: '' }
}

function variable(envId: string, key: string, value: string) {
  return { id: `${envId}-${key}`, environment_id: envId, key, value, created_at: '', updated_at: '' }
}

describe('useWorkflowBaseUrls (UX-workflow-step-host-frozen)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProjects[0], base_url: 'https://{{env}}.example.com/' }] }),
      ),
      http.get(`${API}/projects/${projectId}/environments`, () =>
        HttpResponse.json({ data: [env('env-dev', 'dev'), env('env-stg', 'staging'), env('env-bare', 'bare')] }),
      ),
      http.get(`${API}/environments/:envId/variables`, ({ params }) => {
        const envId = params.envId as string
        if (envId === 'env-dev') return HttpResponse.json({ data: [variable(envId, 'env', 'dev')] })
        if (envId === 'env-stg') return HttpResponse.json({ data: [variable(envId, 'env', 'staging')] })
        return HttpResponse.json({ data: [] })
      }),
    )
  })

  it("lists each environment's resolved Base URL, leaving out one that can't resolve it", async () => {
    const { result } = renderHookWithProviders(() => useEnvironmentBaseUrls(projectId, true))
    await waitFor(() => expect(result.current).toEqual(['https://dev.example.com', 'https://staging.example.com']))
  })

  it('fetches nothing and lists nothing while no step could carry a host', async () => {
    let variableRequests = 0
    server.use(
      http.get(`${API}/environments/:envId/variables`, () => {
        variableRequests += 1
        return HttpResponse.json({ data: [] })
      }),
    )
    const { result } = renderHookWithProviders(() => useEnvironmentBaseUrls(projectId, false))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current).toEqual([])
    expect(variableRequests).toBe(0)
  })

  it('leaves out an environment whose variables failed to load', async () => {
    server.use(
      http.get(`${API}/environments/:envId/variables`, ({ params }) =>
        params.envId === 'env-dev'
          ? HttpResponse.json({ data: [variable('env-dev', 'env', 'dev')] })
          : HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useEnvironmentBaseUrls(projectId, true))
    await waitFor(() => expect(result.current).toEqual(['https://dev.example.com']))
  })

  it("resolves a step URL with the run's scopes, a session override beating the environment", async () => {
    useUIStore.setState({ activeEnvironmentId: 'env-dev', sessionOverrides: { env: 'mine' } })
    const { result } = renderHookWithProviders(() => useWorkflowUrlContext(projectId))
    await waitFor(() => expect(resolvedStepUrl('/users', result.current)).toBe('https://mine.example.com/users'))
  })
})
