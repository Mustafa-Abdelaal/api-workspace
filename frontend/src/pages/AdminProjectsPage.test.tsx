import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { AdminProjectsPage } from './AdminProjectsPage'
import { server } from '@/test/server'
import { mockUser, mockToken } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { useUIStore } from '@/lib/store'
import { renderWithProviders } from '@/test/renderWithProviders'
import { stopEffects } from '@/lib/sakuga'
import type { User } from '@/types/auth'
import type { AdminProject } from '@/types/project'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))

const API = 'http://localhost:8000/api'

const adminUser: User = { ...mockUser, is_admin: true }

const project: AdminProject = {
  id: 'mock-project-rx',
  name: 'RX',
  is_verified: false,
  created_by: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
  endpoint_count: 3,
  member_count: 2,
  folder_count: 1,
  environment_count: 4,
  dto_count: 5,
  created_at: '2026-01-01T00:00:00.000000Z',
}

function renderAdminProjectsPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/admin/projects" element={<AdminProjectsPage />} />
      <Route path="/workspace" element={<div>Workspace</div>} />
    </Routes>,
    { routerProps: { initialEntries: ['/admin/projects'] } },
  )
}

describe('AdminProjectsPage', () => {
  it('redirects non-admin users to /workspace', () => {
    useAuthStore.setState({ token: mockToken, user: { ...mockUser, is_admin: false } })
    renderAdminProjectsPage()
    expect(screen.getByText('Workspace')).toBeInTheDocument()
    expect(screen.queryByText('Admin — Projects')).not.toBeInTheDocument()
  })

  it('renders the projects table with creator, counts, and created date', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    server.use(http.get(`${API}/admin/projects`, () => HttpResponse.json({ data: [project] })))
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    expect(screen.getByText(mockUser.name)).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
  })

  it('shows a verified badge and pressed toggle for a verified project', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    server.use(
      http.get(`${API}/admin/projects`, () =>
        HttpResponse.json({ data: [{ ...project, is_verified: true }] }),
      ),
    )
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    const toggle = screen.getByRole('button', { name: 'Remove verified from RX' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })

  it('marks a project verified when the toggle is clicked', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    // Stateful mock: the GET refetch triggered by the mutation's invalidation
    // must reflect the just-written value, not a fixed fixture.
    let isVerified = false
    server.use(
      http.get(`${API}/admin/projects`, () =>
        HttpResponse.json({ data: [{ ...project, is_verified: isVerified }] }),
      ),
      http.patch(`${API}/admin/projects/:id/verify`, async ({ request }) => {
        const body = (await request.json()) as { is_verified: boolean }
        isVerified = body.is_verified
        return HttpResponse.json({ data: { ...project, is_verified: isVerified } })
      }),
    )
    const user = userEvent.setup()
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Mark RX verified' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Remove verified from RX' })).toBeInTheDocument(),
    )
  })

  it('disables the verify toggle while the mutation is pending', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    let resolveVerify: (() => void) | undefined
    server.use(
      http.get(`${API}/admin/projects`, () => HttpResponse.json({ data: [project] })),
      http.patch(`${API}/admin/projects/:id/verify`, () =>
        new Promise<Response>((resolve) => {
          resolveVerify = () =>
            resolve(HttpResponse.json({ data: { ...project, is_verified: true } }) as Response)
        }),
      ),
    )
    const user = userEvent.setup()
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    const toggle = screen.getByRole('button', { name: 'Mark RX verified' })
    await user.click(toggle)
    await waitFor(() => expect(toggle).toBeDisabled())
    resolveVerify!()
    await waitFor(() => expect(toggle).not.toBeDisabled())
  })

  it('opens the members dialog when the member count is clicked', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    server.use(
      http.get(`${API}/admin/projects`, () => HttpResponse.json({ data: [project] })),
      http.get(`${API}/admin/projects/:id/members`, () =>
        HttpResponse.json({
          data: [{
            id: 'm1',
            project_id: project.id,
            user_id: mockUser.id,
            user: { id: mockUser.id, name: mockUser.name, email: mockUser.email, must_change_password: false },
            role: 'owner',
            created_at: '2026-01-01T00:00:00.000000Z',
            updated_at: '2026-01-01T00:00:00.000000Z',
          }],
        }),
      ),
    )
    const user = userEvent.setup()
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'View members of RX' }))
    await waitFor(() => expect(screen.getByText('Members — RX')).toBeInTheDocument())
    expect(await screen.findByText(mockUser.email)).toBeInTheDocument()
  })

  it('filters the projects table by name or creator', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    const other: AdminProject = { ...project, id: 'p2', name: 'Other Project', created_by: { id: 'u2', name: 'Bob', email: 'bob@example.com' } }
    server.use(http.get(`${API}/admin/projects`, () => HttpResponse.json({ data: [project, other] })))
    const user = userEvent.setup()
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('RX')).toBeInTheDocument())
    await user.type(screen.getByLabelText('Filter projects'), 'Other')
    expect(screen.getByText('Other Project')).toBeInTheDocument()
    expect(screen.queryByText('RX')).not.toBeInTheDocument()
  })

  it('shows "Loading…" while the project list is being fetched', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    let resolveProjects: (() => void) | undefined
    server.use(
      http.get(`${API}/admin/projects`, () =>
        new Promise<Response>((resolve) => {
          resolveProjects = () => resolve(HttpResponse.json({ data: [project] }) as Response)
        }),
      ),
    )
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('Loading…')).toBeInTheDocument())
    resolveProjects!()
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument())
  })

  it('shows an empty state when there are no projects', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    server.use(http.get(`${API}/admin/projects`, () => HttpResponse.json({ data: [] })))
    renderAdminProjectsPage()
    await waitFor(() => expect(screen.getByText('No projects found.')).toBeInTheDocument())
  })

  it('the account menu Anime effects item flips the same flag and off stops effects', async () => {
    useAuthStore.setState({ token: mockToken, user: adminUser })
    useUIStore.setState({ animeLevel: 'off' })
    vi.mocked(stopEffects).mockClear()
    const user = userEvent.setup()
    renderAdminProjectsPage()
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Subtle' }))
    expect(useUIStore.getState().animeLevel).toBe('subtle')
    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Off' }))
    expect(useUIStore.getState().animeLevel).toBe('off')
    expect(stopEffects).toHaveBeenCalledTimes(1)
    useUIStore.setState({ animeLevel: 'off' })
  })
})
