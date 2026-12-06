import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AdminUsersPage } from './AdminUsersPage'
import { server } from '@/test/server'
import { mockUser, mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { renderWithProviders } from '@/test/renderWithProviders'
import { stopEffects } from '@/lib/sakuga'
import type { User } from '@/types/auth'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'

const adminUser: User = { ...mockUser, is_admin: true }

// A second user that is NOT the logged-in admin — the delete button only
// appears for rows where u.id !== currentUserId.
const otherUser: User = {
  id: '01JRTEST000000USER00000002',
  name: 'Other User',
  email: 'other@example.com',
  is_admin: false,
  must_change_password: false,
  created_at: '2026-02-01T00:00:00.000000Z',
}

function renderAdminPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/admin/users" element={<AdminUsersPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/admin/users'] } },
  )
}

describe('AdminUsersPage', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
  })

  // ── Access control ────────────────────────────────────────────────────────

  it('redirects non-admin users to /workspace', () => {
    useAuthStore.setState({ token: mockToken, user: { ...mockUser, is_admin: false } })
    renderAdminPage()
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByText('Admin — Users')).not.toBeInTheDocument()
  })

  // <Toaster/> must be mounted before the routed page for this to reproduce: passive
  // effects fire in tree order, so on a genuine first mount (matching App.tsx's actual
  // sibling order — see App.tsx) the redirect notice fired from AdminUsersPage's own
  // first-render effect must still reach a Toaster that mounts alongside it in the same
  // commit, not just one mounted well before the test (found live on a hard page reload;
  // Toaster used to be declared *after* AppRoutes in App.tsx, so its listener subscribed
  // too late to catch a toast fired from a route's very first effect).
  it('still shows the access-denied toast when Toaster mounts in the same commit as the redirect', async () => {
    useAuthStore.setState({ token: mockToken, user: { ...mockUser, is_admin: false } })
    renderWithProviders(
      <>
        <Toaster />
        <Routes>
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/workspace" element={<div>Workspace</div>} />
        </Routes>
      </>,
      { routerProps: { initialEntries: ['/admin/users'] } },
    )
    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument()
  })

  // ── Happy path ─────────────────────────────────────────────────────────────

  it('renders the users table with data from the API', async () => {
    renderAdminPage()
    await waitFor(() =>
      expect(screen.getByText(mockUser.email)).toBeInTheDocument(),
    )
    expect(screen.getByText(mockUser.name)).toBeInTheDocument()
  })

  it('shows the Create User form', async () => {
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(mockUser.email)).toBeInTheDocument())
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create User' })).toBeInTheDocument()
  })

  it('shows "User created successfully." after successful creation', async () => {
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(mockUser.email)).toBeInTheDocument())
    await user.type(screen.getByLabelText('Name'), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret1234')
    await user.click(screen.getByRole('button', { name: 'Create User' }))
    await waitFor(() =>
      expect(screen.getByText('User created successfully.')).toBeInTheDocument(),
    )
  })

  it('shows field-level errors from a 422 create response', async () => {
    server.use(
      http.post(`${API}/admin/users`, () =>
        HttpResponse.json(
          { message: 'Validation error.', errors: { email: ['The email has already been taken.'] } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(mockUser.email)).toBeInTheDocument())
    await user.type(screen.getByLabelText('Email'), 'existing@example.com')
    await user.click(screen.getByRole('button', { name: 'Create User' }))
    await waitFor(() =>
      expect(screen.getByText('The email has already been taken.')).toBeInTheDocument(),
    )
  })

  // ── Delete ────────────────────────────────────────────────────────────────

  it('opens a confirmation dialog when the delete button is clicked', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({ data: [{ ...adminUser, projects: [] }, { ...otherUser, projects: [] }] }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Delete ${otherUser.name}` }))
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to delete/i)).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('calls DELETE and closes the dialog on confirm', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({ data: [{ ...adminUser, projects: [] }, { ...otherUser, projects: [] }] }),
      ),
      http.delete(`${API}/admin/users/:id`, () => new HttpResponse(null, { status: 204 })),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Delete ${otherUser.name}` }))
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to delete/i)).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(screen.queryByText(/Are you sure you want to delete/i)).not.toBeInTheDocument(),
    )
  })

  it('dismisses the dialog without deleting when Cancel is clicked', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({ data: [{ ...adminUser, projects: [] }, { ...otherUser, projects: [] }] }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Delete ${otherUser.name}` }))
    await waitFor(() =>
      expect(screen.getByText(/Are you sure you want to delete/i)).toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByText(/Are you sure you want to delete/i)).not.toBeInTheDocument(),
    )
  })

  // Deleting a user cascades to every project they own (`projects.created_by`,
  // `cascadeOnDelete`) — the confirmation used to say only "cannot be undone" with no
  // hint that whole projects, not just the account, would be destroyed (2026-09-16
  // friction audit).
  it('warns that owned projects will also be deleted, listing them by name', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({
          data: [
            { ...adminUser, projects: [] },
            {
              ...otherUser,
              projects: [
                { id: 'p1', name: 'RX', role: 'owner', is_verified: true },
                { id: 'p2', name: 'Sandbox', role: 'qa', is_verified: false },
              ],
            },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Delete ${otherUser.name}` }))
    await waitFor(() =>
      expect(screen.getByText(/will also permanently delete 1 project/i)).toBeInTheDocument(),
    )
    expect(screen.getByText(/RX/)).toBeInTheDocument()
    expect(screen.queryByText(/Sandbox/)).not.toBeInTheDocument()
    // Request history hangs off endpoints, so it is deleted inside the owned projects.
    expect(screen.getByText(/Request history they sent is kept, except in the projects above\./i)).toBeInTheDocument()
  })

  // Workflows (`scenario_suites.created_by`) and runs (`scenario_runs.created_by`) also
  // cascade on user delete — in every project, not only owned ones — so the dialog says so
  // even for a user who owns nothing.
  it('warns that the user\'s Workflows and runs are deleted too, even when they own no projects', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({
          data: [
            { ...adminUser, projects: [] },
            { ...otherUser, projects: [{ id: 'p2', name: 'Sandbox', role: 'qa', is_verified: false }] },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `Delete ${otherUser.name}` }))
    await waitFor(() =>
      expect(screen.getByText(/Workflow runs they triggered, in any project, are deleted too/i)).toBeInTheDocument(),
    )
    expect(screen.getByText(/Request history they sent is kept\./i)).toBeInTheDocument()
    expect(screen.queryByText(/except in the projects above/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/will also permanently delete/i)).not.toBeInTheDocument()
  })

  // ── Filter ─────────────────────────────────────────────────────────────────

  it('filters the users table by name or email', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({ data: [{ ...mockUser, projects: [] }, { ...otherUser, projects: [] }] }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(otherUser.email)).toBeInTheDocument())
    await user.type(screen.getByLabelText('Filter users'), 'Other')
    expect(screen.getByText(otherUser.email)).toBeInTheDocument()
    expect(screen.queryByText(mockUser.email)).not.toBeInTheDocument()
  })

  // ── Project membership visibility ───────────────────────────────────────────

  it('shows project membership count per user', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({
          data: [{ ...mockUser, projects: [{ id: 'p1', name: 'RX', role: 'qa' }] }],
        }),
      ),
    )
    renderAdminPage()
    await waitFor(() => expect(screen.getByText('1 project')).toBeInTheDocument())
  })

  it('shows "No projects" for a user with no memberships', async () => {
    renderAdminPage()
    await waitFor(() => expect(screen.getByText('No projects')).toBeInTheDocument())
  })

  it('opens a dialog listing the user\'s projects, roles, and verified status', async () => {
    server.use(
      http.get(`${API}/admin/users`, () =>
        HttpResponse.json({
          data: [{
            ...mockUser,
            projects: [{ id: 'p1', name: 'RX', role: 'qa', is_verified: true }],
          }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText('1 project')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: `View projects for ${mockUser.name}` }))
    await waitFor(() => expect(screen.getByText(`Projects — ${mockUser.name}`)).toBeInTheDocument())
    expect(screen.getByText('RX')).toBeInTheDocument()
    expect(screen.getByText('QA')).toBeInTheDocument()
    expect(screen.getByTitle('Verified project')).toBeInTheDocument()
  })

  // ── Create with project assignment ──────────────────────────────────────────

  it('submits project_id and role when a project is selected on create', async () => {
    let capturedBody: Record<string, unknown> | undefined
    server.use(
      http.post(`${API}/admin/users`, async ({ request }) => {
        capturedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { ...mockUser, id: 'new-id', projects: [] },
          { status: 201 },
        )
      }),
    )
    const user = userEvent.setup()
    renderAdminPage()
    await waitFor(() => expect(screen.getByText(mockUser.email)).toBeInTheDocument())
    await user.type(screen.getByLabelText('Name'), 'Alice')
    await user.type(screen.getByLabelText('Email'), 'alice@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret1234')
    await user.click(screen.getByLabelText('Assign to project (optional)'))
    await user.click(await screen.findByText('RX'))
    await user.click(screen.getByRole('button', { name: 'Create User' }))
    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody?.project_id).toBe('mock-project-rx')
    expect(capturedBody?.role).toBe('backend')
  })

  // ── Loading state ──────────────────────────────────────────────────────────

  it('shows "Loading…" while the user list is being fetched', async () => {
    let resolveUsers: (() => void) | undefined
    server.use(
      http.get(`${API}/admin/users`, () =>
        new Promise<Response>((resolve) => {
          resolveUsers = () => resolve(HttpResponse.json({ data: [mockUser] }) as Response)
        }),
      ),
    )
    renderAdminPage()
    // Use waitFor so React has time to mount and initiate the query
    await waitFor(() => expect(screen.getByText('Loading…')).toBeInTheDocument())
    expect(resolveUsers).toBeDefined()
    resolveUsers!()
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument())
  })

  // ── Header chrome (2026-08-20 UX audit P2-12) ─────────────────────────────

  it('toggles the theme from the account menu', async () => {
    const before = useUIStore.getState().theme
    const user = userEvent.setup()
    renderAdminPage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Toggle theme' }))
    expect(useUIStore.getState().theme).not.toBe(before)
    useUIStore.setState({ theme: before })
  })

  it('the account menu Anime effects item flips the same flag and off stops effects', async () => {
    useUIStore.setState({ animeLevel: 'off' })
    vi.mocked(stopEffects).mockClear()
    const user = userEvent.setup()
    renderAdminPage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Subtle' }))
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Off' }))
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
    useUIStore.setState({ animeLevel: 'off' })
  })

  it('opens the keyboard shortcuts dialog from the account menu', async () => {
    const user = userEvent.setup()
    renderAdminPage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Keyboard shortcuts' }))
    expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
  })

  it('offers Log out in the account menu and no loose header buttons for it', async () => {
    const user = userEvent.setup()
    renderAdminPage()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Toggle theme' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(await screen.findByRole('menuitem', { name: 'Log out' })).toBeInTheDocument()
  })
})
