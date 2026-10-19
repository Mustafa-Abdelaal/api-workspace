import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockEndpoints } from '@/test/handlers'
import { ContractWorkflowUsage } from './ContractWorkflowUsage'

const API = 'http://localhost:8000/api'

const bareEndpoint = mockEndpoints[0]
const endpointWithDTO = mockEndpoints[1]

function renderUsage(endpoint = bareEndpoint) {
  return renderWithProviders(<ContractWorkflowUsage endpoint={endpoint} />)
}

// Moved from ContractView.test.tsx: the indicator now lives in the endpoint's view row (Contract mode).
describe('ContractWorkflowUsage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── P1-14 — "Add to Workflow" cross-link + "Used in N Workflows" indicator ─

  it('shows "Not used in any workflow yet" when no suite references this endpoint', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderUsage(bareEndpoint)
    await waitFor(() =>
      expect(screen.getByText(/not used in any workflow yet/i)).toBeInTheDocument(),
    )
  })

  it('shows "Used in N Workflows" counting only suites with a step bound to this endpoint', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () =>
        HttpResponse.json({
          data: [
            {
              id: 'suite-a',
              project_id: endpointWithDTO.project_id,
              created_by: mockUser.id,
              name: 'Suite A',
              description: null,
              thread_count: 1,
              delay_ms: 0,
              steps: [{ id: 'step-a', scenario_suite_id: 'suite-a', endpoint_id: endpointWithDTO.id, sort_order: 0, label: '', method: 'GET', url: '', headers: null, body: null, assertions: null, extract: null, thread_count: null, delay_ms: null, auth_type: null, auth_config: null, blocking: true, created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z' }],
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
            {
              id: 'suite-b',
              project_id: endpointWithDTO.project_id,
              created_by: mockUser.id,
              name: 'Suite B',
              description: null,
              thread_count: 1,
              delay_ms: 0,
              steps: [{ id: 'step-b', scenario_suite_id: 'suite-b', endpoint_id: endpointWithDTO.id, sort_order: 0, label: '', method: 'GET', url: '', headers: null, body: null, assertions: null, extract: null, thread_count: null, delay_ms: null, auth_type: null, auth_config: null, blocking: true, created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z' }],
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
            {
              id: 'suite-c',
              project_id: bareEndpoint.project_id,
              created_by: mockUser.id,
              name: 'Suite C — unrelated endpoint',
              description: null,
              thread_count: 1,
              delay_ms: 0,
              steps: [{ id: 'step-c', scenario_suite_id: 'suite-c', endpoint_id: bareEndpoint.id, sort_order: 0, label: '', method: 'GET', url: '', headers: null, body: null, assertions: null, extract: null, thread_count: null, delay_ms: null, auth_type: null, auth_config: null, blocking: true, created_at: '2026-01-01T00:00:00.000000Z', updated_at: '2026-01-01T00:00:00.000000Z' }],
              created_at: '2026-01-01T00:00:00.000000Z',
              updated_at: '2026-01-01T00:00:00.000000Z',
            },
          ],
        }),
      ),
    )
    renderUsage(endpointWithDTO)
    await waitFor(() => expect(screen.getByText(/used in 2 workflows/i)).toBeInTheDocument())
  })

  // Workflow-as-a-Tab (P2-7) — "Add to Workflow" now opens a new Workflow tab (rendered by
  // WorkspacePage's tab-content switch, tested in ScenarioSuiteEditView.test.tsx) instead of
  // a dialog inline in this component's own tree — assert the store actions it fires instead.
  it('"Add to Workflow" opens a new Workflow tab pre-seeded with this endpoint', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderUsage(bareEndpoint)
    await waitFor(() => expect(screen.getByText(/not used in any workflow yet/i)).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /add to workflow/i }))

    const { openTabs, activeTabId, activeScenarioTabViewMode, pendingScenarioSeed } = useUIStore.getState()
    const newTab = openTabs.find((t) => t.type === 'scenario')!
    expect(newTab).toBeDefined()
    expect(newTab.projectId).toBe(bareEndpoint.project_id)
    expect(activeTabId).toBe(newTab.id)
    expect(activeScenarioTabViewMode[newTab.id]).toBe('edit')
    expect(pendingScenarioSeed[newTab.id]).toEqual({ initialEndpoint: bareEndpoint })
  })

  // Workflows are member-level (ADR 025): the button doesn't depend on the viewer's edit right.
  it('shows the "Add to Workflow" button beside the workflow-count indicator for any member', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderUsage(bareEndpoint)
    await waitFor(() =>
      expect(screen.getByText(/not used in any workflow yet/i)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /add to workflow/i })).toBeInTheDocument()
  })
})
