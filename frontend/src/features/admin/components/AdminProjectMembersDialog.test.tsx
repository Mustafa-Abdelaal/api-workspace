import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { mockToken, mockUser } from '@/test/handlers'
import { useAuthStore } from '@/lib/authStore'
import { renderWithProviders } from '@/test/renderWithProviders'
import { AdminProjectMembersDialog } from './AdminProjectMembersDialog'

const API = 'http://localhost:8000/api'

function renderDialog(projectId: string | null = 'mock-project-rx') {
  useAuthStore.setState({ token: mockToken, user: { ...mockUser, is_admin: true } })
  return renderWithProviders(
    <AdminProjectMembersDialog
      projectId={projectId}
      projectName="RX"
      open={projectId !== null}
      onOpenChange={() => {}}
    />,
  )
}

describe('AdminProjectMembersDialog', () => {
  it('shows a loading state while members are being fetched', async () => {
    let resolveMembers: (() => void) | undefined
    server.use(
      http.get(`${API}/admin/projects/:id/members`, () =>
        new Promise<Response>((resolve) => {
          resolveMembers = () => resolve(HttpResponse.json({ data: [] }) as Response)
        }),
      ),
    )
    renderDialog()
    await waitFor(() => expect(screen.getByText('Loading…')).toBeInTheDocument())
    expect(resolveMembers).toBeDefined()
    resolveMembers!()
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument())
  })

  it('renders the member list with name, email, and role', async () => {
    renderDialog()
    await waitFor(() => expect(screen.getByText(mockUser.name)).toBeInTheDocument())
    expect(screen.getByText(mockUser.email)).toBeInTheDocument()
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(screen.getByText('Members — RX')).toBeInTheDocument()
  })

  it('shows an empty state when the project has no members', async () => {
    server.use(
      http.get(`${API}/admin/projects/:id/members`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()
    await waitFor(() => expect(screen.getByText('No members.')).toBeInTheDocument())
  })

  it('does not fetch when no project is selected', () => {
    renderDialog(null)
    expect(screen.queryByText('Members — RX')).not.toBeInTheDocument()
  })
})
