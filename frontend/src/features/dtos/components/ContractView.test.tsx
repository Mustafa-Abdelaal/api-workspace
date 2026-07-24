import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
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
})
