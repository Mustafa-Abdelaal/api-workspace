import { beforeEach, describe, expect, it } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse, delay } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser } from '@/test/handlers'
import { ResponseViewer } from './ResponseViewer'
import type { ExecutionResponse } from '@/types/execution'
import { environmentListQueryKey } from '@/features/variables/queries/useEnvironments'

const API = 'http://localhost:8000/api'
const TAB_ID = 'rv-noenv-tab'

function ok(overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"hello":"world"}',
    durationMs: 120,
    ...overrides,
  }
}

const ENVIRONMENTS = {
  data: [
    { id: 'env-local', project_id: 'proj-1', name: 'Local', is_active: true, created_at: '', updated_at: '' },
    { id: 'env-dev', project_id: 'proj-1', name: 'Dev', is_active: true, created_at: '', updated_at: '' },
  ],
}

function renderWithEnvironments(activeEnvironmentId: string | null) {
  server.use(
    http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json(ENVIRONMENTS)),
  )
  useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId })
  return renderWithProviders(<ResponseViewer tabId={TAB_ID} projectId="proj-1" />)
}

describe('ResponseViewer — From marker with No Environment selected', () => {
  beforeEach(() => {
    resetExecutionStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  it('shows From Local with the no-environment tooltip when nothing is selected', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments(null)
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    const marker = await screen.findByText('From Local')
    expect(marker).toBeInTheDocument()
    expect(marker).toHaveAttribute('title', 'Sent with Local; no environment is selected now')
  })

  it('shows the marker after switching from Dev to No Environment', async () => {
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    const { queryClient } = renderWithEnvironments('env-dev')
    await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey('proj-1'))).toBeDefined())
    const marker = await screen.findByText('From Local')
    expect(marker).toHaveAttribute('title', expect.stringContaining('Dev'))
    act(() => {
      useUIStore.setState({ activeEnvironmentId: null })
    })
    const after = await screen.findByText('From Local')
    expect(after).toHaveAttribute('title', 'Sent with Local; no environment is selected now')
  })

  it('shows no marker while the environment list is loading', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, async () => {
        await delay('infinite')
        return HttpResponse.json(ENVIRONMENTS)
      }),
    )
    useExecutionStore.getState().setSuccess(TAB_ID, ok(), { id: 'env-local', name: 'Local' })
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    renderWithProviders(<ResponseViewer tabId={TAB_ID} projectId="proj-1" />)
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument()
  })
})