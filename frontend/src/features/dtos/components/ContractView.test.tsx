import { beforeEach, describe, it, expect } from 'vitest'
import { act, screen, waitFor, fireEvent } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockDTO, mockResources } from '@/test/handlers'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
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

// ── Field-level differences across Source Sync environments (ADR 031 §7) ─────────

const PROJECT = mockEndpoints[1].project_id
const syncedEndpoint = { ...mockEndpoints[1], source: { key: 'POST /users', removed_at: null } }
const syncedResource = { ...mockResources[0], source: { key: 'schema:UserResource' } }

function field(name: string, type = 'string', required = false, nullable = false) {
  return { name, type, required, nullable }
}

function storedContract(id: string, env: { id: string; name: string } | null, overrides: Record<string, unknown>) {
  return {
    id,
    environment: env,
    source: null,
    summary: null,
    synced_at: '2026-10-04T10:00:00.000000Z',
    compare_hash: id,
    method: 'POST',
    path: '/users',
    path_params: [],
    query_params: [],
    request_fields: [],
    response_resource_key: null,
    response_shape: 'single',
    response_wrapped: true,
    response_fields: [],
    resource_fields: [],
    ...overrides,
  }
}

const DEV = { id: 'env-dev', name: 'development' }
const PROD = { id: 'env-prod', name: 'production' }

/** Presence lists the same contracts as the endpoint route; `gate` holds the endpoint route's reply. */
function useSyncFixture(endpointContracts: ReturnType<typeof storedContract>[], gate?: Promise<void>) {
  let endpointFetches = 0
  const envRow = (e: { id: string; name: string }) => ({
    ...e, project_id: PROJECT, is_active: false, created_at: '2026-10-04T00:00:00.000000Z', updated_at: '2026-10-04T00:00:00.000000Z',
  })
  server.use(
    http.get(`${API}/projects/:projectId/environments`, () => HttpResponse.json({ data: [envRow(DEV), envRow(PROD)] })),
    http.get(`${API}/projects/:projectId/source-environments`, () =>
      HttpResponse.json({
        data: {
          contracts: endpointContracts.map(({ id, environment, source, summary, synced_at }) => ({
            id, environment, source, summary, synced_at,
          })),
          endpoints: [{ key: 'POST /users', contracts: endpointContracts.map((c) => ({ id: c.id, compare_hash: c.compare_hash })) }],
        },
      }),
    ),
    http.get(`${API}/endpoints/:endpointId/source-environments`, async () => {
      endpointFetches++
      await gate
      return HttpResponse.json({ data: endpointContracts })
    }),
    http.get(`${API}/projects/:projectId/resources`, () => HttpResponse.json({ data: [syncedResource] })),
  )
  return { endpointFetches: () => endpointFetches }
}

