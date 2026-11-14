import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser, mockEndpoints, mockScenarioSuites } from '@/test/handlers'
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
    resetUIStore()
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

    await userEvent.click(screen.getByRole('button', { name: /add to workflow/i }))
    await userEvent.click(await screen.findByRole('button', { name: 'New workflow' }))

    const { openTabs, activeTabId, activeScenarioTabViewMode, pendingScenarioSeed } = useUIStore.getState()
    const newTab = openTabs.find((t) => t.type === 'scenario')!
    expect(newTab).toBeDefined()
    expect(newTab.projectId).toBe(bareEndpoint.project_id)
    expect(activeTabId).toBe(newTab.id)
    expect(activeScenarioTabViewMode[newTab.id]).toBe('edit')
    expect(pendingScenarioSeed[newTab.id]).toEqual({ initialEndpoints: [bareEndpoint] })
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

  it('"Add to workflow" lists the project\'s existing workflows, narrowed by the filter box', async () => {
    const other = { ...mockScenarioSuites[0], id: 'suite-other', name: 'Checkout Flow' }
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [mockScenarioSuites[0], other] })),
    )
    renderUsage(bareEndpoint)
    await userEvent.click(screen.getByRole('button', { name: /add to workflow/i }))
    const list = await screen.findByRole('list', { name: 'Existing workflows' })
    await waitFor(() => expect(within(list).getAllByRole('button')).toHaveLength(2))

    await userEvent.type(screen.getByRole('textbox', { name: 'Filter workflows' }), 'checkout')
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual(['Checkout Flow'])
    expect(screen.queryByText('No matches')).not.toBeInTheDocument()

    await userEvent.type(screen.getByRole('textbox', { name: 'Filter workflows' }), 'zzz')
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })

  it('picking an existing workflow opens its tab in Edit with the endpoint to append', async () => {
    renderUsage(bareEndpoint)
    await userEvent.click(screen.getByRole('button', { name: /add to workflow/i }))
    const list = await screen.findByRole('list', { name: 'Existing workflows' })
    await userEvent.click(await within(list).findByRole('button', { name: mockScenarioSuites[0].name }))

    const { openTabs, activeTabId, activeScenarioTabViewMode, pendingScenarioSeed } = useUIStore.getState()
    const tab = openTabs.find((t) => t.id === activeTabId)!
    expect(tab.id).toBe(mockScenarioSuites[0].id)
    expect(tab.projectId).toBe(bareEndpoint.project_id)
    expect(activeTabId).toBe(tab.id)
    expect(activeScenarioTabViewMode[tab.id]).toBe('edit')
    expect(pendingScenarioSeed[tab.id]).toEqual({ appendEndpoints: [bareEndpoint] })
  })

  it('"Used in N workflows" is a button that lists those workflows and opens the picked one in Run', async () => {
    const usingSuite = { ...mockScenarioSuites[0], steps: [{ ...mockScenarioSuites[0].steps[0], endpoint_id: bareEndpoint.id }] }
    const unrelated = { ...mockScenarioSuites[0], id: 'suite-other', name: 'Checkout Flow' }
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [usingSuite, unrelated] })),
    )
    renderUsage(bareEndpoint)
    await userEvent.click(await screen.findByRole('button', { name: /used in 1 workflow/i }))
    const list = await screen.findByRole('list', { name: 'Workflows using this endpoint' })
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([usingSuite.name])

    await userEvent.click(within(list).getByRole('button', { name: usingSuite.name }))
    const { openTabs, activeTabId, activeScenarioTabViewMode } = useUIStore.getState()
    const tab = openTabs.find((t) => t.id === activeTabId)!
    expect(tab.id).toBe(usingSuite.id)
    expect(activeScenarioTabViewMode[tab.id]).toBe('run')
  })
})
