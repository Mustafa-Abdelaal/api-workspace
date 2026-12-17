import { beforeEach, describe, it, expect, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockDTO, mockResources, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { sourceEnvironmentsQueryKey } from '@/features/projects/queries/useSourceEnvironments'
import { ContractView } from './ContractView'
import { projectIntegrationsQueryKey } from '@/features/projects/queries/useProjectIntegrations'
import { listProjectIntegrations } from '@/features/projects/api'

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

  it('greets a new endpoint with a heading, two named buttons and one explainer control', async () => {
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'No contract yet' })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /build from the request body/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /build from the last response/i })).toBeInTheDocument()
    expect(screen.getByText('What is a contract?')).toBeInTheDocument()
    // The old explanation is only reachable through the control: in the tooltip and its sr-only copy,
    // never as a visible paragraph or a code sample.
    const explained = screen.getAllByText(/contracts catch bad requests/i)
    expect(explained.length).toBeGreaterThan(0)
    expect(
      explained.every((el) => el.classList.contains('sr-only') || el.closest('[data-slot="tooltip-content"]') === el),
    ).toBe(true)
    expect(screen.queryByText(/email/i)).not.toBeInTheDocument()
  })

  it('the explainer is still reachable through the control, not only on hover', async () => {
    renderContractView()
    await waitFor(() => expect(screen.getByText('What is a contract?')).toBeInTheDocument())
    expect(screen.getByText('What is a contract?')).toHaveAccessibleDescription(
      /catch bad requests and drifted responses/i,
    )
  })

  // The editor-only sentences: "build the contract" and, while neither action can run yet, how to unlock them.
  it('tells an editor to build the contract, and how to unlock the buttons while neither can run', async () => {
    renderContractView()
    await waitFor(() => expect(screen.getByText('What is a contract?')).toBeInTheDocument())
    const trigger = screen.getByText('What is a contract?')
    expect(trigger).toHaveAccessibleDescription(/build the contract instead of typing it by hand/i)
    expect(trigger).toHaveAccessibleDescription(/to unlock either action/i)
  })

  it('stops telling an editor how to unlock the buttons once a request body exists', async () => {
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: '/users', headers: [], body: '{"email":"a@b.com"}' } },
    })
    renderContractView()
    await waitFor(() => expect(screen.getByText('What is a contract?')).toBeInTheDocument())
    const trigger = screen.getByText('What is a contract?')
    expect(trigger).toHaveAccessibleDescription(/build the contract instead of typing it by hand/i)
    expect(trigger).not.toHaveAccessibleDescription(/to unlock either action/i)
  })

  it('disables both guided actions when there is no body draft and no successful response', async () => {
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /build from the request body/i })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /build from the request body/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /build from the last response/i })).toBeDisabled()
  })

  it('enables "Build from the request body" once the tab has a request body draft', async () => {
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: '/users', headers: [], body: '{"email":"a@b.com"}' } },
    })
    renderContractView()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /build from the request body/i })).toBeEnabled(),
    )
  })

  it('enables "Build from the last response" once a successful JSON response exists', async () => {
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
      expect(screen.getByRole('button', { name: /build from the last response/i })).toBeEnabled(),
    )
  })

  // An HTML/text 2xx has no shape to save (2026-10-05 UX audit UX-response-extract-nonjson).
  it('keeps "Build from the last response" disabled for a 2xx response that is not JSON', async () => {
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: { 'content-type': 'text/html' }, body: '<html></html>', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView()
    expect(await screen.findByRole('button', { name: /build from the last response/i })).toBeDisabled()
  })

  // A GET has no body, so its one runnable action — Build from the last response — must be the primary button,
  // not a permanently disabled primary "Build from the request body".
  it('makes "Build from the last response" the primary action when there is no body but a 2xx response', async () => {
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
    const extract = await screen.findByRole('button', { name: /build from the last response/i })
    expect(extract).toHaveClass('bg-primary')
    expect(screen.getByRole('button', { name: /build from the request body/i })).not.toHaveClass('bg-primary')
  })

  it('describes each section to assistive tech, not only in the hover tooltip', async () => {
    renderContractView(endpointWithDTO)
    const about = await screen.findByRole('button', { name: 'About response' })
    expect(about).toHaveAccessibleDescription(/the shape your api returns/i)
  })

  it('hides the guided empty state once a DTO already exists', async () => {
    renderContractView(endpointWithDTO)
    expect(await screen.findByRole('button', { name: 'Request body actions' })).toBeInTheDocument()
    expect(
      screen.queryByText(/generate the contract instead of typing it by hand/i),
    ).not.toBeInTheDocument()
  })

  // The 2026-10-04 redesign: two sections with one header style, explanations behind an info button.
  it('renders Request body and Response sections, with their explanations behind info buttons', async () => {
    renderContractView(endpointWithDTO)
    expect(await screen.findByRole('heading', { name: 'Request body' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Response' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'About response' })).toBeInTheDocument()
    // Visible only in the tooltip; the in-page copy is screen-reader-only, not an always-on paragraph.
    expect(screen.getByText(/the shape your api returns/i)).toHaveClass('sr-only')
  })

  it('a view-only member sees the heading and the explainer but no build buttons', async () => {
    renderContractView(bareEndpoint, false)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'No contract yet' })).toBeInTheDocument())
    expect(screen.getByText('What is a contract?')).toBeInTheDocument()
    // A viewer can't build anything, so the explainer never tells them to (UX-readonly-contract-ctas).
    expect(screen.getByText('What is a contract?')).toHaveAccessibleDescription(/catch bad requests/i)
    expect(screen.getByText('What is a contract?')).not.toHaveAccessibleDescription(/build the contract instead of typing it by hand/i)
    expect(screen.getByText('What is a contract?')).not.toHaveAccessibleDescription(/to unlock either action/i)
    expect(screen.queryByRole('button', { name: /build from the request body/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /build from the last response/i })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'View only' })).toBeInTheDocument())
  })

  // ── Restricted-role banner (Phase 5.12 Track 3) ────────────────────────────

  it('shows the restricted-access notice when canEdit is false', async () => {
    renderContractView(bareEndpoint, false)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'View only' })).toBeInTheDocument(),
    )
  })

  it('does not show the restricted-access notice when canEdit is true', async () => {
    renderContractView(bareEndpoint, true)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'No contract yet' })).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'View only' })).not.toBeInTheDocument()
  })

  it('links a Resource as a wrapped list after a {data:[…]} response', async () => {
    const user = userEvent.setup()
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...bareEndpoint, resource_id: mockResources[0].id } })
      }),
    )
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: {}, body: '{"data":[{"id":1}]}', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView(bareEndpoint)
    await user.click(await screen.findByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ response_shape: 'list', response_wrapped: true })
  })

  it('links a Resource as a paginated list after a paginated response', async () => {
    const user = userEvent.setup()
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...bareEndpoint, resource_id: mockResources[0].id } })
      }),
    )
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: {
            status: 200,
            statusText: 'OK',
            headers: {},
            body: '{"data":[{"id":1}],"links":{"first":"a","last":"b","prev":null,"next":null},"meta":{"current_page":1,"total":1}}',
            durationMs: 10,
          },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView(bareEndpoint)
    await user.click(await screen.findByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ response_shape: 'paginated', response_wrapped: true })
  })

  it('links a Resource as paginated and saves the extra root keys', async () => {
    const user = userEvent.setup()
    const patches: unknown[] = []
    const batches: unknown[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        patches.push(await request.json())
        return HttpResponse.json({ data: { ...bareEndpoint, resource_id: mockResources[0].id } })
      }),
      http.get(`${API}/endpoints/:endpointId/response-fields`, () => HttpResponse.json({ data: [] })),
      http.post(`${API}/endpoints/:endpointId/response-fields/batch`, async ({ request }) => {
        batches.push(await request.json())
        return HttpResponse.json({ data: [] }, { status: 201 })
      }),
    )
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: {
            status: 200,
            statusText: 'OK',
            headers: {},
            body: '{"success":true,"data":[{"id":1}],"links":{"first":"a"},"meta":{"current_page":1}}',
            durationMs: 10,
          },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView(bareEndpoint)
    await user.click(await screen.findByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(batches).toHaveLength(1))
    expect(patches).toEqual([{ resource_id: mockResources[0].id, response_shape: 'paginated', response_wrapped: true }])
    expect(batches[0]).toEqual({ fields: [{ name: 'success', type: 'boolean', nullable: false, required: true }] })
  })

  it('links a Resource as a bare list after a top-level array response', async () => {
    const user = userEvent.setup()
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.patch(`${API}/endpoints/:id`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: { ...bareEndpoint, resource_id: mockResources[0].id } })
      }),
    )
    useExecutionStore.setState({
      tabs: {
        [TAB_ID]: {
          status: 'success',
          response: { status: 200, statusText: 'OK', headers: {}, body: '[{"id":1}]', durationMs: 10 },
          error: null,
          lastExecutedRequest: null,
        },
      },
    })
    renderContractView(bareEndpoint)
    await user.click(await screen.findByRole('combobox', { name: /select or create resource/i }))
    await user.click(await screen.findByRole('option', { name: 'UserResource' }))

    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ response_shape: 'list', response_wrapped: false })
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

