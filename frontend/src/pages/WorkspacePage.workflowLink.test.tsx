import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useSearchParams } from 'react-router-dom'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { isSavedWorkflowId } from '@/lib/workflowLink'
import { mockUser, mockProjects, mockScenarioSuites } from '@/test/handlers'
import { WorkspacePage } from './WorkspacePage'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const suite = mockScenarioSuites[0]
const runId = 'run-1'

// Renders the current router search params as text so tests can assert on the
// live URL mirror effect without a way to reach MemoryRouter's history directly.
function SearchParamsProbe() {
  const [params] = useSearchParams()
  return <div data-testid="url-probe">{params.toString()}</div>
}

// WorkspacePage lazy-loads ScenarioTabView. Warm it up so the first test that opens a
// Workflow tab resolves the view from the module cache (same as WorkspacePage.test.tsx).
beforeAll(async () => {
  await import('@/features/scenarios/components/ScenarioTabView')
}, 30_000)

describe('WorkspacePage — Workflow links (?p=&w=&run=)', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  it('opens the Workflow named by ?p=&w= and mirrors it into the address bar', async () => {
    server.use(
      http.get(`${API}/projects/${projectId}/scenario-suites`, () =>
        HttpResponse.json({ data: [suite] }),
      ),
    )
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
      { routerProps: { initialEntries: [`/workspace?p=${projectId}&w=${suite.id}`] } },
    )

    await waitFor(() => {
      expect(useUIStore.getState().selectedProjectId).toBe(projectId)
      expect(useUIStore.getState().openTabs).toContainEqual({
        type: 'scenario',
        id: suite.id,
        endpointId: '',
        projectId,
      })
      expect(useUIStore.getState().activeTabId).toBe(suite.id)
    })
    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(`p=${projectId}&w=${suite.id}`),
    )
  })

  it('opens Run view with the linked run when ?run= is present', async () => {
    server.use(
      http.get(`${API}/projects/${projectId}/scenario-suites`, () =>
        HttpResponse.json({ data: [suite] }),
      ),
    )
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
      {
        routerProps: {
          initialEntries: [`/workspace?p=${projectId}&w=${suite.id}&run=${runId}`],
        },
      },
    )

    await waitFor(() => expect(useUIStore.getState().activeScenarioTabViewMode[suite.id]).toBe('run'))
    expect(useUIStore.getState().scenarioLinkedRunId[suite.id]).toBe(runId)
    await waitFor(() =>
      expect(screen.getByTestId('url-probe')).toHaveTextContent(
        `p=${projectId}&w=${suite.id}&run=${runId}`,
      ),
    )
  })

  it('closes the tab and clears the URL for a saved id missing from the project\'s suites', async () => {
    server.use(
      http.get(`${API}/projects/${projectId}/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    const missing = '01JRTEST000000SCEN0000099' // non-UUID, not in the mocked suites
    expect(isSavedWorkflowId(missing)).toBe(true)
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
      { routerProps: { initialEntries: [`/workspace?p=${projectId}&w=${missing}`] } },
    )

    await waitFor(() => expect(useUIStore.getState().openTabs).toHaveLength(0))
    await waitFor(() => expect(screen.getByTestId('url-probe').textContent).toBe(''))
  })

  it('an unsaved Workflow tab (a uuid id) leaves the address bar clean', async () => {
    const unsavedId = crypto.randomUUID()
    expect(isSavedWorkflowId(unsavedId)).toBe(false)
    useUIStore.setState({
      selectedProjectId: projectId,
      openTabs: [{ type: 'scenario', id: unsavedId, endpointId: '', projectId }],
      activeTabId: unsavedId,
    })
    renderWithProviders(
      <>
        <WorkspacePage />
        <SearchParamsProbe />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('url-probe').textContent).toBe(''))
    expect(useUIStore.getState().openTabs).toHaveLength(1)
  })
})
