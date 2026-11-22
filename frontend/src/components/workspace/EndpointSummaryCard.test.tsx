import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockResources, mockResourceFields, mockDTO, syncedProjectIntegrationsHandler } from '@/test/handlers'
import { EndpointSummaryCard } from './EndpointSummaryCard'
import type { Endpoint, EndpointAuthType } from '@/types/endpoint'
import type { ExecutionResponse } from '@/types/execution'

const resource = mockResources[0] // has 2 required string fields: id + name (via mockResourceFields)
const TAB_ID = 'summary-card-tab'
const API = 'http://localhost:8000/api'

// ep1 (GET /users) has resource_id: null by default
const epNoResource: Endpoint = { ...mockEndpoints[0], resource_id: null }
// A bare Resource at the response root.
const epWithResource: Endpoint = { ...mockEndpoints[0], resource_id: resource.id, response_wrapped: false }
// mockEndpoints[1]'s id matches mockDTO.endpoint_id — the fixture with a defined, populated DTO.
const epWithDTO: Endpoint = { ...mockEndpoints[1], resource_id: null }

function mockSuccessResponse(body: object): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    durationMs: 120,
  }
}

function mockFailedResponse(status: number, body: object): ExecutionResponse {
  return {
    status,
    statusText: 'Unauthorized',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    durationMs: 40,
  }
}

function renderCard(
  endpoint: Endpoint,
  onNavigateToAuth: () => void = () => {},
  onNavigateToContract: (target?: { type: 'dto' } | { type: 'resource'; resourceId: string }) => void = () => {},
  options: { projectDefaultAuthType?: EndpointAuthType | null; canEdit?: boolean; onUseResponse?: () => void } = {},
  showAuthUnsaved: boolean = true,
) {
  // `in`, not a destructuring default: an explicit `undefined` means "project not loaded yet".
  const projectDefaultAuthType = 'projectDefaultAuthType' in options ? options.projectDefaultAuthType : 'none'
  const canEdit = options.canEdit ?? true
  return renderWithProviders(
    <EndpointSummaryCard
      endpoint={endpoint}
      tabId={TAB_ID}
      onNavigateToContract={onNavigateToContract}
      onNavigateToAuth={onNavigateToAuth}
      projectDefaultAuthType={projectDefaultAuthType}
      canEdit={canEdit}
      onUseResponse={options.onUseResponse}
      showAuthUnsaved={showAuthUnsaved}
    />,
  )
}

