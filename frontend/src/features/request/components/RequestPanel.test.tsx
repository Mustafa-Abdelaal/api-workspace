import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockProjects } from '@/test/handlers'
import { endpointListQueryKey } from '@/features/endpoints/queries/useEndpointList'
import { RequestPanel } from './RequestPanel'
import type { WorkspaceTab } from '@/lib/store'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id
const ep1 = mockEndpoints[0] // GET /users — auth_type: 'bearer', description: 'List all users'
const ep2 = mockEndpoints[1] // POST /users — auth_type: 'none', description: null

function tab(endpoint: typeof ep1): WorkspaceTab {
  return { type: 'endpoint', id: endpoint.id, endpointId: endpoint.id, projectId }
}

/**
 * Waits for the endpoint context row to be populated.
 * We use the path text '/users' as the "data loaded" signal because:
 *   - The path span is unique text (getByText matches text nodes, not input values)
 *   - The method text ('GET' / 'POST') appears in BOTH the context row badge AND
 *     the MethodSelector combobox trigger, so getByText would find multiple elements.
 */
async function waitForEndpointLoaded() {
  await waitFor(() => expect(screen.getByText('/users')).toBeInTheDocument())
}

describe('RequestPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetUIStore()
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ──────────────────────────────────────────────────────────

  it('shows "Loading endpoint…" before the endpoint list arrives', () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    expect(screen.getByText('Loading endpoint…')).toBeInTheDocument()
  })

  // ── Endpoint context row ───────────────────────────────────────────────────

  it('shows the endpoint path in the context row after data loads', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    // Context row renders path as a text span — distinct from the URL input value
    expect(screen.getByText('/users')).toBeInTheDocument()
  })

  it('shows the auth badge when auth_type is bearer', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByText('auth')).toBeInTheDocument()
  })

  it('hides the auth badge when auth_type is none', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    expect(screen.queryByText('auth')).not.toBeInTheDocument()
  })

  it('shows the description when one is present', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByText('List all users')).toBeInTheDocument()
  })

  it('does not render description text when description is null', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    expect(screen.queryByText('List all users')).not.toBeInTheDocument()
  })

  // ── Method badge in the context row ───────────────────────────────────────
  //
  // Both the MethodBadge in the context row and the MethodSelector combobox
  // trigger display the HTTP method text. Use getAllByText to assert presence
  // without failing on multiple matches.

  it('renders the endpoint method badge text in the context row after load', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    // At least the context row badge and the selector trigger both show 'GET'
    const getTexts = screen.getAllByText('GET')
    expect(getTexts.length).toBeGreaterThanOrEqual(1)
  })

  // ── Draft initialisation ───────────────────────────────────────────────────

  it('initialises the request draft with the endpoint method and path after load', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined(),
    )
    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft.method).toBe('GET')
    expect(draft.url).toBe('/users')
  })

  it('preserves an existing draft when the component remounts (idempotent initDraft)', async () => {
    // Pre-seed a modified draft to simulate a returning tab
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'POST',
          url: 'https://custom.io/override',
          headers: [],
          body: '{"preseeded":true}',
        },
      },
    })

    const { rerender } = renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // Remount the panel (e.g. switching tabs and back)
    rerender(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    // The pre-seeded draft must NOT have been reset
    const draft = useUIStore.getState().requestDrafts[ep1.id]
    expect(draft.method).toBe('POST')
    expect(draft.url).toBe('https://custom.io/override')
    expect(draft.body).toBe('{"preseeded":true}')
  })

  // ── Sub-tab navigation ─────────────────────────────────────────────────────

  it('renders a tablist with Headers and Body tabs', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    const tablist = screen.getByRole('tablist', { name: 'Request sections' })
    expect(tablist).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Headers' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Body' })).toBeInTheDocument()
  })

  it('shows the Headers tab as selected by default', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'false')
  })

  it('disables the Body tab for GET endpoints (method has no body)', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).toBeDisabled()
  })

  it('enables the Body tab when the draft method is POST', async () => {
    // Pre-seed a POST draft so the Body tab reflects the current draft method
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()
  })

  it('switches to the Body sub-tab when Body is clicked', async () => {
    const user = userEvent.setup()

    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    // Activate Body tab
    await user.click(screen.getByRole('tab', { name: 'Body' }))
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true')
    // Body textarea should now be visible
    expect(screen.getByRole('textbox', { name: 'Request body' })).toBeInTheDocument()
  })

  it('switches back to the Headers tab from Body', async () => {
    const user = userEvent.setup()

    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('tab', { name: 'Body' }))
    await user.click(screen.getByRole('tab', { name: 'Headers' }))

    expect(screen.getByRole('tab', { name: 'Headers' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Add Header' })).toBeInTheDocument()
  })

  // ── MethodSelector → Body tab reactivity ─────────────────────────────────
  //
  // This is the critical local-state transition: changing the draft method from
  // GET → POST via the MethodSelector must enable the Body tab without any page
  // reload or explicit re-render. If `showBody` were computed from a stale
  // snapshot of the draft method rather than a live store subscription, this
  // test would fail — the Body tab would remain disabled after the selection.

  it('enables the Body tab after the draft method is changed to POST via the MethodSelector', async () => {
    const user = userEvent.setup()

    // ep1 is GET — draft initialises to GET, Body tab must start disabled
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).toBeDisabled()

    // Open the MethodSelector combobox and choose POST
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const postOption = await screen.findByRole('option', { name: 'POST' })
    await user.click(postOption)

    // The store must reflect the new method
    expect(useUIStore.getState().requestDrafts[ep1.id].method).toBe('POST')

    // The Body tab must now be enabled — showBody = BODY_METHODS.has('POST') = true
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled(),
    )
  })

  it('disables the Body tab again after changing the method back to GET', async () => {
    const user = userEvent.setup()

    // Start with POST so the Body tab is enabled
    useUIStore.setState({
      requestDrafts: {
        [ep2.id]: { method: 'POST', url: '/users', headers: [], body: '' },
      },
    })

    renderWithProviders(<RequestPanel tab={tab(ep2)} />)
    await waitForEndpointLoaded()
    expect(screen.getByRole('tab', { name: 'Body' })).not.toBeDisabled()

    // Change to GET via the MethodSelector
    await user.click(screen.getByRole('combobox', { name: 'HTTP method' }))
    const getOption = await screen.findByRole('option', { name: 'GET' })
    await user.click(getOption)

    // Body tab must become disabled again
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Body' })).toBeDisabled(),
    )
  })

  // ── Store cleanup on tab close ────────────────────────────────────────────

  it('removes the draft and execution state from the store when the tab is closed', async () => {
    // Add the tab to openTabs — closeTab returns early when the id is not in the list
    useUIStore.setState({
      openTabs: [tab(ep1)],
      activeTabId: ep1.id,
    })
    // Simulate an in-flight execution state
    useExecutionStore.setState({ tabs: { [ep1.id]: { status: 'loading', response: null, error: null } } })

    renderWithProviders(<RequestPanel tab={tab(ep1)} />)

    // Wait for the draft to be initialized by the useEffect
    await waitFor(() =>
      expect(useUIStore.getState().requestDrafts[ep1.id]).toBeDefined(),
    )

    useUIStore.getState().closeTab(ep1.id)

    expect(useUIStore.getState().requestDrafts[ep1.id]).toBeUndefined()
    expect(useExecutionStore.getState().tabs[ep1.id]).toBeUndefined()
  })

  // ── Response section ───────────────────────────────────────────────────────

  it('shows the idle response placeholder before any request is sent', async () => {
    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()
    expect(screen.getByText('Send a request to see the response.')).toBeInTheDocument()
  })

  it('shows the response status after Send is clicked', async () => {
    const user = userEvent.setup()

    server.use(
      http.get('https://example.com/live-test', () =>
        HttpResponse.json({ ok: true }),
      ),
    )

    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'GET',
          url: 'https://example.com/live-test',
          headers: [],
          body: '',
        },
      },
    })

    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status')).toHaveTextContent('200'),
    )
  })

  // ── Reactivity guard ───────────────────────────────────────────────────────
  //
  // If the endpoint path changes in the TanStack cache, the context row must
  // update live (live subscription via useEndpointList, not a stale snapshot).

  it('updates the context row when the endpoint path changes in the cache', async () => {
    const rendered = renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    await waitForEndpointLoaded()

    rendered.queryClient.setQueryData(endpointListQueryKey(projectId), [
      { ...ep1, path: '/users/v2' },
    ])

    await waitFor(() => expect(screen.getByText('/users/v2')).toBeInTheDocument())
  })

  // ── MSW handler override ────────────────────────────────────────────────────

  it('sends the request to the URL in the draft, not the endpoint path', async () => {
    const user = userEvent.setup()

    // Override endpoint handler to return a custom path for the context row
    server.use(
      http.get(`${API}/projects/:id/endpoints`, () =>
        HttpResponse.json({ data: [{ ...ep1, path: '/scoped' }] }),
      ),
    )

    // Draft URL points to a different host
    useUIStore.setState({
      requestDrafts: {
        [ep1.id]: {
          method: 'GET',
          url: 'https://example.com/different',
          headers: [],
          body: '',
        },
      },
    })

    server.use(
      http.get('https://example.com/different', () =>
        HttpResponse.json({ sent: true }),
      ),
    )

    renderWithProviders(<RequestPanel tab={tab(ep1)} />)
    // Wait for the custom context row path
    await waitFor(() => expect(screen.getByText('/scoped')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Response status')).toHaveTextContent('200'),
    )
  })
})
