import { beforeEach, describe, expect, it, vi } from 'vitest'
import { playUndo } from '@/lib/sakuga/playUndo'

vi.mock('@/lib/sakuga/playUndo', () => ({ playUndo: vi.fn() }))
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, hasChosenNoEnvironment } from '@/lib/store'
import {
  mockUser,
  mockGlobalVariables,
  mockVariableOverrides,
  setMockGlobalVariables,
  setMockVariableOverrides,
} from '@/test/handlers'
import type { Environment, EnvironmentVariable } from '@/types/variable'
import type { Project, ProjectRole } from '@/types/project'
import { GlobalVariablesPanel } from './GlobalVariablesPanel'

const API = 'http://localhost:8000/api'

function mockProject(myRole: ProjectRole | null): Project {
  return {
    id: 'proj-1',
    name: 'Test Project',
    description: null,
    base_url: null,
    default_auth_type: 'none',
    default_auth_config: null,
    my_role: myRole,
    my_can_edit: myRole === 'owner' || myRole === 'backend',
    is_official: false,
    owner_name: 'Test User',
    member_count: 1,
    is_verified: false,
    created_at: '',
    updated_at: '',
  }
}

/** An environment row's "…" menu: Delete lives there, and still asks to confirm. */
async function deleteEnvironmentViaMenu(user: ReturnType<typeof userEvent.setup>, environmentName: string) {
  await user.click(screen.getByRole('button', { name: `Actions for ${environmentName}` }))
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
}

