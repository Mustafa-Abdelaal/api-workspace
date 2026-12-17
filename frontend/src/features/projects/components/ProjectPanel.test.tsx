import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { hasChosenNoEnvironment, useUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockCreatedProjectId } from '@/test/handlers'
import { TopBar } from '@/components/workspace/TopBar'
import type { Environment } from '@/types/variable'
import { ProjectPanel } from './ProjectPanel'

const API = 'http://localhost:8000/api'

function renderPanel() {
  return renderWithProviders(<ProjectPanel />)
}

type User = ReturnType<typeof userEvent.setup>

/** The switcher button at the top of the sidebar, whatever project it shows. */
function switcher() {
  return screen.getByRole('button', { name: /^Switch project/ })
}

async function openSwitcher(user: User) {
  await waitFor(() => expect(switcher()).toBeInTheDocument())
  await user.click(switcher())
  await screen.findByRole('menuitem', { name: 'New project' })
}

async function startCreate(user: User) {
  await openSwitcher(user)
  await user.click(screen.getByRole('menuitem', { name: 'New project' }))
}

describe('ProjectPanel', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'valid-token', user: mockUser })
    useUIStore.setState({ selectedProjectId: null, isCreatingProject: false })
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({ state: { token: 'valid-token', user: mockUser } }),
    )
  })

  // ── Loading state ──────────────────────────────────────────────────────────

  it('shows skeleton loaders while fetching', () => {
    renderPanel()
    // Skeletons have role="status"
    const skeletons = screen.getAllByRole('status')
    expect(skeletons.length).toBeGreaterThan(0)
  })

  // ── One project at a time ──────────────────────────────────────────────────

  it('shows only the selected project and its endpoint tree, not the other projects', async () => {
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderPanel()
    expect(await screen.findByRole('button', { name: `Switch project, current ${mockProjects[0].name}` })).toBeInTheDocument()
    expect(screen.getAllByText('Endpoints')).toHaveLength(1)
    expect(screen.queryByText(mockProjects[1].name)).not.toBeInTheDocument()
  })

  it('offers "Choose project" and lists every project in the switcher while none is selected', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => expect(screen.getByText('Choose project')).toBeInTheDocument())
    expect(screen.queryByText('Endpoints')).not.toBeInTheDocument()
    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'Alpha API' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Beta Service' })).toBeInTheDocument()
  })

  it('lists a project the member can only view in the switcher', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ data: [mockProjects[0], { ...mockProjects[1], name: 'Read Only', my_role: 'qa', my_can_edit: false }] }),
      ),
    )
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderPanel()
    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'Read Only' })).toBeInTheDocument()
  })

  it('names the owner of each same-named project when the owners differ', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: [
            { ...mockProjects[0], name: 'Bookshop', owner_name: 'Sara Ali', my_role: 'backend' },
            { ...mockProjects[1], name: 'Bookshop', owner_name: 'Omar Nabil', my_role: 'backend' },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    renderPanel()
    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'Bookshop (by Sara Ali)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Bookshop (by Omar Nabil)' })).toBeInTheDocument()
    expect(screen.getByText('by Omar Nabil')).toBeInTheDocument()
  })

  it('says by you for your own same-named project, in the row, tooltip and screen-reader names', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: [
            { ...mockProjects[0], name: 'Bookshop', owner_name: 'Test User' },
            { ...mockProjects[1], name: 'Bookshop', owner_name: 'Omar Nabil', my_role: 'backend' },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderPanel()

    const current = await screen.findByRole('button', { name: 'Switch project, current Bookshop (by you)' })
    expect(current).toHaveAttribute('title', 'Bookshop — by you')
    expect(screen.getByRole('button', { name: 'Open settings for Bookshop (by you)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More actions for Bookshop (by you)' })).toBeInTheDocument()

    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'Bookshop (by you)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Bookshop (by Omar Nabil)' })).toBeInTheDocument()
    expect(screen.queryByText(/Test User/)).not.toBeInTheDocument()
  })

  it('renders hints for same-named projects and no suffix for uniquely named ones', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: [
            { ...mockProjects[0], name: 'Bookshop', description: 'Storefront' },
            { ...mockProjects[1], name: 'Bookshop', description: 'Back office' },
            { ...mockProjects[0], id: '01JRTEST000000PROJ0000003', name: 'Notes', description: 'Notes project' },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    renderPanel()
    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'Bookshop (Storefront)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Bookshop (Back office)' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Notes' })).toBeInTheDocument()
  })

  it('shows "No projects yet." when the list is empty', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })))
    renderPanel()
    await waitFor(() => expect(screen.getByText('No projects yet.')).toBeInTheDocument())
  })

  it('shows an error message when the fetch fails', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
      ),
    )
    renderPanel()
    await waitFor(() => expect(screen.getByText('Failed to load projects.')).toBeInTheDocument())
  })

  // ── Switching ──────────────────────────────────────────────────────────────

  it('updates selectedProjectId in the store when a project is chosen in the switcher', async () => {
    const user = userEvent.setup()
    renderPanel()
    await openSwitcher(user)
    await user.click(screen.getByRole('menuitem', { name: 'Alpha API' }))
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id)
    expect(await screen.findByRole('button', { name: 'Switch project, current Alpha API' })).toBeInTheDocument()
  })

  it('switching project swaps the sidebar and the environment picker to that project', async () => {
    const env = (id: string, projectId: string, name: string): Environment => ({
      id, project_id: projectId, name, is_active: true, is_local: false, expires_at: null, created_at: '', updated_at: '',
    })
    server.use(
      http.get(`${API}/projects/${mockProjects[0].id}/environments`, () =>
        HttpResponse.json({ data: [env('env-alpha', mockProjects[0].id, 'Alpha staging')] }),
      ),
      http.get(`${API}/projects/${mockProjects[1].id}/environments`, () =>
        HttpResponse.json({ data: [env('env-beta', mockProjects[1].id, 'Beta production')] }),
      ),
    )
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })
    renderWithProviders(<><TopBar /><ProjectPanel /></>)
    const picker = screen.getByRole('combobox', { name: 'Active environment' })
    await waitFor(() => expect(picker).toHaveTextContent('Alpha staging'))

    await openSwitcher(user)
    await user.click(screen.getByRole('menuitem', { name: 'Beta Service' }))

    expect(await screen.findByRole('button', { name: 'Switch project, current Beta Service' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Active environment' })).toHaveTextContent('Beta production'))
    // The switch is not a "No Environment" choice for the new project.
    expect(hasChosenNoEnvironment(mockProjects[1].id)).toBe(false)
  })

  // ── Create ─────────────────────────────────────────────────────────────────

  it('reveals the inline create input from New project in the switcher', async () => {
    const user = userEvent.setup()
    renderPanel()
    await startCreate(user)
    expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument()
  })

  it('creates a project on Enter and selects it', async () => {
    const user = userEvent.setup()
    renderPanel()
    await startCreate(user)
    const input = screen.getByRole('textbox', { name: 'New project name' })
    await user.type(input, 'My New Project{Enter}')

    await waitFor(() =>
      expect(useUIStore.getState().selectedProjectId).toBe(mockCreatedProjectId),
    )
  })

  it('hides the inline input on Escape', async () => {
    const user = userEvent.setup()
    renderPanel()
    await startCreate(user)
    const input = screen.getByRole('textbox', { name: 'New project name' })
    await user.keyboard('{Escape}')
    expect(input).not.toBeInTheDocument()
    // Keyboard focus returns to the switcher that opened the input instead of <body> (Phase 7 A2).
    expect(switcher()).toHaveFocus()
  })

  it('disables New project in the switcher while the inline form is open', async () => {
    const user = userEvent.setup()
    renderPanel()
    await startCreate(user)
    await openSwitcher(user)
    expect(screen.getByRole('menuitem', { name: 'New project' })).toHaveAttribute('aria-disabled', 'true')
  })

  // ── Delete ─────────────────────────────────────────────────────────────────

  it('clears selectedProjectId when the selected project is deleted', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[0].id })

    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: `More actions for ${mockProjects[0].name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))

    await waitFor(() => expect(useUIStore.getState().selectedProjectId).toBeNull())
  })

  // ── Create — edge cases ───────────────────────────────────────────────────

  it('does not fire the create mutation when Enter is pressed with a whitespace-only name', async () => {
    const user = userEvent.setup()
    let callCount = 0
    server.use(
      http.post(`${API}/projects`, () => {
        callCount++
        return HttpResponse.json({ data: mockProjects[0] }, { status: 201 })
      }),
    )
    renderPanel()
    await startCreate(user)
    await user.type(screen.getByRole('textbox', { name: 'New project name' }), '   {Enter}')

    expect(callCount).toBe(0)
    // Form must stay open so the user can correct the input
    expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument()
  })

  it('keeps the inline form open and shows an error message when the create API call fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.post(`${API}/projects`, () =>
        HttpResponse.json(
          { message: 'The name field is required.', errors: { name: ['The name field is required.'] } },
          { status: 422 },
        ),
      ),
    )
    renderPanel()
    await startCreate(user)
    await user.type(screen.getByRole('textbox', { name: 'New project name' }), 'Will Fail{Enter}')

    // Input stays open so the user can correct the name
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument(),
    )
    // Field-level error message is surfaced inline
    expect(screen.getByRole('alert')).toHaveTextContent('The name field is required.')
  })

  it('disables the "+" button of an empty workspace while the inline form is open', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })))
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('No projects yet.'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByRole('button', { name: 'New project' })).toBeDisabled()
  })

  it('does not show "No projects yet." while the inline create form is visible', async () => {
    server.use(http.get(`${API}/projects`, () => HttpResponse.json({ data: [] })))
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('No projects yet.'))

    await user.click(screen.getByRole('button', { name: 'New project' }))

    expect(screen.queryByText('No projects yet.')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument()
  })
})
