import { beforeEach, describe, expect, it } from 'vitest'
import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects, mockVariableOverrides, setMockVariableOverrides } from '@/test/handlers'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { projectsQueryKey, useProjectList } from '@/features/projects/queries/useProjectList'
import { useVariableOverrideList, variableOverrideQueryKey } from '@/features/variables/queries/usePersonalVariables'
import { useUpsertEnvironmentVariable } from './useEnvironments'

const API = 'http://localhost:8000/api'
const PROJECT_ID = mockProjects[0].id
const ENV_ID = '01JRTEST000000ENVR0000001'

/** Serves the project list with the viewer's edit right, and counts writes to the shared row. */
function serveProject(canEdit: boolean) {
  const sharedWrites: Array<{ key: string; value: string }> = []
  server.use(
    http.get(`${API}/projects`, () =>
      HttpResponse.json({ data: [{ ...mockProjects[0], my_role: canEdit ? 'owner' : 'qa', my_can_edit: canEdit }] }),
    ),
    http.get(`${API}/environments/${ENV_ID}/variables`, () => HttpResponse.json({ data: [] })),
    http.post(`${API}/environments/${ENV_ID}/variables`, async ({ request }) => {
      const body = (await request.json()) as { key: string; value: string }
      sharedWrites.push(body)
      return HttpResponse.json(
        { data: { id: 'ev-new', environment_id: ENV_ID, key: body.key, value: body.value, created_at: '', updated_at: '' } },
        { status: 201 },
      )
    }),
  )
  return sharedWrites
}

/** The upsert, rendered beside the project list and overrides it reads from the cache. */
async function renderUpsert() {
  const rendered = renderHookWithProviders(() => {
    useProjectList()
    useVariableOverrideList(PROJECT_ID)
    return useUpsertEnvironmentVariable(ENV_ID, PROJECT_ID)
  })
  await waitFor(() => {
    expect(rendered.queryClient.getQueryData(projectsQueryKey)).toBeDefined()
    expect(rendered.queryClient.getQueryData(variableOverrideQueryKey(PROJECT_ID))).toBeDefined()
  })
  return rendered
}

describe('useUpsertEnvironmentVariable — members who may not edit the project (WF-ANY-01)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem('auth-storage', JSON.stringify({ state: { token: 'valid-token', user: mockUser } }))
  })

  it("creates the member's own override for this environment instead of writing the shared row", async () => {
    const sharedWrites = serveProject(false)
    const { result } = await renderUpsert()

    result.current.mutate({ key: 'orderId', value: 'qa-123' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(sharedWrites).toEqual([])
    expect(mockVariableOverrides).toHaveLength(1)
    expect(mockVariableOverrides[0]).toMatchObject({ project_id: PROJECT_ID, environment_id: ENV_ID, key: 'orderId', value: 'qa-123' })
  })

  it("updates the member's existing override for this environment rather than adding a second one", async () => {
    serveProject(false)
    setMockVariableOverrides(PROJECT_ID, [{ key: 'orderId', value: 'old', environment_id: ENV_ID }])
    const { result } = await renderUpsert()

    result.current.mutate({ key: 'orderId', value: 'new' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(mockVariableOverrides).toHaveLength(1)
    expect(mockVariableOverrides[0]).toMatchObject({ environment_id: ENV_ID, value: 'new' })
  })

  it('still writes the shared row for a member who may edit the project', async () => {
    const sharedWrites = serveProject(true)
    const { result } = await renderUpsert()

    result.current.mutate({ key: 'orderId', value: 'team-123' })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(sharedWrites).toEqual([{ key: 'orderId', value: 'team-123' }])
    expect(mockVariableOverrides).toEqual([])
  })
})
