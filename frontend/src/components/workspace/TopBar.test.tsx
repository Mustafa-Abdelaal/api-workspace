import { beforeEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import { TopBar } from './TopBar'

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

describe('TopBar', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  // ── Static chrome ─────────────────────────────────────────────────────────

  it('renders the app title', () => {
    renderTopBar()
    expect(screen.getByText('API WORKSPACE')).toBeInTheDocument()
  })

  it('renders the user email when logged in', () => {
    renderTopBar()
    expect(screen.getByText(mockUser.email)).toBeInTheDocument()
  })

  it('renders the Log out button', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  it('renders the variables panel toggle button', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toBeInTheDocument()
  })

  // ── Variables panel toggle ─────────────────────────────────────────────────

  it('toggles the variables panel open when the {…} button is clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: false })
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Toggle variables panel' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(true)
  })

  it('reflects aria-pressed=true when the variables panel is open', () => {
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderTopBar()

    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('reflects aria-pressed=false when the variables panel is closed', () => {
    useUIStore.setState({ globalVariablesPanelOpen: false })
    renderTopBar()

    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  // ── Environment selector — display ────────────────────────────────────────

  it('renders the environment selector with "No Environment" by default', () => {
    renderTopBar()
    const combobox = screen.getByRole('combobox', { name: 'Active environment' })
    expect(combobox).toBeInTheDocument()
    expect(combobox).toHaveTextContent('No Environment')
  })

  it('shows the active environment name in the selector when one is set', () => {
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Production', variables: [] }],
      activeEnvironmentId: 'env-1',
    })
    renderTopBar()

    expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent(
      'Production',
    )
  })

  // ── Environment selector — interaction ────────────────────────────────────

  it('lists all environments as options when the selector is opened', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [
        { id: 'env-1', name: 'Local', variables: [] },
        { id: 'env-2', name: 'Staging', variables: [] },
      ],
    })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))

    expect(screen.getByRole('option', { name: 'No Environment' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Local' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Staging' })).toBeInTheDocument()
  })

  it('sets the active environment in the store when an option is selected', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Staging', variables: [] }],
      activeEnvironmentId: null,
    })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await user.click(screen.getByRole('option', { name: 'Staging' }))

    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
  })

  it('clears the active environment when "No Environment" is selected', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Staging', variables: [] }],
      activeEnvironmentId: 'env-1',
    })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await user.click(screen.getByRole('option', { name: 'No Environment' }))

    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
  })

  it('shows only "No Environment" option when no environments exist', async () => {
    const user = userEvent.setup()
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))

    expect(screen.getByRole('option', { name: 'No Environment' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /local|staging|production/i })).not.toBeInTheDocument()
  })
})