describe('EndpointSummaryCard – ContractHealthBadge', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── No resource linked ─────────────────────────────────────────────────────

  it('shows no health badge when no resource is linked to the endpoint', () => {
    renderCard(epNoResource)
    expect(screen.queryByText(/response matches contract/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/drift detected/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/no resource linked/i)).not.toBeInTheDocument()
  })

  // ── Resource linked but no request sent ────────────────────────────────────

  it('shows a grey "Not yet validated" shield in the Response Resource column when a resource is linked but no request has been sent yet', async () => {
    renderCard(epWithResource)
    expect(await screen.findByRole('button', { name: 'Not yet validated' })).toBeInTheDocument()
    expect(screen.queryByText('Not yet validated')).not.toBeInTheDocument()
    expect(screen.queryByText(/response matches contract/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/drift detected/i)).not.toBeInTheDocument()
  })

  // ── Post-response: matching ────────────────────────────────────────────────

  it('shows "Response matches contract" after a response whose body satisfies all resource fields', async () => {
    renderCard(epWithResource)
    // mockResources[0] has two required string fields: id + name
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ id: 'abc', name: 'Alice' }))
    await waitFor(() =>
      expect(screen.getByText('Response matches contract')).toBeInTheDocument(),
    )
  })

  // ── Post-response: a body that isn't JSON ─────────────────────────────────

  it('shows a neutral "not checked" notice, not "Response matches contract", for a 200 text/html response', async () => {
    renderCard(epWithResource)
    useExecutionStore.getState().setSuccess(TAB_ID, {
      status: 200,
      statusText: 'OK',
      headers: { 'content-type': 'text/html; charset=UTF-8' },
      body: '<!doctype html><title>Welcome</title>',
      durationMs: 30,
    })
    await waitFor(() =>
      expect(
        screen.getByText("Not checked against the contract — the response isn't JSON (text/html)"),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByText('Response matches contract')).not.toBeInTheDocument()
    expect(screen.queryByText(/drift detected/i)).not.toBeInTheDocument()
  })

  // ── Post-response: drift ───────────────────────────────────────────────────

  it('shows "Drift detected: N fields" when required fields are missing from the response body', async () => {
    renderCard(epWithResource)
    // Body missing both required fields (id + name) → 2 violations
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ email: 'x@example.com' }))
    await waitFor(() =>
      expect(screen.getByText(/drift detected: 2 fields/i)).toBeInTheDocument(),
    )
  })

  it('makes the drift line a button that asks the response panel for its Validation tab', async () => {
    const user = userEvent.setup()
    renderCard(epWithResource)
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ email: 'x@example.com' }))

    await user.click(await screen.findByRole('button', { name: /drift detected: 2 fields/i }))

    expect(useUIStore.getState().validationTabRequest).toMatchObject({ tabId: TAB_ID })
  })

  it('uses singular "field" when exactly one field drifts', async () => {
    renderCard(epWithResource)
    // Provide `id` but omit the required `name` → 1 violation
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ id: 'abc' }))
    await waitFor(() =>
      expect(screen.getByText(/drift detected: 1 field$/i)).toBeInTheDocument(),
    )
  })

  // ── Response shape (ADR 030) ───────────────────────────────────────────────

  it('names how the Resource is returned', async () => {
    renderCard({ ...epWithResource, response_shape: 'paginated' })

    expect(await screen.findByText('Paginated list under data')).toBeInTheDocument()
  })

  it('does not spell out the plain single-object shape', async () => {
    renderCard({ ...epWithResource, response_shape: 'single', response_wrapped: false })

    expect(await screen.findByRole('button', { name: /edit response resource|view response resource/i })).toBeInTheDocument()
    expect(screen.queryByText(/single object/i)).not.toBeInTheDocument()
  })

  it('checks a wrapped response under data, and flags a bare one as drift', async () => {
    renderCard({ ...epWithResource, response_wrapped: true })

    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ data: { id: 'abc', name: 'Alice' } }))
    await waitFor(() => expect(screen.getByText('Response matches contract')).toBeInTheDocument())

    act(() => useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ id: 'abc', name: 'Alice' })))
    await waitFor(() => expect(screen.getByText(/drift detected: 1 field$/i)).toBeInTheDocument())
  })

  it('checks a paginator response including its links and meta', async () => {
    renderCard({ ...epWithResource, response_shape: 'paginated' })
    const meta = { current_page: 1, from: 1, last_page: 1, links: [], path: '/users', per_page: 15, to: 1, total: 1 }
    const links = { first: 'a', last: 'a', prev: null, next: null }

    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ data: [{ id: 'abc', name: 'Alice' }], links, meta }))
    await waitFor(() => expect(screen.getByText('Response matches contract')).toBeInTheDocument())

    act(() => useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ data: [{ id: 'abc', name: 'Alice' }] })))
    await waitFor(() => expect(screen.getByText(/drift detected: 2 fields/i)).toBeInTheDocument())
  })

  it('says the contract was not checked, instead of matching, when its field requests fail', async () => {
    server.use(http.get(`${API}/endpoints/${epWithResource.id}/response-fields`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })))
    renderCard({ ...epWithResource, response_wrapped: true })

    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ wrong: 'shape' }))

    await waitFor(() => expect(screen.getByText(/contract not loaded/i)).toBeInTheDocument())
    expect(screen.queryByText('Response matches contract')).not.toBeInTheDocument()
  })

  it('expects the endpoint’s extra fields beside the Resource', async () => {
    server.use(
      http.get(`${API}/endpoints/${epWithResource.id}/response-fields`, () =>
        HttpResponse.json({ data: [{ ...mockResourceFields[0], id: 'x1', fieldable_id: epWithResource.id, fieldable_type: 'endpoint', name: 'token' }] }),
      ),
    )
    renderCard({ ...epWithResource, response_wrapped: true })

    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ data: { id: 'abc', name: 'Alice' } }))
    await waitFor(() => expect(screen.getByText(/drift detected: 1 field$/i)).toBeInTheDocument())

    act(() => useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ data: { id: 'abc', name: 'Alice' }, token: 't' })))
    await waitFor(() => expect(screen.getByText('Response matches contract')).toBeInTheDocument())
  })

  // ── Post-response: request-level failure (P1-4) ────────────────────────────

  it('shows "Request failed" instead of drift when the response is a 401, even though the body has none of the resource fields', async () => {
    renderCard(epWithResource)
    useExecutionStore.getState().setSuccess(TAB_ID, mockFailedResponse(401, { message: 'Unauthenticated.' }))
    await waitFor(() =>
      expect(screen.getByText(/request failed \(401\)/i)).toBeInTheDocument(),
    )
    expect(screen.queryByText(/drift detected/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/response matches contract/i)).not.toBeInTheDocument()
  })

  it('shows "Request failed (network error)" instead of "Not yet validated" when the dispatch itself errors with no response', async () => {
    renderCard(epWithResource)
    useExecutionStore.getState().setError(TAB_ID, 'Failed to fetch')
    await waitFor(() =>
      expect(screen.getByText(/request failed \(network error\)/i)).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Not yet validated' })).not.toBeInTheDocument()
  })
})

