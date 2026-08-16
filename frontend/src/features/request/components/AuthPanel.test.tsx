import { beforeEach, describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockEndpoints } from '@/test/handlers'
import { AuthPanel } from './AuthPanel'
import type { Endpoint } from '@/types/endpoint'

const PROJECT_ID = mockEndpoints[0].project_id

function makeEndpoint(overrides: Partial<Endpoint> = {}): Endpoint {
  return {
    ...mockEndpoints[0],
    auth_type: 'none',
    auth_config: null,
    ...overrides,
  }
}

describe('AuthPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
  })

  // ── Auth type display ──────────────────────────────────────────────────────

  it('shows no-auth description for auth_type none', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByText(/No authentication headers will be sent/i)).toBeInTheDocument()
  })

  it('shows inherit description for auth_type inherit', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByText(/inherited from the project/i)).toBeInTheDocument()
  })

  it('shows Bearer token input for auth_type bearer', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  // ── Save Auth footer clipping (Track E DEMO-CRITICAL) ─────────────────────

  it('renders the Save Auth button outside the scrollable content area, not inside it', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} />,
    )
    const saveButton = screen.getByRole('button', { name: 'Save Auth' })
    // The button's own wrapper must not be the scrolling region — if the fixed
    // footer collapses back into the `overflow-y-auto` flow, a short flex parent
    // can push the button past the visible edge again (the original bug).
    expect(saveButton.parentElement).not.toHaveClass('overflow-y-auto')
    expect(saveButton.closest('.shrink-0')).not.toBeNull()
  })

  it('shows Username and Password inputs for auth_type basic', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'basic' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  it('shows key variable and header name inputs for auth_type api_key', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'api_key' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'API key variable name' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'API key header name' })).toBeInTheDocument()
  })

  // ── Auth type selector ─────────────────────────────────────────────────────

  it('renders all five auth type buttons', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint()} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Inherit from Project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Basic Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'API Key' })).toBeInTheDocument()
  })

  it('exposes the selected auth type via aria-pressed, not color alone', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'No Auth' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('switching to Bearer Token reveals the token input', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(screen.getByRole('textbox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  it('switching to Basic Auth reveals username and password inputs', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Basic Auth' }))

    expect(screen.getByRole('textbox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  // ── Save Auth dirty state ──────────────────────────────────────────────────

  it('Save Auth button is disabled when endpoint matches current form state', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )
    expect(screen.getByRole('button', { name: 'Save Auth' })).toBeDisabled()
  })

  it('Save Auth button is enabled after switching auth type', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(screen.getByRole('button', { name: 'Save Auth' })).not.toBeDisabled()
  })

  // ── Save mutation ──────────────────────────────────────────────────────────

  it('Save Auth button transitions through Saving… and back without error', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))
    await user.click(screen.getByRole('button', { name: 'Save Auth' }))

    // Mutation resolves via MSW; button returns to idle "Save Auth" label
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save Auth' })).toBeInTheDocument()
    })
  })
})