function renderPanel() {
  return renderWithProviders(<GlobalVariablesPanel />)
}

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function makeEnvVar(id: string, key: string, value: string | null): EnvironmentVariable {
  return { id, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

describe('GlobalVariablesPanel', () => {
  beforeEach(() => {
    resetUIStore()
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    // Default to an editable role (owner) so existing behavior tests are unaffected —
    // role-gating tests below override this per-case.
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('owner')] })),
    )
  })

  // ── Panel shell ───────────────────────────────────────────────────────────

  it('renders the panel with Variables heading and a 2-tab strip (Global, Project)', () => {
    renderPanel()
    expect(screen.getByRole('complementary', { name: 'Variables' })).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Variable scope' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Global' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Project' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Environments' })).not.toBeInTheDocument()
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

  // ── Global tab ────────────────────────────────────────────────────────────

  it('shows empty state message on the Global tab when no variables exist', async () => {
    renderPanel()
    expect(await screen.findByText('No global variables yet. Add one below.')).toBeInTheDocument()
  })

  it('says Global variables are "Only you", with the account and sync details in its tooltip', () => {
    renderPanel()
    const trigger = screen.getByText('Only you')
    // The sentence reaches keyboard and screen-reader users through the trigger's description.
    const describedBy = trigger.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      /private to your account and synced between the web and desktop apps.*teammates never/i,
    )
  })

  it('adds a pending global variable row when Add Variable is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await screen.findByText('No global variables yet. Add one below.')

    await user.click(screen.getByRole('button', { name: /add variable/i }))

    expect(screen.queryByText('No global variables yet. Add one below.')).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(1)
  })

  it('saves a new global variable to the account when the row is committed', async () => {
    const user = userEvent.setup()
    renderPanel()
    await screen.findByText('No global variables yet. Add one below.')

    await user.click(screen.getByRole('button', { name: /add variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'api_url')
    await user.type(screen.getByLabelText('Variable value'), 'https://api.example.com{Enter}')

    await waitFor(() =>
      expect(mockGlobalVariables.map(({ key, value }) => ({ key, value }))).toEqual([
        { key: 'api_url', value: 'https://api.example.com' },
      ]),
    )
    // Re-rendered from the account's copy, not the pending draft.
    expect(await screen.findByDisplayValue('api_url')).toBeInTheDocument()
  })

  it('removes a global variable from the account', async () => {
    const user = userEvent.setup()
    setMockGlobalVariables([{ key: 'base_url', value: 'https://api.example.com' }])
    renderPanel()

    await user.click(await screen.findByRole('button', { name: 'Remove variable' }))

    await waitFor(() => expect(mockGlobalVariables).toHaveLength(0))
    await waitFor(() => expect(screen.queryAllByLabelText('Variable name')).toHaveLength(0))
  })

  it('renders the account\'s global variables on mount', async () => {
    setMockGlobalVariables([
      { key: 'base_url', value: 'https://api.example.com' },
      { key: 'timeout', value: '30' },
    ])
    renderPanel()

    expect(await screen.findByDisplayValue('base_url')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Variable name')).toHaveLength(2)
  })

  // ── Global tab — personal overrides of shared variables ───────────────────

  describe('personal overrides', () => {
    function useSharedVariables() {
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({
            data: [makeEnvVar('ev1', 'username', 'shared@example.com'), makeEnvVar('ev2', 'password', 'shared-pass')],
          }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
    }

    it('shows an empty overrides section as just "None yet" under "My values for this project", with no shortcuts line', async () => {
      useSharedVariables()
      renderPanel()

      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      expect(within(section).getByText('My values for this project')).toBeInTheDocument()
      expect(within(section).getByText('None yet')).toBeInTheDocument()
      // The explanation is also readable text for screen readers, not only a hover title.
      expect(within(section).getByText(/An override is your own value for one of this project's shared variables/)).toHaveClass('sr-only')
      expect(within(section).queryByText(/swaps one of this project/)).not.toBeInTheDocument()
      expect(screen.queryByText(/Shortcuts:/)).not.toBeInTheDocument()
      expect(within(section).getByRole('button', { name: 'Override a shared variable' })).toBeInTheDocument()
    })

    it('does not show an overrides section when no project is selected', async () => {
      renderPanel()
      await screen.findByText('No global variables yet. Add one below.')
      expect(screen.queryByRole('region', { name: /My values for/ })).not.toBeInTheDocument()
    })

    it('typing {{ in a new variable name lists the project\'s shared variables, and picking one creates a private override', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      renderPanel()
      await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(screen.getByRole('button', { name: /add variable/i }))
      await user.type(screen.getByLabelText('Variable name'), '{{{{')

      const listbox = await screen.findByRole('listbox', { name: 'Variable suggestions' })
      expect(within(listbox).getByText('username')).toBeInTheDocument()
      expect(within(listbox).getByText('password')).toBeInTheDocument()

      await user.click(within(listbox).getByText('username'))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ project_id, key, value }) => ({ project_id, key, value }))).toEqual([
          { project_id: 'proj-1', key: 'username', value: null },
        ]),
      )
      // Became an override row, not a global variable.
      const section = screen.getByRole('region', { name: 'My values for Test Project' })
      expect(await within(section).findByText('username')).toBeInTheDocument()
      expect(mockGlobalVariables).toHaveLength(0)
      expect(screen.queryByText('No global variables yet. Add one below.')).toBeInTheDocument()
    })

    it('a fully typed {{sharedKey}} name also becomes an override on commit', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      renderPanel()
      await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(screen.getByRole('button', { name: /add variable/i }))
      const name = screen.getByLabelText('Variable name')
      await user.type(name, '{{{{password}}')
      await user.keyboard('{Escape}')
      await user.type(screen.getByLabelText('Variable value'), 'my-own-pass{Enter}')

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, value }) => ({ key, value }))).toEqual([
          { key: 'password', value: 'my-own-pass' },
        ]),
      )
      expect(mockGlobalVariables).toHaveLength(0)
    })

    it('does not offer a shared variable that is already overridden', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'username', value: 'me@example.com' }])
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await within(section).findByText('username')

      await user.click(screen.getByRole('button', { name: /add variable/i }))
      await user.type(screen.getByLabelText('Variable name'), '{{{{')

      const listbox = await screen.findByRole('listbox', { name: 'Variable suggestions' })
      expect(within(listbox).queryByText('username')).not.toBeInTheDocument()
      expect(within(listbox).getByText('password')).toBeInTheDocument()
    })

    it('edits and removes an existing override', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'region', value: 'eu-1' }])
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      const valueInput = await within(section).findByDisplayValue('eu-1')

      await user.clear(valueInput)
      await user.type(valueInput, 'us-2')
      await user.tab()
      await waitFor(() => expect(mockVariableOverrides[0]?.value).toBe('us-2'))

      await user.click(within(section).getByRole('button', { name: 'Remove override of region' }))
      await waitFor(() => expect(mockVariableOverrides).toHaveLength(0))
    })

    it('flags an override whose key is no longer a shared variable of the project', async () => {
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'legacy_key', value: 'x' }])
      renderPanel()

      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await within(section).findByText('legacy_key')
      expect(within(section).getByTitle(/No shared variable named "legacy_key"/)).toBeInTheDocument()
    })

    it("labels each override with where it applies, and moves one to a single environment", async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [
        { key: 'username', value: 'me-everywhere' },
        { key: 'password', value: 'staging-pass', environment_id: 'env-1' },
      ])
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      const passwordScope = await within(section).findByRole('combobox', { name: 'Where your password applies' })
      expect(passwordScope).toHaveTextContent('Staging')
      const usernameScope = within(section).getByRole('combobox', { name: 'Where your username applies' })
      expect(usernameScope).toHaveTextContent('All environments')

      await user.click(usernameScope)
      await user.click(await screen.findByRole('option', { name: 'Staging' }))

      await waitFor(() =>
        expect(mockVariableOverrides.find((o) => o.key === 'username')?.environment_id).toBe('env-1'),
      )
    })

    it('does not mark a shared variable overridden only in another environment', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'username', value: 'prod-user', environment_id: 'env-2' }])
      renderPanel()

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))

      await waitFor(() => expect(screen.getByDisplayValue('username')).toBeInTheDocument())
      expect(screen.queryByRole('button', { name: /Overridden by you/ })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Use my own value for username' })).toBeInTheDocument()
    })

    it('marks shared variables you have overridden on the Project tab', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'username', value: 'me@example.com' }])
      renderPanel()

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))

      await waitFor(() => expect(screen.getByDisplayValue('username')).toBeInTheDocument())
      expect(screen.getAllByRole('button', { name: /Overridden by you/ })).toHaveLength(1)
    })

    it('Override a shared variable adds your override for the selected environment, with its value field focused', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      const listbox = await screen.findByRole('listbox', { name: 'Shared variables' })
      expect(screen.getByText(/Applies in/)).toHaveTextContent('Applies in Staging, for you only')
      // Each shared variable with its current shared value, a credential-like one masked.
      expect(within(listbox).getByText('shared@example.com')).toBeInTheDocument()
      expect(within(listbox).queryByText('shared-pass')).not.toBeInTheDocument()

      await user.type(screen.getByRole('combobox', { name: 'Search shared variables' }), 'pass')
      expect(within(listbox).queryByText('username')).not.toBeInTheDocument()
      await user.keyboard('{Enter}')

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
          { key: 'password', value: null, environment_id: 'env-1' },
        ]),
      )
      await waitFor(() => expect(within(section).getByRole('combobox', { name: 'Variable value' })).toHaveFocus())
      expect(within(section).getByRole('combobox', { name: 'Where your password applies' })).toHaveTextContent('Staging')
    })

    it('Override a shared variable lists the project value for an environment variable left empty', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({ data: [makeEnvVar('ev1', 'greeting', null)] }),
        ),
        http.get(`${API}/projects/proj-1/variables`, () =>
          HttpResponse.json({
            data: [{ id: 'pv1', project_id: 'proj-1', key: 'greeting', value: 'hello', created_at: '', updated_at: '' }],
          }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      const listbox = await screen.findByRole('listbox', { name: 'Shared variables' })
      await waitFor(() => expect(within(listbox).getByText('hello')).toBeInTheDocument())
      expect(within(listbox).getAllByRole('option')).toHaveLength(1)
    })

    it('Override a shared variable applies in all environments when none is selected', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      const listbox = await screen.findByRole('listbox', { name: 'Shared variables' })
      await user.click(within(listbox).getByText('username'))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, environment_id }) => ({ key, environment_id }))).toEqual([
          { key: 'username', environment_id: null },
        ]),
      )
    })

    it('Override a shared variable applies in all environments while your private local environment is selected', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging'), { ...makeEnv('env-local', 'local'), is_local: true }] }),
        ),
      )
      useUIStore.setState({ activeEnvironmentId: 'env-local' })
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      expect(await screen.findByText(/Applies in/)).toHaveTextContent('Applies in All environments, for you only')
    })

    it('returns focus to Override a shared variable when adding the override fails', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      server.use(
        http.post(`${API}/projects/proj-1/variable-overrides`, () =>
          HttpResponse.json({ message: 'The key field is invalid.', errors: { key: ['The key field is invalid.'] } }, { status: 422 }),
        ),
      )
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      const trigger = within(section).getByRole('button', { name: 'Override a shared variable' })

      await user.click(trigger)
      await user.click(within(await screen.findByRole('listbox', { name: 'Shared variables' })).getByText('username'))

      await waitFor(() => expect(trigger).toHaveFocus())
      expect(mockVariableOverrides).toHaveLength(0)
    })

    it('moving a just-added override to another environment does not take focus back to it', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      await user.click(within(await screen.findByRole('listbox', { name: 'Shared variables' })).getByText('username'))
      await waitFor(() => expect(within(section).getByRole('combobox', { name: 'Variable value' })).toHaveFocus())

      await user.click(within(section).getByRole('combobox', { name: 'Where your username applies' }))
      await user.click(await screen.findByRole('option', { name: 'All environments' }))
      await waitFor(() => expect(mockVariableOverrides[0]?.environment_id).toBeNull())
      await waitFor(() =>
        expect(within(section).getByRole('combobox', { name: 'Where your username applies' })).toHaveTextContent('All environments'),
      )
      expect(within(section).getByRole('combobox', { name: 'Variable value' })).not.toHaveFocus()
    })

    it('picking a variable you already override there goes to that override instead of adding another', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [{ key: 'username', value: 'me@example.com' }])
      renderPanel()
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await within(section).findByDisplayValue('me@example.com')

      await user.click(within(section).getByRole('button', { name: 'Override a shared variable' }))
      await user.click(within(await screen.findByRole('listbox', { name: 'Shared variables' })).getByText('username'))

      await waitFor(() => expect(within(section).getByDisplayValue('me@example.com')).toHaveFocus())
      expect(mockVariableOverrides).toHaveLength(1)
    })

    it('Use my own value on a Project tab row adds your override for that environment and jumps to it', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      renderPanel()

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))
      await user.click(await screen.findByRole('button', { name: 'Use my own value for username' }))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, value, environment_id }) => ({ key, value, environment_id }))).toEqual([
          { key: 'username', value: null, environment_id: 'env-1' },
        ]),
      )
      expect(screen.getByRole('tab', { name: 'Global' })).toHaveAttribute('aria-selected', 'true')
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await waitFor(() => expect(within(section).getByRole('combobox', { name: 'Variable value' })).toHaveFocus())
    })

    it('offers no Use my own value on your private local environment\'s rows', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [{ ...makeEnv('env-1', 'local'), is_local: true }] }),
        ),
      )
      renderPanel()

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await user.click(await screen.findByRole('button', { name: 'Expand' }))

      await waitFor(() => expect(screen.getByDisplayValue('username')).toBeInTheDocument())
      expect(screen.queryByRole('button', { name: /Use my own value/ })).not.toBeInTheDocument()
    })

    it('Overridden by you on a Project tab row goes to your override', async () => {
      const user = userEvent.setup()
      useSharedVariables()
      setMockVariableOverrides('proj-1', [
        { key: 'username', value: 'me-everywhere' },
        { key: 'region', value: 'eu-1' },
      ])
      renderPanel()

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))
      await user.click(await screen.findByRole('button', { name: 'Overridden by you: go to your username' }))

      expect(screen.getByRole('tab', { name: 'Global' })).toHaveAttribute('aria-selected', 'true')
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await waitFor(() => expect(within(section).getByDisplayValue('me-everywhere')).toHaveFocus())
      expect(mockVariableOverrides).toHaveLength(2)
    })
  })

  // ── Project tab — guidance / loading ──────────────────────────────────────

  it('shows a guidance message on the Project tab when no project is selected', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    expect(screen.getByText('Select a project to manage its variables.')).toBeInTheDocument()
  })

  it('shows empty state on the Project tab when a project has no environments', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    await waitFor(() =>
      expect(screen.getByText('No environments yet. Add one below.')).toBeInTheDocument(),
    )
  })

  // ── Project tab — Base URL (2026-09-12: a direct mirror of project.base_url —
  // no longer an environment-scoped override, so no "activate an environment first"
  // gating and no environment identity involved at all) ────────────────────────

  it('shows the project\'s Base URL with no environment active at all', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [{ ...mockProject('owner'), base_url: 'https://api.example.com' }] }),
      ),
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    expect(await screen.findByLabelText('Project Base URL')).toHaveValue('https://api.example.com')
  })

  it('shows and commits the base URL directly against the project (PATCH /projects/:id)', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
      http.patch(`${API}/projects/proj-1`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: { ...mockProject('owner'), base_url: 'https://api.example.com' } })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    const baseUrlInput = await screen.findByLabelText('Project Base URL')
    const toastSuccess = vi.spyOn(toast, 'success')
    await user.type(baseUrlInput, 'https://api.example.com')
    await user.tab()

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toEqual({ base_url: 'https://api.example.com' })
    // UX-settings-save-feedback: the blur save says it landed.
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Base URL saved'))
    toastSuccess.mockRestore()
  })

  it('shows "Not set" (read-only) for a restricted-role member instead of the editable input', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('frontend')] })),
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    await screen.findByText('Not set')
    expect(screen.queryByLabelText('Project Base URL')).not.toBeInTheDocument()
  })

  // ── Project tab — Project variables (one value for every environment) ────────

  it('lists the project variables at the top of the Project tab', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'abc', created_at: '', updated_at: '' }],
        }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    expect(await screen.findByDisplayValue('region')).toBeInTheDocument()
  })

  it('Add Project Variable creates one project variable', async () => {
    const user = userEvent.setup()
    const capturedBodies: Array<{ key: string; value: string | null }> = []
    let envVarPostCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development'), makeEnv('env-2', 'production')] }),
      ),
      http.post(`${API}/projects/proj-1/variables`, async ({ request }) => {
        const body = (await request.json()) as { key: string; value: string | null }
        capturedBodies.push(body)
        return HttpResponse.json({ data: { id: 'pv-new', project_id: 'proj-1', ...body, created_at: '', updated_at: '' } }, { status: 201 })
      }),
      http.post(`${API}/environments/:envId/variables`, () => {
        envVarPostCalled = true
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'x', 'y') }, { status: 201 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /add project variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'apiKey')
    await user.type(screen.getByLabelText('Variable value'), 'secret-123')
    await user.click(screen.getByText('Variables'))

    await waitFor(() => expect(capturedBodies).toHaveLength(1))
    expect(capturedBodies[0]).toEqual({ key: 'apiKey', value: 'secret-123' })
    expect(envVarPostCalled).toBe(false)
  })

  it('does not create a project variable when the name is left blank', async () => {
    const user = userEvent.setup()
    let called = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.post(`${API}/projects/proj-1/variables`, () => {
        called = true
        return HttpResponse.json({ data: { id: 'pv-new', project_id: 'proj-1', key: 'x', value: 'y', created_at: '', updated_at: '' } }, { status: 201 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /add project variable/i }))
    await user.click(screen.getByText('Variables'))

    // The pending row closes and the empty state is back only once the commit (and any request it
    // would have started) has settled — only then is "nothing was sent" meaningful.
    await waitFor(() => expect(screen.queryByLabelText('Variable name')).not.toBeInTheDocument())
    expect(await screen.findByText('No project variables yet.')).toBeInTheDocument()
    expect(called).toBe(false)
  })

  it('hands focus back to Add Project Variable when the pending row is cancelled with Escape', async () => {
    const user = userEvent.setup()
    let called = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.post(`${API}/projects/proj-1/variables`, () => {
        called = true
        return HttpResponse.json({ data: { id: 'pv-new', project_id: 'proj-1', key: 'x', value: 'y', created_at: '', updated_at: '' } }, { status: 201 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /add project variable/i }))
    await user.type(screen.getByLabelText('Variable name'), 'draft_key')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.getByRole('button', { name: 'Add Project Variable' })).toHaveFocus())
    expect(screen.queryByLabelText('Variable name')).not.toBeInTheDocument()
    expect(called).toBe(false)
  })

  it('refuses a key that is already a project variable', async () => {
    const user = userEvent.setup()
    let called = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'abc', created_at: '', updated_at: '' }],
        }),
      ),
      http.post(`${API}/projects/proj-1/variables`, () => {
        called = true
        return HttpResponse.json({ data: { id: 'pv-new', project_id: 'proj-1', key: 'region', value: 'def', created_at: '', updated_at: '' } }, { status: 201 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    const toastError = vi.spyOn(toast, 'error')
    await screen.findByDisplayValue('region')
    await user.click(screen.getByRole('button', { name: /add project variable/i }))
    // The existing project variable's key input comes first; the pending row's is the last one.
    const nameInputs = await screen.findAllByLabelText('Variable name')
    expect(nameInputs).toHaveLength(2)
    await user.type(nameInputs[1], 'region')
    await user.click(screen.getByText('Variables'))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('"region" is already a project variable'))
    expect(called).toBe(false)
    toastError.mockRestore()
  })

  it('editing a project variable\'s value saves it', async () => {
    const user = userEvent.setup()
    const capturedBodies: Array<{ id: string; payload: { value?: string | null } }> = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'old', created_at: '', updated_at: '' }],
        }),
      ),
      http.put(`${API}/project-variables/pv-1`, async ({ request }) => {
        const body = (await request.json()) as { value?: string | null }
        capturedBodies.push({ id: 'pv-1', payload: body })
        return HttpResponse.json({ data: { id: 'pv-1', project_id: 'proj-1', key: 'region', value: body.value ?? '', created_at: '', updated_at: '' } })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    // Find the project variable's value input in the Project variables section (aria-labelledby="Project variables")
    const projectVarsSection = screen.getByRole('region', { name: 'Project variables' })
    const valueInput = within(projectVarsSection).getByRole('combobox', { name: 'Variable value' })
    await waitFor(() => expect(valueInput).toHaveValue('old'))
    await user.clear(valueInput)
    await user.type(valueInput, 'new')
    await user.tab()

    await waitFor(() => expect(capturedBodies).toHaveLength(1))
    expect(capturedBodies[0]).toEqual({ id: 'pv-1', payload: { value: 'new' } })
  })

  describe('renaming a project variable', () => {
    function setup(putBodies: Array<{ key?: string }>) {
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
        ),
        http.get(`${API}/projects/proj-1/variables`, () =>
          HttpResponse.json({
            data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'eu', created_at: '', updated_at: '' }],
          }),
        ),
        http.put(`${API}/project-variables/pv-1`, async ({ request }) => {
          const body = (await request.json()) as { key?: string }
          putBodies.push(body)
          return HttpResponse.json({ data: { id: 'pv-1', project_id: 'proj-1', key: body.key ?? 'region', value: 'eu', created_at: '', updated_at: '' } })
        }),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      renderPanel()
    }

    it('sends the trimmed new name', async () => {
      const user = userEvent.setup()
      const putBodies: Array<{ key?: string }> = []
      setup(putBodies)

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      const keyInput = await screen.findByDisplayValue('region')
      await user.clear(keyInput)
      await user.type(keyInput, '  newName ')
      await user.tab()

      await waitFor(() => expect(putBodies).toHaveLength(1))
      expect(putBodies[0]).toEqual({ key: 'newName' })
    })

    it('puts the old name back and sends nothing when the name is blanked', async () => {
      const user = userEvent.setup()
      const putBodies: Array<{ key?: string }> = []
      setup(putBodies)

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      const keyInput = await screen.findByDisplayValue('region')
      await user.clear(keyInput)
      await user.type(keyInput, '   ')
      await user.tab()

      await waitFor(() => expect(keyInput).toHaveValue('region'))
      expect(putBodies).toHaveLength(0)
    })

    it('refuses the reserved name baseUrl, tells the user and puts the old name back', async () => {
      const user = userEvent.setup()
      const putBodies: Array<{ key?: string }> = []
      const toastError = vi.spyOn(toast, 'error')
      setup(putBodies)

      await user.click(screen.getByRole('tab', { name: 'Project' }))
      const keyInput = await screen.findByDisplayValue('region')
      await user.clear(keyInput)
      await user.type(keyInput, 'baseUrl')
      await user.tab()

      await waitFor(() => expect(keyInput).toHaveValue('region'))
      expect(toastError).toHaveBeenCalledWith(expect.stringContaining('"baseUrl" is reserved'))
      expect(putBodies).toHaveLength(0)
      toastError.mockRestore()
    })
  })

  it('removing a project variable deletes it and offers Undo that re-creates it with the same value and Secret switch', async () => {
    const user = userEvent.setup()
    const toastSuccess = vi.spyOn(toast, 'success')
    const created: unknown[] = []
    let deleteCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'development')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [{ id: 'pv-1', project_id: 'proj-1', key: 'region', value: 'abc', is_secret: true, created_at: '', updated_at: '' }],
        }),
      ),
      http.post(`${API}/projects/proj-1/variables`, async ({ request }) => {
        created.push(await request.json())
        return HttpResponse.json({ data: { id: 'pv-2', project_id: 'proj-1', key: 'region', value: 'abc', created_at: '', updated_at: '' } }, { status: 201 })
      }),
      http.delete(`${API}/project-variables/pv-1`, () => {
        deleteCalled = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    await waitFor(() => expect(screen.getByDisplayValue('region')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Remove variable' }))

    await waitFor(() => expect(deleteCalled).toBe(true))
    // The removed row is going away: with no other row, focus lands on Add Project Variable.
    expect(screen.getByRole('button', { name: 'Add Project Variable' })).toHaveFocus()

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Removed "region"',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccess.mock.calls.find(([msg]) => msg === 'Removed "region"')
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(created).toEqual([{ key: 'region', value: 'abc', is_secret: true }]))
    toastSuccess.mockRestore()
  })

  it('Add Project Variable is enabled with no environments', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Project variables')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Add Project Variable' })).not.toBeDisabled()
  })

  // ── Project tab — Environments list (rename/delete/activate) ─────────────

  it('renders fetched environments in the list', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))

    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    expect(screen.getByText('Staging')).toBeInTheDocument()
  })

  // ── Environment comparison (2026-08-20 UX audit P2-11 remainder) ──────────

  it('disables the Compare button with fewer than 2 environments', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled())
  })

  it('opens the comparison dialog showing every environment as a column', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'baseUrl', 'http://localhost')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'baseUrl', 'https://staging.example.com')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Compare' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Compare' }))

    expect(screen.getByRole('dialog', { name: 'Compare Environments' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('http://localhost')).toBeInTheDocument())
    expect(screen.getByText('https://staging.example.com')).toBeInTheDocument()
  })

  it('Add Environment button fires a create mutation', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.post(`${API}/projects/proj-1/environments`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: makeEnv('env-new', 'Environment 1') }, { status: 201 })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Add Environment' })).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: 'Add Environment' }))

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect((capturedBody as { name: string }).name).toBe('Environment 1')
  })

  /** Opens the Project tab with one environment "Local" whose rename request is captured. */
  async function openLocalEnvironment() {
    const user = userEvent.setup()
    const captured: { body: unknown } = { body: null }
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.put(`${API}/environments/env-1`, async ({ request }) => {
        captured.body = await request.json()
        return HttpResponse.json({ data: makeEnv('env-1', 'Production') })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    return { user, captured }
  }

  async function typeNewName(user: ReturnType<typeof userEvent.setup>, name: string) {
    const input = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(input)
    await user.type(input, name)
    await user.keyboard('{Enter}')
  }

  it('the name is plain text until you rename: no always-live name field', async () => {
    await openLocalEnvironment()
    expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument()
  })

  it('double-clicking the name renames an environment', async () => {
    const { user, captured } = await openLocalEnvironment()
    await user.dblClick(screen.getByText('Local'))
    await typeNewName(user, 'Production')
    await waitFor(() => expect((captured.body as { name: string } | null)?.name).toBe('Production'))
  })

  it('F2 on the row renames an environment', async () => {
    const { user, captured } = await openLocalEnvironment()
    screen.getByRole('button', { name: 'Activate Local' }).focus()
    await user.keyboard('{F2}')
    await typeNewName(user, 'Production')
    await waitFor(() => expect((captured.body as { name: string } | null)?.name).toBe('Production'))
  })

  it('Rename in the … menu renames an environment', async () => {
    const { user, captured } = await openLocalEnvironment()
    await user.click(screen.getByRole('button', { name: 'Actions for Local' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    await typeNewName(user, 'Production')
    await waitFor(() => expect((captured.body as { name: string } | null)?.name).toBe('Production'))
  })

  it('Duplicate in the … menu copies the environment into the list without selecting it', async () => {
    const user = userEvent.setup()
    const environments = [makeEnv('env-1', 'Staging')]
    const duplicated: string[] = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: environments })),
      http.post(`${API}/environments/:id/duplicate`, ({ params }) => {
        duplicated.push(String(params.id))
        const copy = makeEnv('env-2', 'Staging (copy)')
        environments.push(copy)
        return HttpResponse.json({ data: copy }, { status: 201 })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))

    await user.click(await screen.findByRole('button', { name: 'Actions for Staging' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Duplicate' }))

    expect(await screen.findByText('Staging (copy)')).toBeInTheDocument()
    expect(duplicated).toEqual(['env-1'])
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
  })

  it('focus returns to the row\'s … menu button after a rename ends with Enter or Escape', async () => {
    const { user } = await openLocalEnvironment()
    const menuButton = screen.getByRole('button', { name: 'Actions for Local' })
    screen.getByRole('button', { name: 'Activate Local' }).focus()
    await user.keyboard('{F2}')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(menuButton).toHaveFocus())

    await user.dblClick(screen.getByText('Local'))
    await screen.findByRole('textbox', { name: 'Environment name' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(menuButton).toHaveFocus())
  })

  it('Escape while renaming keeps the old name and sends nothing', async () => {
    const { user, captured } = await openLocalEnvironment()
    await user.dblClick(screen.getByText('Local'))
    const input = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(input)
    await user.type(input, 'Production')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(screen.getByText('Local')).toBeInTheDocument()
    expect(captured.body).toBeNull()
  })

  it('a click on the row opens the environment; the circle says active and production shows PROD', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'production')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())

    expect(screen.getByText('PROD')).toBeInTheDocument()
    expect(screen.getByText('active')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deactivate Local' })).toHaveAttribute('title', expect.stringMatching(/active environment/))
    expect(screen.getByRole('button', { name: 'Activate production' })).toHaveAttribute('title', expect.stringMatching(/Make production the active environment/))

    await user.click(screen.getByText('production'))
    expect(await screen.findByRole('region', { name: 'Variables in production' })).toBeInTheDocument()
  })

  it('Delete button shows a confirmation dialog without immediately firing the mutation', async () => {
    const user = userEvent.setup()
    let deleteCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.delete(`${API}/environments/env-1`, () => {
        deleteCalled = true
        return new HttpResponse(null, { status: 204 })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
    await deleteEnvironmentViaMenu(user, 'Staging')

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Delete environment' })).toBeInTheDocument())
    expect(screen.getByText(/Delete environment.*Staging.*This will also delete all its variables/s)).toBeInTheDocument()
    expect(deleteCalled).toBe(false)
  })

  it('Cancel dismisses the confirmation dialog and leaves the environment intact', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
    await deleteEnvironmentViaMenu(user, 'Staging')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Delete environment' })).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Delete environment' })).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Staging')).toBeInTheDocument()
  })

  it('Confirming the dialog fires the delete mutation', async () => {
    const user = userEvent.setup()
    let deleteCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.delete(`${API}/environments/env-1`, () => {
        deleteCalled = true
        return new HttpResponse(null, { status: 204 })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
    await deleteEnvironmentViaMenu(user, 'Staging')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Delete environment' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(deleteCalled).toBe(true))
  })

  it('deleting the active environment clears activeEnvironmentId in the store', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.delete(`${API}/environments/env-1`, () => new HttpResponse(null, { status: 204 })),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
    await deleteEnvironmentViaMenu(user, 'Staging')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Delete environment' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  it('shows env variables inline after expanding an environment accordion', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByText('No variables yet.')).toBeInTheDocument())
  })

  it('expands the environment accordion via keyboard (Enter), not just a mouse click (P1-2)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())

    const toggle = screen.getByRole('button', { name: 'Expand' })
    toggle.focus()
    expect(toggle).toHaveFocus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(screen.getByText('No variables yet.')).toBeInTheDocument())
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('flags a variable whose key is a near-miss of baseUrl (e.g. base_url) as inert (P0-2)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev-1', 'base_url', 'http://localhost:8010/api')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByDisplayValue('base_url')).toBeInTheDocument())
    expect(screen.getByTitle(/won't be used as the base URL/)).toBeInTheDocument()
  })

  // `baseUrl` is reserved (2026-09-12) — a backend row with that exact key is filtered
  // out of the general environment variable list entirely (it's project.base_url's
  // pinned shortcut above, not a listable environment variable), so there's no near-miss
  // warning to show and no row to show it on.
  it('never lists a backend row with the exact key baseUrl in the general environment variable list', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev-1', 'baseUrl', 'https://api.example.com')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByText('No variables yet.')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('baseUrl')).not.toBeInTheDocument()
  })

  it('shows your private local environment without a rename field (ADR 037 §3)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'local'), is_local: true }, makeEnv('env-2', 'staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('staging')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('local')).not.toBeInTheDocument()
    expect(screen.getByText('(private)')).toBeInTheDocument()
  })

  it('says what deleting your private local environment takes with it', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'local'), is_local: true }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await screen.findByRole('button', { name: 'Actions for local' })
    await deleteEnvironmentViaMenu(user, 'local')

    expect(screen.getByText(/Delete your private environment.*local.*endpoints and Resources only your pushes have/s)).toBeInTheDocument()
  })

  it.each([
    [5.5 * 60 * 60 * 1000, '· expires in 5 hours'],
    [24 * 60 * 60 * 1000 + 5000, '· expires in 23 hours'],
    [90 * 60 * 1000, '· expires in 1 hour'],
    [30.5 * 60 * 1000, '· expires in 30 minutes'],
    [30 * 1000, '· expires soon'],
    [-10 * 60 * 1000, '· expires soon'],
  ])('says when your local environment expires (ADR 037 §4): %i ms away', async (offset, text) => {
    const user = userEvent.setup()
    const expiresAt = new Date(Date.now() + offset).toISOString()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'local'), is_local: true, expires_at: expiresAt }, makeEnv('env-2', 'staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('staging')).toBeInTheDocument())
    expect(screen.getByText(text)).toHaveAttribute('title', expect.stringContaining('24 hours after your last push'))
    // A shared environment never expires, so it carries no note.
    expect(screen.getAllByText(/expires/)).toHaveLength(1)
  })

  it('activation dot activates the environment without collapsing the accordion', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.post(`${API}/environments/env-1/activate`, () =>
        HttpResponse.json({ data: { ...makeEnv('env-1', 'Local'), is_active: true } }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    await waitFor(() => expect(screen.getByText('No variables yet.')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Activate Local' }))

    // Accordion remains open — variables section still visible
    expect(screen.getByText('No variables yet.')).toBeInTheDocument()
  })

  it.each([
    ['reverts it when the server rejects the call', () => HttpResponse.json({ message: 'Not found.' }, { status: 404 }), null],
    ['keeps it when the call never reaches the server', () => HttpResponse.error(), 'env-1'],
  ])('activation dot sets the environment optimistically and %s', async (_label, respond, expected) => {
    const user = userEvent.setup()
    let activateCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.post(`${API}/environments/env-1/activate`, () => {
        activateCalled = true
        return respond()
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(await screen.findByRole('button', { name: 'Activate Local' }))

    await waitFor(() => expect(activateCalled).toBe(true))
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe(expected))
  })

  it('deactivating the active environment records a "No Environment" choice for the project', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'Local'), is_active: true }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(await screen.findByRole('button', { name: 'Deactivate Local' }))

    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
    expect(hasChosenNoEnvironment('proj-1')).toBe(true)
  })

  it('deactivating the active environment saves "No Environment" on the server', async () => {
    const user = userEvent.setup()
    let deselected = 0
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'Local'), is_active: true }] }),
      ),
      http.post(`${API}/projects/proj-1/environments/deselect`, () => {
        deselected += 1
        return HttpResponse.json({ data: [], meta: { no_environment_selected: true } })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(await screen.findByRole('button', { name: 'Deactivate Local' }))

    await waitFor(() => expect(deselected).toBe(1))
    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
  })

  it('deactivating puts the environment back when the server refuses to save "No Environment"', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'Local'), is_active: true }] }),
      ),
      http.post(`${API}/projects/proj-1/environments/deselect`, () =>
        HttpResponse.json({ message: 'Not found.' }, { status: 404 }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await user.click(await screen.findByRole('button', { name: 'Deactivate Local' }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
    expect(hasChosenNoEnvironment('proj-1')).toBe(false)
  })

  it('Add Variable inside an environment creates a local pending row; API fires once the row is fully committed', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'token', 'abc123') }, { status: 201 })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: /add variable/i }).length).toBeGreaterThan(0))
    // Only the environment's own "Add Variable" button matches (the Project tab's is "Add Project Variable").
    await user.click(screen.getByRole('button', { name: /^add variable$/i }))

    // Pending row appears — no API call yet
    expect(capturedBody).toBeNull()
    const nameInput = screen.getByRole('textbox', { name: 'Variable name' })

    await user.type(nameInput, 'token')
    await user.tab() // name -> value: still inside the row, must not commit yet
    expect(capturedBody).toBeNull()

    await user.click(screen.getByText('Variables')) // leave the row entirely

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect((capturedBody as { key: string }).key).toBe('token')
  })

  // ── Actionable unresolved-variable errors (Phase 6.2 impeccable critique) ──

  it('focusVariablesPanelOnKey opens the Project tab, auto-expands the active environment, and pre-fills a pending row for the key', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })

    useUIStore.getState().focusVariablesPanelOnKey('project_id', 'proj-1')
    renderPanel()

    expect(screen.getByRole('tab', { name: 'Project' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    // The active environment (env-1/Local), not the first one in the list, is the one
    // auto-expanded and pre-filled — matches what the error's "select an environment
    // that defines it" copy actually means: the one already governing this project.
    // Async: the pre-fill waits for env-1's own variable list to finish loading before
    // deciding whether "project_id" is already defined there (see EnvVariables's prefill
    // effect) — a real network round-trip even against the default MSW handler.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Variable name' })).toHaveValue('project_id'),
    )
    // Consumed — a later manual switch back to this tab must not re-trigger it.
    expect(useUIStore.getState().pendingVariableKeyToFocus).toBeNull()
  })

  // Live-found during an /impeccable polish pass: the sidebar's `selectedProjectId` is
  // independent, unpersisted runtime state that does not necessarily match the project
  // that actually owns the error (e.g. a Workflow's own `project_id`) — the same P0-6
  // ambiguity already fixed for the Run dialog's governing-environment label. Without this,
  // the panel could open on an unrelated project with zero environments to fix anything in.
  it('focusVariablesPanelOnKey scopes the panel to the given projectId, overriding whatever was previously selected', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'some-other-project', activeEnvironmentId: null })

    useUIStore.getState().focusVariablesPanelOnKey('project_id', 'proj-1')
    renderPanel()

    expect(useUIStore.getState().selectedProjectId).toBe('proj-1')
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    // Async: the pre-fill waits for env-1's own variable list to finish loading first —
    // see EnvVariables's prefill effect.
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Variable name' })).toHaveValue('project_id'),
    )
  })

  it('does not duplicate a prefilled row for a key that is already defined in the target environment', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'project_id', 'abc')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })

    useUIStore.getState().focusVariablesPanelOnKey('project_id', 'proj-1')
    renderPanel()

    await waitFor(() => expect(screen.getByDisplayValue('project_id')).toBeInTheDocument())
    // Exactly one "project_id" row (the already-committed one) — no second pending row added.
    expect(screen.getAllByDisplayValue('project_id')).toHaveLength(1)
  })

  it('a Search everywhere variable result expands the environment it lives in (not the active one) and focuses its row', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev2', 'tenant_slug', 'acme'), environment_id: 'env-2' }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })

    useUIStore.getState().focusVariablesPanelOnKey('tenant_slug', 'proj-1', 'env-2')
    renderPanel()

    const nameField = await screen.findByDisplayValue('tenant_slug')
    await waitFor(() => expect(nameField).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Collapse' })).toBeInTheDocument()
    // Only the one already-defined row — nothing pre-filled.
    expect(screen.getAllByRole('textbox', { name: 'Variable name' })).toHaveLength(1)
    expect(useUIStore.getState().pendingVariableEnvironmentIdToFocus).toBeNull()
  })

  it('picking the same environment variable again focuses its row again', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [makeEnv('env-1', 'Local')] })),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'tenant_slug', 'acme')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })

    useUIStore.getState().focusVariablesPanelOnKey('tenant_slug', 'proj-1', 'env-1')
    renderPanel()
    const nameField = await screen.findByDisplayValue('tenant_slug')
    await waitFor(() => expect(nameField).toHaveFocus())

    act(() => nameField.blur())
    expect(nameField).not.toHaveFocus()
    act(() => useUIStore.getState().focusVariablesPanelOnKey('tenant_slug', 'proj-1', 'env-1'))
    await waitFor(() => expect(nameField).toHaveFocus())
  })

  it('a Search everywhere Global variable result opens the Global tab and focuses that row', async () => {
    setMockGlobalVariables([{ key: 'first_var', value: 'a' }, { key: 'my_personal_token', value: 'secret' }])

    useUIStore.getState().focusGlobalVariable('my_personal_token')
    renderPanel()

    expect(screen.getByRole('tab', { name: 'Global' })).toHaveAttribute('aria-selected', 'true')
    const nameField = await screen.findByDisplayValue('my_personal_token')
    await waitFor(() => expect(nameField).toHaveFocus())
    expect(useUIStore.getState().pendingGlobalVariableKeyToFocus).toBeNull()
  })

  // Regression for Phase 5.12 Track 2: pressing Tab to move from the value field to the
  // adjacent Remove (x) button must not discard the just-typed value.
  it('typing a key and a value in a new environment pending row commits both — the value is not silently discarded when advancing with Tab', async () => {
    const user = userEvent.setup()
    let capturedBody: unknown = null
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ data: makeEnvVar('ev-new', 'token', 'abc123') }, { status: 201 })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^add variable$/i }).length).toBeGreaterThan(0))
    // Only the environment's own "Add Variable" button matches (the Project tab's is "Add Project Variable").
    await user.click(screen.getByRole('button', { name: /^add variable$/i }))

    const nameInput = screen.getByRole('textbox', { name: 'Variable name' })
    await user.type(nameInput, 'token')
    await user.tab()

    const valueInput = screen.getByRole('textbox', { name: 'Variable value' })
    await user.type(valueInput, 'abc123')
    await user.tab() // value -> Remove button: still inside the row, must not commit yet
    expect(capturedBody).toBeNull()

    await user.click(screen.getByText('Variables')) // leave the row entirely to commit

    await waitFor(() => expect(capturedBody).not.toBeNull())
    expect(capturedBody).toEqual(expect.objectContaining({ key: 'token', value: 'abc123' }))
  })

  it('an environment variable\'s × is labelled as removing the key from every environment, deletes it and offers Undo that restores every environment\'s value', async () => {
    const user = userEvent.setup()
    const toastSuccess = vi.spyOn(toast, 'success')
    const deleted: string[] = []
    const created: unknown[] = []
    const updated: { id: string; body: unknown }[] = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev1', 'host', 'localhost'), is_secret: true }] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev2', 'host', 'staging.example.com'), environment_id: 'env-2' }] }),
      ),
      http.delete(`${API}/environment-variables/ev1`, () => {
        deleted.push('ev1')
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
        created.push(await request.json())
        return HttpResponse.json({ data: makeEnvVar('ev1-new', 'host', 'localhost') }, { status: 201 })
      }),
      http.put(`${API}/environment-variables/ev2`, async ({ request }) => {
        updated.push({ id: 'ev2', body: await request.json() })
        return HttpResponse.json({ data: makeEnvVar('ev2', 'host', 'staging.example.com') })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getAllByRole('button', { name: 'Expand' })[0])
    await waitFor(() => expect(screen.getByDisplayValue('host')).toBeInTheDocument())
    const remove = screen.getByRole('button', { name: 'Remove host from every environment' })
    expect(remove).toHaveAttribute('title', 'Remove host from every environment')
    await user.click(remove)

    await waitFor(() => expect(deleted).toEqual(['ev1']))
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Removed "host" from every environment',
        expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) }),
      ),
    )
    const call = toastSuccess.mock.calls.find(([msg]) => msg === 'Removed "host" from every environment')
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(updated).toHaveLength(1))
    expect(created).toEqual([{ key: 'host', value: 'localhost', is_secret: true }])
    expect(updated[0].body).toEqual({ value: 'staging.example.com' })
    toastSuccess.mockRestore()
  })

  it('removing a variable in a private local environment says so and only re-creates that one row on Undo', async () => {
    const user = userEvent.setup()
    const toastSuccess = vi.spyOn(toast, 'success')
    const deleted: string[] = []
    const created: unknown[] = []
    const puts: string[] = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-local', 'Mine'), is_local: true }, makeEnv('env-2', 'Staging')] }),
      ),
      http.get(`${API}/environments/env-local/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('evl', 'host', 'localhost'), environment_id: 'env-local' }] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev2', 'host', 'staging.example.com'), environment_id: 'env-2' }] }),
      ),
      http.delete(`${API}/environment-variables/evl`, () => {
        deleted.push('evl')
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(`${API}/environments/env-local/variables`, async ({ request }) => {
        created.push(await request.json())
        return HttpResponse.json({ data: makeEnvVar('evl-new', 'host', 'localhost') }, { status: 201 })
      }),
      http.put(`${API}/environment-variables/:id`, ({ params }) => {
        puts.push(String(params.id))
        return HttpResponse.json({ data: makeEnvVar('ev2', 'host', 'x') })
      }),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Expand' }).length).toBe(2))
    await user.click(screen.getAllByRole('button', { name: 'Expand' })[0])
    await waitFor(() => expect(screen.getByDisplayValue('host')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /from every environment/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove host' }))

    await waitFor(() => expect(deleted).toEqual(['evl']))
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith('Removed "host"', expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })),
    )
    const call = toastSuccess.mock.calls.find(([msg]) => msg === 'Removed "host"')
    const [, options] = call as Parameters<typeof toast.success>
    const action = options?.action as unknown as { onClick: (e: unknown) => void }
    const pressed = { currentTarget: document.createElement('button') }
    action.onClick(pressed)
    expect(playUndo).toHaveBeenCalledWith(pressed)

    await waitFor(() => expect(created).toEqual([{ key: 'host', value: 'localhost', is_secret: null }]))
    // Shared rows were never deleted, so Undo must not write their values back (give a wrongly
    // sent follow-up PUT time to arrive).
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(puts).toEqual([])
    toastSuccess.mockRestore()
  })

  it('collapses accordion when the expanded env is deleted via confirmation', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.delete(`${API}/environments/env-1`, () => new HttpResponse(null, { status: 204 })),
    )

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    await waitFor(() => expect(screen.getByText('No variables yet.')).toBeInTheDocument())

    await deleteEnvironmentViaMenu(user, 'Staging')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Delete environment' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.queryByText('No variables yet.')).not.toBeInTheDocument())
  })

  it('does not cross-contaminate global variables and an environment variable list', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'env_key', 'env_val')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    setMockGlobalVariables([{ key: 'global_key', value: 'global_val' }])
    renderPanel()

    // Global tab shows global_key only
    expect(await screen.findByDisplayValue('global_key')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('env_key')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    // Environment tab shows env_key only
    await waitFor(() => expect(screen.getByDisplayValue('env_key')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('global_key')).not.toBeInTheDocument()
  })

  // ── Secret masking for editable rows (2026-08-20 UX audit P2-11) ─────────────
  // An `auth_token`-style row used to show its value in plain text with no reveal
  // toggle at all for an editor, unlike the role-gated read-only path above (which
  // was already masked) and unlike the Headers tab's Authorization row.

  it('masks a secret-like environment variable value by default and reveals it on click', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'auth_token', 'super-secret-value')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByDisplayValue('auth_token')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('super-secret-value')).not.toBeInTheDocument()
    expect(screen.queryByText('super-secret-value')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show variable value' }))
    expect(screen.getByDisplayValue('super-secret-value')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide variable value' }))
    expect(screen.queryByDisplayValue('super-secret-value')).not.toBeInTheDocument()
  })

  it('masks an environment variable switched to Secret even though its name looks harmless (VAR-SECRET-FLAG)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev1', 'pin', '4821'), is_secret: true }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByDisplayValue('pin')).toBeInTheDocument())
    expect(screen.queryByDisplayValue('4821')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Secret: pin' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows an environment variable switched to not secret although its name looks like a credential', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev1', 'authorId', '42'), is_secret: false }] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByDisplayValue('42')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Secret: authorId' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('an environment row switched off stays hidden and its switch is inert but focusable, naming the other copy, while the same name is Secret in the project (VAR-SECRET-FLAG)', async () => {
    const user = userEvent.setup()
    const savedBodies: unknown[] = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [{ id: 'pv1', project_id: 'proj-1', key: 'pin', value: '1111', is_secret: true, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [{ ...makeEnvVar('ev1', 'pin', '4821'), is_secret: false }] }),
      ),
      http.put(`${API}/environment-variables/ev1`, async ({ request }) => {
        savedBodies.push(await request.json())
        return HttpResponse.json({ data: makeEnvVar('ev1', 'pin', '4821') })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Secret: pin' })).toHaveLength(2))
    expect(screen.queryByDisplayValue('4821')).not.toBeInTheDocument()
    const [projectSwitch, environmentSwitch] = screen.getAllByRole('button', { name: 'Secret: pin' })
    expect(projectSwitch).toHaveAttribute('aria-pressed', 'true')
    expect(projectSwitch).toBeEnabled()
    expect(environmentSwitch).toHaveAttribute('aria-pressed', 'false')
    // aria-disabled, not disabled: still reachable by keyboard, and a click changes nothing.
    expect(environmentSwitch).toHaveAttribute('aria-disabled', 'true')
    expect(environmentSwitch).toHaveClass('opacity-50', 'cursor-not-allowed')
    expect(projectSwitch).not.toHaveClass('opacity-50')
    expect(environmentSwitch).toHaveAttribute('title', expect.stringContaining('the project variable, another environment or your override'))
    environmentSwitch.focus()
    expect(environmentSwitch).toHaveFocus()
    await user.click(environmentSwitch)
    expect(savedBodies).toEqual([])
    expect(environmentSwitch).toHaveAttribute('aria-pressed', 'false')
  })

  it('the Secret switch on an environment variable saves is_secret for the row, masking it at once', async () => {
    const user = userEvent.setup()
    const saved: unknown[] = []
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'pin', '4821')] }),
      ),
      http.put(`${API}/environment-variables/ev1`, async ({ request }) => {
        const body = (await request.json()) as { is_secret: boolean }
        saved.push(body)
        return HttpResponse.json({ data: { ...makeEnvVar('ev1', 'pin', '4821'), ...body } })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))
    await waitFor(() => expect(screen.getByDisplayValue('4821')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Secret: pin' }))

    await waitFor(() => expect(saved).toEqual([{ is_secret: true }]))
  })

  it('does not mask a non-secret-like environment variable value', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('ev1', 'base_url', 'https://api.example.com')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderPanel()
    await user.click(screen.getByRole('tab', { name: 'Project' }))
    await waitFor(() => expect(screen.getByText('Local')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Expand' }))

    await waitFor(() => expect(screen.getByDisplayValue('https://api.example.com')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Show variable value' })).not.toBeInTheDocument()
  })

  // ── Role gating (qa/frontend cannot edit project variables or environments) ──

  describe('role gating', () => {
    beforeEach(() => {
      server.use(
        http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('qa')] })),
      )
    })

    it('hides the top-level Add Variable / rename / delete / Add Environment controls for a qa-role member', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
        http.get(`${API}/projects/proj-1/variables`, () =>
          HttpResponse.json({
            data: [{ id: 'pv-1', project_id: 'proj-1', key: 'apiKey', value: 'abc', created_at: '', updated_at: '' }],
          }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      renderPanel()
      await user.click(screen.getByRole('tab', { name: 'Project' }))

      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      expect(screen.queryByDisplayValue('Staging')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^add variable$/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /add project variable/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Actions for Staging' })).not.toBeInTheDocument()
      // No double-click rename either.
      await user.dblClick(screen.getByText('Staging'))
      expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /add environment/i })).not.toBeInTheDocument()
      // Project variable shows as text (read-only), not an input
      expect(await screen.findByText('apiKey')).toBeInTheDocument()
      expect(screen.queryByText('abc')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Variable name')).not.toBeInTheDocument()
    })

    // Regression for Phase 5.12 Track 3: restricted-role read-only surfaces must
    // explain the restriction, not just silently omit controls.
    it('shows the restricted-access notice on the Project tab for a qa-role member', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      renderPanel()
      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())

      // View only button exists
      const button = screen.getByRole('button', { name: 'View only' })
      expect(button).toBeInTheDocument()
      // Assistive tech reads the restriction from the button's description
      expect(button).toHaveAccessibleDescription(/You can view this project's variables, not change them/)

      // Tooltip shows the restriction and what they can still do
      fireEvent.focus(button)
      // Match the unique "still do" sentence (appears only once in tooltip)
      await screen.findByText(
        'You can still use your own value for any variable: Use my own value on a row, or Override a shared variable on the Global tab. Only you get it.'
      )
    })

    // Regression for Phase 5.12 Track 2: project/environment variable values must be
    // reveal-gated for restricted roles, matching the Authorization-header precedent.
    it('masks an environment variable value for a qa-role member and reveals it on click', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({ data: [makeEnvVar('ev1', 'db_password', 'hunter2hunter2')] }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      renderPanel()
      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))

      await waitFor(() => expect(screen.getByText('db_password')).toBeInTheDocument())
      expect(screen.queryByText('hunter2hunter2')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Show variable value' }))
      expect(screen.getByText('hunter2hunter2')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Hide variable value' }))
      expect(screen.queryByText('hunter2hunter2')).not.toBeInTheDocument()
    })

    it('a qa-role member can still use their own value for a shared variable from its row', async () => {
      const user = userEvent.setup()
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () =>
          HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
        ),
        http.get(`${API}/environments/env-1/variables`, () =>
          HttpResponse.json({ data: [makeEnvVar('ev1', 'db_password', 'hunter2hunter2')] }),
        ),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      renderPanel()
      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await waitFor(() => expect(screen.getByText('Staging')).toBeInTheDocument())
      await user.click(screen.getByRole('button', { name: 'Expand' }))

      await user.click(await screen.findByRole('button', { name: 'Use my own value for db_password' }))

      await waitFor(() =>
        expect(mockVariableOverrides.map(({ key, environment_id }) => ({ key, environment_id }))).toEqual([
          { key: 'db_password', environment_id: 'env-1' },
        ]),
      )
      const section = await screen.findByRole('region', { name: 'My values for Test Project' })
      await waitFor(() => expect(within(section).getByRole('combobox', { name: 'Variable value' })).toHaveFocus())
    })
  })

  // ── Project defaults inside an environment ────────────────────────────────

  describe('project defaults in an environment', () => {
    interface Served {
      envRows: EnvironmentVariable[]
      posts: unknown[]
      puts: Array<{ id: string; body: unknown }>
      deletes: string[]
    }

    /** One environment (Dev) plus the project's own variables; the environment's rows are stateful
     *  so a save shows up in the refreshed list, as it does against the real API. */
    function serve(projectVars: Array<{ key: string; value: string }>, envRows: EnvironmentVariable[] = []): Served {
      const served: Served = { envRows: [...envRows], posts: [], puts: [], deletes: [] }
      server.use(
        http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [makeEnv('env-1', 'Dev')] })),
        http.get(`${API}/projects/proj-1/variables`, () =>
          HttpResponse.json({
            data: projectVars.map((v, i) => ({ id: `pv-${i}`, project_id: 'proj-1', ...v, created_at: '', updated_at: '' })),
          }),
        ),
        http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: served.envRows })),
        http.post(`${API}/environments/env-1/variables`, async ({ request }) => {
          const body = (await request.json()) as { key: string; value: string | null }
          served.posts.push(body)
          const row = makeEnvVar('ev-new', body.key, body.value)
          served.envRows = [...served.envRows, row]
          return HttpResponse.json({ data: row }, { status: 201 })
        }),
        http.put(`${API}/environment-variables/:id`, async ({ params, request }) => {
          const body = (await request.json()) as { value?: string | null }
          served.puts.push({ id: params.id as string, body })
          served.envRows = served.envRows.map((r) => (r.id === params.id ? { ...r, ...body } : r))
          return HttpResponse.json({ data: served.envRows.find((r) => r.id === params.id) })
        }),
        http.delete(`${API}/environment-variables/:id`, ({ params }) => {
          served.deletes.push(params.id as string)
          return new HttpResponse(null, { status: 204 })
        }),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1' })
      return served
    }

    /** Opens the Project tab and expands Dev; returns the expanded environment's own body, so
     *  queries never pick up the Project variables list above it (it has inputs with the same names). */
    async function openDev(user: ReturnType<typeof userEvent.setup>) {
      renderPanel()
      await user.click(screen.getByRole('tab', { name: 'Project' }))
      await user.click(await screen.findByRole('button', { name: 'Expand' }))
      return screen.findByRole('region', { name: 'Variables in Dev' })
    }

    const REGION = [{ key: 'region', value: 'eu' }]

    beforeEach(() => {
      resetUIStore()
    })

    it('lists a project variable the environment does not set as Project default', async () => {
      const user = userEvent.setup()
      serve(REGION)
      const body = await openDev(user)

      expect(await within(body).findByText('region')).toBeInTheDocument()
      expect(within(body).getByText('eu')).toBeInTheDocument()
      expect(within(body).getByText('Project default')).toBeInTheDocument()
      expect(within(body).queryByDisplayValue('region')).not.toBeInTheDocument()
      // The Project variables list above keeps its own editable name field.
      expect(screen.getAllByDisplayValue('region')).toHaveLength(1)
    })

    it('an empty environment row for a project key shows as Project default, not as an empty row', async () => {
      const user = userEvent.setup()
      serve(REGION, [makeEnvVar('ev-1', 'region', null)])
      const body = await openDev(user)

      expect(await within(body).findByText('Project default')).toBeInTheDocument()
      expect(body.querySelectorAll('[data-variable-key="region"]')).toHaveLength(1)
      expect(within(body).queryByRole('textbox', { name: 'Variable name' })).not.toBeInTheDocument()
      expect(within(body).queryByText('Custom here')).not.toBeInTheDocument()
    })

    it('a value set here is tagged Custom here and shows the default it replaces', async () => {
      const user = userEvent.setup()
      serve(REGION, [makeEnvVar('ev-1', 'region', 'us')])
      const body = await openDev(user)

      expect(await within(body).findByText('Custom here')).toBeInTheDocument()
      expect(within(body).getByText('Project default: eu')).toBeInTheDocument()
      expect(within(body).getByDisplayValue('us')).toBeInTheDocument()
      expect(within(body).queryByText('Project default')).not.toBeInTheDocument()
    })

    it('Set for creates the environment value', async () => {
      const user = userEvent.setup()
      const served = serve(REGION)
      const body = await openDev(user)

      expect(await within(body).findByRole('button', { name: 'Set region for Dev' })).toHaveAttribute(
        'title',
        'Set for Dev: a shared value the whole team uses',
      )
      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), 'us{Enter}')

      await waitFor(() => expect(served.posts).toEqual([{ key: 'region', value: 'us' }]))
      expect(await within(body).findByText('Custom here')).toBeInTheDocument()
      expect(within(body).getByText('Project default: eu')).toBeInTheDocument()
      // The row changed kind; focus moved onto it instead of falling to the page.
      await waitFor(() => expect(within(body).getByRole('textbox', { name: 'Variable name' })).toHaveFocus())
    })

    it('Set for does not pull focus back from a field the editor has already moved to', async () => {
      const user = userEvent.setup()
      const served = serve(REGION)
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), 'us')
      // Click into another field (the Project variables list's name field) before the save finishes.
      const other = screen.getByDisplayValue('region')
      await user.click(other)

      await waitFor(() => expect(served.posts).toEqual([{ key: 'region', value: 'us' }]))
      expect(await within(body).findByText('Custom here')).toBeInTheDocument()
      expect(other).toHaveFocus()
    })

    it('Escape followed by the blur of the unmounting field does not save what was cancelled', async () => {
      const user = userEvent.setup()
      const served = serve(REGION)
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      const input = within(body).getByRole('textbox', { name: 'Variable value' })
      await user.type(input, 'us')
      // A real browser also blurs the field as it unmounts; jsdom does not, so fire both.
      act(() => {
        fireEvent.keyDown(input, { key: 'Escape' })
        fireEvent.blur(input)
      })

      await waitFor(() => expect(within(body).queryByRole('textbox', { name: 'Variable value' })).not.toBeInTheDocument())
      expect(served.posts).toEqual([])
      expect(served.puts).toEqual([])
    })

    it('Set for updates the hidden empty row instead of creating a second one', async () => {
      const user = userEvent.setup()
      const served = serve(REGION, [makeEnvVar('ev-1', 'region', null)])
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), 'us{Enter}')

      await waitFor(() => expect(served.puts).toEqual([{ id: 'ev-1', body: { value: 'us' } }]))
      expect(served.posts).toEqual([])
      expect(await within(body).findByText('Custom here')).toBeInTheDocument()
    })

    it('Set for with an empty value saves nothing and hands focus back to the button', async () => {
      const user = userEvent.setup()
      const served = serve(REGION)
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), '{Enter}')

      await waitFor(() => expect(within(body).queryByRole('textbox', { name: 'Variable value' })).not.toBeInTheDocument())
      expect(within(body).getByText('Project default')).toBeInTheDocument()
      await waitFor(() => expect(within(body).getByRole('button', { name: 'Set region for Dev' })).toHaveFocus())
      expect(served.posts).toEqual([])
      expect(served.puts).toEqual([])
    })

    it('Escape cancels Set for without saving what was typed', async () => {
      const user = userEvent.setup()
      const served = serve(REGION)
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Set region for Dev' }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), 'us{Escape}')

      await waitFor(() => expect(within(body).queryByRole('textbox', { name: 'Variable value' })).not.toBeInTheDocument())
      expect(within(body).getByText('Project default')).toBeInTheDocument()
      await waitFor(() => expect(within(body).getByRole('button', { name: 'Set region for Dev' })).toHaveFocus())
      expect(served.posts).toEqual([])
      expect(served.puts).toEqual([])
    })

    it('Reset to project default clears the value and never deletes the key', async () => {
      const user = userEvent.setup()
      const served = serve(REGION, [makeEnvVar('ev-1', 'region', 'us')])
      const body = await openDev(user)

      await user.click(await within(body).findByRole('button', { name: 'Reset region to project default' }))

      await waitFor(() => expect(served.puts).toEqual([{ id: 'ev-1', body: { value: null } }]))
      expect(served.deletes).toEqual([])
      expect(await within(body).findByText('Project default')).toBeInTheDocument()
      expect(within(body).queryByText('Custom here')).not.toBeInTheDocument()
      await waitFor(() => expect(within(body).getByRole('button', { name: 'Set region for Dev' })).toHaveFocus())
    })

    it('a member without edit rights sees Use my own value on a default row but no Set for or Reset', async () => {
      const user = userEvent.setup()
      server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [mockProject('qa')] })))
      serve(REGION, [makeEnvVar('ev-1', 'region', null)])
      const body = await openDev(user)

      expect(await within(body).findByText('Project default')).toBeInTheDocument()
      expect(within(body).getByRole('button', { name: 'Use my own value for region' })).toBeInTheDocument()
      expect(within(body).queryByRole('button', { name: 'Set region for Dev' })).not.toBeInTheDocument()
      expect(within(body).queryByRole('button', { name: 'Reset region to project default' })).not.toBeInTheDocument()
    })

    it('a secret-like project default is masked until revealed', async () => {
      const user = userEvent.setup()
      serve([{ key: 'api_token', value: 's3cret' }])
      const body = await openDev(user)

      await within(body).findByText('Project default')
      expect(within(body).queryByText('s3cret')).not.toBeInTheDocument()
      await user.click(within(body).getByRole('button', { name: 'Show variable value' }))
      expect(within(body).getByText('s3cret')).toBeInTheDocument()
    })

    it('a secret-like default replaced here never shows the project secret', async () => {
      const user = userEvent.setup()
      serve([{ key: 'api_token', value: 's3cret' }], [makeEnvVar('ev-1', 'api_token', 'mine')])
      const body = await openDev(user)

      expect(await within(body).findByText('Custom here')).toBeInTheDocument()
      expect(within(body).queryByText(/s3cret/)).not.toBeInTheDocument()
    })

    it('Add Variable with a key that matches a hidden empty row updates that row', async () => {
      const user = userEvent.setup()
      const served = serve(REGION, [makeEnvVar('ev-1', 'region', null)])
      const body = await openDev(user)
      await within(body).findByText('Project default')

      await user.click(within(body).getByRole('button', { name: /^add variable$/i }))
      await user.type(within(body).getByRole('textbox', { name: 'Variable name' }), 'region')
      await user.type(within(body).getByRole('textbox', { name: 'Variable value' }), 'us{Enter}')

      await waitFor(() => expect(served.puts).toEqual([{ id: 'ev-1', body: { value: 'us' } }]))
      expect(served.posts).toEqual([])
    })

    it('a prefilled key that is a project default is focused, not added as a pending row', async () => {
      serve(REGION)
      useUIStore.setState({ activeEnvironmentId: 'env-1' })
      useUIStore.getState().focusVariablesPanelOnKey('region', 'proj-1')
      renderPanel()

      const body = await screen.findByRole('region', { name: 'Variables in Dev' })
      await within(body).findByText('Project default')
      expect(within(body).queryByRole('textbox', { name: 'Variable name' })).not.toBeInTheDocument()
      await waitFor(() => expect(within(body).getByRole('button', { name: 'Set region for Dev' })).toHaveFocus())
    })
  })
})