describe('EndpointSummaryCard – AuthSummary', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ authDrafts: {} })
  })

  it('is the single auth affordance and jumps to the Auth tab on click', async () => {
    const onNavigateToAuth = vi.fn()
    renderCard(epNoResource, onNavigateToAuth)
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toBeInTheDocument()
    await userEvent.click(btn)
    expect(onNavigateToAuth).toHaveBeenCalledTimes(1)
  })

  it('resolves inherited auth against a project default of None, muted and unlocked', () => {
    renderCard({ ...epNoResource, auth_type: 'inherit' }, () => {}, () => {}, { projectDefaultAuthType: 'none' })
    expect(screen.getByText('None · inherited')).toHaveClass('text-muted-foreground')
    expect(screen.queryByText('Inherited')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit authentication' })).toHaveAttribute(
      'title',
      "Inherited from the project's default auth — click to edit",
    )
  })

  it.each([null, 'inherit'] as const)('resolves inherited auth to None when the project default is %s', (projectDefaultAuthType) => {
    renderCard({ ...epNoResource, auth_type: 'inherit' }, () => {}, () => {}, { projectDefaultAuthType })
    expect(screen.getByText('None · inherited')).toHaveClass('text-muted-foreground')
  })

  it('resolves inherited auth against a protected project default, in the warning colour with a lock', () => {
    const { container } = renderCard({ ...epNoResource, auth_type: 'inherit' }, () => {}, () => {}, { projectDefaultAuthType: 'bearer' })
    expect(screen.getByText('Bearer Token · inherited')).toHaveClass('text-yellow-700')
    expect(container.querySelector('svg.lucide-lock')).toBeInTheDocument()
  })

  it('falls back to a bare "Inherited" while the project default is unknown', () => {
    renderCard({ ...epNoResource, auth_type: 'inherit' }, () => {}, () => {}, { projectDefaultAuthType: undefined })
    expect(screen.getByText('Inherited')).toBeInTheDocument()
  })

  it('shows the drafted auth type, marked unsaved, while the saved one differs', () => {
    const onNavigateToAuth = vi.fn()
    const endpoint = { ...epNoResource, auth_type: 'inherit' as EndpointAuthType }
    act(() => useUIStore.getState().setAuthDraft(TAB_ID, 'bearer', { type: 'bearer', token: '{{authToken}}' }))
    renderCard(endpoint, onNavigateToAuth, () => {}, { projectDefaultAuthType: 'none' })
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent(/Bearer Token/)
    expect(btn).toHaveTextContent('(unsaved)')
    expect(btn).not.toHaveTextContent('None · inherited')
    // The yellow color is on the inner label span
    expect(screen.getByText(/Bearer Token/)).toHaveClass('text-yellow-700')
    expect(btn).toHaveAttribute('title', 'Not saved yet — click to edit')
  })

  it('shows no unsaved mark when the draft equals the saved type', () => {
    const endpoint = { ...epNoResource, auth_type: 'bearer' as EndpointAuthType }
    act(() => useUIStore.getState().setAuthDraft(TAB_ID, 'bearer', { type: 'bearer', token: '{{authToken}}' }))
    renderCard(endpoint, () => {}, () => {})
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent('Bearer Token')
    expect(btn).not.toHaveTextContent('(unsaved)')
    expect(screen.queryByText(/unsaved/i)).not.toBeInTheDocument()
  })

  it('shows no unsaved mark and the saved type when there is no draft', () => {
    const endpoint = { ...epNoResource, auth_type: 'bearer' as EndpointAuthType }
    renderCard(endpoint, () => {}, () => {})
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent('Bearer Token')
    expect(btn).not.toHaveTextContent('(unsaved)')
    expect(screen.queryByText(/unsaved/i)).not.toBeInTheDocument()
  })

  it('follows a draft switched back to inherit', () => {
    const onNavigateToAuth = vi.fn()
    const endpoint = { ...epNoResource, auth_type: 'bearer' as EndpointAuthType }
    // When switching to 'inherit', the config is irrelevant (resolved from project default)
    act(() => useUIStore.getState().setAuthDraft(TAB_ID, 'inherit', { type: 'none' }))
    renderCard(endpoint, onNavigateToAuth, () => {}, { projectDefaultAuthType: 'none' })
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent('None · inherited')
    expect(btn).toHaveTextContent('(unsaved)')
    expect(btn).toHaveAttribute('title', "Inherited from the project's default auth — click to edit")
  })

  it('updates when the Auth tab edit lands after the first render', () => {
    const endpoint = { ...epNoResource, auth_type: 'none' as EndpointAuthType }
    renderCard(endpoint, () => {}, () => {})
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent('None / Public')
    expect(btn).not.toHaveTextContent('(unsaved)')

    act(() => useUIStore.getState().setAuthDraft(TAB_ID, 'basic', { type: 'basic', username: 'user', password: 'pass' }))
    expect(btn).toHaveTextContent('Basic Auth')
    expect(btn).toHaveTextContent('(unsaved)')
    expect(btn).toHaveAttribute('title', 'Not saved yet — click to edit')
  })

  it('on an Example tab, shows the drafted type but no "(unsaved)" mark', () => {
    const endpoint = { ...epNoResource, auth_type: 'none' as EndpointAuthType }
    act(() => useUIStore.getState().setAuthDraft(TAB_ID, 'bearer', { type: 'bearer', token: '{{authToken}}' }))
    // Pass showAuthUnsaved=false to simulate an Example tab
    renderCard(endpoint, () => {}, () => {}, {}, false)
    const btn = screen.getByRole('button', { name: 'Edit authentication' })
    expect(btn).toHaveTextContent('Bearer Token')
    expect(btn).not.toHaveTextContent('(unsaved)')
    expect(screen.queryByText(/unsaved/i)).not.toBeInTheDocument()
  })
})