describe('ContractView — Source Sync environments', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ requestDrafts: {}, activeEnvironmentId: PROD.id })
    useExecutionStore.setState({ tabs: {} })
    server.use(http.get(`${API}/endpoints/:endpointId/dto`, () => HttpResponse.json({ data: mockDTO })))
  })

  it('marks request fields and query parameters by environment, relative to the active one', async () => {
    useSyncFixture([
      storedContract('c-dev', DEV, {
        query_params: [{ key: 'page', required: false }],
        request_fields: [field('email', 'string', true), field('role', 'enum', false, true), field('wallet')],
      }),
      storedContract('c-prod', PROD, {
        query_params: [{ key: 'page', required: true }],
        request_fields: [field('email', 'integer', true)],
      }),
    ])
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    // Production, the active environment, lacks role: greyed, and named where it is. Waiting on this
    // note also waits for the environment list, which makes production the reference.
    expect(await screen.findByText('on: development')).toBeInTheDocument()
    // The row holds development's email (string); production's push has it as an integer.
    expect(screen.getByText('production: integer')).toBeInTheDocument()
    const alsoOn = screen.getByRole('list', { name: 'Fields on other environments' })
    expect(alsoOn).toHaveTextContent('Also on development: wallet (string)')

    const params = screen.getByRole('list', { name: 'Query parameters by environment' })
    expect(params).toHaveTextContent('page')
    expect(params).toHaveTextContent('required')
    expect(params).toHaveTextContent('development: optional')
  })

  it('compares the response Resource\'s own fields and names a different response shape', async () => {
    useSyncFixture([
      storedContract('c-dev', DEV, {
        response_resource_key: 'schema:UserResource',
        resource_fields: [field('id', 'string', true), field('name', 'string', true), field('avatar')],
      }),
      storedContract('c-prod', PROD, {
        response_resource_key: 'schema:UserResource',
        response_shape: 'paginated',
        resource_fields: [field('id', 'string', true)],
      }),
    ])
    renderWithProviders(
      <ContractView endpoint={{ ...syncedEndpoint, resource_id: syncedResource.id }} tabId={TAB_ID} canEdit />,
    )

    expect(await screen.findByRole('list', { name: 'Response shape on other environments' })).toHaveTextContent(
      'production: Paginated list under data',
    )
    await waitFor(() => expect(screen.getByText('on: development')).toBeInTheDocument())
    expect(screen.getByRole('list', { name: 'Fields on other environments' })).toHaveTextContent(
      'Also on development: avatar (string)',
    )
  })

  it('shows nothing and fetches no endpoint contracts when only one environment has the endpoint', async () => {
    const fixture = useSyncFixture([storedContract('c-dev', DEV, { request_fields: [field('wallet')] })])
    const { queryClient } = renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    await waitFor(() => expect(queryClient.getQueryData(sourceEnvironmentsQueryKey(PROJECT))).toBeDefined())
    expect(await screen.findByText('email')).toBeInTheDocument()
    expect(screen.queryByText(/Also on/)).not.toBeInTheDocument()
    expect(fixture.endpointFetches()).toBe(0)
  })

  it('shows the tables without environment notes when the endpoint contracts fail to load', async () => {
    useSyncFixture([storedContract('c-dev', DEV, {}), storedContract('c-prod', PROD, {})])
    server.use(
      http.get(`${API}/endpoints/:endpointId/source-environments`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    expect(await screen.findByText('email')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Fields on other environments' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^production:/)).not.toBeInTheDocument()
  })
})

describe('ContractView — Source Sync environments: reference and loading', () => {
  const requestFields = {
    dev: [field('email', 'string', true), field('role', 'enum', false, true)],
    prod: [field('email', 'string', true)],
  }

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ requestDrafts: {}, activeEnvironmentId: null })
    useExecutionStore.setState({ tabs: {} })
    server.use(http.get(`${API}/endpoints/:endpointId/dto`, () => HttpResponse.json({ data: mockDTO })))
  })

  it('ignores the Manual push and compares with the most recently synced environment when none is active', async () => {
    // Most recently synced first: the Manual push, development, then production.
    useSyncFixture([
      storedContract('c-manual', null, { request_fields: [field('email', 'integer', true), field('legacy')] }),
      storedContract('c-dev', DEV, { request_fields: requestFields.dev }),
      storedContract('c-prod', PROD, { request_fields: requestFields.prod }),
    ])
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    // Relative to development: role isn't greyed, production lacks it.
    expect(await screen.findByText('not on: production')).toBeInTheDocument()
    expect(screen.queryByText('on: development')).not.toBeInTheDocument()
    // Nothing from the Manual push: no "legacy" listed, no integer email.
    expect(screen.queryByText(/Also on/)).not.toBeInTheDocument()
    expect(screen.queryByText(/: integer/)).not.toBeInTheDocument()
  })

  it('re-judges presence when the active environment changes', async () => {
    useSyncFixture([
      storedContract('c-dev', DEV, { request_fields: requestFields.dev }),
      storedContract('c-prod', PROD, { request_fields: requestFields.prod }),
    ])
    useUIStore.setState({ activeEnvironmentId: PROD.id })
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)
    expect(await screen.findByText('on: development')).toBeInTheDocument()

    act(() => useUIStore.setState({ activeEnvironmentId: DEV.id }))

    expect(await screen.findByText('not on: production')).toBeInTheDocument()
    expect(screen.queryByText('on: development')).not.toBeInTheDocument()
  })

  it('shows the fields without notes while the endpoint contracts load', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const fixture = useSyncFixture(
      [
        storedContract('c-dev', DEV, { request_fields: requestFields.dev }),
        storedContract('c-prod', PROD, { request_fields: requestFields.prod }),
      ],
      gate,
    )
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    await waitFor(() => expect(fixture.endpointFetches()).toBe(1))
    expect(await screen.findByText('email')).toBeInTheDocument()
    expect(screen.queryByText(/not on:/)).not.toBeInTheDocument()

    release()
    expect(await screen.findByText('not on: production')).toBeInTheDocument()
  })

  it('names an environment that returns a Resource when none is linked', async () => {
    useSyncFixture([
      storedContract('c-dev', DEV, { response_resource_key: 'schema:UserResource' }),
      storedContract('c-prod', PROD, {}),
    ])
    renderWithProviders(<ContractView endpoint={syncedEndpoint} tabId={TAB_ID} canEdit />)

    expect(await screen.findByRole('list', { name: 'Response shape on other environments' })).toHaveTextContent(
      'development: returns UserResource',
    )
  })
})
