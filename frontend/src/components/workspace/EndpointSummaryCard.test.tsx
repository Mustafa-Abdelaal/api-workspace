import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useExecutionStore, resetExecutionStore } from '@/stores/executionStore'
import { mockUser, mockEndpoints, mockResources } from '@/test/handlers'
import { EndpointSummaryCard } from './EndpointSummaryCard'
import type { Endpoint } from '@/types/endpoint'
import type { ExecutionResponse } from '@/types/execution'

const resource = mockResources[0] // has 2 required string fields: id + name (via mockResourceFields)
const TAB_ID = 'summary-card-tab'

// ep1 (GET /users) has resource_id: null by default
const epNoResource: Endpoint = { ...mockEndpoints[0], resource_id: null }
const epWithResource: Endpoint = { ...mockEndpoints[0], resource_id: resource.id }

function mockSuccessResponse(body: object): ExecutionResponse {
  return {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    durationMs: 120,
  }
}

function renderCard(endpoint: Endpoint) {
  return renderWithProviders(
    <EndpointSummaryCard
      endpoint={endpoint}
      tabId={TAB_ID}
      onNavigateToContract={() => {}}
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

  it('shows no health badge when a resource is linked but no request has been sent yet', () => {
    renderCard(epWithResource)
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

  // ── Post-response: drift ───────────────────────────────────────────────────

  it('shows "Drift detected: N fields" when required fields are missing from the response body', async () => {
    renderCard(epWithResource)
    // Body missing both required fields (id + name) → 2 violations
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ email: 'x@example.com' }))
    await waitFor(() =>
      expect(screen.getByText(/drift detected: 2 fields/i)).toBeInTheDocument(),
    )
  })

  it('uses singular "field" when exactly one field drifts', async () => {
    renderCard(epWithResource)
    // Provide `id` but omit the required `name` → 1 violation
    useExecutionStore.getState().setSuccess(TAB_ID, mockSuccessResponse({ id: 'abc' }))
    await waitFor(() =>
      expect(screen.getByText(/drift detected: 1 field$/i)).toBeInTheDocument(),
    )
  })
})