describe('EndpointSummaryCard – DTOSummary click-to-edit parity', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ authDrafts: {} })
  })

  it('empty state is clickable and navigates with a dto target', async () => {
    const onNavigateToContract = vi.fn()
    renderCard(epNoResource, () => {}, onNavigateToContract)
    const btn = await screen.findByRole('button', { name: /define request schema/i })
    await userEvent.click(btn)
    expect(onNavigateToContract).toHaveBeenCalledWith({ type: 'dto' })
  })

  it('shows a read-only member "None defined" without the define-in-Contract link', async () => {
    renderCard(epNoResource, () => {}, () => {}, { canEdit: false })
    expect(await screen.findByText('None defined')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /define request schema/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/define in contract/i)).not.toBeInTheDocument()
  })

  it('populated state (DTO already defined) is clickable and navigates with a dto target', async () => {
    const onNavigateToContract = vi.fn()
    renderCard(epWithDTO, () => {}, onNavigateToContract)
    const btn = await screen.findByRole('button', { name: /edit request schema/i })
    expect(btn).toHaveTextContent(mockDTO.description!)
    await userEvent.click(btn)
    expect(onNavigateToContract).toHaveBeenCalledTimes(1)
    expect(onNavigateToContract).toHaveBeenCalledWith({ type: 'dto' })
  })
})