describe('ContractView — source-managed endpoint (ADR 038 §2)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ requestDrafts: {} })
    useExecutionStore.setState({ tabs: {} })
  })

  it('makes an imported endpoint\'s contract read-only with a managed-by-sync notice', async () => {
    server.use(syncedProjectIntegrationsHandler())
    renderContractView({ ...bareEndpoint, source: { key: 'GET /users', removed_at: null } })
    expect(await screen.findByText('From OpenAPI, managed by sync.')).toBeInTheDocument()
    expect(screen.getByText(/It.s read-only here; change it in the code/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /generate from body/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'View only' })).not.toBeInTheDocument()
  })

  it('keeps a hand-made endpoint in a synced project editable', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const { queryClient } = renderContractView()
    // Settle the project's integrations first, so the assertion can't pass on a not-yet-loaded list.
    await queryClient.fetchQuery({
      queryKey: projectIntegrationsQueryKey(bareEndpoint.project_id),
      queryFn: () => listProjectIntegrations(bareEndpoint.project_id),
    })
    expect(await screen.findByRole('button', { name: /build from the request body/i })).toBeInTheDocument()
    expect(screen.queryByText('From OpenAPI, managed by sync.')).not.toBeInTheDocument()
  })

  it('offers the saved examples on a synced endpoint with no Resource', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const onOpenExamples = vi.fn()
    renderWithProviders(
      <ContractView
        endpoint={{ ...bareEndpoint, source: { key: 'GET /users', removed_at: null } }}
        tabId={TAB_ID}
        canEdit
        onOpenExamples={onOpenExamples}
      />,
    )
    expect(await screen.findByText('The code defines no response shape yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /see examples/i }))
    expect(onOpenExamples).toHaveBeenCalledTimes(1)
  })
})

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
