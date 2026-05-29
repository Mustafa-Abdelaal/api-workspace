import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { GlobalVariablesPanel } from './GlobalVariablesPanel'

function renderPanel() {
  return renderWithProviders(<GlobalVariablesPanel />)
}

describe('GlobalVariablesPanel', () => {
  beforeEach(() => {
    resetUIStore()
  })

  // ── Empty state ───────────────────────────────────────────────────────────

  it('shows the empty state message when no variables exist', () => {
    renderPanel()
    expect(screen.getByText('No variables yet. Add one below.')).toBeInTheDocument()
  })

  it('renders the panel heading and Add Variable button', () => {
    renderPanel()
    expect(screen.getByRole('complementary', { name: 'Global Variables' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add variable/i })).toBeInTheDocument()
  })

  // ── Add row ───────────────────────────────────────────────────────────────

  it('adds a new empty row when Add Variable is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))

    expect(screen.queryByText('No variables yet. Add one below.')).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(1)
    expect(screen.getAllByLabelText('Variable value')).toHaveLength(1)
  })

  it('adds multiple rows independently', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.click(screen.getByRole('button', { name: /add variable/i }))

    expect(screen.getAllByLabelText('Variable name')).toHaveLength(3)
  })

  // ── Edit row ──────────────────────────────────────────────────────────────

  it('updates the variable key in the store when typed', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'base_url')

    const { globalVariables } = useUIStore.getState()
    expect(globalVariables[0].key).toBe('base_url')
  })

  it('updates the variable value in the store when typed', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable value'), 'https://api.example.com')

    const { globalVariables } = useUIStore.getState()
    expect(globalVariables[0].value).toBe('https://api.example.com')
  })

  // ── Remove row ────────────────────────────────────────────────────────────

  it('removes a row when its Remove button is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    expect(screen.queryAllByLabelText('Variable name')).toHaveLength(0)
    expect(screen.getByText('No variables yet. Add one below.')).toBeInTheDocument()
  })

  it('removes the correct row when multiple rows exist', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.click(screen.getByRole('button', { name: /add variable/i }))

    const nameInputs = screen.getAllByLabelText('Variable name')
    await user.type(nameInputs[0], 'first')
    await user.type(nameInputs[1], 'second')

    // Remove first row
    const removeButtons = screen.getAllByRole('button', { name: 'Remove variable' })
    await user.click(removeButtons[0])

    await waitFor(() => {
      expect(screen.getAllByLabelText('Variable name')).toHaveLength(1)
      expect(useUIStore.getState().globalVariables[0].key).toBe('second')
    })
  })

  // ── Close panel ───────────────────────────────────────────────────────────

  it('calls toggleGlobalVariablesPanel when the close button is clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderPanel()

    await user.click(screen.getByRole('button', { name: 'Close variables panel' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(false)
  })

  // ── Zustand reactivity guard ──────────────────────────────────────────────

  it('renders seeded variables from the store on mount', () => {
    useUIStore.setState({
      globalVariables: [
        { id: 'v1', key: 'base_url', value: 'https://api.example.com' },
        { id: 'v2', key: 'token', value: 'abc123' },
      ],
    })
    renderPanel()

    expect(screen.getAllByLabelText('Variable name')).toHaveLength(2)
    expect(screen.getByDisplayValue('base_url')).toBeInTheDocument()
    expect(screen.getByDisplayValue('https://api.example.com')).toBeInTheDocument()
  })

  it('updates the UI reactively when the store changes after mount', async () => {
    renderPanel()
    expect(screen.getByText('No variables yet. Add one below.')).toBeInTheDocument()

    useUIStore.setState({
      globalVariables: [{ id: 'v1', key: 'host', value: 'api.example.com' }],
    })

    await waitFor(() =>
      expect(screen.queryByText('No variables yet. Add one below.')).not.toBeInTheDocument(),
    )
    expect(screen.getByDisplayValue('host')).toBeInTheDocument()
  })
})