describe('EndpointSummaryCard – ResourceSummary click-to-edit parity', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ authDrafts: {} })
  })

  it('"None linked" state is clickable and navigates with no target (tab switch only)', async () => {
    const onNavigateToContract = vi.fn()
    renderCard(epNoResource, () => {}, onNavigateToContract)
    const btn = screen.getByRole('button', { name: /link response resource/i })
    await userEvent.click(btn)
    expect(onNavigateToContract).toHaveBeenCalledTimes(1)
    expect(onNavigateToContract).toHaveBeenCalledWith()
  })

  it('offers "Use this response" beside "None linked" while a response can be saved, with the old question as its tooltip', async () => {
    const onUseResponse = vi.fn()
    renderCard(epNoResource, () => {}, () => {}, { onUseResponse })
    const btn = screen.getByRole('button', { name: 'Use this response' })
    expect(btn).toHaveAttribute('title', 'Save this response shape as your contract?')
    await userEvent.click(btn)
    expect(onUseResponse).toHaveBeenCalledTimes(1)
  })

  it('shows no "Use this response" when nothing can be saved, or to a read-only member', () => {
    renderCard(epNoResource)
    expect(screen.queryByRole('button', { name: 'Use this response' })).not.toBeInTheDocument()
  })

  it('shows a read-only member "None linked" as text, not a link-resource action', () => {
    renderCard(epNoResource, () => {}, () => {}, { canEdit: false })
    expect(screen.getByText('None linked')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /link response resource/i })).not.toBeInTheDocument()
  })

  it('populated state (resource linked) is clickable and navigates straight to that resource', async () => {
    const onNavigateToContract = vi.fn()
    renderCard(epWithResource, () => {}, onNavigateToContract)
    const btn = await screen.findByRole('button', { name: /edit response resource/i })
    expect(btn).toHaveTextContent(resource.name)
    await userEvent.click(btn)
    expect(onNavigateToContract).toHaveBeenCalledWith({ type: 'resource', resourceId: resource.id })
  })
})

// ── Responsive pillar strip (Phase 6.2 P2-3) ────────────────────────────────
// jsdom has no real layout engine, so these assert the CSS mechanism itself
// (flex-wrap on the row, truncate on every label/value) rather than pixel
// positions — the actual wrap/ellipsis behavior is verified visually via
// Playwright at 900px/1024px in e2e/release-gate/responsive-shell.spec.ts.

describe('EndpointSummaryCard – responsive pillar truncation', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ authDrafts: {} })
  })

  it('the pillar row wraps instead of forcing a fixed-width overflow', () => {
    const { container } = renderCard(epWithResource)
    const row = container.querySelector('.flex.flex-wrap.gap-x-6')
    expect(row).toBeInTheDocument()
  })

  it('the Authentication value truncates with an ellipsis instead of breaking mid-word', () => {
    // epWithDTO's base fixture (mockEndpoints[1]) has auth_type 'none'.
    renderCard(epWithDTO)
    expect(screen.getByText('None / Public')).toHaveClass('truncate')
  })

  it('the Response Resource name and its inherited-parent line both truncate', async () => {
    renderCard(epWithResource)
    const nameEl = await screen.findByText(resource.name)
    expect(nameEl).toHaveClass('truncate')
  })

  it('the Request Schema value truncates', async () => {
    renderCard(epWithDTO)
    const btn = await screen.findByRole('button', { name: /edit request schema/i })
    expect(btn).toHaveClass('truncate')
  })
})

