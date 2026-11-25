import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { mockUser, mockProjects, mockCreatedProjectId } from '@/test/handlers'
import { ProjectPanel } from './ProjectPanel'

const API = 'http://localhost:8000/api'

function renderPanel() {
  return renderWithProviders(<ProjectPanel />)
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

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders the project list after fetching', async () => {
    renderPanel()
    await waitFor(() => expect(screen.getByText('Alpha API')).toBeInTheDocument())
    expect(screen.getByText('Beta Service')).toBeInTheDocument()
  })

  it('names the owner of each same-named project when the owners differ', async () => {
    server.use(
      http.get(`${API}/projects`, () =>
        HttpResponse.json({
          data: [
            { ...mockProjects[0], name: 'Bookshop', owner_name: 'Sara Ali' },
            { ...mockProjects[1], name: 'Bookshop', owner_name: 'Omar Nabil' },
          ],
        }),
      ),
    )
    renderPanel()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Select project Bookshop (by Sara Ali)' })).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Select project Bookshop (by Omar Nabil)' })).toBeInTheDocument()
    expect(screen.getByText('by Omar Nabil')).toBeInTheDocument()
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
    renderPanel()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Select project Bookshop (Storefront)' })).toBeInTheDocument(),
    )
    expect(
      screen.getByRole('button', { name: 'Select project Bookshop (Back office)' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Select project Notes' })).toBeInTheDocument()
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

  // ── Selection ──────────────────────────────────────────────────────────────

  it('updates selectedProjectId in the store when a project is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByText('Alpha API'))
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[0].id)
  })

  // ── Create ─────────────────────────────────────────────────────────────────

  it('reveals the inline create input when the + button is clicked', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
    expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument()
  })

  it('creates a project on Enter and selects it', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
    const input = screen.getByRole('textbox', { name: 'New project name' })
    await user.type(input, 'My New Project{Enter}')

    await waitFor(() =>
      expect(useUIStore.getState().selectedProjectId).toBe(mockCreatedProjectId),
    )
  })

  it('hides the inline input on Escape', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
    const input = screen.getByRole('textbox', { name: 'New project name' })
    await user.keyboard('{Escape}')
    expect(input).not.toBeInTheDocument()
    // Keyboard focus returns to the button that opened the input instead of <body> (Phase 7 A2).
    expect(screen.getByRole('button', { name: 'New project' })).toHaveFocus()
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

  it('does not change selectedProjectId when a non-selected project is deleted', async () => {
    const user = userEvent.setup()
    useUIStore.setState({ selectedProjectId: mockProjects[1].id }) // Beta Service is selected

    // Use a stateful handler so the deleted project is removed from the refetch,
    // letting the ProjectNavItem unmount (which is the real production behaviour).
    let remaining = [...mockProjects]
    server.use(
      http.get(`${API}/projects`, () => HttpResponse.json({ data: remaining })),
      http.delete(`${API}/projects/${mockProjects[0].id}`, () => {
        remaining = remaining.filter((p) => p.id !== mockProjects[0].id)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: `More actions for ${mockProjects[0].name}` }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete project' })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))

    // Alpha API should be removed from the list after the cache-invalidation refetch
    await waitFor(() => expect(screen.queryByText('Alpha API')).not.toBeInTheDocument())

    // Beta Service's selection must be untouched
    expect(useUIStore.getState().selectedProjectId).toBe(mockProjects[1].id)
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
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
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
    await waitFor(() => screen.getByText('Alpha API'))

    await user.click(screen.getByRole('button', { name: 'New project' }))
    await user.type(screen.getByRole('textbox', { name: 'New project name' }), 'Will Fail{Enter}')

    // Input stays open so the user can correct the name
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'New project name' })).toBeInTheDocument(),
    )
    // Field-level error message is surfaced inline
    expect(screen.getByRole('alert')).toHaveTextContent('The name field is required.')
  })

  it('disables the "+" button while the inline form is open', async () => {
    const user = userEvent.setup()
    renderPanel()
    await waitFor(() => screen.getByText('Alpha API'))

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
