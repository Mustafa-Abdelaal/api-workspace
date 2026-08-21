import { beforeEach, describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockEndpoints } from '@/test/handlers'
import { AuthPanel } from './AuthPanel'
import type { Endpoint } from '@/types/endpoint'

const PROJECT_ID = mockEndpoints[0].project_id
const TAB_ID = 'tab-auth-test'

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
    // saveStatus is module-scoped across this file's whole run (CLAUDE.md §9) — reset
    // per test so an earlier test's autosave doesn't leak into this one's assertion.
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: undefined as never } }))
  })

  // ── Auth type display ──────────────────────────────────────────────────────

  it('shows no-auth description for auth_type none', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByText(/No authentication headers will be sent/i)).toBeInTheDocument()
  })

  it('shows inherit description for auth_type inherit', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'inherit' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByText(/inherited from the project/i)).toBeInTheDocument()
  })

  it('shows Bearer token input for auth_type bearer', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  // ── Autosave (2026-08-20 UX audit P2-2) ────────────────────────────────────

  it('has no explicit Save Auth button — auth changes autosave like Params/Headers', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument()
  })

  it('shows Username and Password inputs for auth_type basic', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'basic' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  it('shows key variable and header name inputs for auth_type api_key', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'api_key' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('textbox', { name: 'API key variable name' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'API key header name' })).toBeInTheDocument()
  })

  // ── Auth type selector ─────────────────────────────────────────────────────

  it('renders all five auth type buttons', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint()} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('button', { name: 'No Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Inherit from Project' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Basic Auth' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'API Key' })).toBeInTheDocument()
  })

  it('exposes the selected auth type via aria-pressed, not color alone', () => {
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'bearer' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )
    expect(screen.getByRole('button', { name: 'Bearer Token' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'No Auth' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('switching to Bearer Token reveals the token input', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(screen.getByRole('textbox', { name: 'Bearer token' })).toBeInTheDocument()
  })

  it('switching to Basic Auth reveals username and password inputs', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    await user.click(screen.getByRole('button', { name: 'Basic Auth' }))

    expect(screen.getByRole('textbox', { name: 'Basic auth username' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Basic auth password' })).toBeInTheDocument()
  })

  // ── Shared save status reporting ────────────────────────────────────────────

  it('reports unsaved to the shared save-status store immediately after switching auth type', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <AuthPanel endpoint={makeEndpoint({ auth_type: 'none' })} projectId={PROJECT_ID} tabId={TAB_ID} />,
    )

    expect(useUIStore.getState().saveStatus[TAB_ID]).toBeUndefined()

    await user.click(screen.getByRole('button', { name: 'Bearer Token' }))

    expect(useUIStore.getState().saveStatus[TAB_ID]).toBe('unsaved')
  })
})