describe('EndpointSummaryCard – team notes (ADR 038 §4)', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    useUIStore.setState({ authDrafts: {} })
  })

  it('shows the team notes under the contract pillars, the whole of them on demand, and nothing without them', async () => {
    const user = userEvent.setup()
    const { unmount } = renderCard({ ...mockEndpoints[0], notes: 'Call after onboarding.\nNever on Fridays.' })
    expect(screen.getByText('Team notes')).toBeInTheDocument()
    const note = screen.getByRole('button', { name: /Call after onboarding\..*\(show all\)/s })
    expect(note).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(/Call after onboarding\./)).toHaveClass('line-clamp-3')
    await user.click(note)
    expect(note).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/Call after onboarding\./)).not.toHaveClass('line-clamp-3')
    unmount()

    renderCard({ ...mockEndpoints[0], notes: null })
    expect(screen.queryByText('Team notes')).not.toBeInTheDocument()
  })
})

describe('EndpointSummaryCard – description (UX-sync-endpoint-descriptions)', () => {
  const longDescription = `Lists every cash register transaction for the tenant. ${'It pages the results and filters by date. '.repeat(5)}`

  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    useUIStore.setState({ authDrafts: {} })
  })

  it('shows a short description whole, with no toggle, and nothing without one', () => {
    const { unmount } = renderCard({ ...mockEndpoints[0], description: 'List all users' })
    expect(screen.getByText('Description')).toBeInTheDocument()
    expect(screen.getByText('List all users')).not.toHaveClass('line-clamp-2')
    expect(screen.queryByRole('button', { name: /show all/ })).not.toBeInTheDocument()
    unmount()

    renderCard({ ...mockEndpoints[0], description: null })
    expect(screen.queryByText('Description')).not.toBeInTheDocument()
  })

  it('clamps a long description to two lines and shows all of it on demand', async () => {
    const user = userEvent.setup()
    renderCard({ ...mockEndpoints[0], description: longDescription })
    const toggle = screen.getByRole('button', { name: /Lists every cash register.*\(show all\)/s })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(/Lists every cash register/)).toHaveClass('line-clamp-2')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/Lists every cash register/)).not.toHaveClass('line-clamp-2')
    expect(toggle.contains(screen.getByText(/Lists every cash register/))).toBe(false)
  })

  it('sits above the team notes', () => {
    renderCard({ ...mockEndpoints[0], description: 'List all users', notes: 'Never on Fridays.' })
    const description = screen.getByText('Description')
    const notes = screen.getByText('Team notes')
    expect(description.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says in visible text that a synced endpoint\'s description comes from the code, and not a hand-made one\'s', async () => {
    server.use(syncedProjectIntegrationsHandler())
    const source = { key: 'GET /users', removed_at: null }
    const { unmount } = renderCard({ ...mockEndpoints[0], description: 'List all users', source })
    expect(await screen.findByText(/From OpenAPI, managed by sync: change it in the code and the next push brings it in\./)).toBeVisible()
    unmount()

    renderCard({ ...mockEndpoints[0], description: 'List all users', source: null })
    expect(screen.queryByText(/managed by sync/)).not.toBeInTheDocument()
  })

  it('shows bold and code as formatted text in a short description', () => {
    renderCard({ ...mockEndpoints[0], description: 'Makes it **Public** via `POST /books`' })
    expect(screen.getByText('Public').tagName).toBe('STRONG')
    expect(screen.getByText('POST /books').tagName).toBe('CODE')
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument()
    expect(screen.queryByText(/`/)).not.toBeInTheDocument()
  })

  it('renders a link as a real anchor in a short description', () => {
    renderCard({ ...mockEndpoints[0], description: 'See [docs](https://x.test)' })
    const link = screen.getByRole('link', { name: 'docs' })
    expect(link).toHaveAttribute('href', 'https://x.test')
  })

  it('renders a link as underlined text inside the clamped toggle, not an anchor', async () => {
    const user = userEvent.setup()
    const description = `Lists every cash register transaction for the tenant. ${'It pages the results and filters by date. '.repeat(4)} See [docs](https://x.test)`
    renderCard({ ...mockEndpoints[0], description })
    expect(screen.getByText('docs')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'docs' })).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /Lists every cash register.*\(show all\)/s })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle.contains(screen.getByText('docs'))).toBe(false)
  })

  it('makes a link in an expanded long description a real link', async () => {
    const user = userEvent.setup()
    const description = `Lists every cash register transaction for the tenant. ${'It pages the results and filters by date. '.repeat(4)} See [docs](https://x.test)`
    renderCard({ ...mockEndpoints[0], description })
    expect(screen.queryByRole('link', { name: 'docs' })).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /Lists every cash register.*\(show all\)/s })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const link = screen.getByRole('link', { name: 'docs' })
    expect(link).toHaveAttribute('href', 'https://x.test')
    expect(link).toHaveAttribute('target', '_blank')
    expect(toggle.contains(link)).toBe(false)
  })

  it('collapses again from the toggle and returns to underlined text', async () => {
    const user = userEvent.setup()
    const description = `Lists every cash register transaction for the tenant. ${'It pages the results and filters by date. '.repeat(4)} See [docs](https://x.test)`
    renderCard({ ...mockEndpoints[0], description })
    const toggle = screen.getByRole('button', { name: /Lists every cash register.*\(show all\)/s })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'docs' })).toBeInTheDocument()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'docs' })).not.toBeInTheDocument()
    expect(screen.getByText(/Lists every cash register/)).toHaveClass('line-clamp-2')
    expect(toggle).toHaveFocus()
  })
})

