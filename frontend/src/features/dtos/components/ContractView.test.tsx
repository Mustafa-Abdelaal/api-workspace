import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockDTO } from '@/test/handlers'
import { ContractView } from './ContractView'

const API = 'http://localhost:8000/api'
const TAB_ID = 'contract-view-tab'

// Neither DTO nor resource configured
const bareEndpoint = mockEndpoints[0]
// Has a DTO (endpoint_id matches mockDTO.endpoint_id), no linked resource
const endpointWithDTO = mockEndpoints[1]

function renderContractView(endpoint = bareEndpoint, canEdit = true) {
  return renderWithProviders(<ContractView endpoint={endpoint} tabId={TAB_ID} canEdit={canEdit} />)
}

describe('ContractView', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ requestDrafts: {} })
    useExecutionStore.setState({ tabs: {} })
    server.use(
      http.get(`${API}/endpoints/:endpointId/dto`, ({ params }) => {
        if (params.endpointId === endpointWithDTO.id) {
          return HttpResponse.json({ data: mockDTO })
        }
        return HttpResponse.json({ message: 'Not Found.' }, { status: 404 })
      }),
    )
  })

  it('shows the guided teaching empty state when neither a DTO nor a resource exists', async () => {
    renderContractView()
    await waitFor(() =>
      expect(
        screen.getByText(/generate the contract instead of typing it by hand/i),
      ).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /generate from body/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /extract from last response/i })).toBeInTheDocument()
  })

  it('disables both guided actions when there is no body draft and no successful response', async () => {
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /generate from body/i })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /generate from body/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /extract from last response/i })).toBeDisabled()
  })

  it('enables "Generate from body" once the tab has a request body draft', async () => {
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: '/users', headers: [], body: '{"email":"a@b.com"}' } },
    })
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /generate from body/i })).toBeEnabled(),
    )
  })

  it('enables "Extract from last response" once a successful response exists', async () => {
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: {}, body: '{"id":1}', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /extract from last response/i })).toBeEnabled(),
    )
  })

  it('hides the guided empty state once a DTO already exists', async () => {
    renderContractView(endpointWithDTO)
    await waitFor(() =>
      expect(screen.getByText(/request schema \(dto\)/i)).toBeInTheDocument(),
    )
    expect(
      screen.queryByText(/generate the contract instead of typing it by hand/i),
    ).not.toBeInTheDocument()
  })

  it('shows a plain-language subtitle for Response Resource', async () => {
    renderContractView(endpointWithDTO)
    await waitFor(() =>
      expect(
        screen.getByText(/the shape your api returns — postboy checks live responses/i),
      ).toBeInTheDocument(),
    )
  })

  it('hides Generate from body / Extract from last response in the guided empty state when canEdit is false', async () => {
    renderContractView(bareEndpoint, false)
    await waitFor(() =>
      expect(
        screen.getByText(/generate the contract instead of typing it by hand/i),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: /generate from body/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /extract from last response/i })).not.toBeInTheDocument()
  })

  // ── Restricted-role banner (Phase 5.12 Track 3) ────────────────────────────

  it('shows the restricted-access notice when canEdit is false', async () => {
    renderContractView(bareEndpoint, false)
    await waitFor(() =>
      expect(screen.getByText(/view-only access to this project's contracts/i)).toBeInTheDocument(),
    )
  })

  it('does not show the restricted-access notice when canEdit is true', async () => {
    renderContractView(bareEndpoint, true)
    await waitFor(() =>
      expect(screen.getByText(/generate the contract instead of typing it by hand/i)).toBeInTheDocument(),
    )
    expect(screen.queryByText(/view-only access to this project's contracts/i)).not.toBeInTheDocument()
  })

  // ── P1-14 — "Add to Workflow" cross-link + "Used in N Workflows" indicator ─

  it('shows "Not used in any workflow yet" when no suite references this endpoint', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderContractView(bareEndpoint)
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
    renderContractView(endpointWithDTO)
    await waitFor(() => expect(screen.getByText(/used in 2 workflows/i)).toBeInTheDocument())
  })

  // Workflow-as-a-Tab (P2-7) — "Add to Workflow" now opens a new Workflow tab (rendered by
  // WorkspacePage's tab-content switch, tested in ScenarioSuiteEditView.test.tsx) instead of
  // a dialog inline in this component's own tree — assert the store actions it fires instead.
  it('"Add to Workflow" opens a new Workflow tab pre-seeded with this endpoint', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderContractView(bareEndpoint)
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

  it('hides the "Add to Workflow" button when canEdit is false, but still shows the workflow-count indicator', async () => {
    server.use(
      http.get(`${API}/projects/:projectId/scenario-suites`, () => HttpResponse.json({ data: [] })),
    )
    renderContractView(bareEndpoint, false)
    await waitFor(() =>
      expect(screen.getByText(/not used in any workflow yet/i)).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: /add to workflow/i })).not.toBeInTheDocument()
  })
})
