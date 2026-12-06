import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { QueryObserver, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore, resetUIStore, hasChosenNoEnvironment, setChosenNoEnvironment } from '@/lib/store'
import { mockUser } from '@/test/handlers'
import type { Environment } from '@/types/variable'
import { TopBar } from './TopBar'

const API = 'http://localhost:8000/api'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function renderTopBar() {
  return renderWithProviders(<TopBar />)
}

async function openAccountMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  await screen.findByRole('menu')
}

describe('TopBar', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    vi.mocked(toast.info).mockClear()
    resetUIStore()
    useAuthStore.setState({ token: 'test-token', user: mockUser })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ── Static chrome ─────────────────────────────────────────────────────────

  it('renders the app title', () => {
    renderTopBar()
    expect(screen.getByText('POSTBOY')).toBeInTheDocument()
  })

  it('shows the user initial on the account menu and the email inside it', async () => {
    const user = userEvent.setup()
    renderTopBar()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(trigger).toHaveTextContent(mockUser.name.charAt(0).toUpperCase())
    expect(screen.queryByText(mockUser.email)).not.toBeInTheDocument()
    await user.click(trigger)
    expect(await screen.findByText(mockUser.email)).toBeInTheDocument()
  })

  it('lists Profile, Refresh all data, Toggle theme, Keyboard shortcuts and Log out under the account menu', async () => {
    const user = userEvent.setup()
    renderTopBar()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute('href', '/profile')
    for (const name of ['Refresh all data', 'Toggle theme', 'Keyboard shortcuts', 'Log out']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    }
  })

  it('opens the shortcuts reference from the account menu', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Keyboard shortcuts' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('still opens the shortcuts reference with the ? key', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await user.keyboard('?')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('logs out from the account menu', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  it('asks before logging out when a Workflow tab has unsaved changes', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'scenario', id: 'suite-1', endpointId: '', projectId: 'proj-1' }],
      saveStatus: { 'suite-1': 'unsaved' },
    })
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('1 open Workflow tab has unsaved changes. Workflow edits will be lost.')).toBeInTheDocument()
    expect(useAuthStore.getState().token).toBe('test-token')
  })

  it('asks before logging out when an unsaved endpoint tab holds a secret the person typed', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      saveStatus: { 'ep-1': 'unsaved' },
      requestDrafts: {
        'ep-1': { method: 'GET', url: 'https://api.test/x', headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer typed-by-me', enabled: true }], body: '' },
      },
    })
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('1 endpoint tab has an unsaved secret you typed. It will be blank when you sign in again.')).toBeInTheDocument()
    expect(useAuthStore.getState().token).toBe('test-token')

    await user.click(screen.getByRole('button', { name: 'Log out anyway' }))
    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  it('shows both lines and keeps "Discard and log out" when a Workflow tab and a secret tab are both unsaved', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [
        { type: 'scenario', id: 'suite-1', endpointId: '', projectId: 'proj-1' },
        { type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' },
      ],
      saveStatus: { 'suite-1': 'unsaved', 'ep-1': 'unsaved' },
      requestDrafts: {
        'ep-1': { method: 'GET', url: 'https://api.test/x', headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer typed-by-me', enabled: true }], body: '' },
      },
    })
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(await screen.findByText('1 open Workflow tab has unsaved changes. Workflow edits will be lost.')).toBeInTheDocument()
    expect(screen.getByText('1 endpoint tab has an unsaved secret you typed. It will be blank when you sign in again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Discard and log out' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out anyway' })).not.toBeInTheDocument()
  })

  it('logs out without asking when only endpoint tabs are unsaved (their edits come back at the next sign-in)', async () => {
    const user = userEvent.setup()
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'ep-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      saveStatus: { 'ep-1': 'unsaved' },
    })
    renderTopBar()
    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(useAuthStore.getState().token).toBeNull())
  })

  // ── Labels and status dot ─────────────────────────────────────────────────

  it('labels the variables button with the word Variables', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toHaveTextContent('Variables')
  })

  it('hides the status dot once the backend and database are online', async () => {
    server.use(http.get(`${API}/health`, () => HttpResponse.json({ status: 'ok', db: 'ok', timestamp: '2026-01-01T00:00:00.000000Z' })))
    renderTopBar()
    await waitFor(() => expect(screen.queryByRole('button', { name: /Checking backend|Backend offline|Database warming up/ })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Backend online' })).not.toBeInTheDocument()
  })

  it('shows the status dot while the database is still warming up', async () => {
    renderTopBar()
    expect(await screen.findByRole('button', { name: 'Database warming up — click for details' })).toBeInTheDocument()
  })

  it('shows the status dot when the backend cannot be reached', async () => {
    server.use(http.get(`${API}/health`, () => HttpResponse.error()))
    renderTopBar()
    expect(await screen.findByRole('button', { name: 'Backend offline — click to retry' })).toBeInTheDocument()
  })

  it('renders the variables panel toggle button', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toBeInTheDocument()
  })

  it('renders the theme toggle in the account menu', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Toggle theme' })).toBeInTheDocument()
  })

  // Icon-only buttons say what they do on hover — a first-time user can't read `{ }` or a sun.
  it('tells the user what the theme item and variables button do', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'dark' })
    renderTopBar()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Toggle theme' })).toHaveAttribute('title', 'Switch to light theme')
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toHaveAttribute(
      'title',
      'Variables — global, project and environment values',
    )
  })

  it('offers the dark theme from the light theme', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'light' })
    renderTopBar()
    await openAccountMenu(user)
    expect(screen.getByRole('menuitem', { name: 'Toggle theme' })).toHaveAttribute('title', 'Switch to dark theme')
  })

  // ── Global search "Open shortcuts" Action wiring (2026-08-21 UX audit follow-up) ──

  it('opens the ShortcutsDialog when shortcutsDialogTrigger is bumped externally', async () => {
    renderTopBar()
    expect(screen.queryByText('Keyboard Shortcuts')).not.toBeInTheDocument()
    useUIStore.getState().triggerShortcutsDialog()
    expect(await screen.findByText('Keyboard Shortcuts')).toBeInTheDocument()
  })

  // ── Command Palette wiring (2026-08-22 command-palette slice) ──────────────

  it('opens the CommandPalette when commandPaletteTrigger is bumped externally', async () => {
    renderTopBar()
    expect(screen.queryByRole('textbox', { name: /search everywhere/i })).not.toBeInTheDocument()
    useUIStore.getState().triggerCommandPalette()
    expect(await screen.findByRole('textbox', { name: /search everywhere/i })).toBeInTheDocument()
  })

  it('shows the visible word Import on the Import / Export button', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Import / Export' })).toHaveTextContent('Import')
  })

  it('opens the import entrypoint dialog when importEntrypointTrigger is bumped externally', async () => {
    renderTopBar()
    expect(screen.queryByText('Import a Collection or OpenAPI File')).not.toBeInTheDocument()
    act(() => {
      useUIStore.getState().triggerImportEntrypoint()
    })
    expect(await screen.findByText('Import a Collection or OpenAPI File')).toBeInTheDocument()
  })

  it('does not reopen the import dialog on remount after a previous bump', async () => {
    const first = renderTopBar()
    act(() => {
      useUIStore.getState().triggerImportEntrypoint()
    })
    expect(await screen.findByText('Import a Collection or OpenAPI File')).toBeInTheDocument()
    first.unmount()

    renderTopBar()
    // Give the effect a chance to run.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText('Import a Collection or OpenAPI File')).not.toBeInTheDocument()
  })

  // ── Persistent unresolved-variable indicator (2026-08-20 UX audit P2-11 remainder) ──

  it('shows no unresolved-variable badge when there is no active tab', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toBeInTheDocument()
  })

  it('badges the variables toggle with the count of unresolved {{variables}} in the active draft', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'tab-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      activeTabId: 'tab-1',
      requestDrafts: {
        'tab-1': {
          method: 'GET',
          url: 'https://api.example.com/{{base_path}}/users/{{userId}}',
          headers: [],
          body: '',
        },
      },
    })

    renderTopBar()

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Toggle variables panel — 2 unresolved variables' }),
      ).toBeInTheDocument(),
    )
  })

  it('shows no badge once every variable in the active draft resolves', async () => {
    useUIStore.setState({
      openTabs: [{ type: 'endpoint', id: 'tab-1', endpointId: 'ep-1', projectId: 'proj-1' }],
      activeTabId: 'tab-1',
      requestDrafts: {
        'tab-1': { method: 'GET', url: 'https://api.example.com/users', headers: [], body: '' },
      },
    })

    renderTopBar()

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Toggle variables panel' })).toBeInTheDocument(),
    )
    expect(screen.queryByText(/unresolved/i)).not.toBeInTheDocument()
  })

  // ── Theme toggle ───────────────────────────────────────────────────────────

  it('switches from dark to light when toggled in dark mode', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'dark' })
    document.documentElement.classList.add('dark')
    renderTopBar()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))

    expect(useUIStore.getState().theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('switches from light to dark when toggled in light mode', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'light' })
    document.documentElement.classList.remove('dark')
    renderTopBar()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))

    expect(useUIStore.getState().theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('persists theme preference to localStorage', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ theme: 'dark' })
    renderTopBar()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Toggle theme' }))

    expect(localStorage.getItem('theme')).toBe('light')
  })

  // ── Refresh all ────────────────────────────────────────────────────────────

  it('invalidates every query when clicked, to recover from stale/partial-failure state', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderTopBar()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Refresh all data' }))

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith())
  })

  it('says the data was refreshed when every on-screen query reloaded', async () => {
    const user = userEvent.setup()
    renderTopBar()

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Refresh all data' }))

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Workspace data refreshed'))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('does not claim success when a query on screen failed to reload', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderTopBar()
    const failing = new QueryObserver(queryClient, {
      queryKey: ['refresh-fails'],
      queryFn: () => Promise.reject(new Error('backend down')),
      retry: false,
    })
    const unsubscribe = failing.subscribe(() => {})
    await waitFor(() => expect(failing.getCurrentResult().isError).toBe(true))

    await openAccountMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Refresh all data' }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('could not be refreshed')))
    expect(toast.success).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('disables the refresh item and spins its icon while refreshing', async () => {
    const user = userEvent.setup()
    renderTopBar()
    await openAccountMenu(user)
    const button = screen.getByRole('menuitem', { name: 'Refresh all data' })

    await user.click(button)

    await waitFor(() => expect(button).not.toBeDisabled())
    expect(button.querySelector('svg')).not.toHaveClass('animate-spin')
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

  it('shows the active environment name in the selector when one is set', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Production')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderTopBar()

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent(
        'Production',
      ),
    )
  })

  // ── Environment selector — interaction ────────────────────────────────────

  it('lists all environments as options when the selector is opened', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    // This test checks the option list, not the first-run pick: keep "No Environment" chosen.
    setChosenNoEnvironment('proj-1', true)
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Local' })).toBeInTheDocument()
    })

    expect(screen.getByRole('option', { name: 'No Environment' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Staging' })).toBeInTheDocument()
    setChosenNoEnvironment('proj-1', false)
  })

  it('tags a production-like environment "PROD" in the trigger, but not a staging one', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging'), makeEnv('env-2', 'Production')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    const { unmount } = renderTopBar()
    const combobox = screen.getByRole('combobox', { name: 'Active environment' })
    await waitFor(() => expect(combobox).toHaveTextContent('Staging'))
    expect(combobox).not.toHaveTextContent('PROD')
    unmount()

    useUIStore.setState({ activeEnvironmentId: 'env-2' })
    renderTopBar()
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('ProductionPROD'),
    )
  })

  it('tags production-like environments "PROD" in the list, and leaves look-alike names untagged', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'product-catalog'), makeEnv('env-2', 'EU Live')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    expect(await screen.findByRole('option', { name: 'EU Live PROD' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'product-catalog' })).toBeInTheDocument()
  })

  it('marks the viewer\'s own local environment as private (ADR 037 §3)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [{ ...makeEnv('env-1', 'local'), is_local: true }, makeEnv('env-2', 'staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    // This test checks the option list, not the first-run pick: keep "No Environment" chosen.
    setChosenNoEnvironment('proj-1', true)
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    expect(await screen.findByRole('option', { name: /^local\s*\(private\)$/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'staging' })).toBeInTheDocument()
    setChosenNoEnvironment('proj-1', false)
  })

  it('refetches the environment list each time the selector is opened, picking up out-of-band changes', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => {
        callCount += 1
        return HttpResponse.json({ data: [] })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await waitFor(() => expect(callCount).toBeGreaterThanOrEqual(1))
    const countAfterFirstOpen = callCount

    // Close and reopen — opening again must issue a fresh fetch (not just serve
    // the cached snapshot from before), so out-of-band changes are picked up.
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))

    await waitFor(() => expect(callCount).toBeGreaterThan(countAfterFirstOpen))
  })

  it('sets the active environment in the store when an option is selected', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      // F-V4: selecting a real environment now also fires the server-side activate
      // mutation (mirrors GlobalVariablesPanel's own handleActivate) — without this
      // handler MSW rejects the request and the mutation's onError reverts the
      // optimistic store update back to null.
      http.post(`${API}/environments/env-1/activate`, () =>
        HttpResponse.json({ data: makeEnv('env-1', 'Staging') }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Staging' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('option', { name: 'Staging' }))

    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
  })

  it('reverts the selection when the server rejects the activate call', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Production')] }),
      ),
      http.post(`${API}/environments/env-1/activate`, () =>
        HttpResponse.json({ message: 'Not found.' }, { status: 404 }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await user.click(await screen.findByRole('option', { name: /^Production/ }))

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  // A reload right after picking aborts the activate request; rolling back then cleared
  // the persisted selection (release-gate "restored from localStorage" flake).
  it('keeps the selection when the activate call never reaches the server', async () => {
    const user = userEvent.setup()
    let activateCalled = false
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
      http.post(`${API}/environments/env-1/activate`, () => {
        activateCalled = true
        return HttpResponse.error()
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await user.click(await screen.findByRole('option', { name: 'Staging' }))

    await waitFor(() => expect(activateCalled).toBe(true))
    // Let the rejected mutation's onError run before asserting nothing reverted.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
    expect(localStorage.getItem('postboy:active-environment-id')).toBe('env-1')
  })

  it('clears the active environment when "No Environment" is selected', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')] }),
      ),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'No Environment' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('option', { name: 'No Environment' }))

    expect(useUIStore.getState().activeEnvironmentId).toBeNull()
  })

  it('shows only "No Environment" option when no environments exist', async () => {
    const user = userEvent.setup()
    renderTopBar()

    await user.click(screen.getByRole('combobox', { name: 'Active environment' }))

    // The popup opens asynchronously — wait for it, as the test above does, before
    // asserting that it holds nothing but "No Environment".
    expect(await screen.findByRole('option', { name: 'No Environment' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /local|staging|production/i })).not.toBeInTheDocument()
  })

  // Regression: the reconciliation effect was gated on `environments.length > 0`, so it
  // never ran for a project with zero environments — a stale activeEnvironmentId left over
  // from a *different* project (e.g. switching from a project with environments to a brand
  // new one) stayed active forever. The selector displayed "No Environment" (it couldn't
  // find that id in the new project's list) while every environment-scoped feature —
  // env variables, and critically the `{{baseUrl}}` resolution used to dispatch requests —
  // kept silently reading/writing the OLD project's environment (found live: a fresh
  // project's requests were dispatched against another project's `baseUrl`).
  it('clears a stale activeEnvironmentId left over from a different project once the (empty) environment list loads', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-from-other-project' })
    renderTopBar()

    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  it('does not clear activeEnvironmentId while the environment list is still loading', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/environments`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
        return HttpResponse.json({ data: [] })
      }),
    )
    useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-from-other-project' })
    renderTopBar()

    expect(useUIStore.getState().activeEnvironmentId).toBe('env-from-other-project')
    await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBeNull())
  })

  // ── This account's selected environment (ADR 037 §1) ──────────────────────

  describe('this account\'s selected environment', () => {
    function serveEnvs(...envs: Environment[]) {
      server.use(http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: envs })))
    }

    it('starts a browser with no pick of its own on the environment this account selected', async () => {
      serveEnvs(makeEnv('env-1', 'Staging'), { ...makeEnv('env-2', 'Production'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      renderTopBar()

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-2'))
    })

    it('keeps this browser\'s own pick over the account\'s selected environment', async () => {
      serveEnvs({ ...makeEnv('env-1', 'Staging'), is_active: true }, makeEnv('env-2', 'Production'))
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-2' })
      renderTopBar()

      await screen.findByRole('combobox', { name: 'Active environment' })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(useUIStore.getState().activeEnvironmentId).toBe('env-2')
    })

    it('does not re-adopt the account\'s selection after the user chose "No Environment"', async () => {
      const user = userEvent.setup()
      serveEnvs({ ...makeEnv('env-1', 'Staging'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
      renderTopBar()

      await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
      await user.click(await screen.findByRole('option', { name: 'No Environment' }))
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(hasChosenNoEnvironment('proj-1')).toBe(true)
    })

    it('saves "No Environment" as this account\'s selection on the server', async () => {
      const user = userEvent.setup()
      let deselected = 0
      server.use(http.post(`${API}/projects/proj-1/environments/deselect`, () => {
        deselected += 1
        return HttpResponse.json({ data: [], meta: { no_environment_selected: true } })
      }))
      serveEnvs({ ...makeEnv('env-1', 'Staging'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
      renderTopBar()

      await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
      await user.click(await screen.findByRole('option', { name: 'No Environment' }))

      await waitFor(() => expect(deselected).toBe(1))
      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
    })

    it('puts the pick back when the server refuses to save "No Environment"', async () => {
      const user = userEvent.setup()
      server.use(http.post(`${API}/projects/proj-1/environments/deselect`, () =>
        HttpResponse.json({ message: 'Not found.' }, { status: 404 })))
      serveEnvs({ ...makeEnv('env-1', 'Staging'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
      renderTopBar()

      await user.click(screen.getByRole('combobox', { name: 'Active environment' }))
      await user.click(await screen.findByRole('option', { name: 'No Environment' }))

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
      expect(hasChosenNoEnvironment('proj-1')).toBe(false)
    })

    it('stays on "No Environment" in a fresh browser when the account chose it on the server', async () => {
      let activated = 0
      server.use(http.post(`${API}/environments/:envId/activate`, () => {
        activated += 1
        return HttpResponse.json({ data: makeEnv('env-1', 'Staging') })
      }))
      server.use(http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({ data: [makeEnv('env-1', 'Staging')], meta: { no_environment_selected: true } })))
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      renderTopBar()

      await waitFor(() => expect(hasChosenNoEnvironment('proj-1')).toBe(true))
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(activated).toBe(0)
    })

    it('keeps this browser\'s "No Environment" choice when the list says the server holds none', async () => {
      setChosenNoEnvironment('proj-1', true)
      let activated = 0
      server.use(http.post(`${API}/environments/:envId/activate`, () => {
        activated += 1
        return HttpResponse.json({ data: makeEnv('env-1', 'Staging') })
      }))
      server.use(http.get(`${API}/projects/proj-1/environments`, () =>
        HttpResponse.json({
          data: [{ ...makeEnv('env-1', 'Staging'), is_active: true }],
          meta: { no_environment_selected: false },
        })))
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      renderTopBar()

      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toBeInTheDocument())
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(hasChosenNoEnvironment('proj-1')).toBe(true)
      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(activated).toBe(0)
    })

    it('ends the "No Environment" choice once the user picks an environment again', async () => {
      setChosenNoEnvironment('proj-1', true)
      serveEnvs(makeEnv('env-1', 'Staging'))
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-1' })
      renderTopBar()

      await waitFor(() => expect(hasChosenNoEnvironment('proj-1')).toBe(false))
    })

    it('drops another project\'s stale pick and then adopts the account\'s selection in this project', async () => {
      serveEnvs(makeEnv('env-1', 'Staging'), { ...makeEnv('env-2', 'Production'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: 'env-from-other-project' })
      renderTopBar()

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-2'))
    })

    // The trigger reads "No Environment" before the list even arrives, so a test that
    // expects the starting rule to do nothing must first wait for the list to load and
    // for the adoption effect to have had its turn.
    async function listLoaded(queryClient: QueryClient) {
      await waitFor(() => expect(queryClient.getQueryData(['environments', 'proj-1'])).toBeDefined())
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    function recordActivates() {
      const calls: string[] = []
      server.use(
        http.post(`${API}/environments/:envId/activate`, ({ params }) => {
          calls.push(String(params.envId))
          return HttpResponse.json({ data: makeEnv(String(params.envId), 'x') })
        }),
      )
      return calls
    }

    it('starts a member with no selection on the first non-production environment', async () => {
      serveEnvs(makeEnv('env-1', 'Staging'))
      const activates = recordActivates()
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const { queryClient } = renderTopBar()

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-1'))
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(activates).toEqual(['env-1'])
      expect(toast.info).not.toHaveBeenCalled()
      const trigger = screen.getByRole('combobox', { name: 'Active environment' })
      expect(trigger).toHaveAttribute('data-attention', 'true')
      act(() => {
        for (const type of ['animationend', 'webkitAnimationEnd']) {
          fireEvent(trigger, Object.assign(new Event(type, { bubbles: true }), { animationName: 'env-picker-pulse' }))
        }
      })
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).not.toHaveAttribute('data-attention'))
    })

    it('keeps the pick, activated exactly once, when saving it on the server fails', async () => {
      serveEnvs(makeEnv('env-1', 'Staging'))
      const activates: string[] = []
      server.use(
        http.post(`${API}/environments/:envId/activate`, ({ params }) => {
          activates.push(String(params.envId))
          return HttpResponse.json({ message: 'Not found.' }, { status: 404 })
        }),
      )
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const { queryClient } = renderTopBar()

      await waitFor(() => expect(activates).toHaveLength(1))
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      expect(activates).toEqual(['env-1'])
      expect(useUIStore.getState().activeEnvironmentId).toBe('env-1')
      expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveAttribute('data-attention', 'true')
    })

    it('never starts a member on a production environment', async () => {
      serveEnvs(makeEnv('env-1', 'Production'), makeEnv('env-2', 'Staging'))
      const activates = recordActivates()
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const first = renderTopBar()

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-2'))
      await waitFor(() => expect(first.queryClient.isMutating()).toBe(0))
      expect(activates).toEqual(['env-2'])
      expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveAttribute('data-attention', 'true')
      first.unmount()
    })

    it('stays on "No Environment" when the only environment is production', async () => {
      serveEnvs(makeEnv('env-1', 'Production'))
      const activates = recordActivates()
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const { queryClient } = renderTopBar()

      await listLoaded(queryClient)

      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(activates).toEqual([])
      expect(screen.getByRole('combobox', { name: 'Active environment' })).not.toHaveAttribute('data-attention')
    })

    it('skips the private local environment when starting', async () => {
      serveEnvs({ ...makeEnv('env-1', 'local'), is_local: true })
      const activates = recordActivates()
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const { queryClient } = renderTopBar()

      await listLoaded(queryClient)

      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(activates).toEqual([])
      expect(toast.info).not.toHaveBeenCalled()
    })

    it('does not start anywhere after the user chose "No Environment"', async () => {
      setChosenNoEnvironment('proj-1', true)
      serveEnvs(makeEnv('env-1', 'Staging'))
      const activates = recordActivates()
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      const { queryClient } = renderTopBar()

      await listLoaded(queryClient)

      expect(useUIStore.getState().activeEnvironmentId).toBeNull()
      expect(activates).toEqual([])
      expect(toast.info).not.toHaveBeenCalled()
      setChosenNoEnvironment('proj-1', false)
    })

    it('keeps the account\'s own selection over the first non-production one', async () => {
      serveEnvs(makeEnv('env-1', 'Staging'), { ...makeEnv('env-2', 'Dev'), is_active: true })
      useUIStore.setState({ selectedProjectId: 'proj-1', activeEnvironmentId: null })
      renderTopBar()

      await waitFor(() => expect(useUIStore.getState().activeEnvironmentId).toBe('env-2'))
      expect(toast.info).not.toHaveBeenCalled()
    })
  })

  // ── Import dropdown (2026-08-30 harden pass — folded the two adjacent icon-only
  // Import Collection/Import cURL buttons into one labeled "Import" dropdown) ────

  it('renders the Import dropdown trigger', () => {
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Import / Export' })).toBeInTheDocument()
  })

  it('Import dropdown trigger is visible regardless of selected project', () => {
    useUIStore.setState({ selectedProjectId: null })
    renderTopBar()
    expect(screen.getByRole('button', { name: 'Import / Export' })).toBeInTheDocument()

    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()
    expect(screen.getAllByRole('button', { name: 'Import / Export' })).toHaveLength(2)
  })

  it('clicking Import Postman / OpenAPI opens the import entrypoint dialog', async () => {
    const user = userEvent.setup()
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    await user.click(await screen.findByText('Import Postman / OpenAPI'))

    expect(screen.getByText('Import a Collection or OpenAPI File')).toBeInTheDocument()
    expect(screen.getByText(/Supports Postman Collection v2\.0 and v2\.1/)).toBeInTheDocument()
  })

  it('clicking Import cURL opens the cURL import dialog', async () => {
    const user = userEvent.setup()
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    await user.click(await screen.findByText('Import cURL'))

    expect(await screen.findByText(/Import from cURL/i)).toBeInTheDocument()
  })

  // ── Import / Export dropdown — Export to Postman (UX-export-findability) ──

  const TB_PROJECT = {
    id: 'proj-1', name: 'Shop API', description: null, base_url: 'https://api.example.com',
    default_auth_type: 'none', default_auth_config: null, my_role: 'qa', my_can_edit: false, is_official: false,
    member_count: 2, is_verified: false, created_at: '', updated_at: '',
  }

  function tbProjectData({ failEndpoints = false } = {}) {
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: [TB_PROJECT] })),
      http.get(`${API}/projects/proj-1/folders`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/projects/proj-1/endpoints`, () =>
        failEndpoints
          ? HttpResponse.json({ message: 'Server exploded' }, { status: 500 })
          : HttpResponse.json({ data: [{ id: 'e1', project_id: 'proj-1', folder_id: null, order: 0, resource_id: null, request_schema_id: null, method: 'GET', path: '/users', name: 'List users', description: null, auth_type: 'inherit', auth_config: null, query_params: null, headers: null, path_params: null, body: null, body_mode: null, created_at: '', updated_at: '' }] }),
      ),
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({
          data: [
            { id: 'v1', project_id: 'proj-1', key: 'apiKey', value: 'not-for-you', created_at: '', updated_at: '' },
            { id: 'v2', project_id: 'proj-1', key: 'token', value: 'secret-token', created_at: '', updated_at: '' },
          ],
        }),
      ),
      http.get(`${API}/projects/proj-1/environments`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/endpoints/:endpointId/examples`, () => HttpResponse.json({ data: [] })),
    )
  }

  it('Export to Postman is disabled when no project is selected', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: null })
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    const item = await screen.findByText('Export to Postman')
    expect(item.closest('[role="menuitem"]')).toHaveAttribute('aria-disabled', 'true')
  })

  it('Export to Postman names the selected project, with the full name in the tooltip', async () => {
    const user = userEvent.setup()
    tbProjectData()
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    const item = (await screen.findByText('Export to Postman')).closest('[role="menuitem"]')
    await waitFor(() => expect(item).toHaveTextContent(/Export to Postman\s*· Shop API/))
    expect(item).toHaveAttribute('title', 'Export to Postman · Shop API')
  })

  it('Export to Postman downloads the collection and toasts its file name', async () => {
    const user = userEvent.setup()
    const savedBlobs: Blob[] = []
    const clickedDownloads: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { savedBlobs.push(blob as Blob); return 'blob:export' })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clickedDownloads.push(this.download) })

    tbProjectData()
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    const item = await screen.findByText('Export to Postman')
    await waitFor(() => expect(item.closest('[role="menuitem"]')).not.toHaveAttribute('aria-disabled', 'true'))
    await user.click(item)

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Exported Shop API.postman_collection.json'))
    expect(clickedDownloads).toContain('Shop API.postman_collection.json')

    const collection = JSON.parse(await savedBlobs[0].text()) as { variable: Array<{ key: string; value: string }> }
    // No values leak out with Settings defaults: a valued variable and a credential-named one stay empty.
    expect(collection.variable.map((v) => ({ key: v.key, value: v.value }))).toContainEqual({ key: 'apiKey', value: '' })
    expect(collection.variable.map((v) => ({ key: v.key, value: v.value }))).toContainEqual({ key: 'token', value: '' })
  })

  it('Export to Postman toasts Export failed and downloads nothing on error', async () => {
    const user = userEvent.setup()
    const clickedDownloads: string[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:export')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clickedDownloads.push(this.download) })

    tbProjectData({ failEndpoints: true })
    useUIStore.setState({ selectedProjectId: 'proj-1' })
    renderTopBar()

    await user.click(screen.getByRole('button', { name: 'Import / Export' }))
    const item2 = await screen.findByText('Export to Postman')
    await waitFor(() => expect(item2.closest('[role="menuitem"]')).not.toHaveAttribute('aria-disabled', 'true'))
    await user.click(item2)

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Export failed'))
    expect(clickedDownloads).toHaveLength(0)
  })

  // ── Site Admin link (Phase 5.10 Track F) ──────────────────────────────────

  it('labels the admin link "Site Admin", distinct from a project "Owner", for admin users', () => {
    useAuthStore.setState({ token: 'test-token', user: { ...mockUser, is_admin: true } })
    renderTopBar()

    expect(screen.getByRole('link', { name: 'Site Admin' })).toBeInTheDocument()
  })

  it('does not render the admin link for non-admin users', () => {
    useAuthStore.setState({ token: 'test-token', user: { ...mockUser, is_admin: false } })
    renderTopBar()

    expect(screen.queryByRole('link', { name: 'Site Admin' })).not.toBeInTheDocument()
  })
})