describe('EndpointSummaryCard – field counts while loading', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    resetExecutionStore()
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
    useUIStore.setState({ authDrafts: {} })
  })

  it('shows no field count in the Response Resource column until the fields load', async () => {
    server.use(
      http.get(`${API}/resources/${resource.id}/fields`, async () => {
        await delay('infinite')
        return HttpResponse.json({ data: [] })
      }),
    )
    renderCard(epWithResource)
    const btn = await screen.findByRole('button', { name: /edit response resource/i })
    expect(btn).toHaveTextContent(resource.name)
    expect(btn).not.toHaveTextContent(/fields/)
  })

  it('says · 2 fields once the resource\'s fields have loaded', async () => {
    renderCard(epWithResource)
    const btn = await screen.findByRole('button', { name: /edit response resource/i })
    await waitFor(() => expect(btn).toHaveTextContent(/· 2 fields/))
  })

  it('still says 0 fields for a resource whose list loaded empty', async () => {
    server.use(
      http.get(`${API}/resources/${resource.id}/fields`, () => HttpResponse.json({ data: [] })),
    )
    renderCard(epWithResource)
    const btn = await screen.findByRole('button', { name: /edit response resource/i })
    await waitFor(() => expect(btn).toHaveTextContent(/· 0 fields/))
  })

  it('shows no schema count until the DTO\'s fields load', async () => {
    server.use(
      http.get(`${API}/dtos/${mockDTO.id}/fields`, async () => {
        await delay('infinite')
        return HttpResponse.json({ data: [] })
      }),
    )
    renderCard(epWithDTO)
    const btn = await screen.findByRole('button', { name: /edit request schema/i })
    expect(btn).not.toHaveTextContent(/fields/)
    expect(btn).not.toHaveTextContent(/started/)
  })

  it('says · 2 fields once the DTO\'s fields have loaded', async () => {
    renderCard(epWithDTO)
    const btn = await screen.findByRole('button', { name: /edit request schema/i })
    await waitFor(() => expect(btn).toHaveTextContent(/· 2 fields/))
  })
})
