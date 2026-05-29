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

  // ── Panel shell ───────────────────────────────────────────────────────────

  it('renders the panel with Variables heading and tab strip', () => {
    renderPanel()
    expect(screen.getByRole('complementary', { name: 'Variables' })).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Variable scope' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Global' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Project' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Environments' })).toBeInTheDocument()
  })

  it('defaults to the Global tab', () => {
    renderPanel()
    expect(screen.getByRole('tab', { name: 'Global' })).toHaveAttribute('aria-selected', 'true')
  })

  it('closes the panel when the close button is clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ globalVariablesPanelOpen: true })
    renderPanel()

    await user.click(screen.getByRole('button', { name: 'Close variables panel' }))

    expect(useUIStore.getState().globalVariablesPanelOpen).toBe(false)
  })

  // ── Tab switching ─────────────────────────────────────────────────────────

  it('switches to the Project tab when clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    expect(screen.getByRole('tab', { name: 'Project' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Global' })).toHaveAttribute('aria-selected', 'false')
  })

  it('switches to the Environments tab when clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))

    expect(screen.getByRole('tab', { name: 'Environments' })).toHaveAttribute('aria-selected', 'true')
  })

  // ── Global tab ────────────────────────────────────────────────────────────

  it('shows empty state message on the Global tab when no variables exist', () => {
    renderPanel()
    expect(screen.getByText('No global variables yet. Add one below.')).toBeInTheDocument()
  })

  it('adds a global variable row when Add Variable is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))

    expect(screen.queryByText('No global variables yet. Add one below.')).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(1)
  })

  it('updates the global variable key in the store when typed', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'api_url')

    expect(useUIStore.getState().globalVariables[0].key).toBe('api_url')
  })

  it('removes a global variable row', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      globalVariables: [{ id: 'v1', key: 'base_url', value: 'https://api.example.com' }],
    })
    renderPanel()

    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    expect(screen.queryAllByLabelText('Variable name')).toHaveLength(0)
    expect(useUIStore.getState().globalVariables).toHaveLength(0)
  })

  it('renders seeded global variables from the store on mount', () => {
    useUIStore.setState({
      globalVariables: [
        { id: 'v1', key: 'base_url', value: 'https://api.example.com' },
        { id: 'v2', key: 'token', value: 'abc123' },
      ],
    })
    renderPanel()

    expect(screen.getAllByLabelText('Variable name')).toHaveLength(2)
    expect(screen.getByDisplayValue('base_url')).toBeInTheDocument()
  })

  // ── Project tab ───────────────────────────────────────────────────────────

  it('shows a guidance message on the Project tab when no project is selected', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    expect(screen.getByText('Select a project to manage its variables.')).toBeInTheDocument()
  })

  it('shows empty state on the Project tab when a project is selected but has no vars', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    expect(screen.getByText('No project variables yet. Add one below.')).toBeInTheDocument()
  })

  it('adds a project variable scoped to the selected project', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'proj_key')

    expect(useUIStore.getState().projectVariables['proj-1'][0].key).toBe('proj_key')
  })

  it('removes a project variable from the store', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: 'proj-1',
      projectVariables: { 'proj-1': [{ id: 'pv1', key: 'env', value: 'staging' }] },
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    expect(useUIStore.getState().projectVariables['proj-1']).toHaveLength(0)
  })

  it('does not affect global variables when a project variable is removed', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: 'proj-1',
      projectVariables: { 'proj-1': [{ id: 'pv1', key: 'env', value: 'staging' }] },
      globalVariables: [{ id: 'gv1', key: 'base_url', value: 'https://api.example.com' }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    expect(useUIStore.getState().globalVariables).toHaveLength(1)
  })

  // ── Environments tab ──────────────────────────────────────────────────────

  it('shows empty state on the Environments tab when no environments exist', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))

    expect(screen.getByText('No environments yet. Add one below.')).toBeInTheDocument()
  })

  it('adds a new environment when Add Environment is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: '+ Add Environment' }))

    expect(useUIStore.getState().environments).toHaveLength(1)
    expect(screen.getByLabelText('Environment name')).toBeInTheDocument()
  })

  it('renames an environment when its name input is edited', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Local', variables: [] }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))

    const nameInput = screen.getByLabelText('Environment name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Production')

    expect(useUIStore.getState().environments[0].name).toBe('Production')
  })

  it('removes an environment when its delete button is clicked', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Staging', variables: [] }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Remove environment Staging' }))

    expect(useUIStore.getState().environments).toHaveLength(0)
  })

  it('clears the active environment in the store when the active env is deleted', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Staging', variables: [] }],
      activeEnvironmentId: 'env-1',
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Remove environment Staging' }))

    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
  })

  it('shows env variables section after clicking an environment row', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Local', variables: [] }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Select environment Local' }))

    expect(screen.getByText('Local Variables')).toBeInTheDocument()
    expect(screen.getByText('No variables yet. Add one below.')).toBeInTheDocument()
  })

  it('adds a variable to the selected environment', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Local', variables: [] }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Select environment Local' }))
    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'base_url')

    expect(useUIStore.getState().environments[0].variables[0].key).toBe('base_url')
  })

  it('removes a variable from the selected environment', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [
        { id: 'env-1', name: 'Local', variables: [{ id: 'vv1', key: 'host', value: 'localhost' }] },
      ],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Select environment Local' }))
    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    expect(useUIStore.getState().environments[0].variables).toHaveLength(0)
  })

  it('hides the env variable section when a deleted env was being edited', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      environments: [{ id: 'env-1', name: 'Staging', variables: [] }],
    })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Environments' }))
    await user.click(screen.getByRole('button', { name: 'Select environment Staging' }))
    expect(screen.getByText('Staging Variables')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove environment Staging' }))

    expect(screen.queryByText('Staging Variables')).not.toBeInTheDocument()
  })

  // ── Zustand reactivity guard ──────────────────────────────────────────────

  it('updates the Global tab reactively when the store changes after mount', async () => {
    renderPanel()
    expect(screen.getByText('No global variables yet. Add one below.')).toBeInTheDocument()

    useUIStore.setState({
      globalVariables: [{ id: 'v1', key: 'host', value: 'api.example.com' }],
    })

    await waitFor(() =>
      expect(screen.queryByText('No global variables yet. Add one below.')).not.toBeInTheDocument(),
    )
    expect(screen.getByDisplayValue('host')).toBeInTheDocument()
  })

  it('does not cross-contaminate global and project variable lists', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      selectedProjectId: 'proj-1',
      globalVariables: [{ id: 'gv1', key: 'global_key', value: 'global_val' }],
      projectVariables: { 'proj-1': [{ id: 'pv1', key: 'proj_key', value: 'proj_val' }] },
    })
    renderPanel()

    // Global tab shows global_key only
    expect(screen.getByDisplayValue('global_key')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('proj_key')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    // Project tab shows proj_key only
    await waitFor(() => expect(screen.getByDisplayValue('proj_key')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('global_key')).not.toBeInTheDocument()
  })
})
